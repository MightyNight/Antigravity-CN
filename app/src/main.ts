import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

interface StatusData {
  appVersion: string;
  pluginVersion?: string;
  stampedVersion: string | null;
  isInjected: boolean;
  hasBackup: boolean;
  needsReinject: boolean;
  autoCheckAndApply: boolean;
  showQuotaWidget?: boolean;
  showTokenWidget?: boolean;
  enableTranslation?: boolean;
  collectMissedUi?: boolean;
  pluginUpdateMode?: 'notify' | 'silent' | 'off';
  lastAutoSync?: {
    timestamp: string;
    action: string;
    message: string;
    untranslatedCount?: number;
  } | null;
  untranslatedReport?: {
    scanTime?: string;
    totalCandidates?: number;
    translatedCount?: number;
    untranslatedCount?: number;
    untranslatedList?: string[];
  } | null;
  envHealth?: {
    nodeVersion: string;
    nodeOk: boolean;
    asarExists: boolean;
    hasBackup: boolean;
    coreDictCount: number;
    userDictCount: number;
    userSkillCount: number;
    runtimeMissedCount: number;
  };
  scriptsDir: string;
  scriptsExist: boolean;
}

const app = new App({ name: 'Antigravity-CN', version: '3.1.0' }, {});

let currentStatus: StatusData | null = null;
let isBusy = false;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function setLog(text: string, isError = false) {
  const el = $('log-output');
  el.textContent = text;
  el.classList.toggle('error', isError);
}

function setBusy(busy: boolean, label?: string) {
  isBusy = busy;
  document.querySelectorAll<HTMLButtonElement>('button.action-btn').forEach((b) => {
    b.disabled = busy;
  });
  document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((c) => {
    c.disabled = busy;
  });
  const spinner = $('busy-indicator');
  if (spinner) {
    spinner.style.display = busy ? 'inline-flex' : 'none';
    if (label) $('busy-label').textContent = label;
  }
}

function formatShortTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function renderStatus(status: StatusData) {
  currentStatus = status;

  $('app-version').textContent = status.appVersion ? `v${status.appVersion}` : '未知版本';
  const pluginVerEl = $('plugin-version');
  if (pluginVerEl) {
    pluginVerEl.textContent = status.pluginVersion ? `插件 v${status.pluginVersion}` : '插件';
  }

  const badge = $('status-badge');
  const banner = $('restart-banner');

  if (!status.scriptsExist) {
    badge.textContent = '⚠️ 缺少引擎';
    badge.className = 'badge badge-danger';
  } else if (status.isInjected && !status.needsReinject) {
    badge.textContent = status.enableTranslation === false ? '🌐 英文对照中' : '✅ 已汉化';
    badge.className = status.enableTranslation === false ? 'badge badge-warning' : 'badge badge-success';
  } else if (status.isInjected && status.needsReinject) {
    badge.textContent = '🔄 待重注';
    badge.className = 'badge badge-warning';
  } else {
    badge.textContent = '🌐 英文原版';
    badge.className = 'badge badge-warning';
  }

  ($('auto-toggle') as HTMLInputElement).checked = Boolean(status.autoCheckAndApply);
  ($('quota-toggle') as HTMLInputElement).checked = Boolean(status.showQuotaWidget);
  const tokenToggleEl = $('token-toggle') as HTMLInputElement | null;
  if (tokenToggleEl) {
    tokenToggleEl.checked = status.showTokenWidget !== false;
  }
  ($('enable-i18n-toggle') as HTMLInputElement).checked = status.enableTranslation !== false;
  ($('collect-missed-toggle') as HTMLInputElement).checked = status.collectMissedUi !== false;
  const pluginUpdEl = $('plugin-update-toggle') as HTMLInputElement | null;
  if (pluginUpdEl) {
    pluginUpdEl.checked = status.pluginUpdateMode !== 'off';
  }

  const report = status.untranslatedReport;
  const untranslatedCount = report?.untranslatedCount ?? 0;

  const healthEl = $('env-health-text');
  if (healthEl && status.envHealth) {
    const h = status.envHealth;
    const nodeLabel = h.nodeOk ? `Node ${h.nodeVersion} ✅` : `Node ${h.nodeVersion} ⚠️(需>=18)`;
    const userInc = h.userDictCount + h.userSkillCount;
    const scanLabel =
      report && typeof report.totalCandidates === 'number'
        ? untranslatedCount === 0
          ? `已扫描 ${report.translatedCount ?? 0}/${report.totalCandidates} (0 漏词)`
          : `待补译 ${untranslatedCount} 项`
        : `待补译 ${h.runtimeMissedCount} 项`;
    healthEl.textContent = `${nodeLabel} · 核心 ${h.coreDictCount} + 增量 ${userInc} 条 · ${scanLabel}`;
  }

  const syncEl = $('auto-sync-info');
  if (syncEl) {
    if (status.lastAutoSync) {
      const t = formatShortTime(status.lastAutoSync.timestamp);
      const shortAct =
        status.lastAutoSync.action === 'up_to_date'
          ? '已最新'
          : status.lastAutoSync.action === 'reinjected'
            ? '已自动重注'
            : '异常';
      syncEl.textContent = t ? `(${t} ${shortAct})` : `(${shortAct})`;
    } else {
      syncEl.textContent = '';
    }
  }

  const untranslatedCard = $('untranslated-card');
  const listEl = $('untranslated-list');
  if (report && untranslatedCount > 0 && Array.isArray(report.untranslatedList)) {
    untranslatedCard.style.display = 'block';
    $('report-summary').textContent = `发现 ${untranslatedCount} 项未汉化，点击「🚀 一键应用汉化」自动 0 Token 补译`;
    listEl.innerHTML = '';
    report.untranslatedList.slice(0, 20).forEach((item) => {
      const li = document.createElement('li');
      li.textContent = item;
      listEl.appendChild(li);
    });
  } else {
    untranslatedCard.style.display = 'none';
    listEl.innerHTML = '';
  }

  if (status.lastAutoSync?.action === 'reinjected') {
    banner.style.display = 'flex';
  }
}

