import fs from 'fs';
import path from 'path';
import * as asar from './asar-lite.mjs';
import {
  resolvePaths,
  isAsarPristine as checkAsarPristine,
  replaceFileAtomic,
  readJsonSafe,
  writeJsonAtomic,
  withFileLock,
  isMainModule,
} from './paths.mjs';
import {
  INJECTION_START,
  INJECTION_END,
  computeFileSha256,
  readAsarPackageVersion,
  NATIVE_PATCH_TABLES,
} from './inject.mjs';

function isAsarPristine(asarPath) {
  return checkAsarPristine(asarPath, asar);
}

export function canRestoreFromBackup(paths) {
  if (!fs.existsSync(paths.backupFile)) return { ok: false, reason: 'no_backup' };
  const stat = fs.statSync(paths.backupFile);
  if (stat.size <= 1_000_000) return { ok: false, reason: 'backup_too_small' };
  if (!isAsarPristine(paths.backupFile)) return { ok: false, reason: 'backup_not_pristine' };

  const currentVer = readAsarPackageVersion(paths.asarFile, asar);
  const backupVer = readAsarPackageVersion(paths.backupFile, asar);
  if (currentVer && backupVer && currentVer !== backupVer) {
    return {
      ok: false,
      reason: `version_mismatch (current=${currentVer}, backup=${backupVer})`,
    };
  }

  if (fs.existsSync(paths.backupMetaFile)) {
    const meta = readJsonSafe(paths.backupMetaFile, null, { expectType: 'object' });
    if (!meta || typeof meta.originalSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(meta.originalSha256)) {
      return { ok: false, reason: 'corrupted_backup_meta' };
    }
    if (typeof meta.size === 'number' && meta.size !== stat.size) {
      return { ok: false, reason: 'size_mismatch' };
    }
    const actualHash = computeFileSha256(paths.backupFile);
    if (actualHash !== meta.originalSha256) {
      return { ok: false, reason: 'sha256_mismatch' };
    }
    if (meta.appVersion && currentVer && meta.appVersion !== currentVer) {
      return {
        ok: false,
        reason: `meta_version_mismatch (current=${currentVer}, meta=${meta.appVersion})`,
      };
    }
  } else {
    try {
      const integrity = asar.verifyAsarIntegrity(paths.backupFile);
      if (!integrity.ok) {
        return { ok: false, reason: `integrity_${integrity.reason || 'failed'}` };
      }
    } catch {
      return { ok: false, reason: 'integrity_check_error' };
    }
  }

  return { ok: true, size: stat.size, version: backupVer || currentVer };
}

