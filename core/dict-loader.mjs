import fs from 'fs';
import path from 'path';
import { readJsonSafe } from './paths.mjs';

const FORBIDDEN_DICT_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);

export function sanitizeDictionary(rawObj, target = Object.create(null)) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return target;
  for (const [k, v] of Object.entries(rawObj)) {
    if (typeof k !== 'string' || typeof v !== 'string') continue;
    if (!k || !v || FORBIDDEN_DICT_KEYS.has(k)) continue;
    if (k.length > 2000 || v.length > 4000) continue;
    Object.defineProperty(target, k, {
      value: v,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  return target;
}

export function sanitizeSkillPrefixes(rawArr) {
  if (!Array.isArray(rawArr)) return [];
  const out = [];
  for (const item of rawArr) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const prefix = typeof item.prefix === 'string' ? item.prefix.trim() : '';
    const chinese = typeof item.chinese === 'string' ? item.chinese.trim() : '';
    if (!prefix || !chinese || prefix.length > 500 || chinese.length > 1000) continue;
    out.push({ prefix, chinese });
  }
  return out;
}

export function sanitizeBuiltinSkillDocs(rawObj) {
  const out = Object.create(null);
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return out;
  for (const [k, v] of Object.entries(rawObj)) {
    if (typeof k !== 'string' || typeof v !== 'string') continue;
    if (!/^[a-z0-9_-]{1,64}$/i.test(k) || FORBIDDEN_DICT_KEYS.has(k)) continue;
    const text = v.trim();
    if (!text || text.length > 60000) continue;
    Object.defineProperty(out, k.toLowerCase(), {
      value: text,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  return out;
}

export const DICT_SHARDS = [
  'common.json',
  'settings.json',
  'permissions_remote.json',
  'workspace_agents.json',
  'marketplace_plugins.json',
  'swarm.json',
];

export function loadCoreDictionary(coreDir) {
  const dictDir = path.join(coreDir, 'dict');
  const merged = Object.create(null);
  let loadedFromShards = false;
  if (fs.existsSync(dictDir)) {
    for (const shard of DICT_SHARDS) {
      const fp = path.join(dictDir, shard);
      const obj = readJsonSafe(fp, null, { expectType: 'object' });
      if (obj) {
        sanitizeDictionary(obj, merged);
        loadedFromShards = true;
      }
    }
  }
  if (loadedFromShards && Object.keys(merged).length > 0) {
    return merged;
  }
  const fallback = path.join(coreDir, 'dictionary.json');
  const rawFallback = readJsonSafe(fallback, null, { expectType: 'object' });
  if (!rawFallback) {
    throw new Error(`无法加载核心词库: ${fallback}`);
  }
  return sanitizeDictionary(rawFallback);
}
