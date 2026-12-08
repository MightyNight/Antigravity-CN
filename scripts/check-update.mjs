import { execFileSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const REPO_OWNER = 'MightyNight';
const REPO_NAME = 'Antigravity-CN';
const DEFAULT_MODE = 'notify'; // 'notify' | 'silent' | 'off'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 4000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);
function getArg(flag, fallback = '') {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

const applyFlag = hasFlag('--apply');
const force = hasFlag('--force') || applyFlag;
const jsonOutput = hasFlag('--json');
const verbose = hasFlag('--verbose');
const rawMode = (applyFlag ? 'silent' : getArg('--mode', process.env.UPDATE_CHECK_MODE || DEFAULT_MODE)).toLowerCase();
const mode = ['notify', 'silent', 'off'].includes(rawMode) ? rawMode : DEFAULT_MODE;
const targetDir = path.resolve(getArg('--dir', path.resolve(__dirname, '..')));
const currentOverride = getArg('--current', '');

const disabledEnv = String(process.env.DISABLE_UPDATE_CHECK || '').toLowerCase();
if (mode === 'off' || disabledEnv === '1' || disabledEnv === 'true') {
  if (jsonOutput) {
    console.log(JSON.stringify({ status: 'disabled', hasUpdate: false, updated: false, mode }));
  }
  process.exit(0);
}

function normalizeVersion(v) {
  return String(v || '').trim().replace(/^v/i, '');
}

function parseSemver(v) {
  const clean = normalizeVersion(v);
  const m = clean.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    pre: m[4] || '',
  };
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (const key of ['major', 'minor', 'patch']) {
    if (pa[key] !== pb[key]) return pa[key] > pb[key] ? 1 : -1;
  }
  if (!pa.pre && !pb.pre) return 0;
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre, undefined, { numeric: true });
}

function readJsonVersion(filePath) {
  if (!fs.existsSync(filePath)) return '';
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return data.version ? String(data.version) : '';
  } catch {
    return '';
  }
}

