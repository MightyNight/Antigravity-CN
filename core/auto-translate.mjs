import fs from 'fs';
import path from 'path';
import { resolvePaths, readJsonSafe, writeJsonAtomic, isMainModule } from './paths.mjs';
import { isNonTranslatableProperNoun } from './proper-nouns.mjs';
import { sanitizeDictionary, sanitizeSkillPrefixes, loadCoreDictionary } from './dict-loader.mjs';

const PROTECTED_PATTERNS = [
  /https?:\/\/[^\s)"']+/g,
  /\/(?:browser|plan|goal|compact|schedule|swarm|grill-me|teamwork|learn|boost|github-open-source-release)\b/g,
  /\b(?:core|server|hooks|scripts|app)\/[a-zA-Z0-9._/-]+/g,
  /\b(?:SKILL\.md|plugin\.json|package\.json|app\.asar|README\.md|CHANGELOG\.md)\b/g,
  /\b(?:Google Antigravity|Antigravity-CN|Antigravity|Google AI Ultra|Google AI Pro|AI Ultra|AI Pro|MCP App|MCP|SessionStart|PreInvocation|Auto-Sync|Deep Research|Gemini Web|Eco Mode|Web-First|GitHub Actions|GitHub|Gemini|Claude|Markdown|SHA-256|SHA256|Node\.js|Ctrl\+D|Ctrl\+Enter|Token|Tokens|CLI|JSON|API|SDK|Hook|Skill)\b/g,
];

function protectTerms(text) {
  const placeholders = [];
  let masked = text;
  for (const re of PROTECTED_PATTERNS) {
    masked = masked.replace(re, (match) => {
      const idx = placeholders.length;
      placeholders.push(match);
      return `@@${idx}@@`;
    });
  }
  return { masked, placeholders };
}

