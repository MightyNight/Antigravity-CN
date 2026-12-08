import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  registerAppTool,
  registerAppResource,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import {
  resolvePaths,
  getStatus,
  writeConfig,
  runScript,
  autoSyncIfNeeded,
  scheduleRestart,
  clearIncrementalData,
} from './i18n-core.mjs';

function parseDataDirArg() {
  const arg = process.argv.find((a) => a.startsWith('--data_dir='));
  return arg ? arg.slice('--data_dir='.length) : undefined;
}

const dataDirArg = parseDataDirArg();
const { pluginRoot: rootDir } = resolvePaths(dataDirArg);
const APP_URI = 'ui://antigravity-cn/panel.html';
const panelHtmlPath = path.join(rootDir, 'app', 'dist', 'panel.html');

const server = new McpServer({
  name: 'Antigravity-CN',
  version: '4.0.0',
});

registerAppResource(
  server,
  'Antigravity-CN Control Panel',
  APP_URI,
  { mimeType: RESOURCE_MIME_TYPE },
  async () => {
    let html = '<!doctype html><html lang="zh-CN"><body style="font-family:sans-serif;padding:24px;"><h3>Antigravity-CN 控制面板未构建</h3><p>缺少 app/dist/panel.html，请在插件目录运行 <code>npm run build</code> 后重试。</p></body></html>';
    if (fs.existsSync(panelHtmlPath)) {
      html = fs.readFileSync(panelHtmlPath, 'utf8');
    }
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: html,
        },
      ],
    };
  }
);

registerAppTool(
  server,
  'open_i18n_panel',
  {
    title: 'Antigravity-CN',
    description: '打开 Antigravity-CN 控制中心，查看汉化状态、开启自动更新覆盖与左侧栏额度进度条、应用汉化或扫描新版本未翻译词条。',
    inputSchema: {},
    _meta: {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'global', title: 'Antigravity-CN' },
        ],
      },
    },
  },
  async () => {
    const syncRes = autoSyncIfNeeded({ dataDirArg, force: false });
    const status = syncRes.status;
    return {
      content: [
        {
          type: 'text',
          text: `Antigravity (${status.appVersion || 'unknown'}) 汉化状态: ${status.isInjected ? '已汉化' : '未汉化'}，自动更新覆盖: ${status.autoCheckAndApply ? '已开启' : '未开启'}`,
        },
      ],
      structuredContent: {
        status,
        restartRequired: Boolean(syncRes.restartRequired),
        log: syncRes.changed ? syncRes.log : '面板已加载，当前状态已刷新。',
      },
    };
  }
);

registerAppTool(
  server,
  'get_status',
  {
    title: '获取汉化状态',
    description: '读取当前 Antigravity 版本、汉化注入状态、自动同步配置与最近扫描结果。',
    inputSchema: {},
    _meta: { ui: { visibility: ['app'] } },
  },
  async () => {
    const status = getStatus(dataDirArg);
    return {
      content: [{ type: 'text', text: JSON.stringify(status) }],
      structuredContent: { status },
    };
  }
);