function detectCurrentVersion(dir) {
  if (currentOverride) return normalizeVersion(currentOverride);
  const fromPlugin = readJsonVersion(path.join(dir, 'plugin.json'));
  if (fromPlugin) return normalizeVersion(fromPlugin);
  const fromPkg = readJsonVersion(path.join(dir, 'package.json'));
  if (fromPkg) return normalizeVersion(fromPkg);

  const changelogPath = path.join(dir, 'CHANGELOG.md');
  if (fs.existsSync(changelogPath)) {
    const text = fs.readFileSync(changelogPath, 'utf8');
    const m = text.match(/^##\s+\[?(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]?/m);
    if (m) return normalizeVersion(m[1]);
  }

  try {
    const tag = execFileSync('git', ['-C', dir, 'describe', '--tags', '--abbrev=0'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (tag) return normalizeVersion(tag);
  } catch {
    // ignore
  }
  return '0.0.0';
}

const SEMVER_STRICT_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const TEST_BASE_URL = (() => {
  const raw = String(process.env.ANTIGRAVITY_UPDATE_TEST_BASE_URL || '').trim().replace(/\/+$/, '');
  return /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(raw) ? raw : '';
})();

function isValidSemver(v) {
  return SEMVER_STRICT_RE.test(normalizeVersion(v));
}

function getCachePath() {
  const dataDir = path.join(targetDir, '.data');
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.accessSync(dataDir, fs.constants.W_OK);
    return path.join(dataDir, 'update-check-cache.json');
  } catch {
    const safeName = REPO_NAME.replace(/[^A-Za-z0-9._-]/g, '-').toLowerCase();
    return path.join(os.tmpdir(), `${safeName}-update-check.json`);
  }
}

function readCache() {
  if (force) return null;
  const cachePath = getCachePath();
  if (!fs.existsSync(cachePath)) return null;
  try {
    const cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    if (
      cached &&
      typeof cached === 'object' &&
      !Array.isArray(cached) &&
      typeof cached.checkedAt === 'number' &&
      Date.now() - cached.checkedAt < CACHE_TTL_MS &&
      isValidSemver(cached.latestVersion)
    ) {
      return cached;
    }
  } catch {
    // ignore
  }
  return null;
}

function writeCache(data) {
  try {
    const cachePath = getCachePath();
    const tmpPath = `${cachePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify({ checkedAt: Date.now(), ...data }), 'utf8');
    fs.renameSync(tmpPath, cachePath);
  } catch {
    // ignore
  }
}

async function fetchLatestFromAtom() {
  try {
    const url = TEST_BASE_URL
      ? `${TEST_BASE_URL}/${REPO_OWNER}/${REPO_NAME}/releases.atom`
      : `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases.atom`;
    const res = await fetch(url, {
      headers: { 'User-Agent': `${REPO_NAME}-update-checker` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const xml = await res.text();
    const m = xml.match(/<entry>[\s\S]*?<link[^>]*href="[^"]*\/releases\/tag\/(v?[^"]+)"/i);
    if (m && m[1]) {
      const tag = m[1].trim();
      const ver = normalizeVersion(tag);
      if (!isValidSemver(ver)) return null;
      return {
        latestVersion: ver,
        releaseUrl: `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/tag/${tag}`,
        notes: '',
      };
    }
  } catch {}
  return null;
}

async function fetchLatestFromGitHub() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': `${REPO_NAME}-update-checker`,
  };
  const apiBase = TEST_BASE_URL || 'https://api.github.com';

  try {
    const relRes = await fetch(`${apiBase}/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (relRes.ok) {
      const rel = await relRes.json();
      const ver = normalizeVersion(rel?.tag_name);
      if (rel?.tag_name && isValidSemver(ver)) {
        return {
          latestVersion: ver,
          releaseUrl: rel.html_url || `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/latest`,
          notes: String(rel.body || '').trim(),
        };
      }
    } else if (relRes.status === 403 || relRes.status === 429) {
      const atom = await fetchLatestFromAtom();
      if (atom) return atom;
    } else if (relRes.status === 404) {
      const tagRes = await fetch(`${apiBase}/repos/${REPO_OWNER}/${REPO_NAME}/tags?per_page=1`, {
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (tagRes.ok) {
        const tags = await tagRes.json();
        const ver = normalizeVersion(tags?.[0]?.name);
        if (Array.isArray(tags) && tags[0]?.name && isValidSemver(ver)) {
          return {
            latestVersion: ver,
            releaseUrl: `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`,
            notes: '',
          };
        }
      }
    }
  } catch {
    return await fetchLatestFromAtom();
  }
  return null;
}

function summarizeNotes(notes, maxLines = 4) {
  if (!notes) return [];
  return notes
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .slice(0, maxLines);
}

function copyTreePreserveUser(srcDir, dstDir, backupDir, relPrefix = '') {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name === '.data' || entry.name === 'node_modules' || entry.name === '.git') continue;
    if (entry.isSymbolicLink()) continue;
    const src = path.join(srcDir, entry.name);
    const dst = path.join(dstDir, entry.name);
    const rel = relPrefix ? path.join(relPrefix, entry.name) : entry.name;
    if (entry.isDirectory()) {
      copyTreePreserveUser(src, dst, backupDir, rel);
    } else if (entry.isFile()) {
      if (backupDir && fs.existsSync(dst)) {
        const bak = path.join(backupDir, rel);
        fs.mkdirSync(path.dirname(bak), { recursive: true });
        fs.copyFileSync(dst, bak);
      }
      fs.copyFileSync(src, dst);
    }
  }
}

function extractZipArchive(tmpZip, tmpExtract) {
  if (process.platform === 'win32') {
    const sysRoot = process.env.SystemRoot || 'C:\\Windows';
    const tarExe = path.join(sysRoot, 'System32', 'tar.exe');
    const psExe = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    try {
      execFileSync(fs.existsSync(tarExe) ? tarExe : 'tar.exe', ['-xf', tmpZip, '-C', tmpExtract], {
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 25000,
      });
      return;
    } catch {}
    execFileSync(
      fs.existsSync(psExe) ? psExe : 'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 'Expand-Archive -LiteralPath $env:AGY_ZIP_PATH -DestinationPath $env:AGY_EXTRACT_DIR -Force'],
      {
        env: { ...process.env, AGY_ZIP_PATH: tmpZip, AGY_EXTRACT_DIR: tmpExtract },
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 25000,
      }
    );
    return;
  }
  const attempts = [
    ['unzip', ['-oq', tmpZip, '-d', tmpExtract]],
    ...(process.platform === 'darwin' ? [['ditto', ['-xk', tmpZip, tmpExtract]]] : []),
    ['python3', ['-m', 'zipfile', '-e', tmpZip, tmpExtract]],
    ['tar', ['-xf', tmpZip, '-C', tmpExtract]],
  ];
  let lastErr = null;
  for (const [cmd, cmdArgs] of attempts) {
    try {
      execFileSync(cmd, cmdArgs, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 25000 });
      return;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('No zip extractor available');
}

async function tryZipReleaseUpdate(dir, latestVersion) {
  const cleanVer = normalizeVersion(latestVersion);
  if (!isValidSemver(cleanVer)) {
    return { updated: false, reason: '版本号格式非法，已取消更新。' };
  }
  const tag = `v${cleanVer}`;
  const zipName = `${REPO_NAME}-${tag}.zip`;
  const baseUrl = TEST_BASE_URL
    ? `${TEST_BASE_URL}/${REPO_OWNER}/${REPO_NAME}/releases/download/${tag}`
    : `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/download/${tag}`;
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cn-upd-'));
  const tmpZip = path.join(tmpRoot, zipName);
  const tmpExtract = path.join(tmpRoot, 'extract');
  const backupDir = path.join(tmpRoot, 'backup');
  try {
    const [zipRes, shaRes] = await Promise.all([
      fetch(`${baseUrl}/${zipName}`, { signal: AbortSignal.timeout(30000) }),
      fetch(`${baseUrl}/SHA256SUMS.txt`, { signal: AbortSignal.timeout(10000) }),
    ]);
    if (!zipRes.ok) {
      return { updated: false, reason: `下载 Release 压缩包失败 (HTTP ${zipRes.status})。` };
    }
    if (!shaRes.ok) {
      return { updated: false, reason: `缺少 SHA256SUMS.txt (HTTP ${shaRes.status})，已拒绝未校验覆盖。` };
    }
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    fs.writeFileSync(tmpZip, zipBuf);

    const shaText = await shaRes.text();
    const escapedZipName = zipName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const lineRe = new RegExp(`^([A-Fa-f0-9]{64})\\s+(?:\\*|(?:\\.\\/|dist\\/)?)${escapedZipName}$`);
    const line = shaText.split(/\r?\n/).map((l) => l.trim()).find((l) => lineRe.test(l));
    const m = line && line.match(lineRe);
    if (!m) {
      return { updated: false, reason: 'SHA256SUMS.txt 未包含当前压缩包哈希，已拒绝覆盖安装。' };
    }
    const expected = m[1].toLowerCase();
    const actual = crypto.createHash('sha256').update(zipBuf).digest('hex').toLowerCase();
    if (actual !== expected) {
      return { updated: false, reason: 'Release ZIP SHA-256 校验失败，已拒绝覆盖安装。' };
    }

    fs.mkdirSync(tmpExtract, { recursive: true });
    extractZipArchive(tmpZip, tmpExtract);

    let srcRoot = tmpExtract;
    if (!fs.existsSync(path.join(srcRoot, 'plugin.json'))) {
      const sub = fs.readdirSync(tmpExtract, { withFileTypes: true }).find((e) => e.isDirectory());
      if (sub) srcRoot = path.join(tmpExtract, sub.name);
    }
    if (!fs.existsSync(path.join(srcRoot, 'plugin.json'))) {
      return { updated: false, reason: '解压后的 Release 目录结构异常，已取消更新。' };
    }

    fs.mkdirSync(backupDir, { recursive: true });
    try {
      copyTreePreserveUser(srcRoot, dir, backupDir);
    } catch (copyErr) {
      try { copyTreePreserveUser(backupDir, dir, null); } catch {}
      throw copyErr;
    }
    return { updated: true, hasBuild: false, reason: '' };
  } catch (err) {
    return { updated: false, reason: `离线包更新失败: ${err instanceof Error ? err.message : String(err)}` };
  } finally {
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
  }
}

async function trySilentUpdate(dir, latestVersion) {
  if (!fs.existsSync(path.join(dir, '.git'))) {
    return await tryZipReleaseUpdate(dir, latestVersion);
  }
  try {
    const dirty = execFileSync('git', ['-C', dir, 'status', '--porcelain'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 10000,
    }).trim();
    if (dirty) {
      return { updated: false, reason: '检测到本地存在未提交修改，为避免覆盖已跳过自动更新。' };
    }
    execFileSync('git', ['-C', dir, 'pull', '--ff-only'], {
      encoding: 'utf8',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 30000,
    });
    const hasBuild = (() => {
      try {
        const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
        return Boolean(pkg?.scripts?.build);
      } catch {
        return false;
      }
    })();
    return { updated: true, hasBuild, reason: '' };
  } catch {
    return { updated: false, reason: 'git pull --ff-only 未成功，请手动更新。' };
  }
}

async function main() {
  const currentVersion = detectCurrentVersion(targetDir);
  let info = readCache();
  if (!info) {
    info = await fetchLatestFromGitHub();
    if (!info) {
      if (jsonOutput) {
        console.log(JSON.stringify({ status: 'offline_or_skipped', currentVersion, hasUpdate: false, updated: false, mode }));
      }
      return;
    }
    writeCache(info);
  }

  const hasUpdate = compareSemver(info.latestVersion, currentVersion) > 0;
  if (!hasUpdate) {
    if (jsonOutput) {
      console.log(
        JSON.stringify({
          status: 'up_to_date',
          currentVersion,
          latestVersion: info.latestVersion,
          hasUpdate: false,
          updated: false,
          mode,
          releaseUrl: info.releaseUrl,
        })
      );
    } else if (verbose) {
      console.log(`✅ [${REPO_NAME}] 已是最新版本 (v${currentVersion})`);
    }
    return;
  }

  const notesPreview = summarizeNotes(info.notes);
  let updated = false;
  let skipReason = '';
  let hasBuild = false;

  if (mode === 'silent') {
    const res = await trySilentUpdate(targetDir, info.latestVersion);
    updated = res.updated;
    skipReason = res.reason;
    hasBuild = Boolean(res.hasBuild);
    if (updated) {
      writeCache({ ...info, checkedAt: Date.now() });
    }
  }

  if (jsonOutput) {
    console.log(
      JSON.stringify({
        status: updated ? 'updated' : 'update_available',
        currentVersion,
        latestVersion: info.latestVersion,
        hasUpdate: true,
        updated,
        mode,
        releaseUrl: info.releaseUrl,
        notes: notesPreview,
        message: skipReason,
      })
    );
    return;
  }

  if (updated) {
    console.log(`\n🔄 [${REPO_NAME}] 已自动更新: v${currentVersion} -> v${info.latestVersion}`);
    if (hasBuild) {
      console.log('   提示: 检测到构建脚本，如需重建请执行: npm run build');
    }
    console.log(`   详情: ${info.releaseUrl}\n`);
  } else {
    console.log(`\n🔔 [${REPO_NAME}] 发现新版本: v${currentVersion} -> v${info.latestVersion}`);
    if (skipReason) {
      console.log(`   说明: ${skipReason}`);
    }
    if (notesPreview.length > 0) {
      console.log('   更新摘要:');
      notesPreview.forEach((line) => console.log(`     ${line}`));
    }
    console.log(`   立即更新: node scripts/check-update.mjs --apply`);
    console.log(`   Release : ${info.releaseUrl}\n`);
  }
}

main().catch(() => process.exit(0));
