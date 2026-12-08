import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { pathToFileURL } from 'url';
import * as asar from './asar-lite.mjs';
import { resolvePaths, readAppVersion, INJECTION_START, INJECTION_END } from './paths.mjs';
import { isNonTranslatableProperNoun } from './proper-nouns.mjs';
import { loadCoreDictionary } from './dict-loader.mjs';

export { INJECTION_START, INJECTION_END };

export function resolveUnpackGlob(unpackedDir) {
  if (!fs.existsSync(unpackedDir)) return undefined;
  const patterns = [];
  const entries = fs.readdirSync(unpackedDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name === 'node_modules') {
      const nmPath = path.join(unpackedDir, 'node_modules');
      const pkgs = fs.readdirSync(nmPath, { withFileTypes: true });
      for (const pkg of pkgs) {
        if (!pkg.isDirectory()) continue;
        if (pkg.name.startsWith('@')) {
          const scoped = fs.readdirSync(path.join(nmPath, pkg.name), { withFileTypes: true });
          for (const sp of scoped) {
            if (sp.isDirectory()) {
              patterns.push(`**/node_modules/${pkg.name}/${sp.name}/**`);
            }
          }
        } else {
          patterns.push(`**/node_modules/${pkg.name}/**`);
        }
      }
    } else {
      patterns.push(`**/${entry.name}/**`);
    }
  }
  if (patterns.length === 0) return '**/node_modules/chrome-devtools-mcp/**';
  if (patterns.length === 1) return patterns[0];
  return `{${patterns.join(',')}}`;
}

export function buildInjectionCode(coreDir = resolvePaths().coreDir, dataDir = resolvePaths().dataDir) {
  const enginePath = path.join(coreDir, 'runtime-engine.js');
  const dictPath = path.join(coreDir, 'dictionary.json');
  const skillsPath = path.join(coreDir, 'skill-prefixes.json');
  const userDictPath = path.join(dataDir, 'user-dictionary.json');
  const userSkillsPath = path.join(dataDir, 'user-skill-prefixes.json');
  const cfgPath = path.join(dataDir, 'config.json');

  let showQuotaWidget = false;
  let showTokenWidget = true;
  let enableTranslation = true;
  let collectMissedUi = true;
  try {
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      showQuotaWidget = Boolean(cfg.showQuotaWidget);
      if (typeof cfg.showTokenWidget === 'boolean') showTokenWidget = cfg.showTokenWidget;
      if (typeof cfg.enableTranslation === 'boolean') enableTranslation = cfg.enableTranslation;
      if (typeof cfg.collectMissedUi === 'boolean') collectMissedUi = cfg.collectMissedUi;
    }
  } catch {}

  const coreDict = loadCoreDictionary(coreDir);
  let userDict = {};
  try {
    if (fs.existsSync(userDictPath)) {
      const parsed = JSON.parse(fs.readFileSync(userDictPath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (!isNonTranslatableProperNoun(k)) userDict[k] = v;
        }
      }
    }
  } catch {}
  const mergedDict = { ...userDict, ...coreDict };

  const coreSkills = JSON.parse(fs.readFileSync(skillsPath, 'utf8'));
  let userSkills = [];
  try {
    if (fs.existsSync(userSkillsPath)) {
      const parsed = JSON.parse(fs.readFileSync(userSkillsPath, 'utf8'));
      if (Array.isArray(parsed)) userSkills = parsed;
    }
  } catch {}
  const seenPrefixes = new Set(coreSkills.map((s) => s.prefix));
  const mergedSkills = [...coreSkills];
  for (const s of userSkills) {
    if (s && s.prefix && s.chinese && !seenPrefixes.has(s.prefix)) {
      seenPrefixes.add(s.prefix);
      mergedSkills.push(s);
    }
  }

  let code = fs.readFileSync(enginePath, 'utf8');
  const dictJson = JSON.stringify(mergedDict);
  const skillsJson = JSON.stringify(mergedSkills);

  code = code.replace('/*__DICT_JSON__*/{}', () => dictJson);
  code = code.replace('/*__SKILL_PREFIXES_JSON__*/[]', () => skillsJson);
  code = code.replace('/*__SHOW_QUOTA_WIDGET__*/false', () => String(showQuotaWidget));
  code = code.replace('/*__SHOW_TOKEN_WIDGET__*/true', () => String(showTokenWidget));
  code = code.replace('/*__ENABLE_TRANSLATION__*/true', () => String(enableTranslation));
  code = code.replace('/*__COLLECT_MISSED_UI__*/true', () => String(collectMissedUi));
  return code;
}

