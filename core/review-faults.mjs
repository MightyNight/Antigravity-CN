import fs from 'fs';
import os from 'os';
import path from 'path';
import vm from 'vm';
import http from 'http';
import crypto from 'crypto';
import { spawn, execFile } from 'child_process';
import { promisify } from 'util';
const execFileAsync = promisify(execFile);
import * as asar from './asar-lite.mjs';
import { replaceFileAtomic } from './paths.mjs';
import { loadCoreDictionary, DICT_SHARDS } from './dict-loader.mjs';
import { isNonTranslatableProperNoun } from './proper-nouns.mjs';
import { restoreEnglish, canRestoreFromBackup } from './restore.mjs';
import { autoSyncIfNeeded, readConfig, readState, getStatus, runScript, buildWindowsRestartHelperCjs } from '../server/i18n-core.mjs';
import { buildInjectionCode, injectTranslation, INJECTION_START } from './inject.mjs';

export function createTempSandbox(prefix = 'agy-cn-test-') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const appDir = path.join(root, 'app');
  const resourcesDir = process.platform === 'darwin'
    ? path.join(appDir, 'Resources')
    : path.join(appDir, 'resources');
  const dataDir = path.join(root, 'data');
  fs.mkdirSync(resourcesDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });
  return {
    root,
    appDir,
    resourcesDir,
    asarFile: path.join(resourcesDir, 'app.asar'),
    backupFile: path.join(resourcesDir, 'app.asar.bak'),
    dataDir,
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

export function createSyntheticAsar(destPath, entries = {}, options = {}) {
  const minSize = Number.isFinite(options.minSize) ? options.minSize : 1048576;
  const defaultEntries = {
    'package.json': JSON.stringify({ name: 'antigravity', version: '2.39.0', main: 'dist/main.js' }),
    'dist/preload.js': 'console.log("preload");\n',
    'dist/main.js': 'console.log("main");\n',
    'dist/menu.js': 'function buildMenu() { const menu = [{ label: "File" }]; electron_1.Menu.setApplicationMenu(menu); return menu; }\n',
    'dist/ipcHandlers.js': 'const { ipcMain } = require("electron");\n',
    'dist/updater.js': 'const electron_updater_1 = { autoUpdater: { quitAndInstall() {} } }; electron_updater_1.autoUpdater.quitAndInstall();\n',
    'dist/tray.js': 'const tray = { setToolTip() {} };\n',
    ...entries,
  };

  const filesTree = {};
  const buffers = [];
  let offset = 0;

  function addEntry(relPath, buf) {
    const parts = relPath.split('/').filter(Boolean);
    let node = filesTree;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (!node[p]) node[p] = { files: {} };
      node = node[p].files;
    }
    const name = parts[parts.length - 1];
    node[name] = {
      size: buf.length,
      offset: String(offset),
      integrity: asar.computeAsarIntegrity(buf),
    };
    buffers.push(buf);
    offset += buf.length;
  }

  for (const [rel, val] of Object.entries(defaultEntries)) {
    if (val === null || val === undefined) continue;
    const buf = Buffer.isBuffer(val) ? val : Buffer.from(String(val), 'utf8');
    addEntry(rel, buf);
  }

  const headerObj = { files: filesTree };
  const tempJsonLen = Buffer.byteLength(JSON.stringify(headerObj), 'utf8');
  if (minSize > 0 && 16 + tempJsonLen + offset < minSize) {
    const padLen = Math.max(1024, minSize - offset - tempJsonLen - 256);
    addEntry('assets/pad.bin', Buffer.alloc(padLen, 0x41));
  }

  const jsonBuf = Buffer.from(JSON.stringify(headerObj), 'utf8');
  const alignedLen = (jsonBuf.length + 3) & ~3;
  const headerSize = alignedLen + 8;
  const headerPayloadSize = alignedLen + 4;
  const headerBuf = Buffer.alloc(8 + headerSize, 0);
  headerBuf.writeUInt32LE(4, 0);
  headerBuf.writeUInt32LE(headerSize, 4);
  headerBuf.writeUInt32LE(headerPayloadSize, 8);
  headerBuf.writeUInt32LE(jsonBuf.length, 12);
  jsonBuf.copy(headerBuf, 16);

  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const fd = fs.openSync(destPath, 'w');
  try {
    fs.writeSync(fd, headerBuf, 0, headerBuf.length, null);
    for (const buf of buffers) {
      if (buf.length > 0) fs.writeSync(fd, buf, 0, buf.length, null);
    }
  } finally {
    fs.closeSync(fd);
  }
  return destPath;
}

