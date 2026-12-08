import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { isNonTranslatableProperNoun } from '../core/proper-nouns.mjs';
import { DICT_SHARDS } from '../core/dict-loader.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const coreDir = path.join(rootDir, 'core');
const dictDir = path.join(coreDir, 'dict');
const coreDictPath = path.join(coreDir, 'dictionary.json');

const BLOCKED_AMBIGUOUS = new Set([
  'Plan', 'plan', 'Swarm', 'swarm', 'Turbo', 'turbo', 'Google Chrome',
  'project', 'projects', 'Delete', 'delete', 'and', 'or', 'including',
  'to', 'in', 'of', 'for', 'the', 'a', 'an', 'is', 'are', 'be', 'by', 'on', 'at', 'as', 'it',
  'Browser', 'browser', 'Skills', 'skills', 'Rules', 'rules', 'Automation', 'automation',
  'Plugin', 'plugin', 'Conversations', 'conversations', 'Model', 'model',
  'Learn', 'learn', 'Boost', 'boost', 'Compact', 'compact', 'Schedule', 'schedule', 'Goal', 'goal',
  "Default and Auto need the terminal sandbox, which isn't available on this host.",
]);

// Keep capitalized UI labels that we already curated (Browser/Skills/Rules/etc.), only block lowercase command forms + path segments
const CURATED_OVERRIDE_KEEP = new Set([
  'Browser', 'Skills', 'Rules', 'Automation', 'Plugin', 'Conversations', 'Model',
]);

const LOWERCASE_PATH_SEGMENTS = new Set([
  'app', 'apps', 'src', 'dist', 'lib', 'libs', 'docs', 'doc', 'test', 'tests', 'spec', 'specs',
  'core', 'server', 'client', 'build', 'public', 'assets', 'config', 'configs', 'scripts', 'script',
  'utils', 'util', 'hooks', 'hook', 'components', 'component', 'pages', 'page', 'styles', 'style',
  'types', 'type', 'models', 'views', 'view', 'routes', 'route', 'store', 'api', 'data', 'bin',
  'tmp', 'temp', 'logs', 'log', 'cache', 'vendor', 'node_modules', 'packages', 'modules', 'shared',
  'common', 'helpers', 'services', 'service', 'middleware', 'controllers', 'schema', 'schemas',
  'migrations', 'fixtures', 'mocks', 'coverage', 'out', 'target', 'release', 'debug', 'static',
  'media', 'images', 'img', 'icons', 'fonts', 'locale', 'locales', 'i18n', 'l10n', 'themes',
  'theme', 'plugins', 'skills', 'rules', 'agents', 'workflows', 'prompts', 'templates', 'examples',
  'samples', 'tools', 'cli', 'web', 'desktop', 'mobile', 'android', 'ios', 'windows', 'macos',
  'linux', 'docker', 'k8s', 'infra', 'ci', 'cd', 'github', 'vscode', 'cursor', 'git', 'env',
  'json', 'yaml', 'yml', 'toml', 'xml', 'html', 'css', 'scss', 'js', 'ts', 'jsx', 'tsx', 'mjs',
  'cjs', 'py', 'go', 'rs', 'java', 'cpp', 'sh', 'bat', 'ps1', 'sql', 'md', 'txt',
  'fork', 'pin', 'stage', 'trace', 'draft', 'patch', 'diff', 'merge', 'rebase', 'branch', 'tag',
  'push', 'pull', 'fetch', 'clone', 'init', 'run', 'dev', 'start', 'stop', 'watch', 'lint', 'fmt',
]);