export function computeFileSha256(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

export function readAsarPackageVersion(asarPath) {
  try {
    if (!fs.existsSync(asarPath)) return '';
    asar.uncacheAll();
    const pkg = JSON.parse(asar.extractFile(asarPath, 'package.json').toString('utf8'));
    return pkg?.version ? String(pkg.version).trim() : '';
  } catch {
    return '';
  }
}

function checkPendingUpdate(appDir) {
  const candidates = [
    path.join(path.dirname(appDir), 'pending'),
    path.join(appDir, '..', 'antigravity-updater', 'pending'),
    path.join(appDir, 'pending'),
  ];
  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir)) {
        const entries = fs.readdirSync(dir);
        if (entries.length > 0) {
          throw new Error(`检测到官方客户端存在待安装更新 (${dir})，为防止包损坏已中止写入。请先完成官方更新或重启后再执行汉化。`);
        }
      }
    } catch (err) {
      if (err.message.includes('待安装更新')) throw err;
    }
  }
}

function checkMacOsAsarFuse(appDir) {
  if (process.platform !== 'darwin') return;
  const fwPath = path.join(appDir, 'Frameworks', 'Electron Framework.framework', 'Versions', 'A', 'Electron Framework');
  if (!fs.existsSync(fwPath)) return;
  try {
    const buf = fs.readFileSync(fwPath);
    const sentinel = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX');
    const idx = buf.indexOf(sentinel);
    if (idx !== -1) {
      // Electron Fuse v1: sentinel + 1(version) + 1(count) + flags; index 6 = EnableEmbeddedAsarIntegrityValidation
      const offset = idx + sentinel.length + 2 + 6;
      if (offset < buf.length && buf[offset] === 0x31) {
        console.warn('⚠️  [macOS Fuse 提醒] 检测到 Electron Framework 启用了 ASAR 完整性校验 (EnableEmbeddedAsarIntegrityValidation)。');
        console.warn('    请勿直接对官方主程序执行 codesign --force --deep --sign -，以免破坏 Google 公证签名导致自动更新失败。');
      }
    }
  } catch {}
}

export const NATIVE_PATCH_TABLES = {
  'menu.js': {
    "label: 'New Window'": "label: '新建窗口'",
    "label: 'Docs'": "label: '帮助文档'",
    "label: 'Connect to WSL'": "label: '连接到 WSL'",
    "label: 'Reopen Locally'": "label: '在本地重新打开'",
    "label: item.label || 'Zoom In'": "label: item.label || '放大'",
    "label: item.label || 'Zoom Out'": "label: item.label || '缩小'",
    "label: item.label || 'Actual Size'": "label: item.label || '实际大小'",
    "label: 'Zoom In'": "label: '放大'",
    "label: 'Zoom Out'": "label: '缩小'",
    "label: 'Actual Size'": "label: '实际大小'",
  },
  'ideInstall/wizardHtml.js': {
    '<title>Welcome to Antigravity</title>': '<title>欢迎使用 Antigravity</title>',
    'Setting up…': '正在初始化配置…',
    'Welcome to the new Antigravity!': '欢迎使用全新 Antigravity！',
    "Antigravity has been redesigned to put agents first with new capabilities. If you'd still like a code editor, you can download it as a separate app named <b>Antigravity IDE</b>.":
      'Antigravity 经过全新设计，以智能体为核心并带来了强大的新能力。如果您仍需要代码编辑器，可以作为名为 <b>Antigravity IDE</b> 的独立应用进行下载。',
    'Download the Antigravity IDE': '下载 Antigravity IDE',
    'Explore the new Antigravity': '探索全新 Antigravity',
  },
  'ipcHandlers.js': {
    "'Cannot open folder'": "'无法打开文件夹'",
    "'Folder is on the Windows filesystem'": "'文件夹位于 Windows 文件系统上'",
    "'Open workspace'": "'打开工作区'",
    "'Open workspaces'": "'打开工作区'",
    "'Select Download Folder'": "'选择下载文件夹'",
  },
  'updater.js': {
    "title: 'Check for Updates'": "title: '检查更新'",
    "message: 'No updates available'": "message: '当前已是最新版本，暂无可用更新'",
    "buttons: ['OK']": "buttons: ['确定']",
  },
  'tray.js': {
    "'No agents running'": "'没有运行中的智能体'",
    "' agent'": "' 个智能体'",
    "' agents'": "' 个智能体'",
    "' running'": "' 正在运行'",
  },
  'main.js': {
    'label: `Open ${electron_1.app.getName()}`': 'label: `打开 ${electron_1.app.getName()}`',
    "label: 'Quit'": "label: '退出'",
    "title: 'Confirm Quit'": "title: '确认退出'",
    "message: 'Are you sure you want to quit?'": "message: '确定要退出吗？'",
    "title: 'WSL distro not found'": "title: '未找到 WSL 发行版'",
    "label: 'No agents running'": "label: '没有运行中的智能体'",
  },
};

