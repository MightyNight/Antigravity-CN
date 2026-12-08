import fs from 'fs';
import os from 'os';
import path from 'path';
import vm from 'vm';
import { pathToFileURL } from 'url';
import * as asar from './asar-lite.mjs';
import { resolvePaths } from './paths.mjs';
import { buildInjectionCode } from './inject.mjs';
import { isNonTranslatableProperNoun } from './proper-nouns.mjs';
import { loadCoreDictionary } from './dict-loader.mjs';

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

function loadTranslateText(coreDir, dataDir) {
  const injectionCode = buildInjectionCode(coreDir, dataDir);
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

export async function scanUntranslated(dataDirArg, options = {}) {
  const paths = resolvePaths(dataDirArg);
  const deepBundle = Boolean(options.deep || process.argv.includes('--deep'));

  console.log('====================================================');
  console.log('    Antigravity 按需增量未汉化内容扫描工具');
  console.log('====================================================\n');

  console.log('[1/4] 正在加载核心 + 按需增量词库引擎...');
  const translateText = loadTranslateText(paths.coreDir, paths.dataDir);

  console.log('[2/4] 正在扫描原生文件、技能描述、插件清单与运行期漏词...');
  const candidateMap = new Map();
  const addCandidate = (text, source) => {
    if (!text) return;
    const t = String(text).trim();
    if (!t || candidateMap.has(t) || isNonTranslatableProperNoun(t)) return;
    candidateMap.set(t, source);
  };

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
            addCandidate(val, 'native');
          }
        }
        if (rel.endsWith('wizardHtml.js')) {
          while ((m = htmlTagRegex.exec(text)) !== null) {
            const val = m[1].trim();
            if (val && /[a-zA-Z]{3,}/.test(val)) {
              addCandidate(val, 'native');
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
          addCandidate(desc, 'skill');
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
          addCandidate(pj.description.trim(), 'plugin');
        }
      } catch {}
    }
  }

  // (C) 合并运行期精准捕获的 UI 漏词 (.data/runtime-missed.json)
  let runtimeMissedRaw = [];
  try {
    if (fs.existsSync(paths.runtimeMissedFile)) {
      const parsed = JSON.parse(fs.readFileSync(paths.runtimeMissedFile, 'utf8'));
      if (Array.isArray(parsed)) {
        runtimeMissedRaw = parsed.filter((s) => typeof s === 'string' && s.trim());
        for (const item of runtimeMissedRaw) {
          addCandidate(item, 'runtime');
        }
      }
    }
  } catch {}

  // (D) 仅在 --deep 模式下深度扫描实时 React 前端主包 (/main.js)
  let liveBundleScanned = false;
  let liveBundleSizeMB = 0;
  if (deepBundle) {
    console.log('[3/4] 正在深度扫描实时前端主包 (/main.js)...');
    const liveCode = await fetchLiveMainBundle();
    if (liveCode) {
      liveBundleScanned = true;
      liveBundleSizeMB = Number((liveCode.length / (1024 * 1024)).toFixed(2));
      console.log(`      ✓ 已连接语言服务端并获取 /main.js (${liveBundleSizeMB} MB)`);

      const uiPropRe = /\b(?:label|title|subtitle|description|placeholder|ariaLabel|buttonText|confirmLabel|cancelLabel|confirmText|cancelText|emptyMessage|emptyText|heading|header|caption|helperText|sectionTitle|groupTitle|tabLabel|actionLabel):\s*"([^"\\\r\n]{3,220})"/g;
      const phRe = /(?:placeholder(?::[a-zA-Z_$][\w$]*)?=|"aria-label":)"([^"\\\r\n]{3,180})"/g;
      const ternRe = /\?"([A-Z][a-zA-Z0-9\s.,'()-]{2,60})":"([A-Z][a-zA-Z0-9\s.,'()-]{2,60})"/g;
      const reactChildRe = /createElement\([^,]+,\{[^}]{0,220}\},"([A-Z][a-zA-Z0-9\s.,'()+-]{2,80})"\)/g;

      let m;
      while ((m = uiPropRe.exec(liveCode)) !== null) {
        const s = m[1].trim();
        if (isCleanUiCandidate(s)) addCandidate(s, 'bundle');
      }
      while ((m = phRe.exec(liveCode)) !== null) {
        const s = m[1].trim();
        if (isCleanUiCandidate(s)) addCandidate(s, 'bundle');
      }
      while ((m = ternRe.exec(liveCode)) !== null) {
        for (const s of [m[1].trim(), m[2].trim()]) {
          if (isCleanUiCandidate(s)) addCandidate(s, 'bundle');
        }
      }
      while ((m = reactChildRe.exec(liveCode)) !== null) {
        const s = m[1].trim();
        if (isCleanUiCandidate(s)) addCandidate(s, 'bundle');
      }
    } else {
      console.log('      - 未检测到活跃的语言服务端 HTTP 端点，已跳过 /main.js 扫描');
    }
  } else {
    console.log('[3/4] 随用随补模式：已跳过重型 /main.js 全量扫描（追加 --deep 可开启深度扫描）');
  }

  console.log('[4/4] 正在对比分析未翻译词条...');
  const untranslatedItems = [];
  const translated = [];
  const stillMissedRuntime = [];

  candidateMap.forEach((source, text) => {
    if (/[\u4e00-\u9fa5]/.test(text) && !/[a-zA-Z]{3,}\s+[a-zA-Z]{3,}\s+[a-zA-Z]{3,}/.test(text)) {
      translated.push({ original: text, translated: text });
      return;
    }
    const res = translateText(text);
    if (res === text) {
      if (!/^[a-z0-9_.:/-]+$/i.test(text) && !text.includes('px') && !text.includes('var(--')) {
        untranslatedItems.push({ text, source });
        if (source === 'runtime') stillMissedRuntime.push(text);
      }
    } else {
      translated.push({ original: text, translated: res });
    }
  });

  // 自动裁剪已经被翻译掉或属于专有名词保护范围的运行期漏词
  if (runtimeMissedRaw.length > 0) {
    try {
      const remaining = runtimeMissedRaw.filter(
        (item) => !isNonTranslatableProperNoun(item) && translateText(item) === item
      );
      fs.writeFileSync(paths.runtimeMissedFile, JSON.stringify(remaining, null, 2), 'utf8');
    } catch {}
  }

  untranslatedItems.sort((a, b) => a.text.localeCompare(b.text));
  const untranslatedList = untranslatedItems.map((i) => i.text);

  const report = {
    scanTime: new Date().toISOString(),
    liveBundleScanned,
    liveBundleSizeMB,
    totalCandidates: candidateMap.size,
    translatedCount: translated.length,
    untranslatedCount: untranslatedList.length,
    runtimeMissedCount: stillMissedRuntime.length,
    untranslatedList,
    untranslatedItems,
  };

  fs.writeFileSync(paths.reportFile, JSON.stringify(report, null, 2), 'utf8');

  console.log('\n====================================================');
  console.log('✅ 扫描分析完成！');
  console.log(`  - 实时前端主包 (/main.js): ${liveBundleScanned ? `已扫描 (${liveBundleSizeMB} MB)` : '按需跳过 (使用 --deep 可开启)'}`);
  console.log(`  - 扫描有效候选词条: ${report.totalCandidates} 个（运行期捕获: ${runtimeMissedRaw.length}）`);
  console.log(`  - 已汉化词条: ${report.translatedCount} 个`);
  console.log(`  - 潜在未汉化词条: ${report.untranslatedCount} 个`);
  console.log(`  - 详细报告已保存至: ${paths.reportFile}`);
  console.log('====================================================\n');

  if (untranslatedList.length > 0) {
    console.log('--- 部分未汉化词条示例（前 20 条）---');
    untranslatedItems.slice(0, 20).forEach((u) => console.log(` • [${u.source}] ${u.text}`));
  } else {
    console.log('🎉 太棒了！当前按需范围所有界面与技能词条均已 100% 汉化！');
  }

  return report;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'scan.mjs' && pathToFileURL(process.argv[1]).href === import.meta.url) {
  scanUntranslated().catch((err) => {
    console.error('❌ 扫描失败:', err);
    process.exit(1);
  });
}
