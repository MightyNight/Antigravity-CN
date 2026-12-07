import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import * as asar from '@electron/asar';
import { resolvePaths } from './paths.mjs';
import {
  INJECTION_START,
  INJECTION_END,
  resolveUnpackGlob,
  computeFileSha256,
  readAsarPackageVersion,
  NATIVE_PATCH_TABLES,
} from './inject.mjs';

function isAsarPristine(asarPath) {
  try {
    asar.uncacheAll();
    const buf = asar.extractFile(asarPath, 'dist/preload.js');
    return !buf.toString('utf8').includes(INJECTION_START);
  } catch {
    return false;
  }
}

export function canRestoreFromBackup(paths) {
  if (!fs.existsSync(paths.backupFile)) return { ok: false, reason: 'no_backup' };
  const stat = fs.statSync(paths.backupFile);
  if (stat.size <= 1_000_000) return { ok: false, reason: 'backup_too_small' };
  if (!isAsarPristine(paths.backupFile)) return { ok: false, reason: 'backup_not_pristine' };

  const currentVer = readAsarPackageVersion(paths.asarFile);
  const backupVer = readAsarPackageVersion(paths.backupFile);
  if (currentVer && backupVer && currentVer !== backupVer) {
    return {
      ok: false,
      reason: `version_mismatch (current=${currentVer}, backup=${backupVer})`,
    };
  }

  if (fs.existsSync(paths.backupMetaFile)) {
    try {
      const meta = JSON.parse(fs.readFileSync(paths.backupMetaFile, 'utf8'));
      if (meta?.originalSha256) {
        const actualHash = computeFileSha256(paths.backupFile);
        if (actualHash !== meta.originalSha256) {
          return { ok: false, reason: 'sha256_mismatch' };
        }
      }
      if (meta?.appVersion && currentVer && meta.appVersion !== currentVer) {
        return {
          ok: false,
          reason: `meta_version_mismatch (current=${currentVer}, meta=${meta.appVersion})`,
        };
      }
    } catch {}
  }

  return { ok: true, size: stat.size, version: backupVer || currentVer };
}

function revertNativeFile(filePath, replacements) {
  if (!fs.existsSync(filePath) || !replacements) return false;
  let content = fs.readFileSync(filePath, 'utf8');
  let modified = false;
  for (const [search, replace] of Object.entries(replacements)) {
    if (replace && content.includes(replace)) {
      content = content.split(replace).join(search);
      modified = true;
    }
  }
  if (modified) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`      ✓ 已逆向还原原生文件: ${path.basename(filePath)}`);
  }
  return modified;
}