function replaceInFile(filePath, replacements) {
  if (!fs.existsSync(filePath)) return false;
  let content = fs.readFileSync(filePath, 'utf8');
  let modified = false;
  for (const [search, replace] of Object.entries(replacements)) {
    if (content.includes(search)) {
      content = content.split(search).join(replace);
      modified = true;
    }
  }
  if (modified) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`      ✓ 已汉化原生文件: ${path.basename(filePath)}`);
  }
  return modified;
}

const MENU_HELPER = `// --- Antigravity Menu I18n ---
const _menuI18n = {
    'File': '文件', 'Edit': '编辑', 'View': '视图', 'Window': '窗口', 'Help': '帮助',
    'Undo': '撤销', 'Redo': '重做', 'Cut': '剪切', 'Copy': '复制', 'Paste': '粘贴',
    'Paste and Match Style': '粘贴并匹配样式', 'Delete': '删除', 'Select All': '全选',
    'Reload': '重新加载', 'Force Reload': '强制重新加载', 'Toggle Developer Tools': '切换开发者工具',
    'Actual Size': '实际大小', 'Reset Zoom': '重置缩放', 'Zoom In': '放大', 'Zoom Out': '缩小', 'Toggle Full Screen': '切换全屏',
    'Minimize': '最小化', 'Maximize': '最大化', 'Unmaximize': '还原大小', 'Zoom': '缩放',
    'Bring All to Front': '前置全部窗口', 'Close Window': '关闭窗口', 'Close': '关闭',
    'Quit': '退出', 'Exit': '退出', 'About': '关于', 'Learn More': '了解更多',
    'Services': '服务', 'Hide': '隐藏', 'Hide Others': '隐藏其他', 'Show All': '全部显示'
};
function applyMenuTranslations(m) {
    if (!m || !m.items) return;
    m.__agyCnTranslated = true;
    m.items.forEach(function(item) {
        if (item.label) {
            var cleanLabel = String(item.label).replace(/&/g, '');
            if (_menuI18n[item.label]) item.label = _menuI18n[item.label];
            else if (_menuI18n[cleanLabel]) item.label = _menuI18n[cleanLabel];
        }
        if (item.submenu) applyMenuTranslations(item.submenu);
    });
}
// --- End Menu I18n ---`;

const HOST_BRIDGE_START = '// --- Antigravity I18n Host Bridge ---';
const HOST_BRIDGE_END = '// --- End I18n Host Bridge ---';
const UPDATER_BRIDGE_START = '// --- Antigravity Updater Bridge ---';
const UPDATER_BRIDGE_END = '// --- End Updater Bridge ---';