function restoreTerms(translated, placeholders) {
  let out = translated;
  for (let i = 0; i < placeholders.length; i++) {
    const tokenRe = new RegExp(`\\s*@@\\s*${i}\\s*@@\\s*`, 'g');
    const term = placeholders[i];
    out = out.replace(tokenRe, () => ` ${term} `);
  }
  return out
    .replace(/\s+([，。！？；：、）】》])/g, '$1')
    .replace(/([（【《])\s+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export async function translateEnToZh(text) {
  const clean = String(text || '').trim();
  if (!clean) return null;
  const { masked, placeholders } = protectTerms(clean);

  // 1. Primary: Google Translate GTX endpoint (0 Token)
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(masked)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json) && Array.isArray(json[0])) {
        const raw = json[0].map((seg) => (Array.isArray(seg) ? seg[0] || '' : '')).join('');
        const restored = restoreTerms(raw, placeholders);
        if (/[\u4e00-\u9fa5]/.test(restored)) return restored;
      }
    }
  } catch {}

  // 2. Fallback: MyMemory free translation endpoint (0 Token)
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(masked)}&langpair=en|zh-CN`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (res.ok) {
      const json = await res.json();
      const raw = json?.responseData?.translatedText;
      if (typeof raw === 'string' && raw.trim()) {
        const restored = restoreTerms(raw, placeholders);
        if (/[\u4e00-\u9fa5]/.test(restored)) return restored;
      }
    }
  } catch {}

  return null;
}

export async function autoTranslateUntranslated(dataDirArg, { maxItems = 150 } = {}) {
  const paths = resolvePaths(dataDirArg);
  const report = readJsonSafe(paths.reportFile, null, { expectType: 'object' });
  if (!report) {
    console.log('ℹ️ 暂无扫描报告，跳过自动补译。');
    return { translatedCount: 0, failedCount: 0, totalAttempted: 0, details: [] };
  }

  let items = Array.isArray(report.untranslatedItems) && report.untranslatedItems.length > 0
    ? report.untranslatedItems
    : (Array.isArray(report.untranslatedList)
        ? report.untranslatedList.map((text) => ({ text, source: text.length > 90 ? 'skill' : 'runtime' }))
        : []);

  items = items.filter((i) => i && typeof i.text === 'string' && i.text.trim()).slice(0, maxItems);
  if (items.length === 0) {
    console.log('🎉 没有待自动补译的词条。');
    return { translatedCount: 0, failedCount: 0, totalAttempted: 0, details: [] };
  }

  const rawUserDict = readJsonSafe(paths.userDictFile, {}, { backupCorrupt: true, expectType: 'object' });
  const userDict = Object.create(null);
  for (const [k, v] of Object.entries(sanitizeDictionary(rawUserDict))) {
    if (!isNonTranslatableProperNoun(k)) userDict[k] = v;
  }
  const userSkills = sanitizeSkillPrefixes(
    readJsonSafe(paths.userSkillPrefixesFile, [], { backupCorrupt: true, expectType: 'array' })
  );
  const coreDict = sanitizeDictionary(loadCoreDictionary(paths.coreDir));
  const coreSkills = sanitizeSkillPrefixes(readJsonSafe(path.join(paths.coreDir, 'skill-prefixes.json'), [], { expectType: 'array' }));
  const corePrefixSet = new Set(coreSkills.map((s) => s.prefix));

  let translatedCount = 0;
  let failedCount = 0;
  const details = [];
  const concurrency = 3;

  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(async (item) => {
        const text = item.text.trim();
        if (
          isNonTranslatableProperNoun(text) ||
          Object.prototype.hasOwnProperty.call(coreDict, text) ||
          Object.prototype.hasOwnProperty.call(userDict, text)
        ) {
          return { item, zh: null, skipped: true };
        }
        const zh = await translateEnToZh(text);
        return { item, zh, skipped: false };
      })
    );

    for (const r of results) {
      if (r.skipped) continue;
      if (!r.zh) {
        failedCount++;
        continue;
      }
      const text = r.item.text.trim();
      if (r.item.source === 'skill' && text.length > 90) {
        const prefix = text.slice(0, 60);
        if (!corePrefixSet.has(prefix)) {
          const existingIdx = userSkills.findIndex((s) => s && s.prefix === prefix);
          if (existingIdx >= 0) userSkills[existingIdx].chinese = r.zh;
          else userSkills.push({ prefix, chinese: r.zh });
          translatedCount++;
          details.push({ source: r.item.source, original: prefix + '...', chinese: r.zh });
        }
      } else {
        userDict[text] = r.zh;
        translatedCount++;
        details.push({ source: r.item.source, original: text, chinese: r.zh });
      }
    }
  }

  writeJsonAtomic(paths.userDictFile, userDict);
  writeJsonAtomic(paths.userSkillPrefixesFile, userSkills);

  // Prune translated items from runtime-missed.json
  try {
    if (fs.existsSync(paths.runtimeMissedFile)) {
      const missed = readJsonSafe(paths.runtimeMissedFile, [], { backupCorrupt: true, expectType: 'array' });
      const remaining = missed.filter((m) => typeof m === 'string' && !Object.prototype.hasOwnProperty.call(userDict, m));
      writeJsonAtomic(paths.runtimeMissedFile, remaining);
    }
  } catch {}

  console.log(`✅ 自动补译完成：成功 ${translatedCount} / ${items.length} 项（0 Token 消耗），已写入用户按需增量词库。`);
  if (failedCount > 0) {
    console.log(`⚠️ 有 ${failedCount} 项因网络原因暂未翻译，可稍后重试或交由 AI 补全。`);
  }
  return { translatedCount, failedCount, totalAttempted: items.length, details };
}

export async function syncCloudDictionary(dataDirArg) {
  const paths = resolvePaths(dataDirArg);
  const mirrors = [
    { name: 'jsDelivr CDN', base: 'https://fastly.jsdelivr.net/gh/MightyNight/Antigravity-CN@main/core' },
    { name: 'GitHub Raw', base: 'https://raw.githubusercontent.com/MightyNight/Antigravity-CN/main/core' },
  ];

  let remoteDict = null;
  let remoteSkills = null;
  let usedMirror = '';

  for (const m of mirrors) {
    try {
      const [dRes, sRes] = await Promise.all([
        fetch(`${m.base}/dictionary.json`, { signal: AbortSignal.timeout(8000) }),
        fetch(`${m.base}/skill-prefixes.json`, { signal: AbortSignal.timeout(8000) }),
      ]);
      if (!dRes.ok || !sRes.ok) continue;
      const dJson = await dRes.json();
      const sJson = await sRes.json();
      if (
        dJson &&
        typeof dJson === 'object' &&
        !Array.isArray(dJson) &&
        Object.keys(dJson).length >= 500 &&
        Array.isArray(sJson) &&
        sJson.length >= 10
      ) {
        remoteDict = dJson;
        remoteSkills = sJson;
        usedMirror = m.name;
        break;
      }
    } catch {}
  }

  if (!remoteDict || !remoteSkills) {
    const msg = '云端词库同步失败：无法连接 jsDelivr 或 GitHub Raw（请检查网络后重试）。';
    console.error('❌ ' + msg);
    return { ok: false, message: msg, addedCoreCount: 0, prunedUserCount: 0 };
  }

  const dictPath = path.join(paths.coreDir, 'dictionary.json');
  const skillsPath = path.join(paths.coreDir, 'skill-prefixes.json');
  const localDict = sanitizeDictionary(readJsonSafe(dictPath, {}, { expectType: 'object' }));
  const localSkills = sanitizeSkillPrefixes(readJsonSafe(skillsPath, [], { expectType: 'array' }));
  const cleanRemoteDict = sanitizeDictionary(remoteDict);
  const cleanRemoteSkills = sanitizeSkillPrefixes(remoteSkills);

  let addedCoreCount = 0;
  const mergedCoreDict = Object.assign(Object.create(null), localDict);
  for (const [k, v] of Object.entries(cleanRemoteDict)) {
    if (!Object.prototype.hasOwnProperty.call(mergedCoreDict, k)) addedCoreCount++;
    mergedCoreDict[k] = v;
  }

  const skillMap = new Map();
  for (const s of localSkills) {
    skillMap.set(s.prefix, s.chinese);
  }
  for (const s of cleanRemoteSkills) {
    if (!skillMap.has(s.prefix)) addedCoreCount++;
    skillMap.set(s.prefix, s.chinese);
  }
  const mergedCoreSkills = Array.from(skillMap.entries()).map(([prefix, chinese]) => ({ prefix, chinese }));

  writeJsonAtomic(dictPath, mergedCoreDict);
  writeJsonAtomic(skillsPath, mergedCoreSkills);

  // 同步新增词条至 core/dict/common.json，确保分片加载器 (dict-loader.mjs) 立即生效
  try {
    const commonShardPath = path.join(paths.coreDir, 'dict', 'common.json');
    if (fs.existsSync(commonShardPath)) {
      const dictDir = path.join(paths.coreDir, 'dict');
      const existingShardKeys = new Set();
      for (const f of fs.readdirSync(dictDir)) {
        if (!f.endsWith('.json')) continue;
        const obj = sanitizeDictionary(readJsonSafe(path.join(dictDir, f), {}, { expectType: 'object' }));
        for (const k of Object.keys(obj)) existingShardKeys.add(k);
      }
      const commonObj = sanitizeDictionary(readJsonSafe(commonShardPath, {}, { expectType: 'object' }));
      let shardAdded = 0;
      for (const [k, v] of Object.entries(cleanRemoteDict)) {
        if (!existingShardKeys.has(k)) {
          commonObj[k] = v;
          shardAdded++;
        }
      }
      if (shardAdded > 0) writeJsonAtomic(commonShardPath, commonObj);
    }
  } catch {}

  // Auto-prune user incremental entries now covered by core
  let prunedUserCount = 0;
  const userDict = sanitizeDictionary(readJsonSafe(paths.userDictFile, {}, { backupCorrupt: true, expectType: 'object' }));
  const nextUserDict = Object.create(null);
  for (const [k, v] of Object.entries(userDict)) {
    if (Object.prototype.hasOwnProperty.call(mergedCoreDict, k)) prunedUserCount++;
    else nextUserDict[k] = v;
  }
  writeJsonAtomic(paths.userDictFile, nextUserDict);

  const userSkills = sanitizeSkillPrefixes(readJsonSafe(paths.userSkillPrefixesFile, [], { backupCorrupt: true, expectType: 'array' }));
  const nextUserSkills = [];
  for (const s of userSkills) {
    if (skillMap.has(s.prefix)) prunedUserCount++;
    else nextUserSkills.push(s);
  }
  writeJsonAtomic(paths.userSkillPrefixesFile, nextUserSkills);

  const msg = `已从 ${usedMirror} 同步云端核心词库（新增/更新 ${addedCoreCount} 条，自动清理重复用户增量 ${prunedUserCount} 条）。`;
  console.log('✅ ' + msg);
  return { ok: true, source: usedMirror, addedCoreCount, prunedUserCount, message: msg };
}

if (isMainModule(import.meta.url)) {
  const isSyncCloud = process.argv.includes('--sync-cloud');
  const runner = isSyncCloud ? syncCloudDictionary : autoTranslateUntranslated;
  runner()
    .then((res) => {
      if (isSyncCloud && res && !res.ok) process.exit(1);
    })
    .catch((err) => {
      console.error('❌ 执行失败:', err);
      process.exit(1);
    });
}