export async function withEnv(overrides, fn) {
  const prev = {};
  for (const [k, v] of Object.entries(overrides)) {
    prev[k] = Object.prototype.hasOwnProperty.call(process.env, k) ? process.env[k] : undefined;
    if (v === undefined || v === null) delete process.env[k];
    else process.env[k] = String(v);
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

export async function withQuietLog(fn) {
  const origLog = console.log;
  const origWarn = console.warn;
  console.log = () => {};
  console.warn = () => {};
  try {
    return await fn();
  } finally {
    console.log = origLog;
    console.warn = origWarn;
  }
}

export function loadRuntimeSandbox(coreDir, dataDir, pluginRoot, opts = {}) {
  const code = buildInjectionCode(coreDir, dataDir, pluginRoot);
  const body = code.slice(code.indexOf(INJECTION_START));
  const mockLocalStorage = opts.throwLocalStorage
    ? {
        getItem() { throw new Error('SecurityError'); },
        setItem() { throw new Error('SecurityError'); },
      }
    : {
        _store: new Map(),
        getItem(k) { return this._store.has(k) ? this._store.get(k) : null; },
        setItem(k, v) { this._store.set(k, String(v)); },
      };

  const sandbox = {
    console: { log: () => {}, warn: () => {}, error: () => {} },
    WeakSet,
    WeakMap,
    Set,
    Map,
    Promise,
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    queueMicrotask,
    performance: { now: () => Date.now() },
    localStorage: mockLocalStorage,
    fetch: opts.fetchImpl || (async () => ({ ok: false, status: 500, json: async () => ({}) })),
    window: {
      location: { href: 'http://localhost/' },
      addEventListener: () => {},
      __APP_CONFIG__: opts.appConfig || {},
    },
    Element: function MockElem() {},
    document: {
      documentElement: { nodeType: 1, tagName: 'HTML', childNodes: [], getAttribute: () => null, setAttribute: () => {} },
      body: { nodeType: 1, tagName: 'BODY', childNodes: [], getAttribute: () => null, setAttribute: () => {} },
      readyState: 'complete',
      visibilityState: 'visible',
      addEventListener: () => {},
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      createElement: (tag) => ({
        tagName: String(tag || 'DIV').toUpperCase(),
        style: {},
        children: [],
        childNodes: [],
        appendChild(c) { this.children.push(c); return c; },
        setAttribute() {},
        getAttribute() { return null; },
        addEventListener() {},
        querySelector() { return null; },
        querySelectorAll() { return []; },
      }),
    },
    MutationObserver: class { observe() {} disconnect() {} },
  };
  sandbox.window.self = sandbox.window;
  sandbox.window.top = sandbox.window;
  sandbox.globalThis = sandbox;
  sandbox.Element.prototype = { attachShadow: () => ({ nodeType: 11, childNodes: [] }) };

  const wrapped = `
let _exports = {};
${body.replace(
    '(function() {',
    `(function() {
  _exports = {
    get parseQuotaSummary() { return parseQuotaSummary; },
    get parseQuotaData() { return parseQuotaData; },
    get formatTokenCount() { return formatTokenCount; },
    get aggregateGeneratorMetadata() { return aggregateGeneratorMetadata; },
    get initQuotaWidget() { return initQuotaWidget; },
    get initTokenWidget() { return initTokenWidget; },
    get translateNode() { return translateNode; },
    get shouldSkipElement() { return shouldSkipElement; },
    get isSafeRuntimeUiCandidate() { return isSafeRuntimeUiCandidate; },
    get translateText() { return translateText; },
  };`
  )}
this.__exports = _exports;
`;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(wrapped, ctx, { filename: 'runtime-engine-fault-sandbox.js' });
  return { exports: ctx.__exports, sandbox };
}

export async function runFaultAndContractTests({ assert, paths }) {
  console.log('\n【对抗性审查 8】沙箱故障注入与契约回归测试 (Fault Injection & Contract Matrix)');

  // F04: 不覆写已有纯净 app.asar.bak，升级版本时刷新
  {
    const sb = createTempSandbox('agy-f04-');
    try {
      createSyntheticAsar(sb.asarFile);
      const { bakHash1, bakHash2, meta1, meta2, meta3 } = await withEnv(
        { ANTIGRAVITY_APP_DIR: sb.appDir, ANTIGRAVITY_I18N_DATA_DIR: sb.dataDir },
        async () => {
          return withQuietLog(async () => {
            await injectTranslation(sb.dataDir);
            const h1 = crypto.createHash('sha256').update(fs.readFileSync(sb.backupFile)).digest('hex');
            const m1 = JSON.parse(fs.readFileSync(path.join(sb.dataDir, 'backup-meta.json'), 'utf8'));
            await new Promise((r) => setTimeout(r, 20));
            await injectTranslation(sb.dataDir);
            const h2 = crypto.createHash('sha256').update(fs.readFileSync(sb.backupFile)).digest('hex');
            const m2 = JSON.parse(fs.readFileSync(path.join(sb.dataDir, 'backup-meta.json'), 'utf8'));

            createSyntheticAsar(sb.asarFile, {
              'package.json': JSON.stringify({ name: 'antigravity', version: '2.40.0', main: 'dist/main.js' }),
            });
            await injectTranslation(sb.dataDir);
            const m3 = JSON.parse(fs.readFileSync(path.join(sb.dataDir, 'backup-meta.json'), 'utf8'));
            return { bakHash1: h1, bakHash2: h2, meta1: m1, meta2: m2, meta3: m3 };
          });
        }
      );
      assert('F04: 重复注入不覆写已有纯净 app.asar.bak', bakHash1 === bakHash2 && meta1.createdAt === meta2.createdAt);
      assert('F04: 上游版本升级纯净 ASAR 时自动刷新备份元数据', meta3.appVersion === '2.40.0');
    } finally {
      sb.cleanup();
    }
  }

  // F06: 纯净新版英文 ASAR 时 restoreEnglish 跳过覆写并清理过期旧版备份
  {
    const sb = createTempSandbox('agy-f06-');
    try {
      createSyntheticAsar(sb.backupFile, {
        'package.json': JSON.stringify({ name: 'antigravity', version: '2.38.0', main: 'dist/main.js' }),
      });
      createSyntheticAsar(sb.asarFile, {
        'package.json': JSON.stringify({ name: 'antigravity', version: '2.39.0', main: 'dist/main.js' }),
      });
      const v239Hash = crypto.createHash('sha256').update(fs.readFileSync(sb.asarFile)).digest('hex');
      await withEnv({ ANTIGRAVITY_APP_DIR: sb.appDir, ANTIGRAVITY_I18N_DATA_DIR: sb.dataDir }, async () => {
        await withQuietLog(async () => {
          await restoreEnglish(sb.dataDir);
        });
      });
      const afterHash = crypto.createHash('sha256').update(fs.readFileSync(sb.asarFile)).digest('hex');
      assert('F06: 已是纯净新版英文版时 restoreEnglish 跳过覆写并清除旧版备份', afterHash === v239Hash && !fs.existsSync(sb.backupFile));
    } finally {
      sb.cleanup();
    }
  }

  // F12: ASAR 缺非核心原生文件优雅跳过、缺 preload 报错、pending 目录非空阻断
  {
    const sb = createTempSandbox('agy-f12-');
    try {
      createSyntheticAsar(sb.asarFile, {
        'dist/menu.js': null,
        'dist/updater.js': null,
        'dist/tray.js': null,
        'dist/main.js': null,
        'dist/ipcHandlers.js': null,
      });
      const { preloadOk, missingPreloadErr, pendingBlocked } = await withEnv(
        { ANTIGRAVITY_APP_DIR: sb.appDir, ANTIGRAVITY_I18N_DATA_DIR: sb.dataDir },
        async () => {
          return withQuietLog(async () => {
            await injectTranslation(sb.dataDir);
            const preload = asar.extractFile(sb.asarFile, 'dist/preload.js').toString('utf8');

            createSyntheticAsar(sb.asarFile, { 'dist/preload.js': null });
            let missingErr = false;
            try {
              await injectTranslation(sb.dataDir);
            } catch {
              missingErr = true;
            }

            createSyntheticAsar(sb.asarFile);
            const pendingDir = path.join(sb.appDir, '..', 'pending');
            fs.mkdirSync(pendingDir, { recursive: true });
            fs.writeFileSync(path.join(pendingDir, 'update.exe'), 'pending');
            let pendingErr = false;
            try {
              await injectTranslation(sb.dataDir);
            } catch (e) {
              pendingErr = /待安装更新|pending/i.test(String(e?.message || e));
            }
            return { preloadOk: preload.includes(INJECTION_START), missingPreloadErr: missingErr, pendingBlocked: pendingErr };
          });
        }
      );
      assert('F12: 缺失非核心原生文件时仍成功注入 dist/preload.js', preloadOk);
      assert('F12: 缺失核心 dist/preload.js 时明确报错中止', missingPreloadErr);
      assert('F12: 检测到 pending 更新目录非空时阻断注入', pendingBlocked);
    } finally {
      sb.cleanup();
    }
  }

  // F13 & F14 & F15: runtime-engine 畸形 RPC、缺 DOM 锚点、边界节点零抛错降级
  {
    const sb = createTempSandbox('agy-f13-');
    try {
      const { exports: rt } = loadRuntimeSandbox(paths.coreDir, sb.dataDir, paths.pluginRoot, {
        throwLocalStorage: true,
        fetchImpl: async () => { throw new Error('network down'); },
      });

      let quotaZeroThrow = true;
      let quotaChecks = false;
      try {
        const q1 = rt.parseQuotaSummary(null);
        const q2 = rt.parseQuotaSummary(undefined);
        const q3 = rt.parseQuotaSummary({});
        const q4 = rt.parseQuotaSummary({ groups: [null, { buckets: 'bad' }, { buckets: [{ modelOrAlias: 'g', remainingFraction: -1, resetTime: 'bad' }] }] });
        const q5 = rt.parseQuotaSummary({
          groups: [{
            displayName: 'Gemini',
            buckets: [{ bucketId: '5h', models: ['gemini-pro'], remainingFraction: 2, resetTime: '2000-01-01T00:00:00Z' }],
          }],
        });
        const q6 = rt.parseQuotaData({ clientData: { userStatus: { cascadeModelConfigData: { clientModelConfigs: [{ label: 'Gemini', disabled: true, quotaInfo: { remainingFraction: 0.5 } }] } } } });
        quotaChecks = q1 === null && q2 === null && q3 === null && q4 === null &&
          q5 !== null && q5.gemini && q5.gemini.pct === 100 && q5.gemini.reset === '已刷新' && q6 === null;
      } catch {
        quotaZeroThrow = false;
      }
      assert('F13: parseQuotaSummary / parseQuotaData 对畸形 RPC 零抛错并钳位/降级', quotaZeroThrow && quotaChecks);

      let tokenZeroThrow = true;
      let tokenChecks = false;
      try {
        const f1 = rt.formatTokenCount(NaN);
        const f2 = rt.formatTokenCount(-5);
        const f3 = rt.formatTokenCount(Infinity);
        const f4 = rt.formatTokenCount(1250);
        const agg = rt.aggregateGeneratorMetadata(null, [
          null,
          {},
          { chatModel: { usage: { inputTokens: 'NaN', outputTokens: -100, responseOutputTokens: Infinity } } },
          { chatModel: { usage: { inputTokens: 120, outputTokens: 30, cacheReadTokens: 10 } } },
        ]);
        tokenChecks = f1 === '0' && f2 === '0' && f3 === '0' && (f4 === '1.3K' || f4 === '1.2K') &&
          Number.isFinite(agg.totalTokens) && agg.totalTokens === 160;
      } catch {
        tokenZeroThrow = false;
      }
      assert('F14: formatTokenCount / aggregateGeneratorMetadata 畸形输入不传播 NaN 且零抛错', tokenZeroThrow && tokenChecks);

      let domZeroThrow = true;
      try {
        rt.initQuotaWidget();
        rt.initTokenWidget();
        const svgEl = { nodeType: 1, tagName: 'SVG', className: { baseVal: 'icon' }, childNodes: [], isContentEditable: false, getAttribute: () => null };
        rt.shouldSkipElement(svgEl);
        rt.translateNode(svgEl);
      } catch {
        domZeroThrow = false;
      }
      assert('F15: 缺 DOM 锚点/fetch 失败/localStorage 异常/SVG className 对象下零抛错降级', domZeroThrow);
    } finally {
      sb.cleanup();
    }
  }

  // F17: 空安装目录调用 scheduleRestart 返回 { ok: false } 且不派生子进程
  {
    const sb = createTempSandbox('agy-f17-');
    try {
      const { scheduleRestart } = await import('../server/i18n-core.mjs');
      const res = await withEnv({ ANTIGRAVITY_APP_DIR: sb.appDir, ANTIGRAVITY_I18N_DATA_DIR: sb.dataDir }, async () => {
        return scheduleRestart(sb.dataDir);
      });
      assert('F17: 宿主可执行文件缺失时 scheduleRestart 返回 { ok: false } 且不派生进程', res && res.ok === false && typeof res.output === 'string');
    } finally {
      sb.cleanup();
    }
  }

  // F20: 隐私过滤与发布产物无绝对路径/凭据泄漏
  {
    const sb = createTempSandbox('agy-f20-');
    try {
      const { exports: rt } = loadRuntimeSandbox(paths.coreDir, sb.dataDir, paths.pluginRoot);
      const rejectedSamples = [
        'User@example.com',
        'Visit https://example.com/path',
        'File at C:\\Users\\alice\\secret.txt',
        'Path /Users/alice/app',
        'This sentence is definitely way too long because it has far more than eighteen words inside a normal chat message body',
        '包含中文的文本',
      ];
      const allRejected = rejectedSamples.every((s) => rt.isSafeRuntimeUiCandidate(s) === false);
      const validAccepted = rt.isSafeRuntimeUiCandidate('Open Settings') === true;
      assert('F20: isSafeRuntimeUiCandidate 严格拦截邮箱/URL/路径/长句/中文', allRejected && validAccepted);

      const scanTargets = [
        path.join(paths.pluginRoot, 'app', 'dist', 'panel.html'),
        path.join(paths.pluginRoot, 'server', 'dist', 'server.mjs'),
      ].filter((f) => fs.existsSync(f));
      let leakFound = false;
      const leakRe = /(?:C:\\Users\\[^\\/"'\s]+|\/Users\/[^/"'\s]+|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,})/;
      for (const file of scanTargets) {
        if (leakRe.test(fs.readFileSync(file, 'utf8'))) {
          leakFound = true;
          break;
        }
      }
      assert('F20: 构建产物 panel.html / server.mjs 不含本机绝对路径与 API 凭据', !leakFound);
    } finally {
      sb.cleanup();
    }
  }

  // F21: MCP 全 13 工具契约、panel.html UI 元素、set_config/clear_user_cache/Zod 校验与 autoSyncIfNeeded 隔离验证
  {
    const serverDistPath = path.join(paths.pluginRoot, 'server', 'dist', 'server.mjs');
    if (fs.existsSync(serverDistPath)) {
      const sb = createTempSandbox('agy-f21-');
      try {
        createSyntheticAsar(sb.asarFile);
        const mcpRes = await new Promise((resolve) => {
          const child = spawn(process.execPath, [serverDistPath], {
            cwd: paths.pluginRoot,
            env: {
              ...process.env,
              ANTIGRAVITY_APP_DIR: sb.appDir,
              ANTIGRAVITY_I18N_DATA_DIR: sb.dataDir,
            },
            stdio: ['pipe', 'pipe', 'pipe'],
          });
          let stdoutBuf = '';
          const responses = new Map();
          const timer = setTimeout(() => {
            try { child.kill(); } catch {}
            resolve({ ok: false, reason: 'timeout', responses });
          }, 10000);

          function send(obj) {
            child.stdin.write(JSON.stringify(obj) + '\n');
          }

          child.stdout.on('data', (chunk) => {
            stdoutBuf += chunk.toString('utf8');
            const lines = stdoutBuf.split(/\r?\n/);
            stdoutBuf = lines.pop() || '';
            for (const line of lines) {
              const t = line.trim();
              if (!t) continue;
              try {
                const msg = JSON.parse(t);
                if (msg.id) responses.set(msg.id, msg);
                if (msg.id === 1) {
                  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
                  send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
                  send({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'ui://antigravity-cn/panel.html' } });
                  send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'set_config', arguments: { showQuotaWidget: true } } });
                  send({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'set_config', arguments: { pluginUpdateMode: 'invalid-mode' } } });
                  send({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'clear_user_cache', arguments: { scope: 'missed' } } });
                }
                if (responses.has(2) && responses.has(3) && responses.has(4) && responses.has(5) && responses.has(6)) {
                  clearTimeout(timer);
                  try { child.kill(); } catch {}
                  resolve({ ok: true, responses });
                }
              } catch {}
            }
          });
          child.on('error', (err) => { clearTimeout(timer); resolve({ ok: false, reason: err.message }); });
          send({
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'f21-contract', version: '1.0.0' } },
          });
        });

        const expectedTools = [
          'open_i18n_panel', 'get_status', 'set_config', 'apply_translation', 'scan_updates',
          'run_review', 'restore_english', 'auto_sync_now', 'sync_cloud_dict',
          'clear_user_cache', 'check_plugin_update', 'apply_plugin_update', 'restart_app',
        ].sort();
        const listedTools = (mcpRes.responses?.get(2)?.result?.tools || []).map((t) => t.name).sort();
        assert('F21: MCP tools/list 精确注册全部 13 个工具', mcpRes.ok && JSON.stringify(listedTools) === JSON.stringify(expectedTools));

        const panelHtml = mcpRes.responses?.get(3)?.result?.contents?.[0]?.text || '';
        const requiredIds = [
          'btn-apply', 'btn-sync-cloud', 'btn-restart', 'btn-scan', 'btn-check-update',
          'btn-clear-user-dict', 'btn-review', 'btn-restore', 'btn-refresh', 'btn-copy-prompt',
          'enable-i18n-toggle', 'auto-toggle', 'quota-toggle', 'token-toggle',
          'collect-missed-toggle', 'plugin-update-toggle',
        ];
        assert('F21: panel.html 内联资源包含全部 16 个核心按钮与开关 ID', requiredIds.every((id) => panelHtml.includes(id)));

        const cfgPersisted = fs.existsSync(path.join(sb.dataDir, 'config.json')) &&
          JSON.parse(fs.readFileSync(path.join(sb.dataDir, 'config.json'), 'utf8')).showQuotaWidget === true;
        const invalidEnumRejected = Boolean(mcpRes.responses?.get(5)?.error || mcpRes.responses?.get(5)?.result?.isError);
        assert('F21: set_config 持久生效且 Zod 拒绝非法 pluginUpdateMode', cfgPersisted && invalidEnumRejected);

        fs.writeFileSync(path.join(sb.dataDir, 'user-dictionary.json'), JSON.stringify({ KeepMe: '保留' }), 'utf8');
        fs.writeFileSync(path.join(sb.dataDir, 'runtime-missed.json'), JSON.stringify(['DropMe']), 'utf8');
        const beforeAsarHash = crypto.createHash('sha256').update(fs.readFileSync(sb.asarFile)).digest('hex');
        const syncRes = await withEnv({ ANTIGRAVITY_APP_DIR: sb.appDir, ANTIGRAVITY_I18N_DATA_DIR: sb.dataDir }, async () => {
          return autoSyncIfNeeded({ force: false, dataDirArg: sb.dataDir });
        });
        const afterAsarHash = crypto.createHash('sha256').update(fs.readFileSync(sb.asarFile)).digest('hex');
        assert('F21: autoCheckAndApply=false 时 autoSyncIfNeeded 不修改 ASAR', syncRes.changed === false && beforeAsarHash === afterAsarHash);
      } finally {
        sb.cleanup();
      }
    }
  }

  // F01: 截断/非对象 config.json 与 state.json 容错与安全写回
  {
    const sb = createTempSandbox('agy-f01-');
    try {
      createSyntheticAsar(sb.asarFile);
      const cfgPath = path.join(sb.dataDir, 'config.json');
      const statePath = path.join(sb.dataDir, 'state.json');
      let allOk = true;
      for (const bad of ['{"a":', '', 'null', '[]', '123']) {
        fs.writeFileSync(cfgPath, bad, 'utf8');
        fs.writeFileSync(statePath, bad, 'utf8');
        await withEnv({ ANTIGRAVITY_APP_DIR: sb.appDir, ANTIGRAVITY_I18N_DATA_DIR: sb.dataDir }, async () => {
          const cfg = readConfig(sb.dataDir);
          const st = readState(sb.dataDir);
          const status = getStatus(sb.dataDir);
          if (!cfg || typeof cfg.enableTranslation !== 'boolean' || !st || typeof st !== 'object' || !status) {
            allOk = false;
          }
        });
      }
      fs.writeFileSync(statePath, 'null', 'utf8');
      await withEnv({ ANTIGRAVITY_APP_DIR: sb.appDir, ANTIGRAVITY_I18N_DATA_DIR: sb.dataDir }, async () => {
        await withQuietLog(async () => {
          await restoreEnglish(sb.dataDir);
        });
      });
      const afterState = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      assert('F01: 截断/非对象 config/state 安全回退且 restoreEnglish 不因 null state 崩溃', allOk && afterState && typeof afterState === 'object' && !Array.isArray(afterState));
    } finally {
      sb.cleanup();
    }
  }

  // F02: 损坏 user-dictionary / user-skill-prefixes / runtime-missed 容错
  {
    const sb = createTempSandbox('agy-f02-');
    try {
      createSyntheticAsar(sb.asarFile);
      fs.writeFileSync(path.join(sb.dataDir, 'user-dictionary.json'), '["not-an-object"]', 'utf8');
      fs.writeFileSync(path.join(sb.dataDir, 'user-skill-prefixes.json'), '{"not":"array"}', 'utf8');
      fs.writeFileSync(path.join(sb.dataDir, 'runtime-missed.json'), '{"broken":', 'utf8');
      let ok = false;
      await withEnv({ ANTIGRAVITY_APP_DIR: sb.appDir, ANTIGRAVITY_I18N_DATA_DIR: sb.dataDir }, async () => {
        const st = getStatus(sb.dataDir);
        const code = buildInjectionCode(paths.coreDir, sb.dataDir, paths.pluginRoot);
        new vm.Script(code.slice(code.indexOf(INJECTION_START)), { filename: 'f02-check.js' });
        ok = Boolean(st && st.envHealth);
      });
      assert('F02: 损坏/类型错位用户词库与漏词 JSON 容错降级并生成合法脚本', ok);
    } finally {
      sb.cleanup();
    }
  }

  // F03: 损坏或错配 backup-meta.json 必须拒绝恢复
  {
    const sb = createTempSandbox('agy-f03-');
    try {
      createSyntheticAsar(sb.asarFile);
      createSyntheticAsar(sb.backupFile);
      const mockPaths = {
        asarFile: sb.asarFile,
        backupFile: sb.backupFile,
        backupMetaFile: path.join(sb.dataDir, 'backup-meta.json'),
      };
      fs.writeFileSync(mockPaths.backupMetaFile, '{"originalSha256":', 'utf8');
      const r1 = canRestoreFromBackup(mockPaths);
      fs.writeFileSync(mockPaths.backupMetaFile, JSON.stringify({ appVersion: '2.39.0', originalSha256: '0'.repeat(64), size: 123 }), 'utf8');
      const r2 = canRestoreFromBackup(mockPaths);
      assert('F03: 截断或错配 backup-meta.json 必须拒绝放行', r1.ok === false && r1.reason === 'corrupted_backup_meta' && r2.ok === false);
    } finally {
      sb.cleanup();
    }
  }

  // F05: 5 种损坏备份原因精准拒绝并降级流式逆向剥离全部 4 类注入
  {
    const sb = createTempSandbox('agy-f05-');
    try {
      createSyntheticAsar(sb.asarFile);
      const mockPaths = {
        asarFile: sb.asarFile,
        backupFile: sb.backupFile,
        backupMetaFile: path.join(sb.dataDir, 'backup-meta.json'),
      };
      const rNoBak = canRestoreFromBackup(mockPaths);

      fs.writeFileSync(sb.backupFile, 'tiny', 'utf8');
      const rSmall = canRestoreFromBackup(mockPaths);

      await withEnv({ ANTIGRAVITY_APP_DIR: sb.appDir, ANTIGRAVITY_I18N_DATA_DIR: sb.dataDir }, async () => {
        await withQuietLog(async () => {
          await injectTranslation(sb.dataDir);
        });
      });
      fs.copyFileSync(sb.asarFile, sb.backupFile);
      const rNotPristine = canRestoreFromBackup(mockPaths);

      createSyntheticAsar(sb.backupFile, {
        'package.json': JSON.stringify({ name: 'antigravity', version: '2.38.0', main: 'dist/main.js' }),
      });
      const rVer = canRestoreFromBackup(mockPaths);

      createSyntheticAsar(sb.backupFile);
      fs.writeFileSync(mockPaths.backupMetaFile, JSON.stringify({ appVersion: '2.39.0', originalSha256: 'f'.repeat(64) }), 'utf8');
      const rSha = canRestoreFromBackup(mockPaths);

      await withEnv({ ANTIGRAVITY_APP_DIR: sb.appDir, ANTIGRAVITY_I18N_DATA_DIR: sb.dataDir }, async () => {
        await withQuietLog(async () => {
          await restoreEnglish(sb.dataDir);
        });
      });
      const strippedPreload = asar.extractFile(sb.asarFile, 'dist/preload.js').toString('utf8');
      const strippedIpc = asar.extractFile(sb.asarFile, 'dist/ipcHandlers.js').toString('utf8');
      const strippedMenu = asar.extractFile(sb.asarFile, 'dist/menu.js').toString('utf8');
      const strippedUpdater = asar.extractFile(sb.asarFile, 'dist/updater.js').toString('utf8');

      assert(
        'F05: 5 种损坏备份均被拒绝且逆向剥离清除全部 4 类注入',
        rNoBak.reason === 'no_backup' &&
        rSmall.reason === 'backup_too_small' &&
        rNotPristine.reason === 'backup_not_pristine' &&
        String(rVer.reason).startsWith('version_mismatch') &&
        rSha.reason === 'sha256_mismatch' &&
        !strippedPreload.includes(INJECTION_START) &&
        !strippedIpc.includes('Antigravity I18n Host Bridge') &&
        !strippedMenu.includes('_menuI18n') &&
        !strippedUpdater.includes('Antigravity Updater Bridge')
      );
    } finally {
      sb.cleanup();
    }
  }

  // F07: replaceFileAtomic 在 EBUSY/EPERM 下的默认拒绝与 Windows 宿主占用降级保护
  {
    const sb = createTempSandbox('agy-f07-');
    try {
      const target = path.join(sb.resourcesDir, 'live.bin');
      const tmp = path.join(sb.resourcesDir, 'live.bin.tmp.1');
      fs.writeFileSync(target, 'ORIGINAL_CONTENT', 'utf8');
      fs.writeFileSync(tmp, 'NEW_CONTENT', 'utf8');

      const origRename = fs.renameSync;
      const origCopy = fs.copyFileSync;
      let calls = 0;
      fs.renameSync = () => {
        calls++;
        const err = new Error('EBUSY mock');
        err.code = 'EBUSY';
        throw err;
      };
      let blockedErr = false;
      try {
        replaceFileAtomic(tmp, target, { retries: 2, baseDelayMs: 5 });
      } catch (e) {
        blockedErr = /占用|关闭/.test(String(e?.message || e));
      } finally {
        fs.renameSync = origRename;
      }

      // allowLockedCopyFallback: true 成功降级场景
      const tmp2 = path.join(sb.resourcesDir, 'live.bin.tmp.2');
      fs.writeFileSync(tmp2, 'UPDATED_OK', 'utf8');
      fs.renameSync = () => {
        const err = new Error('EPERM mock');
        err.code = 'EPERM';
        throw err;
      };
      let fallbackOk = false;
      try {
        replaceFileAtomic(tmp2, target, { retries: 1, baseDelayMs: 5, allowLockedCopyFallback: true });
        fallbackOk = fs.readFileSync(target, 'utf8') === 'UPDATED_OK' && !fs.existsSync(tmp2);
      } finally {
        fs.renameSync = origRename;
      }

      // allowLockedCopyFallback: true 双失败时不损坏目标并清理 tmp
      const tmp3 = path.join(sb.resourcesDir, 'live.bin.tmp.3');
      fs.writeFileSync(tmp3, 'SHOULD_NOT_WRITE', 'utf8');
      fs.renameSync = () => { const e = new Error('EPERM'); e.code = 'EPERM'; throw e; };
      fs.copyFileSync = () => { const e = new Error('EBUSY'); e.code = 'EBUSY'; throw e; };
      let bothFailedClean = false;
      try {
        replaceFileAtomic(tmp3, target, { retries: 1, baseDelayMs: 5, allowLockedCopyFallback: true });
      } catch (e) {
        bothFailedClean = /独占占用|关闭/.test(String(e?.message || e)) &&
          fs.readFileSync(target, 'utf8') === 'UPDATED_OK' &&
          !fs.existsSync(tmp3);
      } finally {
        fs.renameSync = origRename;
        fs.copyFileSync = origCopy;
      }

      assert(
        'F07: replaceFileAtomic 默认不覆写占用目标，allowLockedCopyFallback 降级与双失败保护正常',
        blockedErr && calls === 3 && !fs.existsSync(tmp) && fallbackOk && bothFailedClean
      );
    } finally {
      sb.cleanup();
    }
  }

  // F08 & F09: 词库原型污染隔离 & 边界逃逸 / XSS 防护
  {
    const sb = createTempSandbox('agy-f08-');
    try {
      fs.writeFileSync(
        path.join(sb.dataDir, 'user-dictionary.json'),
        JSON.stringify({
          __proto__: { polluted: 'yes' },
          constructor: 'bad',
          prototype: 'bad',
          toString: 'bad',
          SafeKey: '安全键',
          EscapeTest: '</script>*/;throw 1;// --- End Injection --- $$&$\'<img src=x onerror=alert(1)>',
        }),
        'utf8'
      );
      const code = buildInjectionCode(paths.coreDir, sb.dataDir, paths.pluginRoot);
      const firstEnd = code.indexOf('// --- End Injection ---');
      const hasOnlyTrailingEnd = firstEnd === code.lastIndexOf('// --- End Injection ---') && firstEnd > code.length - 40;
      const { exports: rt } = loadRuntimeSandbox(paths.coreDir, sb.dataDir, paths.pluginRoot);
      const noPollution = ({}).polluted === undefined &&
        rt.translateText('toString') === 'toString' &&
        rt.translateText('constructor') === 'constructor' &&
        rt.translateText('SafeKey') === '安全键';
      const engineSrc = fs.readFileSync(path.join(paths.coreDir, 'runtime-engine.js'), 'utf8');
      const innerMatches = engineSrc.match(/\.innerHTML\s*=\s*[^;\n]+/g) || [];
      const noUnsafeInnerHtml = innerMatches.every((m) => /=\s*(?:''|"")\s*$/.test(m));
      assert('F08/F09: 原型污染隔离、// --- End Injection --- 边界转义及无非空 innerHTML', noPollution && hasOnlyTrailingEnd && noUnsafeInnerHtml);
    } finally {
      sb.cleanup();
    }
  }

  // F10 & F11: asar-lite 路径穿越拦截与畸形头/篡改块校验
  {
    const sb = createTempSandbox('agy-f10-');
    try {
      let traversalBlocked = false;
      try {
        asar.extractFile(createSyntheticAsar(sb.asarFile), '../escape.txt');
      } catch (e) {
        traversalBlocked = /Unsafe ASAR/.test(String(e?.message || e));
      }
      let protoBlocked = false;
      try {
        asar.patchAsarFiles(sb.asarFile, { '__proto__/pwn': 'x' }, path.join(sb.resourcesDir, 'out.asar'));
      } catch (e) {
        protoBlocked = /Unsafe ASAR/.test(String(e?.message || e));
      }

      const tinyAsar = path.join(sb.resourcesDir, 'tiny.asar');
      fs.writeFileSync(tinyAsar, Buffer.alloc(8, 0));
      let tinyRejected = false;
      try { asar.readHeader(tinyAsar); } catch { tinyRejected = true; }

      const corruptAsar = path.join(sb.resourcesDir, 'corrupt.asar');
      createSyntheticAsar(corruptAsar, { 'dist/preload.js': 'console.log("hello");\n' }, { minSize: 4096 });
      const { dataOffset } = asar.readHeader(corruptAsar);
      const rawBuf = fs.readFileSync(corruptAsar);
      rawBuf[dataOffset + 2] ^= 0xff;
      fs.writeFileSync(corruptAsar, rawBuf);
      const verifyCorrupt = asar.verifyAsarIntegrity(corruptAsar);

      assert(
        'F10/F11: asar-lite 拦截路径穿越/原型键并检出畸形头与字节篡改',
        traversalBlocked && protoBlocked && tinyRejected && !verifyCorrupt.ok
      );
    } finally {
      sb.cleanup();
    }
  }

  // F18 & F19: 在线更新本地 127.0.0.1 mock 故障矩阵 + 脏 git 拒拉 + .data 保留
  {
    const sb = createTempSandbox('agy-f18-');
    let server = null;
    try {
      let routeMode = 'rate_limit_atom';
      const zipContent = Buffer.from('PK_NOT_REAL_ZIP_JUST_FOR_HASH');
      const goodHash = crypto.createHash('sha256').update(zipContent).digest('hex');

      server = http.createServer((req, res) => {
        const u = req.url || '';
        if (u.includes('/releases/latest')) {
          if (routeMode === 'rate_limit_atom') {
            res.writeHead(403);
            res.end('rate limited');
            return;
          }
          if (routeMode === 'not_found_tags') {
            res.writeHead(404);
            res.end('not found');
            return;
          }
          if (routeMode === 'bad_json') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end('{invalid');
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ tag_name: 'v9.9.9', body: 'test release' }));
          return;
        }
        if (u.includes('releases.atom')) {
          if (routeMode === 'bad_json') {
            res.writeHead(500);
            res.end('err');
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/atom+xml' });
          res.end('<feed><entry><link href="https://github.com/MightyNight/Antigravity-CN/releases/tag/v4.1.0"/></entry></feed>');
          return;
        }
        if (u.includes('/tags?')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify([{ name: 'v4.2.0' }]));
          return;
        }
        if (u.endsWith('Antigravity-CN-v9.9.9.zip')) {
          res.writeHead(200);
          res.end(zipContent);
          return;
        }
        if (u.endsWith('SHA256SUMS.txt')) {
          res.writeHead(200);
          res.end(`${'0'.repeat(64)}  Antigravity-CN-v9.9.9.zip\n`);
          return;
        }
        res.writeHead(404);
        res.end('not found');
      });

      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const port = server.address().port;
      const baseEnv = {
        ...process.env,
        ANTIGRAVITY_UPDATE_TEST_BASE_URL: `http://127.0.0.1:${port}`,
      };
      const scriptPath = path.join(paths.pluginRoot, 'scripts', 'check-update.mjs');

      const runUpd = async (extraArgs) => {
        const { stdout } = await execFileAsync(process.execPath, [scriptPath, ...extraArgs], {
          env: baseEnv,
          encoding: 'utf8',
          timeout: 10000,
        });
        return JSON.parse(stdout);
      };

      routeMode = 'rate_limit_atom';
      const atomOut = await runUpd(['--dir', sb.root, '--current', '1.0.0', '--force', '--json']);
      routeMode = 'not_found_tags';
      const tagOut = await runUpd(['--dir', sb.root, '--current', '1.0.0', '--force', '--json']);
      routeMode = 'bad_json';
      const errOut = await runUpd(['--dir', sb.root, '--current', '1.0.0', '--force', '--json']);
      const disabledOut = await runUpd(['--dir', sb.root, '--mode', 'off', '--json']);

      routeMode = 'sha_mismatch';
      const shaOut = await runUpd(['--dir', sb.root, '--current', '1.0.0', '--apply', '--json']);

      const runRes = runScript('../evil.mjs', sb.dataDir);

      assert(
        'F18/F19: check-update 降级 Atom/Tags、非法 JSON 离线退出、SHA256 错配拒装及 runScript 白名单拦截',
        atomOut.latestVersion === '4.1.0' &&
        tagOut.latestVersion === '4.2.0' &&
        errOut.status === 'offline_or_skipped' &&
        disabledOut.status === 'disabled' &&
        shaOut.updated === false &&
        /SHA-256/.test(shaOut.message || '') &&
        runRes.ok === false &&
        /未授权/.test(runRes.output)
      );
    } finally {
      if (server) server.close();
      sb.cleanup();
    }
  }

  // F16: 冷重启脚本构造安全性静态校验（含空格/单双引号/$()/反引号/换行符，绝不执行 kill）
  {
    const trickyPaths = [
      'C:\\Users\\O\'Brien\\My "App"\\Antigravity.exe',
      'C:\\Program Files\\$($calc)`test` & dir\\Antigravity.exe',
    ];
    let f16Ok = true;
    for (const p of trickyPaths) {
      const code = buildWindowsRestartHelperCjs({
        reqPath: 'C:\\Temp\\My "Req"\\restart-request.json',
        exePath: p,
        appDir: path.dirname(p),
        logPath: 'C:\\Temp\\restart.log',
        selfPath: 'C:\\Temp\\restart-helper.cjs',
        nonce: 'f16-nonce',
      });
      try {
        new vm.Script(code, { filename: 'f16-helper.cjs' });
      } catch {
        f16Ok = false;
      }
      if (
        code.includes('taskkill /F /T') ||
        code.includes("'/F', '/T'") ||
        !code.includes('delete cleanEnv.ELECTRON_RUN_AS_NODE') ||
        !code.includes('NONCE=')
      ) {
        f16Ok = false;
      }
    }
    const i18nCoreSrc = fs.readFileSync(path.join(paths.pluginRoot, 'server', 'i18n-core.mjs'), 'utf8');
    const unixExcludesSelf = i18nCoreSrc.includes('p !== selfPid') && i18nCoreSrc.includes('/[\\r\\n"]/.test(exePath)');
    assert('F16: 冷重启脚本含特殊字符路径静态语法有效、清除 ELECTRON_RUN_AS_NODE 且 Unix 排除自身 PID', f16Ok && unixExcludesSelf);
  }

  // i18n 覆盖与分片/总词库一致性回归断言
  {
    const sb = createTempSandbox('agy-i18n-');
    try {
      const mergedShards = {};
      let shardConflicts = 0;
      for (const s of DICT_SHARDS) {
        const obj = JSON.parse(fs.readFileSync(path.join(paths.coreDir, 'dict', s), 'utf8'));
        for (const [k, v] of Object.entries(obj)) {
          if (Object.prototype.hasOwnProperty.call(mergedShards, k) && mergedShards[k] !== v) {
            shardConflicts++;
          }
          mergedShards[k] = v;
        }
      }
      const flat = JSON.parse(fs.readFileSync(path.join(paths.coreDir, 'dictionary.json'), 'utf8'));
      const shardKeys = Object.keys(mergedShards);
      const flatKeys = Object.keys(flat);
      const parityOk =
        shardConflicts === 0 &&
        shardKeys.length === flatKeys.length &&
        shardKeys.every((k) => flat[k] === mergedShards[k]);

      const { exports: rt } = loadRuntimeSandbox(paths.coreDir, sb.dataDir, paths.pluginRoot);
      const trOk =
        rt.translateText('Send feedback or report a problem.') === '发送反馈或报告问题。' &&
        rt.translateText('Free') === '免费' &&
        rt.translateText('New Window') === '新建窗口' &&
        ['Catppuccin', 'Everforest', 'Vesper', 'Arlo'].every(
          (name) => isNonTranslatableProperNoun(name) && rt.translateText(name) === name
        );
      assert('i18n 质检: 6 分片与 dictionary.json 100% 一致，补全漏词与主题专有名词保护生效', parityOk && trOk);
    } finally {
      sb.cleanup();
    }
  }

  // F22: 全量脚本与 PowerShell AST 语法校验
  {
    let psOk = true;
    if (process.platform === 'win32') {
      try {
        const psCmd = `$t1=$null;$e1=$null;[System.Management.Automation.Language.Parser]::ParseFile('${path.join(paths.pluginRoot, 'install.ps1').replace(/'/g, "''")}',[ref]$t1,[ref]$e1)|Out-Null;$t2=$null;$e2=$null;[System.Management.Automation.Language.Parser]::ParseFile('${path.join(paths.pluginRoot, 'scripts', 'ensure-node.ps1').replace(/'/g, "''")}',[ref]$t2,[ref]$e2)|Out-Null;if($e1.Count -gt 0 -or $e2.Count -gt 0){exit 1}`;
        await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psCmd], { timeout: 10000 });
      } catch {
        psOk = false;
      }
    }
    assert('F22: install.ps1 与 scripts/ensure-node.ps1 PowerShell AST 语法零错误', psOk);
  }

  // F23: 跨语言/跨系统脚本编码与换行符防御校验 (.bat CRLF 无 BOM + chcp 65001, .ps1 UTF-8 BOM CRLF, .sh LF 无 BOM)
  {
    const gitAttrPath = path.join(paths.pluginRoot, '.gitattributes');
    const gitAttr = fs.existsSync(gitAttrPath) ? fs.readFileSync(gitAttrPath, 'utf8') : '';
    const attrOk = /\*\.bat\s+text\s+eol=crlf/.test(gitAttr) && /\*\.sh\s+text\s+eol=lf/.test(gitAttr);

    const batFiles = [];
    const walkScripts = (dir, depth = 0) => {
      if (depth > 3 || !fs.existsSync(dir)) return;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === 'node_modules' || e.name === '.git' || e.name === '.data' || e.name === 'dist') continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walkScripts(full, depth + 1);
        else if (/\.bat$/i.test(e.name)) batFiles.push(full);
      }
    };
    walkScripts(paths.pluginRoot);

    const batOk = batFiles.length > 0 && batFiles.every((f) => {
      const buf = fs.readFileSync(f);
      const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
      if (hasBom) return false;
      for (let i = 0; i < buf.length; i++) {
        if (buf[i] === 0x0a && (i === 0 || buf[i - 1] !== 0x0d)) return false;
      }
      const txt = buf.toString('utf8');
      const chcpIdx = txt.search(/chcp\s+65001/i);
      const nonAsciiIdx = txt.search(/[^\x00-\x7f]/);
      return chcpIdx >= 0 && (nonAsciiIdx === -1 || chcpIdx < nonAsciiIdx);
    });

    const psFiles = [
      path.join(paths.pluginRoot, 'install.ps1'),
      path.join(paths.pluginRoot, 'scripts', 'ensure-node.ps1'),
    ];
    const psEncOk = psFiles.every((f) => {
      if (!fs.existsSync(f)) return false;
      const buf = fs.readFileSync(f);
      const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
      if (!hasBom) return false;
      for (let i = 3; i < buf.length; i++) {
        if (buf[i] === 0x0a && buf[i - 1] !== 0x0d) return false;
      }
      return true;
    });

    const shBuf = fs.readFileSync(path.join(paths.pluginRoot, 'install.sh'));
    const shOk = !(shBuf.length >= 3 && shBuf[0] === 0xef && shBuf[1] === 0xbb && shBuf[2] === 0xbf) && !shBuf.includes(0x0d);

    assert('F23: .gitattributes 与 .bat(CRLF无BOM+chcp65001)/.ps1(UTF-8 BOM CRLF)/.sh(LF无BOM) 跨语言编码规范全部合规', attrOk && batOk && psEncOk && shOk);
  }
}
