import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

function locateAppDir() {
  if (process.env.ANTIGRAVITY_APP_DIR && fs.existsSync(process.env.ANTIGRAVITY_APP_DIR)) {
    return process.env.ANTIGRAVITY_APP_DIR;
  }

  const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
  const candidates = [];

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    candidates.push(path.join(localAppData, 'Programs', 'antigravity'));
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Antigravity.app/Contents');
    candidates.push(path.join(home, 'Applications', 'Antigravity.app', 'Contents'));
  } else {
    candidates.push('/opt/Antigravity');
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

  const dataDir = dataDirArg || process.env.ANTIGRAVITY_I18N_DATA_DIR || path.join(PLUGIN_ROOT, '.data');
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
  try {
    if (asarMod && fs.existsSync(paths.asarFile)) {
      asarMod.uncacheAll();
      const pkg = JSON.parse(asarMod.extractFile(paths.asarFile, 'package.json').toString('utf8'));
      if (pkg?.version) return String(pkg.version).trim();
    }
  } catch {}
  try {
    if (fs.existsSync(paths.versionFile)) {
      return fs.readFileSync(paths.versionFile, 'utf8').trim();
    }
  } catch {}
  return '';
}
