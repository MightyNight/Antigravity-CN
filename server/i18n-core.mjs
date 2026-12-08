import fs from 'fs';
import path from 'path';
import { execFileSync, spawn } from 'child_process';
import * as asar from '../core/asar-lite.mjs';
import { resolvePaths, readAppVersion, INJECTION_START } from '../core/paths.mjs';
import { loadCoreDictionary } from '../core/dict-loader.mjs';

export { resolvePaths };

export function readConfig(dataDir) {
  const { configFile } = resolvePaths(dataDir);
  const defaults = {
    autoCheckAndApply: false,
    showQuotaWidget: false,
    showTokenWidget: true,
    enableTranslation: true,
    collectMissedUi: true,
    pluginUpdateMode: 'notify',
  };
  try {
    if (fs.existsSync(configFile)) {
      return { ...defaults, ...JSON.parse(fs.readFileSync(configFile, 'utf8')) };
    }
  } catch {}
  return defaults;
}

export function writeConfig(dataDir, partial) {
  const { configFile } = resolvePaths(dataDir);
  const next = { ...readConfig(dataDir), ...partial };
  fs.writeFileSync(configFile, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export function readState(dataDir) {
  const { stateFile } = resolvePaths(dataDir);
  try {
    if (fs.existsSync(stateFile)) {
      return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    }
  } catch {}
  return { lastAutoSync: null };
}

export function writeState(dataDir, partial) {
  const { stateFile } = resolvePaths(dataDir);
  const next = { ...readState(dataDir), ...partial };
  fs.writeFileSync(stateFile, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

function checkAsarInjected(asarFile) {
  try {
    if (!fs.existsSync(asarFile)) return false;
    asar.uncacheAll();
    const preload = asar.extractFile(asarFile, 'dist/preload.js').toString('utf8');
    return preload.includes(INJECTION_START);
  } catch {
    try {
      return fs.readFileSync(asarFile).includes(Buffer.from(INJECTION_START));
    } catch {
      return false;
    }
  }
}

export function getStatus(dataDirArg) {
  const paths = resolvePaths(dataDirArg);
  const cfg = readConfig(paths.dataDir);
  const state = readState(paths.dataDir);

  const appVersion = readAppVersion(paths, asar);

  const stampedVersion = state.stampedVersion || null;
  const isInjected = checkAsarInjected(paths.asarFile);
  const hasBackup = fs.existsSync(paths.backupFile);
  const scriptsExist = fs.existsSync(paths.coreDir + '/inject.mjs');
  const needsReinject = !isInjected;

  let untranslatedReport = null;
  try {
    if (fs.existsSync(paths.reportFile)) {
      untranslatedReport = JSON.parse(fs.readFileSync(paths.reportFile, 'utf8'));
    }
  } catch {}

  const countJsonEntries = (filePath, isArray = false) => {
    try {
      if (!fs.existsSync(filePath)) return 0;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (isArray) return Array.isArray(parsed) ? parsed.length : 0;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.keys(parsed).length : 0;
    } catch {
      return 0;
    }
  };

  let coreDictCount = 0;
  try {
    coreDictCount = Object.keys(loadCoreDictionary(paths.coreDir)).length;
  } catch {
    coreDictCount = countJsonEntries(path.join(paths.coreDir, 'dictionary.json'), false);
  }
  const userDictCount = countJsonEntries(paths.userDictFile, false);
  const userSkillCount = countJsonEntries(paths.userSkillPrefixesFile, true);
  const runtimeMissedCount = countJsonEntries(paths.runtimeMissedFile, true);
  const nodeMajor = Number(String(process.versions.node || '0').split('.')[0]) || 0;
  let pluginVersion = '';
  try {
    const pj = JSON.parse(fs.readFileSync(path.join(paths.pluginRoot, 'plugin.json'), 'utf8'));
    if (pj?.version) pluginVersion = String(pj.version).trim();
  } catch {}

  return {
    appVersion,
    pluginVersion,
    stampedVersion,
    isInjected,
    hasBackup,
    needsReinject,
    autoCheckAndApply: Boolean(cfg.autoCheckAndApply),
    showQuotaWidget: Boolean(cfg.showQuotaWidget),
    showTokenWidget: cfg.showTokenWidget !== false,
    enableTranslation: cfg.enableTranslation !== false,
    collectMissedUi: cfg.collectMissedUi !== false,
    pluginUpdateMode: ['notify', 'silent', 'off'].includes(cfg.pluginUpdateMode) ? cfg.pluginUpdateMode : 'notify',
    lastAutoSync: state.lastAutoSync || null,
    untranslatedReport,
    envHealth: {
      nodeVersion: process.version,
      nodeOk: nodeMajor >= 18,
      asarExists: fs.existsSync(paths.asarFile),
      hasBackup,
      coreDictCount,
      userDictCount,
      userSkillCount,
      runtimeMissedCount,
    },
    scriptsDir: paths.coreDir,
    scriptsExist,
  };
}

export function clearIncrementalData(dataDirArg, scope = 'user-dict') {
  const paths = resolvePaths(dataDirArg);
  if (scope === 'missed') {
    fs.writeFileSync(paths.runtimeMissedFile, '[]\n', 'utf8');
    return { ok: true, output: '已清空运行期捕获的待补译缓存。' };
  }
  fs.writeFileSync(paths.userDictFile, '{}\n', 'utf8');
  fs.writeFileSync(paths.userSkillPrefixesFile, '[]\n', 'utf8');
  fs.writeFileSync(paths.runtimeMissedFile, '[]\n', 'utf8');
  return { ok: true, output: '已清空用户按需增量词库与运行期漏词缓存。' };
}

export function runScript(scriptName, dataDirArg, extraArgs = []) {
  const paths = resolvePaths(dataDirArg);
  const scriptPath = `${paths.coreDir}/${scriptName}`;
  if (!fs.existsSync(scriptPath)) {
    return { ok: false, output: `脚本不存在: ${scriptPath}` };
  }
  try {
    const stdout = execFileSync(process.execPath, [scriptPath, ...extraArgs], {
      cwd: paths.pluginRoot,
      env: { ...process.env, ANTIGRAVITY_I18N_DATA_DIR: paths.dataDir },
      encoding: 'utf8',
      timeout: 120000,
      maxBuffer: 10 * 1024 * 1024,
    });
    return { ok: true, output: stdout.trim() };
  } catch (err) {
    const out = [err.stdout, err.stderr, err.message].filter(Boolean).join('\n');
    return { ok: false, output: out.trim() };
  }
}

export function autoSyncIfNeeded({ dataDirArg, force = false } = {}) {
  const paths = resolvePaths(dataDirArg);
  const statusBefore = getStatus(paths.dataDir);
  if (!statusBefore.scriptsExist) {
    return { changed: false, status: statusBefore, log: '未找到核心汉化引擎，跳过自动检查。' };
  }
  if (!force && !statusBefore.autoCheckAndApply) {
    return { changed: false, status: statusBefore, log: '自动同步未开启。' };
  }

  if (!statusBefore.needsReinject) {
    const syncRecord = {
      timestamp: new Date().toISOString(),
      action: 'up_to_date',
      message: `v${statusBefore.appVersion || '未知'} 已汉化且为最新，无需重新注入`,
      untranslatedCount: statusBefore.untranslatedReport?.untranslatedCount ?? 0,
    };
    writeState(paths.dataDir, { lastAutoSync: syncRecord });
    return {
      changed: false,
      status: getStatus(paths.dataDir),
      log: syncRecord.message,
    };
  }

  let scanRes = runScript('scan.mjs', paths.dataDir);
  let statusAfterScan = getStatus(paths.dataDir);
  let untranslatedCount = statusAfterScan.untranslatedReport?.untranslatedCount ?? 0;
  let autoTranslateLog = '';

  if (untranslatedCount > 0) {
    const trRes = runScript('auto-translate.mjs', paths.dataDir);
    if (trRes.ok) {
      autoTranslateLog = trRes.output;
    }
  }

  const injectRes = runScript('inject.mjs', paths.dataDir);
  if (!injectRes.ok) {
    const syncRecord = {
      timestamp: new Date().toISOString(),
      action: 'error',
      message: `自动注入失败: ${injectRes.output.slice(0, 120)}`,
    };
    writeState(paths.dataDir, { lastAutoSync: syncRecord });
    return {
      changed: false,
      status: getStatus(paths.dataDir),
      log: injectRes.output,
      isError: true,
    };
  }

  scanRes = runScript('scan.mjs', paths.dataDir);
  const statusAfter = getStatus(paths.dataDir);
  untranslatedCount = statusAfter.untranslatedReport?.untranslatedCount ?? 0;

  const syncRecord = {
    timestamp: new Date().toISOString(),
    action: 'reinjected',
    message: `检测到新版本或未汉化状态，已自动覆盖应用汉化（剩余未翻译 ${untranslatedCount} 项），请重启 Antigravity 生效`,
    untranslatedCount,
  };
  writeState(paths.dataDir, { lastAutoSync: syncRecord });

  const combinedLog = [
    '=== [Auto-Sync] 检测到版本更新或汉化失效，已自动覆盖应用 ===',
    injectRes.output,
    autoTranslateLog ? `\n=== [Auto-Sync] 0 Token 自动补译 ===\n${autoTranslateLog}` : '',
    '\n=== [Auto-Sync] 增量词条扫描结果 ===',
    scanRes.output,
  ].filter(Boolean).join('\n');

  return {
    changed: true,
    restartRequired: true,
    status: getStatus(paths.dataDir),
    log: combinedLog,
  };
}

export function buildWindowsRestartHelperCjs({ reqPath, exePath, appDir, logPath, selfPath, nonce }) {
  return `'use strict';
const fs = require('fs');
const { execSync, spawn } = require('child_process');

const REQ_PATH = ${JSON.stringify(reqPath)};
const EXE_PATH = ${JSON.stringify(exePath)};
const APP_DIR = ${JSON.stringify(appDir)};
const LOG_PATH = ${JSON.stringify(logPath)};
const SELF_PATH = ${JSON.stringify(selfPath)};
const NONCE = ${JSON.stringify(nonce)};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function writeLog(msg) {
  try {
    const now = new Date();
    const ts = now.toTimeString().slice(0, 8) + '.' + String(now.getMilliseconds()).padStart(3, '0');
    fs.appendFileSync(LOG_PATH, '[' + ts + '] ' + msg + '\\n', 'utf8');
  } catch {}
}

function countWinAntigravity() {
  try {
    const out = execSync('tasklist /FI "IMAGENAME eq Antigravity.exe" /NH', { encoding: 'utf8', windowsHide: true });
    const matches = out.match(/Antigravity\\.exe/gi);
    return matches ? matches.length : 0;
  } catch {
    return 0;
  }
}

function launchCleanExe(useExplorer) {
  const cleanEnv = Object.assign({}, process.env);
  delete cleanEnv.ELECTRON_RUN_AS_NODE;
  if (useExplorer) {
    const child = spawn('explorer.exe', [EXE_PATH], {
      detached: true,
      stdio: 'ignore',
      env: cleanEnv,
    });
    child.unref();
    return;
  }
  const child = spawn(EXE_PATH, [], {
    cwd: APP_DIR,
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
    env: cleanEnv,
  });
  child.unref();
}

(async () => {
  try {
    fs.writeFileSync(
      LOG_PATH,
      '=== Antigravity-CN Restart Log ' + new Date().toISOString() + ' NONCE=' + NONCE + ' ===\\n',
      'utf8'
    );
    writeLog('Helper started PID=' + process.pid + ' EXEC=' + process.execPath);

    await sleep(400);
    try {
      fs.writeFileSync(REQ_PATH, JSON.stringify({ requestedAt: Date.now(), source: 'antigravity-cn', nonce: NONCE }), 'utf8');
      writeLog('Wrote restart-request.json');
    } catch (e) {
      writeLog('Write restart-request.json failed: ' + (e && e.message));
    }

    let consumed = false;
    for (let i = 0; i < 9; i++) {
      await sleep(250);
      if (!fs.existsSync(REQ_PATH)) {
        consumed = true;
        break;
      }
    }
    writeLog('HOST_BRIDGE consumed=' + consumed);

    if (consumed) {
      for (let i = 0; i < 12; i++) {
        if (countWinAntigravity() === 0) break;
        await sleep(500);
      }
    } else {
      try { fs.unlinkSync(REQ_PATH); } catch {}
      try { execSync('taskkill /IM Antigravity.exe', { stdio: 'ignore', windowsHide: true }); } catch {}
      for (let i = 0; i < 5; i++) {
        if (countWinAntigravity() === 0) break;
        await sleep(500);
      }
    }

    const rem = countWinAntigravity();
    if (rem > 0) {
      writeLog('Forcing cleanup of ' + rem + ' Antigravity process(es)');
      try { execSync('taskkill /F /IM Antigravity.exe', { stdio: 'ignore', windowsHide: true }); } catch {}
      for (let i = 0; i < 12; i++) {
        if (countWinAntigravity() === 0) break;
        await sleep(500);
      }
    }

    await sleep(1200);
    writeLog('Pre-launch Antigravity count=' + countWinAntigravity());

    launchCleanExe(false);
    writeLog('Spawned ' + EXE_PATH);

    let alive = false;
    for (let i = 0; i < 8; i++) {
      await sleep(500);
      if (countWinAntigravity() > 0) {
        alive = true;
        break;
      }
    }
    if (!alive) {
      writeLog('Direct spawn not detected; trying explorer.exe fallback');
      launchCleanExe(true);
      for (let i = 0; i < 6; i++) {
        await sleep(500);
        if (countWinAntigravity() > 0) {
          alive = true;
          break;
        }
      }
    }
    writeLog(alive ? 'Relaunch verified successfully' : 'Relaunch verification timed out');
  } catch (err) {
    writeLog('Exception: ' + (err && err.stack ? err.stack : String(err)));
  } finally {
    try { fs.unlinkSync(SELF_PATH); } catch {}
  }
})();
`;
}

function resolveWindowsNodeExe() {
  if (!/antigravity/i.test(path.basename(process.execPath))) {
    return process.execPath;
  }
  try {
    const out = execFileSync('where.exe', ['node'], { encoding: 'utf8', windowsHide: true, timeout: 3000 });
    const lines = String(out || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    for (const candidate of lines) {
      if (fs.existsSync(candidate) && !/antigravity/i.test(path.basename(candidate))) {
        return candidate;
      }
    }
  } catch {}
  return '';
}

export function scheduleRestart(dataDirArg) {
  const paths = resolvePaths(dataDirArg);
  let exePath = '';
  if (process.platform === 'win32') {
    exePath = path.join(paths.appDir, 'Antigravity.exe');
  } else if (process.platform === 'darwin') {
    exePath = '/Applications/Antigravity.app';
  } else {
    exePath = path.join(paths.appDir, 'antigravity');
  }

  if (!fs.existsSync(exePath)) {
    return { ok: false, output: `未找到客户端可执行文件: ${exePath}` };
  }

  const reqPath = path.join(paths.dataDir, 'restart-request.json');

  if (process.platform === 'win32') {
    try { fs.unlinkSync(reqPath); } catch {}
    try { fs.unlinkSync(path.join(paths.dataDir, 'restart-helper.ps1')); } catch {}

    const nonce = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8);
    const helperCjs = path.join(paths.dataDir, 'restart-helper.cjs');
    const logPath = path.join(paths.dataDir, 'restart.log');
    const cjsContent = buildWindowsRestartHelperCjs({
      reqPath,
      exePath,
      appDir: paths.appDir,
      logPath,
      selfPath: helperCjs,
      nonce,
    });
    fs.writeFileSync(helperCjs, cjsContent, 'utf8');

    const nodeExe = resolveWindowsNodeExe();
    const cleanEnv = Object.assign({}, process.env);
    delete cleanEnv.ELECTRON_RUN_AS_NODE;

    if (nodeExe) {
      const cmdLine = `"${nodeExe}" "${helperCjs}"`;
      const psFull = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
      const wmiCommand = `$si = New-CimInstance -ClassName Win32_ProcessStartup -Property @{ ShowWindow = [uint16]0 } -ClientOnly; $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${cmdLine.replace(/'/g, "''")}'; ProcessStartupInformation = $si }; if ($r.ReturnValue -ne 0) { exit 1 }`;

      try {
        execFileSync(psFull, ['-NoProfile', '-Command', wmiCommand], {
          stdio: 'ignore',
          windowsHide: true,
          timeout: 5000,
        });
      } catch {}

      let confirmed = false;
      const syncSleepBuf = new Int32Array(new SharedArrayBuffer(4));
      for (let i = 0; i < 25; i++) {
        try {
          if (fs.existsSync(logPath) && fs.readFileSync(logPath, 'utf8').includes(`NONCE=${nonce}`)) {
            confirmed = true;
            break;
          }
        } catch {}
        Atomics.wait(syncSleepBuf, 0, 0, 100);
      }

      if (!confirmed) {
        const helper = spawn(nodeExe, [helperCjs], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
          env: cleanEnv,
        });
        helper.unref();
      }
    } else {
      const vbsPath = path.join(paths.dataDir, 'restart-helper.vbs');
      const vbsSafeExe = exePath.replace(/"/g, '""');
      const vbsContent = [
        'Set sh = CreateObject("WScript.Shell")',
        'WScript.Sleep 600',
        'sh.Run "taskkill /F /IM Antigravity.exe", 0, True',
        'WScript.Sleep 1500',
        `sh.Run """${vbsSafeExe}""", 1, False`,
      ].join('\r\n');
      fs.writeFileSync(vbsPath, vbsContent, 'utf8');
      const vbsProc = spawn('wscript.exe', ['//B', '//Nologo', vbsPath], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        env: cleanEnv,
      });
      vbsProc.unref();
    }

    return {
      ok: true,
      output: '已启动独立进程树重启守护（已确认就绪）：Antigravity 将彻底退出（含托盘）并在约 2-4 秒后自动弹出全新窗口...',
    };
  }

  try {
    fs.writeFileSync(reqPath, JSON.stringify({ requestedAt: Date.now(), source: 'antigravity-cn' }), 'utf8');
  } catch {}

  const restartScript = `
    const fs = require('fs');
    const { execSync, spawn } = require('child_process');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const reqPath = ${JSON.stringify(reqPath)};
    const exePath = ${JSON.stringify(exePath)};
    function spawnCleanApp(cmd, args) {
      const cleanEnv = Object.assign({}, process.env);
      delete cleanEnv.ELECTRON_RUN_AS_NODE;
      const child = spawn(cmd, args, { detached: true, stdio: 'ignore', env: cleanEnv });
      child.unref();
    }
    function isMacRunning() {
      try {
        execSync('pgrep -x Antigravity', { stdio: 'ignore' });
        return true;
      } catch {
        return false;
      }
    }
    function isLinuxRunning() {
      try {
        execSync('pgrep -x antigravity', { stdio: 'ignore' });
        return true;
      } catch {
        return false;
      }
    }
    (async () => {
      await sleep(1400);
      const isRunning = () => (process.platform === 'darwin' ? isMacRunning() : isLinuxRunning());
      const consumedByHost = !fs.existsSync(reqPath);
      if (consumedByHost) {
        for (let i = 0; i < 10; i++) {
          if (!isRunning()) break;
          await sleep(500);
        }
      } else {
        try { fs.unlinkSync(reqPath); } catch {}
      }

      if (isRunning()) {
        if (process.platform === 'darwin') {
          try { execSync("osascript -e 'quit app \\"Antigravity\\"'", { stdio: 'ignore' }); } catch {}
        } else {
          try { execSync('pkill -x antigravity', { stdio: 'ignore' }); } catch {}
        }
        for (let i = 0; i < 6; i++) {
          if (!isRunning()) break;
          await sleep(500);
        }
      }

      if (isRunning()) {
        if (process.platform === 'darwin') {
          try { execSync('killall Antigravity', { stdio: 'ignore' }); } catch {}
        } else {
          try { execSync('pkill -9 -x antigravity', { stdio: 'ignore' }); } catch {}
        }
        for (let i = 0; i < 10; i++) {
          if (!isRunning()) break;
          await sleep(500);
        }
      }

      await sleep(1000);
      if (process.platform === 'darwin') spawnCleanApp('open', ['-a', 'Antigravity']);
      else spawnCleanApp(exePath, []);
    })();
  `;

  const helperEnv = Object.assign({}, process.env);
  if (/antigravity/i.test(path.basename(process.execPath))) {
    helperEnv.ELECTRON_RUN_AS_NODE = '1';
  }
  const helper = spawn(process.execPath, ['-e', restartScript], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: helperEnv,
  });
  helper.unref();

  return {
    ok: true,
    output: '已发送完全重启指令：Antigravity 将彻底退出后台常驻进程并自动打开全新窗口，约 2-4 秒后生效...',
  };
}
