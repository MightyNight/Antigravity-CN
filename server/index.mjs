import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseDataDirArg() {
  const arg = process.argv.find((a) => a.startsWith('--data_dir='));
  return arg ? arg.slice('--data_dir='.length) : undefined;
}

const dataDirArg = parseDataDirArg();
const APP_URI = 'ui://antigravity-cn/panel.html';
const panelHtmlPath = path.join(rootDir, 'app', 'dist', 'panel.html');

const server = new McpServer({
  name: 'Antigravity-CN',
  version: '2.2.4',
});

registerAppResource(
  server,
  'Antigravity-CN Control Panel',
  APP_URI,
  { mimeType: RESOURCE_MIME_TYPE },
  async () => {
    const html = fs.readFileSync(panelHtmlPath, 'utf8');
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
      enableTranslation: z.boolean().optional(),
      collectMissedUi: z.boolean().optional(),
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  async ({ autoCheckAndApply, showQuotaWidget, enableTranslation, collectMissedUi }) => {
    const { dataDir } = resolvePaths(dataDirArg);
    const patch = {};
    if (typeof autoCheckAndApply === 'boolean') patch.autoCheckAndApply = autoCheckAndApply;
    if (typeof showQuotaWidget === 'boolean') patch.showQuotaWidget = showQuotaWidget;
    if (typeof enableTranslation === 'boolean') patch.enableTranslation = enableTranslation;
    if (typeof collectMissedUi === 'boolean') patch.collectMissedUi = collectMissedUi;
    writeConfig(dataDir, patch);

    let status = getStatus(dataDirArg);
    let restartRequired = false;
    const logs = [];
    if (typeof autoCheckAndApply === 'boolean') {
      logs.push(`已${autoCheckAndApply ? '开启' : '关闭'}「自动检查更新并覆盖应用」。`);
    }
    if (typeof showQuotaWidget === 'boolean') {
      logs.push(`已${showQuotaWidget ? '开启' : '关闭'}「左侧栏底部额度显示（双行进度条）」。`);
    }
    if (typeof enableTranslation === 'boolean') {
      logs.push(`已${enableTranslation ? '启用' : '暂停'}「中文界面翻译（免还原切换中/英文）」，刷新窗口（Ctrl+R）或重启即可切换。`);
    }
    if (typeof collectMissedUi === 'boolean') {
      logs.push(`已${collectMissedUi ? '开启' : '关闭'}「运行期漏词精准捕获（随用随补）」。`);
    }
    if (
      status.isInjected &&
      (typeof showQuotaWidget === 'boolean' || typeof enableTranslation === 'boolean' || typeof collectMissedUi === 'boolean')
    ) {
      const res = runScript('inject.mjs', dataDirArg);
      status = getStatus(dataDirArg);
      if (res.ok) {
        restartRequired = true;
      }
    }

    return {
      content: [{ type: 'text', text: JSON.stringify(patch) }],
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
  'apply_translation',
  {
    title: '一键自检补译并应用汉化',
    description: '自检新版本与插件/技能漏词，自动完成 0 Token 补译写入按需词库并注入 app.asar。',
    inputSchema: {},
    _meta: { ui: { visibility: ['app'] } },
  },
  async () => {
    const logs = [];
    const scanBefore = runScript('scan.mjs', dataDirArg);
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
    const scanAfter = runScript('scan.mjs', dataDirArg);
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
    fs.rmSync(legacyDir, { recursive: true, force: true });
  }
} catch {}

const transport = new StdioServerTransport();
await server.connect(transport);