function buildHostBridge(pluginRootPath) {
  return `${HOST_BRIDGE_START}
(function() {
    if (globalThis.__agyCnHostBridgeRegistered) return;
    globalThis.__agyCnHostBridgeRegistered = true;
    try {
        var electronMod = require('electron');
        var fsMod = require('fs');
        var pathMod = require('path');
        var osMod = require('os');
        var ipcMain = electronMod && electronMod.ipcMain;
        var appMod = electronMod && electronMod.app;
        var MenuMod = electronMod && electronMod.Menu;
        var MenuItemMod = electronMod && electronMod.MenuItem;
        var TrayMod = electronMod && electronMod.Tray;
        var dialogMod = electronMod && electronMod.dialog;

        function getDataDir() {
            var home = (process && process.env && (process.env.USERPROFILE || process.env.HOME)) || osMod.homedir();
            return pathMod.join(home, '.gemini', 'config', 'plugins', 'Antigravity-CN', '.data');
        }
        function readCfgSafe() {
            try {
                var cfgPath = pathMod.join(getDataDir(), 'config.json');
                if (fsMod.existsSync(cfgPath)) return JSON.parse(fsMod.readFileSync(cfgPath, 'utf8')) || {};
            } catch (e) {}
            return {};
        }
        function isCnEnabled() {
            var c = readCfgSafe();
            return c.enableTranslation !== false;
        }

        if (ipcMain && !globalThis.__agyCnIpcRegistered) {
            globalThis.__agyCnIpcRegistered = true;
            ipcMain.on('agy-cn:get-config-sync', function(ev) {
                ev.returnValue = readCfgSafe();
            });
            ipcMain.on('agy-cn:record-missed', function(_ev, items) {
                try {
                    if (!Array.isArray(items) || items.length === 0) return;
                    var dataDir = getDataDir();
                    fsMod.mkdirSync(dataDir, { recursive: true });
                    var missedPath = pathMod.join(dataDir, 'runtime-missed.json');
                    var existing = [];
                    if (fsMod.existsSync(missedPath)) {
                        try {
                            var parsed = JSON.parse(fsMod.readFileSync(missedPath, 'utf8'));
                            if (Array.isArray(parsed)) existing = parsed;
                        } catch (e) {}
                    }
                    var merged = new Set(existing);
                    for (var i = 0; i < items.length; i++) {
                        if (merged.size >= 150) break;
                        var s = typeof items[i] === 'string' ? items[i].trim() : '';
                        if (s && s.length >= 2 && s.length <= 120) merged.add(s);
                    }
                    fsMod.writeFileSync(missedPath, JSON.stringify(Array.from(merged), null, 2), 'utf8');
                } catch (e) {}
            });
        }

        // 受控白名单影子菜单译表（仅翻译原生固定菜单项，绝不篡改用户工作区/文件名或原菜单英文 label）
        var _shadowMenuDict = {
            'File': '文件', 'Edit': '编辑', 'View': '视图', 'Window': '窗口', 'Help': '帮助',
            'Undo': '撤销', 'Redo': '重做', 'Cut': '剪切', 'Copy': '复制', 'Paste': '粘贴',
            'Paste and Match Style': '粘贴并匹配样式', 'Delete': '删除', 'Select All': '全选',
            'Reload': '重新加载', 'Force Reload': '强制重新加载', 'Toggle Developer Tools': '切换开发者工具',
            'Inspect Element': '检查元素', 'Inspect': '检查',
            'Actual Size': '实际大小', 'Reset Zoom': '重置缩放', 'Zoom In': '放大', 'Zoom Out': '缩小',
            'Toggle Full Screen': '切换全屏', 'Minimize': '最小化', 'Maximize': '最大化', 'Unmaximize': '还原大小',
            'Zoom': '缩放', 'Bring All to Front': '前置全部窗口', 'Close Window': '关闭窗口', 'Close': '关闭',
            'Quit': '退出', 'Exit': '退出', 'About': '关于', 'Learn More': '了解更多', 'Services': '服务',
            'Hide': '隐藏', 'Hide Others': '隐藏其他', 'Show All': '全部显示',
            'New Window': '新建窗口', 'Open in New Window': '在新窗口打开', 'Copy Path': '复制路径',
            'Copy Relative Path': '复制相对路径', 'Reveal in File Explorer': '在文件资源管理器中显示',
            'Reveal in Finder': '在访达中显示', 'Open in Terminal': '在终端中打开',
            'Rename': '重命名', 'Pin': '固定', 'Unpin': '取消固定', 'Archive': '归档', 'Unarchive': '取消归档',
            'Duplicate': '创建副本', 'Refresh': '刷新', 'Settings': '设置', 'Check for Updates...': '检查更新...'
        };
        function trMenuLabel(lbl) {
            if (!lbl || typeof lbl !== 'string') return lbl;
            if (_shadowMenuDict[lbl]) return _shadowMenuDict[lbl];
            var clean = lbl.replace(/&/g, '');
            if (_shadowMenuDict[clean]) return _shadowMenuDict[clean];
            return lbl;
        }
        function cloneShadowMenu(menu) {
            if (!menu || !Array.isArray(menu.items) || !MenuMod || !MenuItemMod) return menu;
            if (menu.__agyCnShadow || menu.__agyCnTranslated) return menu;
            var shadow = new MenuMod();
            shadow.__agyCnShadow = true;
            for (var i = 0; i < menu.items.length; i++) {
                var orig = menu.items[i];
                var opts = {};
                if (orig.type !== undefined) opts.type = orig.type;
                if (orig.role && !orig.submenu) opts.role = orig.role;
                if (orig.enabled !== undefined) opts.enabled = orig.enabled;
                if (orig.visible !== undefined) opts.visible = orig.visible;
                if (orig.checked !== undefined) opts.checked = orig.checked;
                if (orig.accelerator !== undefined) opts.accelerator = orig.accelerator;
                if (orig.sublabel !== undefined) opts.sublabel = orig.sublabel;
                if (orig.toolTip !== undefined) opts.toolTip = orig.toolTip;
                if (orig.id !== undefined) opts.id = orig.id;
                if (orig.label) opts.label = trMenuLabel(orig.label);
                if (orig.submenu) opts.submenu = cloneShadowMenu(orig.submenu);
                if (typeof orig.click === 'function' && !orig.role) {
                    opts.click = (function(origItem) {
                        return function(mi, bw, ev) { return origItem.click(origItem, bw, ev); };
                    })(orig);
                }
                shadow.append(new MenuItemMod(opts));
            }
            return shadow;
        }
        if (MenuMod && MenuItemMod && !MenuMod.__agyCnShadowWrapped) {
            MenuMod.__agyCnShadowWrapped = true;
            var origSetAppMenu = MenuMod.setApplicationMenu.bind(MenuMod);
            MenuMod.setApplicationMenu = function(m) {
                if (m && isCnEnabled()) {
                    try { return origSetAppMenu(cloneShadowMenu(m)); } catch (e) {}
                }
                return origSetAppMenu(m);
            };
            var origPopup = MenuMod.prototype.popup;
            MenuMod.prototype.popup = function(opts) {
                if (isCnEnabled() && !this.__agyCnShadow) {
                    try { return origPopup.call(cloneShadowMenu(this), opts); } catch (e) {}
                }
                return origPopup.call(this, opts);
            };
        }
        if (TrayMod && TrayMod.prototype && !TrayMod.prototype.__agyCnShadowWrapped) {
            TrayMod.prototype.__agyCnShadowWrapped = true;
            var origSetCtx = TrayMod.prototype.setContextMenu;
            TrayMod.prototype.setContextMenu = function(m) {
                if (m && isCnEnabled()) {
                    try { return origSetCtx.call(this, cloneShadowMenu(m)); } catch (e) {}
                }
                return origSetCtx.call(this, m);
            };
        }

        // Swarm plugin:// 子框架自动注入
        var cachedEngineCode = null;
        function getSubframeEngineCode() {
            if (cachedEngineCode !== null) return cachedEngineCode;
            try {
                var preloadFile = pathMod.join(__dirname, 'preload.js');
                if (fsMod.existsSync(preloadFile)) {
                    var txt = fsMod.readFileSync(preloadFile, 'utf8');
                    var sIdx = txt.indexOf(${JSON.stringify(INJECTION_START)});
                    var eIdx = txt.indexOf(${JSON.stringify(INJECTION_END)});
                    if (sIdx !== -1 && eIdx !== -1) {
                        cachedEngineCode = 'if(!window.__agyCnFramePatched){window.__agyCnFramePatched=true;' + txt.slice(sIdx, eIdx + ${INJECTION_END.length}) + '}';
                        return cachedEngineCode;
                    }
                }
            } catch (e) {}
            cachedEngineCode = '';
            return '';
        }
        if (appMod && typeof appMod.on === 'function' && !globalThis.__agyCnSwarmHooked) {
            globalThis.__agyCnSwarmHooked = true;
            appMod.on('web-contents-created', function(_ev, wc) {
                try {
                    if (!wc || typeof wc.on !== 'function') return;
                    wc.on('did-frame-finish-load', function() {
                        try {
                            if (!isCnEnabled()) return;
                            var mf = wc.mainFrame;
                            if (!mf || !Array.isArray(mf.framesInSubtree)) return;
                            var code = getSubframeEngineCode();
                            if (!code) return;
                            for (var i = 0; i < mf.framesInSubtree.length; i++) {
                                var f = mf.framesInSubtree[i];
                                if (!f || f === mf) continue;
                                var u = String(f.url || '');
                                if (u.indexOf('plugin://') === 0 && u.indexOf('antigravity-cn') === -1 && typeof f.executeJavaScript === 'function') {
                                    f.executeJavaScript(code).catch(function() {});
                                }
                            }
                        } catch (e) {}
                    });
                } catch (e) {}
            });
        }
        if (appMod && !globalThis.__agyCnRestartWatcher) {
            globalThis.__agyCnRestartWatcher = true;
            setInterval(function() {
                try {
                    var reqPath = pathMod.join(getDataDir(), 'restart-request.json');
                    if (!fsMod.existsSync(reqPath)) return;
                    var raw = '';
                    try { raw = fsMod.readFileSync(reqPath, 'utf8'); } catch (e) {}
                    try { fsMod.unlinkSync(reqPath); } catch (e) {}
                    var req = {};
                    try { req = JSON.parse(raw || '{}'); } catch (e) {}
                    if (req && req.requestedAt && (Date.now() - Number(req.requestedAt) > 30000)) return;
                    if (typeof appMod.relaunch === 'function') appMod.relaunch();
                    if (typeof appMod.quit === 'function') appMod.quit();
                    setTimeout(function() {
                        try { if (typeof appMod.exit === 'function') appMod.exit(0); } catch (e) {}
                    }, 3000);
                } catch (e) {}
            }, 800);
        }
    } catch (e) {}
})();
${HOST_BRIDGE_END}`;
}