registerAppTool(
  server,
  'set_config',
  {
    title: '保存插件配置',
    description: '设置自动更新覆盖、左侧栏底部额度显示、免还原中英切换与运行期漏词捕获开关。',
    inputSchema: {
      autoCheckAndApply: z.boolean().optional(),
      showQuotaWidget: z.boolean().optional(),
      showTokenWidget: z.boolean().optional(),
      enableTranslation: z.boolean().optional(),
      collectMissedUi: z.boolean().optional(),
      pluginUpdateMode: z.enum(['notify', 'silent', 'off']).optional(),
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  async ({ autoCheckAndApply, showQuotaWidget, showTokenWidget, enableTranslation, collectMissedUi, pluginUpdateMode }) => {
    const { dataDir } = resolvePaths(dataDirArg);
    const patch = {};
    if (typeof autoCheckAndApply === 'boolean') patch.autoCheckAndApply = autoCheckAndApply;
    if (typeof showQuotaWidget === 'boolean') patch.showQuotaWidget = showQuotaWidget;
    if (typeof showTokenWidget === 'boolean') patch.showTokenWidget = showTokenWidget;
    if (typeof enableTranslation === 'boolean') patch.enableTranslation = enableTranslation;
    if (typeof collectMissedUi === 'boolean') patch.collectMissedUi = collectMissedUi;
    if (pluginUpdateMode) patch.pluginUpdateMode = pluginUpdateMode;
    writeConfig(dataDir, patch);

    const status = getStatus(dataDirArg);
    const logs = [];
    if (typeof autoCheckAndApply === 'boolean') {
      logs.push(`已${autoCheckAndApply ? '开启' : '关闭'}「自动检查更新并覆盖应用」。`);
    }
    if (typeof showQuotaWidget === 'boolean') {
      logs.push(`已${showQuotaWidget ? '开启' : '关闭'}「左侧栏底部额度显示（双行进度条）」，约 1.5 秒内实时生效（无需重启）。`);
    }
    if (typeof showTokenWidget === 'boolean') {
      logs.push(`已${showTokenWidget ? '开启' : '关闭'}「对话框顶部 Token 消耗显示」，约 1.5 秒内实时生效（无需重启）。`);
    }
    if (typeof enableTranslation === 'boolean') {
      logs.push(`已${enableTranslation ? '启用' : '暂停'}「中文界面翻译（免还原实时热切换）」，约 2 秒内原地切换（无需重启）。`);
    }
    if (typeof collectMissedUi === 'boolean') {
      logs.push(`已${collectMissedUi ? '开启' : '关闭'}「运行期漏词精准捕获（随用随补）」，已实时生效。`);
    }
    if (pluginUpdateMode) {
      logs.push(`已将「插件在线更新提醒」设为：${pluginUpdateMode === 'off' ? '关闭' : pluginUpdateMode === 'silent' ? '静默自动更新' : '通知提醒'}。`);
    }

    return {
      content: [{ type: 'text', text: JSON.stringify(patch) }],
      structuredContent: {
        status,
        restartRequired: false,
        log: logs.join('\n'),
      },
    };
  }
);

registerAppTool(
  server,
  'apply_translation',
  {
    title: '一键自检补译并应用汉化',
    description: '自检新版本与插件/技能漏词，自动完成 0 Token 补译写入按需词库并注入 app.asar。',
    inputSchema: {},
    _meta: { ui: { visibility: ['app'] } },
  },
  async () => {
    const logs = [];
    runScript('scan.mjs', dataDirArg);
    let status = getStatus(dataDirArg);
    const missingBefore = status.untranslatedReport?.untranslatedCount ?? 0;

    if (missingBefore > 0) {
      logs.push(`=== [1/4] 检测到 ${missingBefore} 条未汉化内容，正在执行 0 Token 自动补译 ===`);
      const trRes = runScript('auto-translate.mjs', dataDirArg);
      logs.push(trRes.output || '自动补译完成。');
    } else {
      logs.push('=== [1/4] 自检完成：当前无新增未翻译词条 ===');
    }

    logs.push('\n=== [2/4] 正在注入最新核心 + 按需增量词库到 app.asar ===');
    const injectRes = runScript('inject.mjs', dataDirArg);
    logs.push(injectRes.output);

    if (!injectRes.ok) {
      status = getStatus(dataDirArg);
      return {
        isError: true,
        content: [{ type: 'text', text: logs.join('\n') }],
        structuredContent: {
          status,
          restartRequired: false,
          log: logs.join('\n'),
        },
      };
    }

    logs.push('\n=== [3/4] 正在刷新复检报告 ===');
    runScript('scan.mjs', dataDirArg);
    status = getStatus(dataDirArg);
    const missingAfter = status.untranslatedReport?.untranslatedCount ?? 0;
    logs.push(`复检完成：剩余未翻译 ${missingAfter} 项（可点击「🔄 重启 Antigravity」立即生效）。`);

    return {
      isError: false,
      content: [{ type: 'text', text: logs.join('\n') }],
      structuredContent: {
        status,
        restartRequired: true,
        log: logs.join('\n'),
      },
    };
  }
);

registerAppTool(
  server,
  'scan_updates',
  {
    title: '扫描新增英文词条',
    description: '执行 core/scan.mjs 检测当前版本是否存在尚未翻译的英文界面词条。',
    inputSchema: {},
    _meta: { ui: { visibility: ['app'] } },
  },
  async () => {
    const res = runScript('scan.mjs', dataDirArg);
    const status = getStatus(dataDirArg);
    return {
      isError: !res.ok,
      content: [{ type: 'text', text: res.output }],
      structuredContent: {
        status,
        log: res.output,
      },
    };
  }
);

registerAppTool(
  server,
  'run_review',
  {
    title: '运行对抗性审查',
    description: '执行 core/review.mjs 验证防假死、性能与还原无损测试。',
    inputSchema: {},
    _meta: { ui: { visibility: ['app'] } },
  },
  async () => {
    const res = runScript('review.mjs', dataDirArg);
    const status = getStatus(dataDirArg);
    return {
      isError: !res.ok,
      content: [{ type: 'text', text: res.output }],
      structuredContent: {
        status,
        log: res.output,
      },
    };
  }
);

registerAppTool(
  server,
  'restore_english',
  {
    title: '还原官方英文版',
    description: '执行 core/restore.mjs 恢复官方纯净英文 app.asar。',
    inputSchema: {},
    _meta: { ui: { visibility: ['app'] } },
  },
  async () => {
    const res = runScript('restore.mjs', dataDirArg);
    const status = getStatus(dataDirArg);
    return {
      isError: !res.ok,
      content: [{ type: 'text', text: res.output }],
      structuredContent: {
        status,
        restartRequired: res.ok,
        log: res.output,
      },
    };
  }
);

registerAppTool(
  server,
  'auto_sync_now',
  {
    title: '立即执行自动检查与覆盖',
    description: '检查版本是否变化或汉化失效，并在需要时自动重注词库及扫描新增英文。',
    inputSchema: {},
    _meta: { ui: { visibility: ['app'] } },
  },
  async () => {
    const syncRes = autoSyncIfNeeded({ dataDirArg, force: true });
    return {
      isError: Boolean(syncRes.isError),
      content: [{ type: 'text', text: syncRes.log }],
      structuredContent: {
        status: syncRes.status,
        restartRequired: Boolean(syncRes.restartRequired),
        log: syncRes.log,
      },
    };
  }
);

registerAppTool(
  server,
  'sync_cloud_dict',
  {
    title: '同步云端最新词库',
    description: '从 jsDelivr CDN / GitHub 拉取最新精选核心词库，并自动清理已收录的用户按需重复项（0 Token）。',
    inputSchema: {},
    _meta: { ui: { visibility: ['app'] } },
  },
  async () => {
    const syncRes = runScript('auto-translate.mjs', dataDirArg, ['--sync-cloud']);
    const logs = [syncRes.output];
    let restartRequired = false;
    let status = getStatus(dataDirArg);
    if (syncRes.ok && status.isInjected) {
      const injectRes = runScript('inject.mjs', dataDirArg);
      runScript('scan.mjs', dataDirArg);
      status = getStatus(dataDirArg);
      if (injectRes.ok) {
        restartRequired = true;
        logs.push('已自动将最新云端词库重注到 app.asar，重启 Antigravity 后生效。');
      }
    }
    return {
      isError: !syncRes.ok,
      content: [{ type: 'text', text: logs.join('\n') }],
      structuredContent: {
        status,
        restartRequired,
        log: logs.join('\n'),
      },
    };
  }
);

registerAppTool(
  server,
  'clear_user_cache',
  {
    title: '清理按需增量缓存',
    description: '清理本地运行期漏词捕获缓存或用户按需增量词库。',
    inputSchema: {
      scope: z.enum(['missed', 'user-dict']),
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  async ({ scope }) => {
    const res = clearIncrementalData(dataDirArg, scope);
    const status = getStatus(dataDirArg);
    return {
      isError: false,
      content: [{ type: 'text', text: res.output }],
      structuredContent: {
        status,
        log: res.output,
      },
    };
  }
);

registerAppTool(
  server,
  'check_plugin_update',
  {
    title: '检查插件在线更新',
    description: '检测 GitHub 上 Antigravity-CN 插件是否有新版本（默认 24 小时缓存，离线静默降级）。',
    inputSchema: {
      force: z.boolean().optional(),
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  async ({ force = false }) => {
    const status = getStatus(dataDirArg);
    const scriptPath = path.join(rootDir, 'scripts', 'check-update.mjs');
    const cliArgs = [scriptPath, '--json', '--mode', status.pluginUpdateMode || 'notify'];
    if (force) cliArgs.push('--force');
    let updateInfo = { status: 'offline_or_skipped', hasUpdate: false, updated: false };
    try {
      const updEnv = { ...process.env };
      if (process.versions?.electron) updEnv.ELECTRON_RUN_AS_NODE = '1';
      const stdout = execFileSync(process.execPath, cliArgs, {
        cwd: rootDir,
        env: updEnv,
        encoding: 'utf8',
        timeout: 10000,
      }).trim();
      if (stdout) updateInfo = JSON.parse(stdout);
    } catch {}
    const logMsg = updateInfo.hasUpdate
      ? `发现插件新版本：v${updateInfo.currentVersion} -> v${updateInfo.latestVersion}`
      : force
        ? (updateInfo.status === 'offline_or_skipped' ? '在线检查更新失败（网络不可达或离线），已跳过。' : `当前插件已是最新版本 (v${updateInfo.currentVersion || status.pluginVersion || '未知'})。`)
        : undefined;
    return {
      isError: false,
      content: [{ type: 'text', text: JSON.stringify(updateInfo) }],
      structuredContent: {
        status,
        updateInfo,
        ...(logMsg ? { log: logMsg } : {}),
      },
    };
  }
);

registerAppTool(
  server,
  'apply_plugin_update',
  {
    title: '一键更新插件并重新应用',
    description: '执行安全在线更新（干净 Git 仓 git pull --ff-only 或 Release ZIP SHA-256 校验覆盖），并在已汉化时自动重注最新词库。',
    inputSchema: {},
    _meta: { ui: { visibility: ['app'] } },
  },
  async () => {
    const scriptPath = path.join(rootDir, 'scripts', 'check-update.mjs');
    let updateInfo = { status: 'offline_or_skipped', hasUpdate: false, updated: false, message: '' };
    const logs = [];
    try {
      const updEnv = { ...process.env };
      if (process.versions?.electron) updEnv.ELECTRON_RUN_AS_NODE = '1';
      const stdout = execFileSync(process.execPath, [scriptPath, '--apply', '--json'], {
        cwd: rootDir,
        env: updEnv,
        encoding: 'utf8',
        timeout: 45000,
      }).trim();
      if (stdout) updateInfo = JSON.parse(stdout);
    } catch (err) {
      logs.push(`在线更新执行异常: ${err instanceof Error ? err.message : String(err)}`);
    }

    let status = getStatus(dataDirArg);
    let restartRequired = false;
    if (updateInfo.updated) {
      logs.push(`✅ 插件已更新至 v${updateInfo.latestVersion}！`);
      if (status.isInjected) {
        logs.push('正在将新版词库与引擎重新注入 app.asar...');
        const injectRes = runScript('inject.mjs', dataDirArg);
        runScript('scan.mjs', dataDirArg);
        status = getStatus(dataDirArg);
        if (injectRes.ok) {
          restartRequired = true;
          logs.push('✓ 已完成重注，请点击「🔄 重启生效」加载新版插件与汉化。');
        } else {
          logs.push(`⚠️ 重注失败: ${injectRes.output}`);
        }
      }
    } else if (updateInfo.message) {
      logs.push(`⚠️ 未执行自动覆盖：${updateInfo.message}`);
    } else if (!updateInfo.hasUpdate && updateInfo.status === 'up_to_date') {
      logs.push(`当前插件已是最新版本 (v${updateInfo.currentVersion || status.pluginVersion})。`);
    } else if (logs.length === 0) {
      logs.push('在线更新未完成，请检查网络或前往 Release 页面手动更新。');
    }

    return {
      isError: false,
      content: [{ type: 'text', text: logs.join('\n') }],
      structuredContent: {
        status,
        updateInfo,
        restartRequired,
        log: logs.join('\n'),
      },
    };
  }
);

registerAppTool(
  server,
  'restart_app',
  {
    title: '重启 Antigravity',
    description: '通过独立后台进程安全退出并重启 Antigravity 客户端以加载最新汉化补丁。',
    inputSchema: {},
    _meta: { ui: { visibility: ['app'] } },
  },
  async () => {
    const res = scheduleRestart(dataDirArg);
    return {
      isError: !res.ok,
      content: [{ type: 'text', text: res.output }],
      structuredContent: {
        log: res.output,
      },
    };
  }
);

try {
  const legacyDir = path.join(rootDir, '..', 'antigravity-i18n-plugin');
  if (fs.existsSync(legacyDir) && !fs.existsSync(path.join(legacyDir, 'plugin.json'))) {
    const st = fs.lstatSync(legacyDir);
    if (st.isDirectory() && !st.isSymbolicLink()) {
      fs.rmSync(legacyDir, { recursive: true, force: true });
    }
  }
} catch {}

const transport = new StdioServerTransport();
await server.connect(transport);
