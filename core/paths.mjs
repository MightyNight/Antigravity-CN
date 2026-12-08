import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SLEEP_BUF = new Int32Array(new SharedArrayBuffer(4));

function sleepSync(ms) {
  try {
    Atomics.wait(SLEEP_BUF, 0, 0, Math.max(1, ms));
  } catch {}
}

export function isMainModule(metaUrl) {
  const entry = process.argv[1];
  if (!entry || !metaUrl) return false;
  try {
    const resolvedEntry = fs.realpathSync(path.resolve(entry));
    const resolvedMeta = fs.realpathSync(fileURLToPath(metaUrl));
    if (process.platform === 'win32') {
      return resolvedEntry.toLowerCase() === resolvedMeta.toLowerCase();
    }
    return resolvedEntry === resolvedMeta;
  } catch {
    return false;
  }
}

export function readJsonSafe(filePath, fallback, options = {}) {
  const { backupCorrupt = false, expectType } = options;
  if (!filePath || !fs.existsSync(filePath)) return fallback;
  let raw = '';
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = JSON.parse(trimmed);
    if (expectType === 'object') {
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Expected JSON object');
      }
    } else if (expectType === 'array') {
      if (!Array.isArray(parsed)) {
        throw new Error('Expected JSON array');
      }
    }
    return parsed;
  } catch {
    if (backupCorrupt && trimmed.length > 0) {
      try {
        const corruptPath = `${filePath}.corrupt.${Date.now()}`;
        if (!fs.existsSync(corruptPath)) {
          fs.renameSync(filePath, corruptPath);
        }
      } catch {}
    }
    return fallback;
  }
}

export function replaceFileAtomic(tmpPath, destPath, options = {}) {
  const retries = Number.isFinite(options.retries) ? options.retries : 6;
  const baseDelayMs = Number.isFinite(options.baseDelayMs) ? options.baseDelayMs : 120;
  const allowLockedCopyFallback = Boolean(options.allowLockedCopyFallback);
  const destDir = path.dirname(destPath);
  fs.mkdirSync(destDir, { recursive: true });

  const cleanupTmp = (p) => {
    try {
      if (p && fs.existsSync(p)) fs.rmSync(p, { force: true });
    } catch {}
  };

  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      fs.renameSync(tmpPath, destPath);
      return;
    } catch (err) {
      lastErr = err;
      const code = err && err.code;
      if (code === 'EXDEV') {
        const sameVolTmp = path.join(destDir, `.${path.basename(destPath)}.tmp.${process.pid}.${Date.now()}`);
        try {
          fs.copyFileSync(tmpPath, sameVolTmp);
          cleanupTmp(tmpPath);
          replaceFileAtomic(sameVolTmp, destPath, { retries, baseDelayMs, allowLockedCopyFallback });
          return;
        } catch (exErr) {
          cleanupTmp(sameVolTmp);
          cleanupTmp(tmpPath);
          throw exErr;
        }
      }
      if ((code === 'EBUSY' || code === 'EPERM') && attempt < retries) {
        sleepSync(baseDelayMs * Math.pow(2, Math.min(attempt, 4)));
        continue;
      }
      if ((code === 'EBUSY' || code === 'EPERM') && allowLockedCopyFallback) {
        try {
          if (fs.existsSync(destPath)) fs.accessSync(destPath, fs.constants.W_OK);
        } catch (accErr) {
          cleanupTmp(tmpPath);
          throw new Error(`权限不足，无法写入 ${destPath}。请以管理员/提权运行或检查目录写权限。(${accErr.message})`);
        }
        for (let cAttempt = 0; cAttempt < 3; cAttempt++) {
          try {
            const expectedSize = fs.statSync(tmpPath).size;
            fs.copyFileSync(tmpPath, destPath);
            const actualSize = fs.statSync(destPath).size;
            if (actualSize !== expectedSize) {
              throw new Error(`写入字节数校验失败 (${actualSize} !== ${expectedSize})`);
            }
            cleanupTmp(tmpPath);
            return;
          } catch (copyErr) {
            const cCode = copyErr && copyErr.code;
            if ((cCode === 'EBUSY' || cCode === 'EPERM') && cAttempt < 2) {
              sleepSync(baseDelayMs);
              continue;
            }
            cleanupTmp(tmpPath);
            if (cCode === 'EBUSY' || cCode === 'EPERM') {
              throw new Error(`文件正被独占占用，无法写入 ${destPath}。请先关闭 Antigravity 客户端后重试。(${copyErr.message})`);
            }
            throw copyErr;
          }
        }
      }
      cleanupTmp(tmpPath);
      if (code === 'EACCES') {
        throw new Error(`权限不足，无法写入 ${destPath}。请以管理员/提权运行或检查目录写权限。(${err.message})`);
      }
      if (code === 'EBUSY' || code === 'EPERM') {
        throw new Error(`文件正被占用或受写保护，无法替换 ${destPath}（已重试 ${retries} 次）。请先关闭 Antigravity 客户端或检查杀软拦截。(${err.message})`);
      }
      throw err;
    }
  }
  cleanupTmp(tmpPath);
  if (lastErr) throw lastErr;
}

