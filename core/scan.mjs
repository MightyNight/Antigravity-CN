import fs from 'fs';
import os from 'os';
import path from 'path';
import vm from 'vm';
import { pathToFileURL } from 'url';
import * as asar from '@electron/asar';
import { resolvePaths } from './paths.mjs';
import { INJECTION_START, INJECTION_END, buildInjectionCode } from './inject.mjs';

function parseSkillDescription(markdownText) {
  const fmMatch = markdownText.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fmMatch) return null;
  const fmLines = fmMatch[1].split(/\r?\n/);

  for (let i = 0; i < fmLines.length; i++) {
    const line = fmLines[i];
    const m = line.match(/^description:\s*(.*)$/);
    if (!m) continue;
    const rest = m[1].trim();
    if (rest === '>' || rest === '>-' || rest === '|' || rest === '|-') {
      const parts = [];
      for (let j = i + 1; j < fmLines.length; j++) {
        const nextLine = fmLines[j];
        if (/^\s+/.test(nextLine)) {
          const t = nextLine.trim();
          if (t) parts.push(t);
        } else if (nextLine.trim() === '') {
          continue;
        } else {
          break;
        }
      }
      return parts.join(' ').trim() || null;
    }
    return rest.replace(/^["']|["']$/g, '').trim() || null;
  }
  return null;
}

function collectSkillFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSkillFiles(full, out);
    } else if (entry.name === 'SKILL.md') {
      out.push(full);
    }
  }
  return out;
}

function loadTranslateText(asarFile, coreDir) {
  let injectionCode = '';
  try {
    if (fs.existsSync(asarFile)) {
      asar.uncacheAll();
      const preloadContent = asar.extractFile(asarFile, 'dist/preload.js').toString('utf8');
      if (preloadContent.includes(INJECTION_START)) {
        const start = preloadContent.indexOf(INJECTION_START);
        const end = preloadContent.indexOf(INJECTION_END);
        injectionCode = end !== -1 ? preloadContent.slice(start, end) : preloadContent.slice(start);
      }
    }
  } catch {}

  if (!injectionCode) {
    injectionCode = buildInjectionCode(coreDir);
  }

  const sandbox = {
    document: { documentElement: {}, body: {} },
    MutationObserver: class { observe() {} disconnect() {} },
    console,
    WeakSet,
    WeakMap,
  };
  const wrappedCode = `
let translateTextRef;
${injectionCode.replace('(function() {', '(function() {\n  translateTextRef = translateText;')}
this.translateText = translateTextRef;
`;
  vm.createContext(sandbox);
  vm.runInContext(wrappedCode, sandbox);
  return sandbox.translateText || ((t) => t);
}

