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

export function buildWindowsRestartPs1({ reqPath, exePath, appDir, logPath, selfPath }) {
  const psQuote = (s) => `'${String(s || '').replace(/'/g, "''")}'`;
  return `\uFEFF$ErrorActionPreference = 'SilentlyContinue'
$reqPath = ${psQuote(reqPath)}
$exePath = ${psQuote(exePath)}
$appDir = ${psQuote(appDir)}
$logPath = ${psQuote(logPath)}
$selfPath = ${psQuote(selfPath)}

function Write-RestartLog([string]$msg) {
  try {
    $ts = (Get-Date).ToString('HH:mm:ss.fff')
    Add-Content -Path $logPath -Value "[$ts] $msg" -Encoding UTF8
  } catch {}
}

try {
  Set-Content -Path $logPath -Value "=== Antigravity-CN Restart Log $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ===" -Encoding UTF8
  Write-RestartLog "Helper started PID=$PID Session=$((Get-Process -Id $PID).SessionId)"

  Start-Sleep -Milliseconds 1400
  $consumed = -not (Test-Path -LiteralPath $reqPath)
  Write-RestartLog "HOST_BRIDGE consumed=$consumed"

  if ($consumed) {
    for ($i = 0; $i -lt 10; $i++) {
      if (@(Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue).Count -eq 0) { break }
      Start-Sleep -Milliseconds 500
    }
  } else {
    try { Remove-Item -LiteralPath $reqPath -Force -ErrorAction SilentlyContinue } catch {}
    try { & taskkill.exe /IM Antigravity.exe 2>$null | Out-Null } catch {}
    for ($i = 0; $i -lt 5; $i++) {
      if (@(Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue).Count -eq 0) { break }
      Start-Sleep -Milliseconds 500
    }
  }

  $remaining = @(Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue)
  if ($remaining.Count -gt 0) {
    Write-RestartLog "Forcing cleanup of $($remaining.Count) Antigravity process(es)"
    try { Stop-Process -Name 'Antigravity' -Force -ErrorAction SilentlyContinue } catch {}
    try { & taskkill.exe /F /IM Antigravity.exe 2>$null | Out-Null } catch {}
    for ($i = 0; $i -lt 12; $i++) {
      if (@(Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue).Count -eq 0) { break }
      Start-Sleep -Milliseconds 500
    }
  }

  for ($i = 0; $i -lt 4; $i++) {
    $lsProcs = @(Get-CimInstance Win32_Process -Filter "Name='language_server.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($appDir, [System.StringComparison]::OrdinalIgnoreCase) })
    if ($lsProcs.Count -eq 0) { break }
    Start-Sleep -Milliseconds 500
  }

  Start-Sleep -Milliseconds 1000
  $stillAlive = @(Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue).Count
  Write-RestartLog "Pre-launch Antigravity count=$stillAlive"

  try { Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue } catch {}
  Start-Process -FilePath $exePath -WorkingDirectory $appDir
  Write-RestartLog "Start-Process invoked for $exePath"

  $launched = $false
  for ($i = 0; $i -lt 6; $i++) {
    Start-Sleep -Milliseconds 500
    if (@(Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue).Count -gt 0) {
      $launched = $true
      break
    }
  }
  if (-not $launched) {
    Write-RestartLog "Retrying Start-Process once"
    Start-Process -FilePath $exePath -WorkingDirectory $appDir
  } else {
    Write-RestartLog "Relaunch verified successfully"
  }
} catch {
  Write-RestartLog "Exception: $($_.Exception.Message)"
} finally {
  try { Remove-Item -LiteralPath $selfPath -Force -ErrorAction SilentlyContinue } catch {}
}
`;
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
  try {
    fs.writeFileSync(reqPath, JSON.stringify({ requestedAt: Date.now(), source: 'antigravity-cn' }), 'utf8');
  } catch {}

  if (process.platform === 'win32') {
    const helperPs1 = path.join(paths.dataDir, 'restart-helper.ps1');
    const logPath = path.join(paths.dataDir, 'restart.log');
    const psContent = buildWindowsRestartPs1({
      reqPath,
      exePath,
      appDir: paths.appDir,
      logPath,
      selfPath: helperPs1,
    });
    fs.writeFileSync(helperPs1, psContent, 'utf8');

    const psCmdLine = `powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "${helperPs1}"`;
    const wmiCommand = `$si = New-CimInstance -ClassName Win32_ProcessStartup -Property @{ ShowWindow = [uint16]0 } -ClientOnly; $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${psCmdLine.replace(/'/g, "''")}'; ProcessStartupInformation = $si }; if ($r.ReturnValue -ne 0) { exit 1 }`;

    let spawnedOutOfTree = false;
    try {
      execFileSync('powershell.exe', ['-NoProfile', '-Command', wmiCommand], {
        stdio: 'ignore',
        windowsHide: true,
        timeout: 5000,
      });
      spawnedOutOfTree = true;
    } catch {}

    if (!spawnedOutOfTree) {
      const fallbackEnv = Object.assign({}, process.env);
      delete fallbackEnv.ELECTRON_RUN_AS_NODE;
      const helper = spawn(
        'powershell.exe',
        ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', helperPs1],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
          env: fallbackEnv,
        }
      );
      helper.unref();
    }

    return {
      ok: true,
      output: '已启动独立系统守护重启任务：Antigravity 将完全退出（含系统托盘图标）并在约 2-4 秒后自动打开加载最新汉化的全新窗口...',
    };
  }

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