function renderUpdateBanner(info?: {
  hasUpdate?: boolean;
  updated?: boolean;
  currentVersion?: string;
  latestVersion?: string;
}) {
  const banner = $('update-banner');
  const textEl = $('update-banner-text');
  if (!banner || !textEl) return;
  if (info?.hasUpdate && !info.updated && info.latestVersion) {
    textEl.textContent = `🔔 发现插件新版本：v${info.currentVersion || ''} → v${info.latestVersion}`;
    banner.style.display = 'flex';
  } else {
    banner.style.display = 'none';
  }
}

async function callServer(toolName: string, args: Record<string, unknown> = {}, busyLabel?: string) {
  if (isBusy) return null;
  setBusy(true, busyLabel || '正在执行...');
  try {
    const res = await app.callServerTool({ name: toolName, arguments: args });
    const sc = (res as { structuredContent?: Record<string, unknown>; isError?: boolean })?.structuredContent;
    if (sc?.status) {
      renderStatus(sc.status as StatusData);
    }
    if (sc?.updateInfo) {
      renderUpdateBanner(sc.updateInfo as { hasUpdate?: boolean; updated?: boolean; currentVersion?: string; latestVersion?: string });
    }
    if (typeof sc?.log === 'string') {
      setLog(sc.log, Boolean((res as { isError?: boolean }).isError));
    }
    if (sc?.restartRequired) {
      $('restart-banner').style.display = 'flex';
    }
    return sc;
  } catch (err) {
    setLog(`调用失败: ${err instanceof Error ? err.message : String(err)}`, true);
    return null;
  } finally {
    setBusy(false);
  }
}