function isCleanUiCandidate(s) {
  if (!s) return false;
  const t = s.trim();
  if (t.length < 3 || t.length > 220) return false;
  if (!/^[A-Z]/.test(t)) return false;
  if (/[{}<>\\\[\]=*`]|::|->|=>|&&|\|\||__|px\b|rem\b|rgba?\(|hsl\(|var\(--/.test(t)) return false;
  if (/^(https?:|file:|data:|M\d|Error|TypeError|SyntaxError|RangeError|Warning:|DEBUG|INFO|WARN|ERROR|UTC|GMT|ISO|UTF|HTTP|JSON|XML|HTML|CSS|SVG|PNG|JPG|PDF|CSV|ZIP|EOF|NULL|TRUE|FALSE|NaN)/.test(t)) return false;
  if (/^[A-Z0-9_.-]+$/.test(t)) return false;
  if (/^[A-Z][a-z]+[A-Z]/.test(t) && !t.includes(' ')) return false;
  if (/\.(js|ts|tsx|jsx|css|html|json|md|svg|png|jpg|exe|dll|sh|bat|py)$/i.test(t)) return false;
  if (/^\w+\(\)/.test(t)) return false;
  if (/^(KaTeX|Monaco|Prism|Chromium|WebGL|Canvas|SVG|AudioContext|DOM|CSS|Aria|ARIA|Unicode|Base64|SHA|MD5|HMAC|RSA|AES|TLS|SSL|CORS|CSP|RFC|W3C|POSIX|ANSI|ASCII|MIME|URL|URI|UUID|GUID|TCP|UDP|DNS|IPC|RPC|GRPC|REST|SQL)/.test(t)) return false;
  if (t.includes('protobuf') || t.includes('Schema') || t.includes('schema')) return false;
  if (/\b(ABFS|CitC|Cog|Google3|Buganizer|PushDef|Mendel|ELMO|MDB|Arize|Meshy|Dynatrace|BeyondCorp|Cider|corp password|Git-on-Borg|Jetbox|Jetski|LaTeX|macro expander|workforcePools)\b/i.test(t)) return false;
  return true;
}

async function fetchLiveMainBundle() {
  const addr = process.env.ANTIGRAVITY_LS_ADDRESS || 'localhost:5387';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`http://${addr}/main.js`, { signal: controller.signal });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || text.length < 100000) return null;
    return text;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function scanUntranslated(dataDirArg) {
  const paths = resolvePaths(dataDirArg);

  console.log('====================================================');
  console.log('    Antigravity 新版增量未汉化内容自动化扫描工具');
  console.log('====================================================\n');

  console.log('[1/4] 正在从内存中加载翻译引擎...');
  const translateText = loadTranslateText(paths.asarFile, paths.coreDir);

  console.log('[2/4] 正在扫描原生 Electron 文件与技能描述...');
  const candidateSet = new Set();

  // (A) 内存读取 app.asar 原生 dist 文件
  const nativeFiles = [
    'dist/menu.js',
    'dist/tray.js',
    'dist/updater.js',
    'dist/ipcHandlers.js',
    'dist/ideInstall/wizardHtml.js',
    'dist/main.js',
  ];

  const nativePropRegex = /(?:label|title|message):\s*(['"])([^'"\r\n]{3,100})\1/g;
  const htmlTagRegex = /<(?:title|h1|button)[^>]*>([^<]{3,100})<\/(?:title|h1|button)>/gi;

  if (fs.existsSync(paths.asarFile)) {
    asar.uncacheAll();
    for (const rel of nativeFiles) {
      try {
        const text = asar.extractFile(paths.asarFile, rel).toString('utf8');
        let m;
        while ((m = nativePropRegex.exec(text)) !== null) {
          const val = m[2].trim();
          if (val && /[a-zA-Z]{3,}/.test(val) && !val.includes('${') && !val.startsWith('http')) {
            candidateSet.add(val);
          }
        }
        if (rel.endsWith('wizardHtml.js')) {
          while ((m = htmlTagRegex.exec(text)) !== null) {
            const val = m[1].trim();
            if (val && /[a-zA-Z]{3,}/.test(val)) {
              candidateSet.add(val);
            }
          }
        }
      } catch {}
    }
  }

  // (B) 递归扫描所有 builtin 与 plugin 中的 SKILL.md 描述
  const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
  const skillRoots = [
    path.join(home, '.gemini', 'antigravity', 'builtin', 'skills'),
    path.join(home, '.gemini', 'config', 'plugins'),
    path.join(home, '.gemini', 'config', 'skills'),
  ];

  for (const root of skillRoots) {
    for (const file of collectSkillFiles(root)) {
      try {
        const txt = fs.readFileSync(file, 'utf8');
        const desc = parseSkillDescription(txt);
        if (desc && /[a-zA-Z]{3,}/.test(desc)) {
          candidateSet.add(desc);
        }
      } catch {}
    }
  }

  // (B2) 扫描已安装与内置插件的 plugin.json 描述
  const pluginRoots = [
    path.join(home, '.gemini', 'config', 'plugins'),
    path.join(home, '.gemini', 'antigravity', 'builtin', 'plugins'),
  ];
  for (const root of pluginRoots) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pjPath = path.join(root, entry.name, 'plugin.json');
      if (!fs.existsSync(pjPath)) continue;
      try {
        const pj = JSON.parse(fs.readFileSync(pjPath, 'utf8'));
        if (pj.description && /[a-zA-Z]{3,}/.test(pj.description)) {
          candidateSet.add(pj.description.trim());
        }
      } catch {}
    }
  }

  // (C) 在线读取当前语言服务端提供的实时 React 前端主包 (/main.js)
  console.log('[3/4] 正在检测实时前端主包 (/main.js)...');
  let liveBundleScanned = false;
  let liveBundleSizeMB = 0;
  const liveCode = await fetchLiveMainBundle();
  if (liveCode) {
    liveBundleScanned = true;
    liveBundleSizeMB = Number((liveCode.length / (1024 * 1024)).toFixed(2));
    console.log(`      ✓ 已连接语言服务端并获取 /main.js (${liveBundleSizeMB} MB)`);

    const uiPropRe = /\b(?:label|title|subtitle|description|placeholder|ariaLabel|buttonText|confirmLabel|cancelLabel|confirmText|cancelText|emptyMessage|emptyText|heading|header|caption|helperText|sectionTitle|groupTitle|tabLabel|actionLabel):\s*"([^"\\\r\n]{3,220})"/g;
    const phRe = /(?:placeholder(?::[a-zA-Z_$][\w$]*)?=|"aria-label":)"([^"\\\r\n]{3,180})"/g;
    const ternRe = /\?"([A-Z][a-zA-Z0-9\s.,'()-]{2,60})":"([A-Z][a-zA-Z0-9\s.,'()-]{2,60})"/g;

    let m;
    while ((m = uiPropRe.exec(liveCode)) !== null) {
      const s = m[1].trim();
      if (isCleanUiCandidate(s)) candidateSet.add(s);
    }
    while ((m = phRe.exec(liveCode)) !== null) {
      const s = m[1].trim();
      if (isCleanUiCandidate(s)) candidateSet.add(s);
    }
    while ((m = ternRe.exec(liveCode)) !== null) {
      for (const s of [m[1].trim(), m[2].trim()]) {
        if (isCleanUiCandidate(s)) candidateSet.add(s);
      }
    }
  } else {
    console.log('      - 未检测到活跃的语言服务端 HTTP 端点，已跳过在线 /main.js 扫描');
  }

  console.log('[4/4] 正在对比分析未翻译词条...');
  const untranslated = [];
  const translated = [];

  candidateSet.forEach((text) => {
    if (/[\u4e00-\u9fa5]/.test(text) && !/[a-zA-Z]{3,}\s+[a-zA-Z]{3,}\s+[a-zA-Z]{3,}/.test(text)) {
      translated.push({ original: text, translated: text });
      return;
    }
    const res = translateText(text);
    if (res === text) {
      if (!/^[a-z0-9_.:/-]+$/i.test(text) && !text.includes('px') && !text.includes('var(--')) {
        untranslated.push(text);
      }
    } else {
      translated.push({ original: text, translated: res });
    }
  });

  const report = {
    scanTime: new Date().toISOString(),
    liveBundleScanned,
    liveBundleSizeMB,
    totalCandidates: candidateSet.size,
    translatedCount: translated.length,
    untranslatedCount: untranslated.length,
    untranslatedList: untranslated.sort(),
  };

  fs.writeFileSync(paths.reportFile, JSON.stringify(report, null, 2), 'utf8');

  console.log('\n====================================================');
  console.log('✅ 扫描分析完成！');
  console.log(`  - 实时前端主包 (/main.js): ${liveBundleScanned ? `已扫描 (${liveBundleSizeMB} MB)` : '未连接'}`);
  console.log(`  - 扫描有效候选词条: ${report.totalCandidates} 个`);
  console.log(`  - 已汉化词条: ${report.translatedCount} 个`);
  console.log(`  - 潜在未汉化词条: ${report.untranslatedCount} 个`);
  console.log(`  - 详细报告已保存至: ${paths.reportFile}`);
  console.log('====================================================\n');

  if (untranslated.length > 0) {
    console.log('--- 部分未汉化词条示例（前 20 条）---');
    untranslated.slice(0, 20).forEach((u) => console.log(' • ' + u));
  } else {
    console.log('🎉 太棒了！当前版本所有已识别界面词条均已 100% 汉化！');
  }

  return report;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  scanUntranslated().catch((err) => {
    console.error('❌ 扫描失败:', err);
    process.exit(1);
  });
}
