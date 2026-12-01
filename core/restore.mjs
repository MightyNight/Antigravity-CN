import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import * as asar from '@electron/asar';
import { resolvePaths } from './paths.mjs';
import { INJECTION_START, INJECTION_END, resolveUnpackGlob } from './inject.mjs';

function isAsarPristine(asarPath) {
  try {
    asar.uncacheAll();
    const buf = asar.extractFile(asarPath, 'dist/preload.js');
    return !buf.toString('utf8').includes(INJECTION_START);
  } catch {
    return false;
  }
}

export async function restoreEnglish(dataDirArg) {
  const paths = resolvePaths(dataDirArg);

  console.log('========================================================');
  console.log('       Antigravity 官方纯净英文版一键还原程序');
  console.log('========================================================\n');

  let restored = false;

  if (fs.existsSync(paths.backupFile)) {
    try {
      const stat = fs.statSync(paths.backupFile);
      if (stat.size > 1_000_000 && isAsarPristine(paths.backupFile)) {
        console.log(`[1/2] 找到当前版本官方纯净备份: ${paths.backupFile}`);
        console.log(`      备份大小: ${(stat.size / (1024 * 1024)).toFixed(2)} MB`);
        asar.uncacheAll();
        fs.copyFileSync(paths.backupFile, paths.asarFile);
        asar.uncacheAll();
        console.log('      ✓ 已成功覆盖恢复为官方原版 app.asar！');
        restored = true;
      } else {
        console.warn('[1/2] 发现备份文件但未通过纯净度校验，改用逆向剔除还原...');
      }
    } catch (err) {
      console.warn(`读取备份 ${paths.backupFile} 失败:`, err.message);
    }
  }

  if (!restored) {
    console.log('[1/2] 未发现可用官方备份，正在逆向解包并剔除汉化注入代码...');
    const unpackDir = path.join(os.tmpdir(), `antigravity-i18n-restore-${process.pid}-${Date.now()}`);
    try {
      asar.uncacheAll();
      asar.extractAll(paths.asarFile, unpackDir);

      const preloadPath = path.join(unpackDir, 'dist', 'preload.js');
      if (fs.existsSync(preloadPath)) {
        let content = fs.readFileSync(preloadPath, 'utf8');
        if (content.includes(INJECTION_START)) {
          const reg = new RegExp(INJECTION_START + '[\\s\\S]*?' + INJECTION_END, 'g');
          content = content.replace(reg, '').trimEnd() + '\n';
          fs.writeFileSync(preloadPath, content, 'utf8');
          console.log('      ✓ 已剔除 preload.js 运行注入代码');
        }
      }

      const menuPath = path.join(unpackDir, 'dist', 'menu.js');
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
          fs.writeFileSync(menuPath, menuContent, 'utf8');
          console.log('      ✓ 已剔除 menu.js 菜单汉化注入');
        }
      }

      const unpackGlob = resolveUnpackGlob(paths.unpackedDir);
      await asar.createPackageWithOptions(
        unpackDir,
        paths.asarFile,
        unpackGlob ? { unpack: unpackGlob } : {}
      );
      asar.uncacheAll();
      console.log('      ✓ 逆向还原打包完成！');
      restored = true;
    } finally {
      asar.uncacheAll();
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
