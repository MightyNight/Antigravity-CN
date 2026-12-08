import fs from 'fs';
import * as asar from '../core/asar-lite.mjs';
import { resolvePaths, readAppVersion } from '../core/paths.mjs';
import { INJECTION_START, injectTranslation } from '../core/inject.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const paths = resolvePaths();
  let startVersion = '';
  try {
    startVersion = readAppVersion(paths, asar);
  } catch {}

  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    await sleep(3000);
    if (!fs.existsSync(paths.asarFile)) continue;
    try {
      const preload = asar.extractFile(paths.asarFile, 'dist/preload.js').toString('utf8');
      const curVersion = readAppVersion(paths, asar);
      const needsHeal = !preload.includes(INJECTION_START) || (startVersion && curVersion && curVersion !== startVersion);
      if (!needsHeal) continue;

      // Ensure official updater has finished writing app.asar
      const fd = fs.openSync(paths.asarFile, 'r+');
      fs.closeSync(fd);
      await sleep(1000);
      await injectTranslation(paths.dataDir);
      break;
    } catch (err) {
      if (err && err.code === 'EACCES') {
        console.error('[post-update-heal] 权限不足 (EACCES)，已中止自愈:', err.message);
        break;
      }
      // File locked by NSIS/Squirrel updater or not ready yet; retry
    }
  }
}

main().catch(() => process.exit(0));