export async function restoreEnglish(dataDirArg) {
  const paths = resolvePaths(dataDirArg);
  return withFileLock(path.join(paths.dataDir, 'inject.lock'), async () => {
    console.log('========================================================');
    console.log('       Antigravity 官方纯净英文版一键还原程序');
    console.log('========================================================\n');

    let restored = false;

    if (fs.existsSync(paths.asarFile) && isAsarPristine(paths.asarFile)) {
      console.log('[1/2] 检测到当前 app.asar 已经是官方纯净英文版，无需覆写还原（已跳过旧备份防降级）。');
      if (fs.existsSync(paths.backupFile)) {
        try { fs.rmSync(paths.backupFile, { force: true }); } catch {}
      }
      if (fs.existsSync(paths.backupMetaFile)) {
        try { fs.rmSync(paths.backupMetaFile, { force: true }); } catch {}
      }
      restored = true;
    }

    if (!restored && fs.existsSync(paths.backupFile)) {
      const check = canRestoreFromBackup(paths);
      if (check.ok) {
        console.log(`[1/2] 找到版本校验通过的官方纯净备份: ${paths.backupFile}`);
        console.log(`      备份大小: ${(check.size / (1024 * 1024)).toFixed(2)} MB`);
        const tmpRestore = `${paths.asarFile}.restore.tmp.${process.pid}`;
        try {
          fs.copyFileSync(paths.backupFile, tmpRestore);
          replaceFileAtomic(tmpRestore, paths.asarFile, { allowLockedCopyFallback: process.platform === 'win32' });
          console.log('      ✓ 已原子覆盖恢复为官方原版 app.asar！');
          restored = true;
        } catch (err) {
          try { if (fs.existsSync(tmpRestore)) fs.rmSync(tmpRestore, { force: true }); } catch {}
          throw err;
        }
      } else {
        console.warn(`[1/2] 跳过备份还原 (${check.reason})，改用流式逆向剔除还原...`);
      }
    }

  if (!restored) {
    console.log('[1/2] 未发现可用官方备份，正在流式逆向剔除全部汉化注入代码...');
    const tmpAsar = `${paths.asarFile}.restore.tmp.${process.pid}`;
    try {
      asar.uncacheAll();
      const updates = {};
      const readAsarText = (rel) => {
        try { return asar.extractFile(paths.asarFile, rel).toString('utf8'); } catch { return null; }
      };

      const preload = readAsarText('dist/preload.js');
      if (preload && preload.includes(INJECTION_START)) {
        const reg = new RegExp(INJECTION_START + '[\\s\\S]*?' + INJECTION_END, 'g');
        updates['dist/preload.js'] = preload.replace(reg, '').trimEnd() + '\n';
        console.log('      ✓ 已剔除 preload.js 运行注入代码');
      }

      let menuContent = readAsarText('dist/menu.js');
      if (menuContent !== null) {
        if (menuContent.includes('_menuI18n')) {
          if (menuContent.includes('// --- Antigravity Menu I18n ---')) {
            menuContent = menuContent.replace(/\/\/ --- Antigravity Menu I18n ---[\s\S]*?\/\/ --- End Menu I18n ---/g, '').trimEnd() + '\n';
          } else {
            const helperIdx = menuContent.indexOf('\nconst _menuI18n = {');
            if (helperIdx !== -1) menuContent = menuContent.slice(0, helperIdx).trimEnd() + '\n';
          }
          menuContent = menuContent.replace(/applyMenuTranslations\(menu\);\s*/g, '');
          menuContent = menuContent.replace(
            /item\.label === submenuLabel \|\| \(submenuLabel === "File" && item\.label === "文件"\) \|\| \(submenuLabel === "Help" && item\.label === "帮助"\)/g,
            'item.label === submenuLabel'
          );
          console.log('      ✓ 已剔除 menu.js 菜单汉化注入');
        }
        for (const [s, r] of Object.entries(NATIVE_PATCH_TABLES['menu.js'] || {})) {
          if (r && menuContent.includes(r)) menuContent = menuContent.split(r).join(s);
        }
        updates['dist/menu.js'] = menuContent;
      }

      let ipcContent = readAsarText('dist/ipcHandlers.js');
      if (ipcContent !== null) {
        if (ipcContent.includes('// --- Antigravity I18n IPC ---')) {
          ipcContent = ipcContent.replace(/\/\/ --- Antigravity I18n IPC ---[\s\S]*?\/\/ --- End I18n IPC ---/g, '').trimEnd() + '\n';
        }
        if (ipcContent.includes('// --- Antigravity I18n Host Bridge ---')) {
          ipcContent = ipcContent.replace(/\/\/ --- Antigravity I18n Host Bridge ---[\s\S]*?\/\/ --- End I18n Host Bridge ---/g, '').trimEnd() + '\n';
          console.log('      ✓ 已剔除 ipcHandlers.js 主进程影子菜单与子帧桥接');
        }
        for (const [s, r] of Object.entries(NATIVE_PATCH_TABLES['ipcHandlers.js'] || {})) {
          if (r && ipcContent.includes(r)) ipcContent = ipcContent.split(r).join(s);
        }
        updates['dist/ipcHandlers.js'] = ipcContent;
      }

      for (const rel of ['ideInstall/wizardHtml.js', 'updater.js', 'tray.js', 'main.js']) {
        let txt = readAsarText(`dist/${rel}`);
        if (txt === null) continue;
        let mod = false;
        if (rel === 'updater.js' && txt.includes('// --- Antigravity Updater Bridge ---')) {
          txt = txt.replace(/\/\/ --- Antigravity Updater Bridge ---[\s\S]*?\/\/ --- End Updater Bridge ---\r?\n?/g, '');
          mod = true;
          console.log('      ✓ 已剔除 updater.js 一次性更新自愈桥');
        }
        for (const [s, r] of Object.entries(NATIVE_PATCH_TABLES[rel] || {})) {
          if (r && txt.includes(r)) {
            txt = txt.split(r).join(s);
            mod = true;
          }
        }
        if (mod) updates[`dist/${rel}`] = txt;
      }

      asar.patchAsarFiles(paths.asarFile, updates, tmpAsar);
      const tmpStat = fs.statSync(tmpAsar);
      if (tmpStat.size < 1_000_000) {
        throw new Error(`逆向还原产物异常偏小 (${tmpStat.size} bytes)，已中止替换。`);
      }
      const integrity = asar.verifyAsarIntegrity(tmpAsar, Object.keys(updates));
      if (!integrity.ok) {
        throw new Error(`逆向还原产物完整性校验失败 (${integrity.failed}: ${integrity.reason})，已中止替换。`);
      }
      replaceFileAtomic(tmpAsar, paths.asarFile, { allowLockedCopyFallback: process.platform === 'win32' });
      console.log('      ✓ 逆向还原原子打包完成！');
      restored = true;
    } finally {
      if (fs.existsSync(tmpAsar)) {
        try { fs.rmSync(tmpAsar, { force: true }); } catch {}
      }
    }
  }

  const prevState = readJsonSafe(paths.stateFile, {}, { backupCorrupt: true, expectType: 'object' });
  delete prevState.stampedVersion;
  delete prevState.stampedAt;
  writeJsonAtomic(paths.stateFile, prevState);
  console.log('[2/2] ✓ 已清除自动汉化标记状态');

  console.log('\n========================================================');
  if (restored) {
    console.log('✨ 还原成功！Antigravity 已完全恢复为官方纯净英文版。');
    console.log('👉 请重启软件即可完全恢复英文界面。');
  } else {
    console.log('❌ 还原失败，请检查文件写入权限。');
  }
  console.log('========================================================\n');
  return restored;
  });
}

if (isMainModule(import.meta.url)) {
  restoreEnglish().catch((err) => {
    console.error('❌ 还原失败:', err);
    process.exit(1);
  });
}