function isSafeEntry(k, v, isCurated) {
  if (!k || typeof k !== 'string' || typeof v !== 'string') return false;
  const key = k.trim();
  const val = v.trim();
  if (!key || !val) return false;
  if (key.length > 320 || val.length > 400) return false;
  if (!/[a-zA-Z]/.test(key)) return false;
  if (/[\u4e00-\u9fa5]/.test(key)) return false;
  if (isNonTranslatableProperNoun(key)) return false;
  if (/[<>]/.test(key) || /^https?:\/\//i.test(key)) return false;
  if (/^[a-z0-9_./\\-]+$/i.test(key) && (key.includes('/') || key.includes('\\'))) return false;
  if (LOWERCASE_PATH_SEGMENTS.has(key)) return false;
  if (/^\d+$/.test(key) || key.length < 2) return false;
  if (isCurated && CURATED_OVERRIDE_KEEP.has(key)) return true;
  if (BLOCKED_AMBIGUOUS.has(key)) return false;
  if (!isCurated) {
    // Reject single-word lowercase entries from external corpora to avoid code/path/variable collisions
    if (/^[a-z][a-z0-9_-]*$/.test(key)) return false;
    // Reject camelCase / PascalCase code identifiers without spaces
    if (!/\s/.test(key) && /[a-z][A-Z]/.test(key)) return false;
  }
  return true;
}

function fetchGhJson(repoPath) {
  const gh = 'C:\\Program Files\\GitHub CLI\\gh.exe';
  const raw = execFileSync(gh, ['api', `repos/yiheng8023/antigravity-chinese/contents/${repoPath}`, '-H', 'Accept: application/vnd.github.raw+json'], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  return JSON.parse(raw);
}

function classifyShard(k, hintShard = '') {
  if (hintShard && DICT_SHARDS.includes(hintShard)) return hintShard;
  const lk = k.toLowerCase();
  if (/swarm|board|coordinator|worker|roster|monitor/i.test(lk)) return 'swarm.json';
  if (/permission|remote|cloud|ssh|wsl|network|sandbox|allow|deny|firewall|proxy|terminal/i.test(lk)) return 'permissions_remote.json';
  if (/marketplace|plugin|extension|mcp|install|uninstall|skill/i.test(lk)) return 'marketplace_plugins.json';
  if (/agent|workspace|subagent|task|artifact|conversation|cascade|orchestrator|checkpoint|diff/i.test(lk)) return 'workspace_agents.json';
  if (/setting|theme|appearance|font|shortcut|keybinding|account|plan|usage|quota|telemetry|notification|privacy/i.test(lk)) return 'settings.json';
  return 'common.json';
}

const curated = JSON.parse(fs.readFileSync(coreDictPath, 'utf8'));
const shards = Object.fromEntries(DICT_SHARDS.map((s) => [s, {}]));

// 1. Put our 1,437 curated entries first (highest priority)
let curatedKept = 0;
for (const [k, v] of Object.entries(curated)) {
  if (!isSafeEntry(k, v, true)) continue;
  const s = classifyShard(k);
  shards[s][k] = v;
  curatedKept++;
}

// 2. Pull MIT-licensed upstream shards and merge cleanly up to target ~5,000 curated entries
const sources = [
  { path: 'dict/src/core/common.json', hint: 'common.json' },
  { path: 'dict/src/ctx/settings.json', hint: 'settings.json' },
  { path: 'dict/src/ctx/permissions.json', hint: 'permissions_remote.json' },
  { path: 'dict/src/ctx/desktop-remote.json', hint: 'permissions_remote.json' },
  { path: 'dict/src/ctx/plugins.json', hint: 'marketplace_plugins.json' },
];

const seenKeys = new Set(Object.keys(curated));
const seenValues = new Set(Object.values(curated));
let addedUpstream = 0;
const MAX_TOTAL = 5200;

for (const src of sources) {
  const data = fetchGhJson(src.path);
  for (const [k, v] of Object.entries(data)) {
    if (curatedKept + addedUpstream >= MAX_TOTAL) break;
    if (seenKeys.has(k)) continue;
    if (!isSafeEntry(k, v, false)) continue;
    // Prevent self-loop / overwriting already translated Chinese values
    if (seenKeys.has(v) || seenValues.has(k)) continue;
    const shardName = classifyShard(k, src.hint);
    shards[shardName][k] = v.trim();
    seenKeys.add(k);
    seenValues.add(v.trim());
    addedUpstream++;
  }
}

fs.mkdirSync(dictDir, { recursive: true });
const aggregated = {};
for (const shardName of DICT_SHARDS) {
  const shardObj = shards[shardName];
  fs.writeFileSync(path.join(dictDir, shardName), JSON.stringify(shardObj, null, 2) + '\n', 'utf8');
  Object.assign(aggregated, shardObj);
  console.log(`  Shard ${shardName}: ${Object.keys(shardObj).length} entries`);
}

// Enforce idempotency: no value in aggregated may also be a key in aggregated
let loopRemoved = 0;
const valSet = new Set(Object.values(aggregated));
for (const k of Object.keys(aggregated)) {
  if (valSet.has(k)) {
    delete aggregated[k];
    for (const s of DICT_SHARDS) delete shards[s][k];
    loopRemoved++;
  }
}
if (loopRemoved > 0) {
  for (const shardName of DICT_SHARDS) {
    fs.writeFileSync(path.join(dictDir, shardName), JSON.stringify(shards[shardName], null, 2) + '\n', 'utf8');
  }
}

fs.writeFileSync(coreDictPath, JSON.stringify(aggregated, null, 2) + '\n', 'utf8');
console.log(`Total curated=${curatedKept}, upstreamAdded=${addedUpstream}, loopRemoved=${loopRemoved}, final=${Object.keys(aggregated).length}`);