function bindEvents() {
  $('auto-toggle').addEventListener('change', async (e) => {
    const checked = (e.target as HTMLInputElement).checked;
    const sc = await callServer('set_config', { autoCheckAndApply: checked }, '正在保存设置...');
    if (sc && checked) {
      await callServer('auto_sync_now', {}, '正在检查版本并同步...');
    }
  });

  $('quota-toggle').addEventListener('change', async (e) => {
    const checked = (e.target as HTMLInputElement).checked;
    await callServer('set_config', { showQuotaWidget: checked }, '正在应用额度条设置...');
  });

  $('token-toggle')?.addEventListener('change', async (e) => {
    const checked = (e.target as HTMLInputElement).checked;
    await callServer('set_config', { showTokenWidget: checked }, '正在应用 Token 消耗条设置...');
  });

  $('enable-i18n-toggle').addEventListener('change', async (e) => {
    const checked = (e.target as HTMLInputElement).checked;
    await callServer('set_config', { enableTranslation: checked }, '正在切换中/英文模式...');
  });

  $('collect-missed-toggle').addEventListener('change', async (e) => {
    const checked = (e.target as HTMLInputElement).checked;
    await callServer('set_config', { collectMissedUi: checked }, '正在保存漏词捕获设置...');
  });

  $('plugin-update-toggle')?.addEventListener('change', async (e) => {
    const checked = (e.target as HTMLInputElement).checked;
    await callServer('set_config', { pluginUpdateMode: checked ? 'notify' : 'off' }, '正在保存更新提醒设置...');
    if (!checked) renderUpdateBanner({ hasUpdate: false });
  });

  $('btn-update-plugin')?.addEventListener('click', () =>
    callServer('apply_plugin_update', {}, '正在下载并安全更新插件...')
  );

  $('btn-check-update')?.addEventListener('click', () =>
    callServer('check_plugin_update', { force: true }, '正在检查插件更新...')
  );

  $('btn-apply').addEventListener('click', () =>
    callServer('apply_translation', {}, '正在自检漏词、0 Token 补译并注入...')
  );

  $('btn-sync-cloud').addEventListener('click', () =>
    callServer('sync_cloud_dict', {}, '正在同步云端词库...')
  );

  $('btn-clear-user-dict').addEventListener('click', () =>
    callServer('clear_user_cache', { scope: 'user-dict' }, '正在清理增量缓存...')
  );

  const wireRestartConfirmation = (btnId: string, defaultLabel: string) => {
    const btn = $(btnId) as HTMLButtonElement;
    if (!btn) return;
    let armed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    btn.addEventListener('click', async () => {
      if (!armed) {
        armed = true;
        btn.textContent = '⚠️ 确认重启？';
        setLog('请确认：重启将关闭所有 Antigravity 窗口并在 2 秒后自动重开。请在 5 秒内再次点击按钮确认。');
        timer = setTimeout(() => {
          armed = false;
          btn.textContent = defaultLabel;
        }, 5000);
        return;
      }
      if (timer) clearTimeout(timer);
      armed = false;
      btn.textContent = defaultLabel;
      await callServer('restart_app', {}, '正在安排重启...');
    });
  };
  wireRestartConfirmation('btn-restart', '🔄 重启生效');

  $('btn-scan').addEventListener('click', () =>
    callServer('scan_updates', {}, '正在扫描漏词...')
  );

  $('btn-review').addEventListener('click', () =>
    callServer('run_review', {}, '正在运行对抗审查...')
  );

  $('btn-restore').addEventListener('click', () =>
    callServer('restore_english', {}, '正在还原官方英文版...')
  );

  $('btn-refresh').addEventListener('click', () =>
    callServer('get_status', {}, '正在刷新状态...')
  );

  $('btn-copy-prompt').addEventListener('click', async () => {
    const prompt = '汉化antigravity，请检查 .data/untranslated_report.json 中的新增未翻译词条，补全翻译并应用。';
    try {
      await navigator.clipboard.writeText(prompt);
      setLog('已复制 AI 精修指令到剪贴板：\n' + prompt);
    } catch {
      setLog('请手动复制以下指令：\n' + prompt);
    }
  });
}

// Register handlers BEFORE connect()
app.ontoolinput = () => {
  setBusy(true, '正在加载...');
};

app.ontoolresult = (result) => {
  setBusy(false);
  const sc = result?.structuredContent as { status?: StatusData; log?: string } | undefined;
  if (sc?.status) {
    renderStatus(sc.status);
  }
  if (sc?.log) {
    setLog(sc.log);
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function main() {
  bindEvents();
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

  if (!currentStatus) {
    await callServer('get_status', {}, '正在读取状态...');
  }
  if (currentStatus && currentStatus.pluginUpdateMode !== 'off') {
    const updSc = await callServer('check_plugin_update', { force: false }, '正在静默检查更新...');
    const updInfo = updSc?.updateInfo as { hasUpdate?: boolean; updated?: boolean } | undefined;
    if (currentStatus.pluginUpdateMode === 'silent' && updInfo?.hasUpdate && !updInfo.updated) {
      await callServer('apply_plugin_update', {}, '正在自动更新插件...');
    }
  }
}

void main();
