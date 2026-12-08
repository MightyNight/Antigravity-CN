import fs from 'fs';
import path from 'path';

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
  const merged = {};
  let loadedFromShards = false;
  if (fs.existsSync(dictDir)) {
    for (const shard of DICT_SHARDS) {
      const fp = path.join(dictDir, shard);
      if (!fs.existsSync(fp)) continue;
      try {
        const obj = JSON.parse(fs.readFileSync(fp, 'utf8'));
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          Object.assign(merged, obj);
          loadedFromShards = true;
        }
      } catch {}
    }
  }
  if (loadedFromShards && Object.keys(merged).length > 0) {
    return merged;
  }
  const fallback = path.join(coreDir, 'dictionary.json');
  return JSON.parse(fs.readFileSync(fallback, 'utf8'));
}