export async function restoreEnglish(dataDirArg) {
  const paths = resolvePaths(dataDirArg);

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
    try {
      const check = canRestoreFromBackup(paths);
      if (check.ok) {
        console.log(`[1/2] 找到版本校验通过的官方纯净备份: ${paths.backupFile}`);
        console.log(`      备份大小: ${(check.size / (1024 * 1024)).toFixed(2)} MB`);
        const tmpRestore = `${paths.asarFile}.restore.tmp.${process.pid}`;
        asar.uncacheAll();
        fs.copyFileSync(paths.backupFile, tmpRestore);
        try {
          fs.renameSync(tmpRestore, paths.asarFile);
        } catch (renameErr) {
          if (renameErr && (renameErr.code === 'EBUSY' || renameErr.code === 'EPERM')) {
            fs.copyFileSync(tmpRestore, paths.asarFile);
            try { fs.rmSync(tmpRestore, { force: true }); } catch {}
          } else {
            try { fs.rmSync(tmpRestore, { force: true }); } catch {}
            throw renameErr;
          }
        }
        asar.uncacheAll();
        console.log('      ✓ 已原子覆盖恢复为官方原版 app.asar！');
        restored = true;
      } else {
        console.warn(`[1/2] 跳过备份还原 (${check.reason})，改用逆向全量剔除还原...`);
      }
    } catch (err) {
      console.warn(`读取或恢复备份 ${paths.backupFile} 失败:`, err.message);
    }
  }

  if (!restored) {
    console.log('[1/2] 正在逆向解包并全面剔除汉化注入代码...');
    const unpackDir = path.join(os.tmpdir(), `antigravity-i18n-restore-${process.pid}-${Date.now()}`);
    const tmpAsar = `${paths.asarFile}.restore.tmp.${process.pid}`;
    try {
      asar.uncacheAll();
      asar.extractAll(paths.asarFile, unpackDir);

      const distDir = path.join(unpackDir, 'dist');
      const preloadPath = path.join(distDir, 'preload.js');
      if (fs.existsSync(preloadPath)) {
        let content = fs.readFileSync(preloadPath, 'utf8');
        if (content.includes(INJECTION_START)) {
          const reg = new RegExp(INJECTION_START + '[\\s\\S]*?' + INJECTION_END, 'g');
          content = content.replace(reg, '').trimEnd() + '\n';
          fs.writeFileSync(preloadPath, content, 'utf8');
          console.log('      ✓ 已剔除 preload.js 运行注入代码');
        }
      }

      const menuPath = path.join(distDir, 'menu.js');
      if (fs.existsSync(menuPath)) {
        let menuContent = fs.readFileSync(menuPath, 'utf8');
        if (menuContent.includes('_menuI18n')) {
          if (menuContent.includes('// --- Antigravity Menu I18n ---')) {
            menuContent = menuContent.replace(/\/\/ --- Antigravity Menu I18n ---[\s\S]*?\/\/ --- End Menu I18n ---/g, '').trimEnd() + '\n';
          } else {
            const helperIdx = menuContent.indexOf('\nconst _menuI18n = {');
            if (helperIdx !== -1) {
              menuContent = menuContent.slice(0, helperIdx).trimEnd() + '\n';
            }
          }
          menuContent = menuContent.replace(/applyMenuTranslations\(menu\);\s*/g, '');
          menuContent = menuContent.replace(
            /item\.label === submenuLabel \|\| \(submenuLabel === "File" && item\.label === "文件"\) \|\| \(submenuLabel === "Help" && item\.label === "帮助"\)/g,
            'item.label === submenuLabel'
          );
          fs.writeFileSync(menuPath, menuContent, 'utf8');
          console.log('      ✓ 已剔除 menu.js 菜单汉化注入');
        }
      }

      const ipcPath = path.join(distDir, 'ipcHandlers.js');
      if (fs.existsSync(ipcPath)) {
        let ipcContent = fs.readFileSync(ipcPath, 'utf8');
        if (ipcContent.includes('// --- Antigravity I18n IPC ---')) {
          ipcContent = ipcContent.replace(/\/\/ --- Antigravity I18n IPC ---[\s\S]*?\/\/ --- End I18n IPC ---/g, '').trimEnd() + '\n';
          fs.writeFileSync(ipcPath, ipcContent, 'utf8');
          console.log('      ✓ 已剔除 ipcHandlers.js 跨进程桥接注入');
        }
      }

      for (const [relFile, table] of Object.entries(NATIVE_PATCH_TABLES)) {
        revertNativeFile(path.join(distDir, relFile), table);
      }

      const unpackGlob = resolveUnpackGlob(paths.unpackedDir);
      await asar.createPackageWithOptions(
        unpackDir,
        tmpAsar,
        unpackGlob ? { unpack: unpackGlob } : {}
      );
      asar.uncacheAll();
      try {
        fs.renameSync(tmpAsar, paths.asarFile);
      } catch (renameErr) {
        if (renameErr && (renameErr.code === 'EBUSY' || renameErr.code === 'EPERM')) {
          fs.copyFileSync(tmpAsar, paths.asarFile);
        } else {
          throw renameErr;
        }
      }
      console.log('      ✓ 逆向还原原子打包完成！');
      restored = true;
    } finally {
      asar.uncacheAll();
      if (fs.existsSync(tmpAsar)) {
        try { fs.rmSync(tmpAsar, { force: true }); } catch {}
      }
      if (fs.existsSync(unpackDir)) {
        fs.rmSync(unpackDir, { recursive: true, force: true });
      }
    }
  }

  let prevState = {};
  try {
    if (fs.existsSync(paths.stateFile)) {
      prevState = JSON.parse(fs.readFileSync(paths.stateFile, 'utf8'));
    }
  } catch {}
  delete prevState.stampedVersion;
  delete prevState.stampedAt;
  fs.writeFileSync(paths.stateFile, JSON.stringify(prevState, null, 2), 'utf8');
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
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  restoreEnglish().catch((err) => {
    console.error('❌ 还原失败:', err);
    process.exit(1);
  });
}
