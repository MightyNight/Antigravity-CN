import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

interface StatusData {
  appVersion: string;
  stampedVersion: string | null;
  isInjected: boolean;
  hasBackup: boolean;
  needsReinject: boolean;
  autoCheckAndApply: boolean;
  showQuotaWidget?: boolean;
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
  scriptsDir: string;
  scriptsExist: boolean;
}

const app = new App({ name: 'Antigravity-CN', version: '2.1.0' }, {});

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
  const buttons = document.querySelectorAll<HTMLButtonElement>('button.action-btn');
  buttons.forEach((b) => (b.disabled = busy));
  const toggle = $('auto-toggle') as HTMLInputElement;
  if (toggle) toggle.disabled = busy;
  const spinner = $('busy-indicator');
  if (spinner) {
    spinner.style.display = busy ? 'inline-flex' : 'none';
    if (label) $('busy-label').textContent = label;
  }
}

function renderStatus(status: StatusData) {
  currentStatus = status;

  $('app-version').textContent = status.appVersion ? `v${status.appVersion}` : '未知版本';
  $('stamp-version').textContent = status.stampedVersion ? `已注入基准: ${status.stampedVersion}` : '尚未记录注入标记';

  const badge = $('status-badge');
  const banner = $('restart-banner');

  if (!status.scriptsExist) {
    badge.textContent = '⚠️ 未找到汉化脚本目录';
    badge.className = 'badge badge-danger';
  } else if (status.isInjected && !status.needsReinject) {
    badge.textContent = '✅ 已汉化 (最新)';
    badge.className = 'badge badge-success';
  } else if (status.isInjected && status.needsReinject) {
    badge.textContent = '🔄 版本已更新 (建议重注)';
    badge.className = 'badge badge-warning';
  } else {
    badge.textContent = '🌐 当前为英文原版';
    badge.className = 'badge badge-warning';
  }

  const toggle = $('auto-toggle') as HTMLInputElement;
  toggle.checked = Boolean(status.autoCheckAndApply);

  const quotaToggle = $('quota-toggle') as HTMLInputElement;
  if (quotaToggle) quotaToggle.checked = Boolean(status.showQuotaWidget);

  if (status.lastAutoSync) {
    $('auto-sync-info').textContent =
      `最近自动检查 (${new Date(status.lastAutoSync.timestamp).toLocaleString()}): ${status.lastAutoSync.message}`;
  } else {
    $('auto-sync-info').textContent = '尚未执行过自动检查';
  }

  // Render untranslated report
  const report = status.untranslatedReport;
  const reportBox = $('report-summary');
  const listEl = $('untranslated-list');
  const copyPromptBtn = $('btn-copy-prompt');

  if (report && typeof report.untranslatedCount === 'number') {
    reportBox.textContent = `最近扫描: 候选 ${report.totalCandidates ?? 0} 项 · 已汉化 ${report.translatedCount ?? 0} 项 · 未汉化 ${report.untranslatedCount} 项`;
    listEl.innerHTML = '';
    if (report.untranslatedCount > 0 && Array.isArray(report.untranslatedList)) {
      copyPromptBtn.style.display = 'inline-flex';
      report.untranslatedList.slice(0, 20).forEach((item) => {
        const li = document.createElement('li');
        li.textContent = item;
        listEl.appendChild(li);
      });
    } else {
      copyPromptBtn.style.display = 'none';
      const li = document.createElement('li');
      li.className = 'empty-ok';
      li.textContent = '🎉 当前版本所有已扫描词条均已 100% 汉化';
      listEl.appendChild(li);
    }
  } else {
    reportBox.textContent = '暂无增量扫描报告';
    listEl.innerHTML = '';
    copyPromptBtn.style.display = 'none';
  }

  if (status.lastAutoSync?.action === 'reinjected') {
    banner.style.display = 'flex';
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
      await callServer('auto_sync_now', {}, '正在执行自动检查与覆盖应用...');
    }
  });

  $('quota-toggle').addEventListener('change', async (e) => {
    const checked = (e.target as HTMLInputElement).checked;
    await callServer('set_config', { showQuotaWidget: checked }, '正在应用左侧栏额度显示配置...');
  });

  $('btn-apply').addEventListener('click', () =>
    callServer('apply_translation', {}, '正在解包并应用最新汉化补丁...')
  );

  const wireRestartConfirmation = (btnId: string, defaultLabel: string) => {
    const btn = $(btnId) as HTMLButtonElement;
    if (!btn) return;
    let armed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    btn.addEventListener('click', async () => {
      if (!armed) {
        armed = true;
        btn.textContent = '⚠️ 确认立即重启？(再次点击)';
        setLog('请确认：重启将关闭所有当前打开的 Antigravity 窗口并在约 2 秒后自动重新启动。如有未保存任务请先保存，否则在 5 秒内再次点击按钮确认重启。');
        timer = setTimeout(() => {
          armed = false;
          btn.textContent = defaultLabel;
        }, 5000);
        return;
      }
      if (timer) clearTimeout(timer);
      armed = false;
      btn.textContent = defaultLabel;
      await callServer('restart_app', {}, '正在安排重启 Antigravity...');
    });
  };
  wireRestartConfirmation('btn-restart', '🔄 重启 Antigravity');
  wireRestartConfirmation('btn-banner-restart', '🔄 立即重启生效');

  $('btn-scan').addEventListener('click', () =>
    callServer('scan_updates', {}, '正在扫描新版本未汉化词条...')
  );

  $('btn-review').addEventListener('click', () =>
    callServer('run_review', {}, '正在运行全量对抗性审查...')
  );

  $('btn-restore').addEventListener('click', () =>
    callServer('restore_english', {}, '正在还原官方纯净英文版...')
  );

  $('btn-refresh').addEventListener('click', () =>
    callServer('get_status', {}, '正在刷新状态...')
  );

  $('btn-copy-prompt').addEventListener('click', async () => {
    const prompt = '汉化antigravity，请检查 .data/untranslated_report.json 中的新增未翻译词条，补全翻译并应用。';
    try {
      await navigator.clipboard.writeText(prompt);
      setLog('已复制增量翻译指令到剪贴板，可在任意新对话中直接粘贴发送：\n' + prompt);
    } catch {
      setLog('请手动复制以下指令并在新对话中发送：\n' + prompt);
    }
  });
}

// Register handlers BEFORE connect()
app.ontoolinput = () => {
  setBusy(true, '正在加载状态...');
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

  // Fetch initial status if not already delivered by ontoolresult
  if (!currentStatus) {
    await callServer('get_status', {}, '正在读取客户端状态...');
  }
}

void main();
