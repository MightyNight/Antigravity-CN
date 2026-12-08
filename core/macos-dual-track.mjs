import { execFileSync, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as asar from './asar-lite.mjs';
import { resolvePaths, isMainModule } from './paths.mjs';
import { buildInjectionCode, injectTranslation } from './inject.mjs';

const OFFICIAL_APP = fs.existsSync('/Applications/Antigravity.app')
  ? '/Applications/Antigravity.app'
  : path.join(os.homedir(), 'Applications', 'Antigravity.app');
const CLONED_APP = path.join(os.homedir(), 'Applications', 'Antigravity 中文.app');

function readMacBundleExecutable(appPath) {
  const plistFile = path.join(appPath, 'Contents', 'Info.plist');
  try {
    const jsonStr = execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', plistFile], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const plist = JSON.parse(jsonStr);
    if (plist?.CFBundleExecutable) {
      const candidate = path.join(appPath, 'Contents', 'MacOS', String(plist.CFBundleExecutable));
      if (fs.existsSync(candidate)) return candidate;
    }
  } catch {}
  return path.join(appPath, 'Contents', 'MacOS', 'Electron');
}

function updateAsarIntegrityPlist(plistFile, headerSha) {
  const jsonStr = execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', plistFile], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const plist = JSON.parse(jsonStr);
  if (!plist.ElectronAsarIntegrity || typeof plist.ElectronAsarIntegrity !== 'object') {
    plist.ElectronAsarIntegrity = {};
  }
  const key = Object.keys(plist.ElectronAsarIntegrity).find((k) => k.endsWith('app.asar')) || 'Resources/app.asar';
  plist.ElectronAsarIntegrity[key] = { algorithm: 'SHA256', hash: headerSha };
  const tmpPlist = `${plistFile}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPlist, JSON.stringify(plist), 'utf8');
  try {
    execFileSync('/usr/bin/plutil', ['-convert', 'xml1', '-o', plistFile, tmpPlist], { stdio: 'ignore' });
  } finally {
    try { if (fs.existsSync(tmpPlist)) fs.rmSync(tmpPlist, { force: true }); } catch {}
  }
}

function sendCdpPipe(pipeIn, id, method, params = {}, sessionId = undefined) {
  const msg = { id, method, params };
  if (sessionId) msg.sessionId = sessionId;
  pipeIn.write(JSON.stringify(msg) + '\0');
}

async function launchSignedMode() {
  if (process.platform !== 'darwin') {
    throw new Error('--launch-signed 仅适用于 macOS 平台（当前平台无需绕过 Gatekeeper）。');
  }
  try {
    execFileSync('codesign', ['--verify', '--deep', OFFICIAL_APP], { stdio: 'ignore' });
  } catch {
    throw new Error('官方 /Applications/Antigravity.app 签名校验未通过，已中止安全启动。');
  }

  const execPath = readMacBundleExecutable(OFFICIAL_APP);
  if (!fs.existsSync(execPath)) {
    throw new Error(`未找到可执行的 Antigravity 主程序: ${execPath}`);
  }

  const paths = resolvePaths();
  const injectionScript = buildInjectionCode(paths.coreDir, paths.dataDir, paths.pluginRoot);
  const frameGuard = `if(!window.__agyCnFramePatched){window.__agyCnFramePatched=true;\n${injectionScript}\n}`;

  const child = spawn(execPath, ['--remote-debugging-pipe'], {
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
    detached: false,
  });

  const cdpIn = child.stdio[3];
  const cdpOut = child.stdio[4];
  let buf = '';
  let nextId = 1;
  const attachedTargets = new Set();

  cdpIn.on('error', () => {});
  child.on('exit', () => {
    try { cdpIn.destroy(); } catch {}
  });

  const injectSession = (sessionId) => {
    sendCdpPipe(cdpIn, nextId++, 'Page.enable', {}, sessionId);
    sendCdpPipe(cdpIn, nextId++, 'Page.addScriptToEvaluateOnNewDocument', { source: frameGuard }, sessionId);
    sendCdpPipe(cdpIn, nextId++, 'Runtime.evaluate', { expression: frameGuard, silent: true }, sessionId);
  };

  cdpOut.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nulIdx;
    while ((nulIdx = buf.indexOf('\0')) !== -1) {
      const raw = buf.slice(0, nulIdx);
      buf = buf.slice(nulIdx + 1);
      if (!raw.trim()) continue;
      try {
        const msg = JSON.parse(raw);
        if (msg.method === 'Target.attachedToTarget' && msg.params?.sessionId) {
          const url = String(msg.params?.targetInfo?.url || '');
          if (!url.includes('antigravity-cn')) {
            injectSession(msg.params.sessionId);
          }
        } else if (Array.isArray(msg.result?.targetInfos)) {
          for (const t of msg.result.targetInfos) {
            if (!t?.targetId || attachedTargets.has(t.targetId)) continue;
            if (String(t.url || '').includes('antigravity-cn')) continue;
            attachedTargets.add(t.targetId);
            sendCdpPipe(cdpIn, nextId++, 'Target.attachToTarget', { targetId: t.targetId, flatten: true });
          }
        }
      } catch {}
    }
  });

  sendCdpPipe(cdpIn, nextId++, 'Target.setAutoAttach', {
    autoAttach: true,
    waitForDebuggerOnStart: false,
    flatten: true,
  });
  sendCdpPipe(cdpIn, nextId++, 'Target.setDiscoverTargets', { discover: true });
  sendCdpPipe(cdpIn, nextId++, 'Target.getTargets', {});

  console.log('✅ 已通过匿名管道（--remote-debugging-pipe）零改包启动官方 Antigravity！');
  console.log('   Apple 公证签名与官方 ShipIt 自动更新保持 100% 完好。');
}

async function cloneAppMode() {
  if (process.platform !== 'darwin') {
    throw new Error('--clone-app 仅适用于 macOS 平台。');
  }
  if (!fs.existsSync(OFFICIAL_APP)) {
    throw new Error(`未找到官方 Antigravity 应用: ${OFFICIAL_APP}`);
  }
  fs.mkdirSync(path.dirname(CLONED_APP), { recursive: true });
  const tmpApp = `${CLONED_APP}.tmp.${process.pid}`;
  if (fs.existsSync(tmpApp)) {
    fs.rmSync(tmpApp, { recursive: true, force: true });
  }
  execFileSync('ditto', [OFFICIAL_APP, tmpApp], { stdio: 'inherit' });

  const prevAppDir = process.env.ANTIGRAVITY_APP_DIR;
  process.env.ANTIGRAVITY_APP_DIR = path.join(tmpApp, 'Contents');
  try {
    await injectTranslation(undefined, { forceOfficial: true });
    const asarFile = path.join(tmpApp, 'Contents', 'Resources', 'app.asar');
    const plistFile = path.join(tmpApp, 'Contents', 'Info.plist');
    const headerSha = asar.computeAsarHeaderSha256(asarFile);
    try {
      updateAsarIntegrityPlist(plistFile, headerSha);
    } catch {}
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', tmpApp], { stdio: 'inherit' });
    execFileSync('codesign', ['--verify', '--deep', '--strict', tmpApp], { stdio: 'inherit' });
    if (fs.existsSync(CLONED_APP)) {
      fs.rmSync(CLONED_APP, { recursive: true, force: true });
    }
    fs.renameSync(tmpApp, CLONED_APP);
    console.log(`✅ 独立中文副本已就绪: ${CLONED_APP}（官方原版未受任何改动）`);
  } finally {
    if (fs.existsSync(tmpApp)) {
      try { fs.rmSync(tmpApp, { recursive: true, force: true }); } catch {}
    }
    if (prevAppDir === undefined) delete process.env.ANTIGRAVITY_APP_DIR;
    else process.env.ANTIGRAVITY_APP_DIR = prevAppDir;
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Antigravity-CN macOS Dual-Track Launcher:');
    console.log('  node core/macos-dual-track.mjs --launch-signed   # 零改包匿名管道模式（默认推荐，保留官方签名与 ShipIt 更新）');
    console.log('  node core/macos-dual-track.mjs --clone-app       # 克隆独立副本至 ~/Applications/Antigravity 中文.app 并重签');
    return;
  }
  if (args.includes('--clone-app')) {
    await cloneAppMode();
  } else if (args.includes('--launch-signed')) {
    await launchSignedMode();
  } else {
    console.log('请指定 --launch-signed 或 --clone-app（查看帮助: --help）。');
  }
}

if (isMainModule(import.meta.url)) {
  main().catch((err) => {
    console.error('❌ macOS 双轨执行失败:', err.message);
    process.exit(1);
  });
}