export function writeJsonAtomic(filePath, data, spaces = 2) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.${path.basename(filePath)}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`);
  const text = spaces === null ? JSON.stringify(data) : JSON.stringify(data, null, spaces);
  fs.writeFileSync(tmpPath, text, 'utf8');
  replaceFileAtomic(tmpPath, filePath, { retries: 4, baseDelayMs: 60 });
}

export async function withFileLock(lockFilePath, fn, options = {}) {
  const ttlMs = Number.isFinite(options.ttlMs) ? options.ttlMs : 120000;
  const maxWaitMs = Number.isFinite(options.maxWaitMs) ? options.maxWaitMs : 5000;
  fs.mkdirSync(path.dirname(lockFilePath), { recursive: true });
  const start = Date.now();
  let acquired = false;

  while (!acquired) {
    try {
      const fd = fs.openSync(lockFilePath, 'wx');
      try {
        fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: Date.now() }), 'utf8');
      } finally {
        fs.closeSync(fd);
      }
      acquired = true;
    } catch (err) {
      if (!err || err.code !== 'EEXIST') throw err;
      let stale = false;
      try {
        const info = JSON.parse(fs.readFileSync(lockFilePath, 'utf8'));
        const age = Date.now() - Number(info?.startedAt || 0);
        if (age > ttlMs) {
          stale = true;
        } else if (Number.isInteger(info?.pid) && info.pid > 0 && info.pid !== process.pid) {
          try {
            process.kill(info.pid, 0);
          } catch (pidErr) {
            if (pidErr && pidErr.code === 'ESRCH') stale = true;
          }
        }
      } catch {
        try {
          const st = fs.statSync(lockFilePath);
          if (Date.now() - st.mtimeMs > ttlMs) stale = true;
        } catch {
          stale = true;
        }
      }
      if (stale) {
        try { fs.rmSync(lockFilePath, { force: true }); } catch {}
        continue;
      }
      if (Date.now() - start >= maxWaitMs) {
        throw new Error(`操作正在被另一进程执行 (lock: ${lockFilePath})，请稍后再试。`);
      }
      await new Promise((r) => setTimeout(r, 80));
    }
  }

  try {
    return await fn();
  } finally {
    try { fs.rmSync(lockFilePath, { force: true }); } catch {}
  }
}

export function computeFileSha256(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  try {
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

export function readAsarPackageVersion(asarPath, asarMod) {
  try {
    if (!asarMod || !fs.existsSync(asarPath)) return '';
    const pkg = JSON.parse(asarMod.extractFile(asarPath, 'package.json').toString('utf8'));
    return pkg?.version ? String(pkg.version).trim() : '';
  } catch {
    return '';
  }
}

export function isAsarPristine(asarPath, asarMod) {
  if (!asarMod || !fs.existsSync(asarPath)) return false;
  const markers = [
    ['dist/preload.js', [INJECTION_START]],
    ['dist/ipcHandlers.js', ['// --- Antigravity I18n Host Bridge ---', '// --- Antigravity I18n IPC ---']],
    ['dist/menu.js', ['// --- Antigravity Menu I18n ---', '_menuI18n']],
    ['dist/updater.js', ['// --- Antigravity Updater Bridge ---']],
  ];
  try {
    const preload = asarMod.extractFile(asarPath, 'dist/preload.js').toString('utf8');
    if (preload.includes(INJECTION_START)) return false;
  } catch {
    return false;
  }
  for (let i = 1; i < markers.length; i++) {
    const [rel, pats] = markers[i];
    try {
      const txt = asarMod.extractFile(asarPath, rel).toString('utf8');
      for (const pat of pats) {
        if (txt.includes(pat)) return false;
      }
    } catch {}
  }
  return true;
}

function findPluginRoot(startDir) {
  let dir = path.resolve(startDir);
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, 'plugin.json'))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (!parent || parent === dir) break;
    dir = parent;
  }
  return path.resolve(__dirname, '..');
}

export const PLUGIN_ROOT = findPluginRoot(__dirname);
export const INJECTION_START = '// --- Antigravity Translation Injection ---';
export const INJECTION_END = '// --- End Injection ---';

function sanitizePathInput(rawPath, label) {
  if (!rawPath) return '';
  const str = String(rawPath);
  if (/[\0\r\n]/.test(str)) {
    throw new Error(`Invalid control character in ${label}`);
  }
  return path.resolve(str);
}

function locateAppDir() {
  const envAppDir = sanitizePathInput(process.env.ANTIGRAVITY_APP_DIR, 'ANTIGRAVITY_APP_DIR');
  if (envAppDir && fs.existsSync(envAppDir)) {
    return envAppDir;
  }

  const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
  const candidates = [];

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const progFiles = process.env.ProgramFiles || 'C:\\Program Files';
    candidates.push(path.join(localAppData, 'Programs', 'antigravity'));
    candidates.push(path.join(progFiles, 'Antigravity'));
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Antigravity.app/Contents');
    candidates.push(path.join(home, 'Applications', 'Antigravity.app', 'Contents'));
  } else {
    candidates.push('/opt/Antigravity');
    candidates.push('/opt/antigravity');
    candidates.push('/usr/lib/antigravity');
    candidates.push('/usr/share/antigravity');
    candidates.push(path.join(home, '.local', 'share', 'antigravity'));
  }

  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0];
}

export function resolvePaths(dataDirArg) {
  const appDir = locateAppDir();
  const resourcesDir =
    process.platform === 'darwin'
      ? path.join(appDir, 'Resources')
      : path.join(appDir, 'resources');
  const asarFile = path.join(resourcesDir, 'app.asar');
  const backupFile = path.join(resourcesDir, 'app.asar.bak');
  const unpackedDir = path.join(resourcesDir, 'app.asar.unpacked');
  const versionFile = path.join(appDir, 'version');

  const rawDataDir = dataDirArg || process.env.ANTIGRAVITY_I18N_DATA_DIR || path.join(PLUGIN_ROOT, '.data');
  const dataDir = sanitizePathInput(rawDataDir, 'dataDir');
  fs.mkdirSync(dataDir, { recursive: true });

  return {
    pluginRoot: PLUGIN_ROOT,
    coreDir: path.join(PLUGIN_ROOT, 'core'),
    appDir,
    resourcesDir,
    asarFile,
    backupFile,
    unpackedDir,
    versionFile,
    dataDir,
    reportFile: path.join(dataDir, 'untranslated_report.json'),
    configFile: path.join(dataDir, 'config.json'),
    stateFile: path.join(dataDir, 'state.json'),
    backupMetaFile: path.join(dataDir, 'backup-meta.json'),
    userDictFile: path.join(dataDir, 'user-dictionary.json'),
    userSkillPrefixesFile: path.join(dataDir, 'user-skill-prefixes.json'),
    runtimeMissedFile: path.join(dataDir, 'runtime-missed.json'),
  };
}

export function readAppVersion(paths, asarMod) {
  const asarVer = readAsarPackageVersion(paths.asarFile, asarMod);
  if (asarVer) return asarVer;
  try {
    if (fs.existsSync(paths.versionFile)) {
      return fs.readFileSync(paths.versionFile, 'utf8').trim();
    }
  } catch {}
  return '';
}