function applyTextMap(content, replacements) {
  let out = content;
  let modified = false;
  for (const [search, replace] of Object.entries(replacements || {})) {
    if (out.includes(search)) {
      out = out.split(search).join(replace);
      modified = true;
    }
  }
  return { content: out, modified };
}

function patchNativeFilesMemory(extractFn, pluginRootPath) {
  const updates = {};

  const readAsarText = (rel) => {
    try {
      return extractFn(rel).toString('utf8');
    } catch {
      return null;
    }
  };

  let menuJs = readAsarText('dist/menu.js');
  if (menuJs !== null) {
    if (menuJs.includes('// --- Antigravity Menu I18n ---')) {
      menuJs = menuJs.replace(/\/\/ --- Antigravity Menu I18n ---[\s\S]*?\/\/ --- End Menu I18n ---/g, '').trimEnd();
    } else if (menuJs.includes('_menuI18n')) {
      const idx = menuJs.indexOf('\nconst _menuI18n = {');
      if (idx !== -1) menuJs = menuJs.slice(0, idx).trimEnd();
    }
    if (!menuJs.includes('applyMenuTranslations(menu);')) {
      menuJs = menuJs.replace(
        /item\.label === submenuLabel/g,
        'item.label === submenuLabel || (submenuLabel === "File" && item.label === "文件") || (submenuLabel === "Help" && item.label === "帮助")'
      );
      menuJs = menuJs.replace(
        /electron_1\.Menu\.setApplicationMenu\(menu\);/g,
        'applyMenuTranslations(menu); electron_1.Menu.setApplicationMenu(menu);'
      );
    }
    menuJs = applyTextMap(menuJs + '\n' + MENU_HELPER + '\n', NATIVE_PATCH_TABLES['menu.js']).content;
    updates['dist/menu.js'] = menuJs;
    console.log('      ✓ 已更新原生顶部菜单汉化逻辑: menu.js');
  }

  for (const rel of ['ideInstall/wizardHtml.js', 'tray.js', 'main.js']) {
    const raw = readAsarText(`dist/${rel}`);
    if (raw !== null) {
      const r = applyTextMap(raw, NATIVE_PATCH_TABLES[rel]);
      if (r.modified) {
        updates[`dist/${rel}`] = r.content;
        console.log(`      ✓ 已汉化原生文件: ${path.basename(rel)}`);
      }
    }
  }

  let ipcContent = readAsarText('dist/ipcHandlers.js');
  if (ipcContent !== null) {
    ipcContent = applyTextMap(ipcContent, NATIVE_PATCH_TABLES['ipcHandlers.js']).content;
    if (ipcContent.includes('// --- Antigravity I18n IPC ---')) {
      ipcContent = ipcContent.replace(/\/\/ --- Antigravity I18n IPC ---[\s\S]*?\/\/ --- End I18n IPC ---/g, '').trimEnd();
    }
    if (ipcContent.includes(HOST_BRIDGE_START)) {
      ipcContent = ipcContent.replace(new RegExp(HOST_BRIDGE_START + '[\\s\\S]*?' + HOST_BRIDGE_END, 'g'), '').trimEnd();
    }
    ipcContent = ipcContent + '\n' + buildHostBridge(pluginRootPath) + '\n';
    updates['dist/ipcHandlers.js'] = ipcContent;
    console.log('      ✓ 已注入主进程影子菜单代理 + Swarm 子帧 + 沙箱桥接: ipcHandlers.js');
  }

  let updaterContent = readAsarText('dist/updater.js');
  if (updaterContent !== null) {
    updaterContent = applyTextMap(updaterContent, NATIVE_PATCH_TABLES['updater.js']).content;
    if (updaterContent.includes(UPDATER_BRIDGE_START)) {
      updaterContent = updaterContent.replace(new RegExp(UPDATER_BRIDGE_START + '[\\s\\S]*?' + UPDATER_BRIDGE_END, 'g'), '');
    }
    const healHook = `${UPDATER_BRIDGE_START}
try {
    var _agyHome = (process && process.env && (process.env.USERPROFILE || process.env.HOME)) || require('os').homedir();
    var _agyRoot = require('path').join(_agyHome, '.gemini', 'config', 'plugins', 'Antigravity-CN');
    var _agyCfgFile = require('path').join(_agyRoot, '.data', 'config.json');
    var _agyCfg = require('fs').existsSync(_agyCfgFile) ? JSON.parse(require('fs').readFileSync(_agyCfgFile, 'utf8')) : {};
    if (_agyCfg && _agyCfg.autoCheckAndApply) {
        var _healScript = require('path').join(_agyRoot, 'hooks', 'post-update-heal.mjs');
        if (require('fs').existsSync(_healScript)) {
            var _hc = require('child_process').spawn(process.execPath, [_healScript], {
                detached: true, stdio: 'ignore', windowsHide: true, env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' })
            });
            _hc.unref();
        }
    }
} catch (_agyErr) {}
${UPDATER_BRIDGE_END}
electron_updater_1.autoUpdater.quitAndInstall(`;
    if (updaterContent.includes('electron_updater_1.autoUpdater.quitAndInstall(')) {
      updaterContent = updaterContent.replace('electron_updater_1.autoUpdater.quitAndInstall(', () => healHook);
      console.log('      ✓ 已注入一次性更新自愈桥: updater.js');
    }
    updates['dist/updater.js'] = updaterContent;
  }

  return updates;
}

