import { autoSyncIfNeeded } from '../server/i18n-core.mjs';

const res = autoSyncIfNeeded({ force: false });

if (res.changed) {
  const count = res.status?.untranslatedReport?.untranslatedCount ?? 0;
  console.log(
    `[antigravity-i18n] 检测到客户端更新或汉化失效，已自动覆盖应用最新词库。` +
      (count > 0
        ? `发现 ${count} 个新增未翻译词条（可在左侧「中文汉化」面板查看或发送“汉化antigravity”补全）。`
        : '所有已扫描词条均已汉化。') +
      ' 请重启 Antigravity 使界面生效。'
  );
} else if (res.isError) {
  console.error(`[antigravity-i18n] 自动覆盖应用失败: ${res.log}`);
}