export async function injectTranslation(dataDirArg) {
  const paths = resolvePaths(dataDirArg);
  if (!fs.existsSync(paths.asarFile)) {
    throw new Error(`未找到客户端文件: ${paths.asarFile}`);
  }

  checkPendingUpdate(paths.appDir);
  checkMacOsAsarFuse(paths.appDir);

  const checkDir = path.join(os.tmpdir(), `antigravity-i18n-check-${process.pid}-${Date.now()}`);
  const tmpAsar = `${paths.asarFile}.tmp.${process.pid}`;
  console.log('=== 开始 Antigravity 零依赖增量汉化优化与注入 ===\n');

  try {
    console.log('[1/5] 正在流式读取 app.asar 核心入口...');
    asar.uncacheAll();
    let preloadContent = asar.extractFile(paths.asarFile, 'dist/preload.js').toString('utf8');
    const isAlreadyPatched = preloadContent.includes(INJECTION_START);

    let baseAsar = paths.asarFile;
    if (!isAlreadyPatched) {
      console.log('[2/5] 检测到全新官方版本，正在备份原始 app.asar 为 app.asar.bak...');
      fs.copyFileSync(paths.asarFile, paths.backupFile);
      const appVer = readAsarPackageVersion(paths.backupFile) || readAppVersion(paths, asar);
      const origHash = computeFileSha256(paths.backupFile);
      const bakStat = fs.statSync(paths.backupFile);
      fs.writeFileSync(
        paths.backupMetaFile,
        JSON.stringify({ appVersion: appVer, originalSha256: origHash, size: bakStat.size, createdAt: new Date().toISOString() }, null, 2),
        'utf8'
      );
    } else {
      const curVer = readAsarPackageVersion(paths.asarFile);
      const bakVer = fs.existsSync(paths.backupFile) ? readAsarPackageVersion(paths.backupFile) : null;
      if (bakVer && curVer && bakVer === curVer) {
        baseAsar = paths.backupFile;
        preloadContent = asar.extractFile(baseAsar, 'dist/preload.js').toString('utf8');
        console.log('[2/5] 检测到当前版本已含汉化，基于纯净备份 app.asar.bak 增量重构...');
      } else {
        console.log('[2/5] 检测到当前版本已含汉化，正在以纯净状态更新为最新词库...');
      }
    }

    console.log('[3/5] 正在内存构建原生组件补丁与最新运行时引擎...');
    const updates = patchNativeFilesMemory((rel) => asar.extractFile(baseAsar, rel), paths.pluginRoot);

    if (preloadContent.includes(INJECTION_START)) {
      const stripRe = new RegExp(INJECTION_START + '[\\s\\S]*?' + INJECTION_END, 'g');
      preloadContent = preloadContent.replace(stripRe, '').trimEnd();
      console.log('      ✓ 已清除旧注入代码，准备注入增强引擎...');
    } else {
      console.log('      ✓ 准备进行全新注入...');
    }

    const injectionCode = buildInjectionCode(paths.coreDir, paths.dataDir);
    const updatedPreload = preloadContent + '\n' + injectionCode + '\n';
    updates['dist/preload.js'] = updatedPreload;
    console.log(`      ✓ 运行时翻译引擎构建完成: preload.js (${(updatedPreload.length / 1024).toFixed(1)} KB)`);

    console.log('[4/5] 正在校验 JavaScript 语法...');
    fs.mkdirSync(checkDir, { recursive: true });
    for (const rel of ['dist/preload.js', 'dist/menu.js', 'dist/ipcHandlers.js', 'dist/updater.js']) {
      if (updates[rel]) {
        const chkFile = path.join(checkDir, path.basename(rel));
        fs.writeFileSync(chkFile, updates[rel], 'utf8');
        execFileSync(process.execPath, ['-c', chkFile], { stdio: 'inherit' });
        console.log(`      ✓ ${path.basename(rel)} 语法检查通过！`);
      }
    }

    console.log('[5/5] 正在通过零依赖 Append-Only 引擎原子写入 app.asar...');
    asar.patchAsarFiles(baseAsar, updates, tmpAsar);
    const tmpStat = fs.statSync(tmpAsar);
    if (tmpStat.size < 1_000_000) {
      throw new Error(`生成的临时 app.asar 体积异常 (${tmpStat.size} bytes)，已中止替换！`);
    }
    const verify = asar.verifyAsarIntegrity(tmpAsar, Object.keys(updates));
    if (!verify.ok) {
      throw new Error(`ASAR 完整性校验失败 (${verify.failed}: ${verify.reason})，已中止替换！`);
    }
    try {
      fs.renameSync(tmpAsar, paths.asarFile);
    } catch (renameErr) {
      if (renameErr && (renameErr.code === 'EBUSY' || renameErr.code === 'EPERM')) {
        try {
          fs.copyFileSync(tmpAsar, paths.asarFile);
        } catch (copyErr) {
          if (copyErr && (copyErr.code === 'EBUSY' || copyErr.code === 'EPERM')) {
            throw new Error('app.asar 正在被系统占用，请先关闭 Antigravity 客户端后重试，原文件未受损坏。');
          }
          throw copyErr;
        }
      } else {
        throw renameErr;
      }
    }

    const appVersion = readAppVersion(paths, asar);
    let prevState = {};
    try {
      if (fs.existsSync(paths.stateFile)) {
        prevState = JSON.parse(fs.readFileSync(paths.stateFile, 'utf8'));
      }
    } catch {}
    fs.writeFileSync(
      paths.stateFile,
      JSON.stringify({ ...prevState, stampedVersion: appVersion, stampedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
    console.log('      ✓ 已同步更新自动检测标记');
    console.log('\n========================================');
    console.log('✨ 汉化全部完成！');
    console.log('========================================');
  } finally {
    asar.uncacheAll();
    if (fs.existsSync(tmpAsar)) {
      try { fs.rmSync(tmpAsar, { force: true }); } catch {}
    }
    if (fs.existsSync(checkDir)) {
      fs.rmSync(checkDir, { recursive: true, force: true });
    }
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'inject.mjs' && pathToFileURL(process.argv[1]).href === import.meta.url) {
  injectTranslation().catch((err) => {
    console.error('❌ 汉化失败:', err);
    process.exit(1);
  });
}
