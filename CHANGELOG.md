# 更新日志 (Changelog)

## v2.2.4 (2026-12-07)

### 🐛 实时额度同步修复与输入框命令保护
- **修复左下角双行额度条 Claude 用量不更新的问题**：优先请求 `RetrieveUserQuotaSummary`（传入 `forceRefresh: true` 并正确解包外层 `response` 结构），过滤 `disabled` 桶并取 5 小时 / 每周窗口最小值；支持 30 秒自动轮询、窗口聚焦/可见性切回节流刷新（≥15s），并保留 `GetUserStatus` 按系列回退。
- **修复选中 `/plan` 等斜杠命令后输入框标签被误翻的问题**：在 `core/runtime-engine.js` 的 `isProtectedContainer()` 增加 `[contenteditable]`、`[role="textbox"]`、`[data-lexical-editor]`、`.ProseMirror`、`[data-slate-editor]` 祖先容器保护，彻底隔离输入框内 `contenteditable="false"` 命令 chip；同时对单个全小写单词跳过 `lowerDict` 大小写不敏感回退。
- **强化专有名词与标识符守卫**：在 `core/proper-nouns.mjs` 与运行时引擎同步新增 `/命令`、`kebab-case` 技能名与小写保留词集合，并移除 `core/dictionary.json` 中 `Plan`、`Swarm`、`Turbo`、`Google Chrome`、`project`/`projects` 等易误伤词条。
- **补全模型选择器与界面高频词条**：整合 `Thinking effort` 思考深度分级（`Low` / `Medium` / `High` / `Extra` / `Max` / `Minimal`）与悬浮说明、语音模式选择、权限提示、`API Keys` 等词条（核心词库共计 1,426 条），新增 `Models within this group:` 动态匹配。
- **对抗性审查升级至 36/36**：新增输入框 chip 保护、小写命令词隔离、`parseQuotaSummary` 多窗口与 `response.groups` 解包及 `agy-cn:quota-debug` 单次注册回归测试。

## v2.2.3 (2026-12-05)

### 🛡️ 专有名词与 AI 模型名四层硬保护
- **新增共享专有名词卫兵（`core/proper-nouns.mjs`）**：在**运行时引擎、运行期漏词捕获、扫描器、0 Token 自动补译与注入合并层**全面拦截 `Gemini 4 Neon`、`Gemini 4 Hydrogen`、`Gemini 4 Carbon`、`Claude Opus/Sonnet`、`Google AI Pro`、`Google Drive`、`Orchestrator`、`Turbo`、单键按键名及工作区/插件 ID，并自动清理本地增量缓存中的历史误译条目。
- **补全模型选择器与用量统计文案**：新增 `View Usage`（查看用量）、`Higher limits on AI Ultra`、`Thinking effort`、`Weekly limit` 等 30 条高频 UI 文案（核心词库总计 1,397 条），并支持 `Resets in 4h 56m` / `Resets in 4d` 动态重置倒计时汉化。
- **对抗性审查升级至 31/31**：新增专有名词防误译专项检查及模型/用量回归用例。

## v2.2.2 (2026-12-04)

### ✨ 对话框 `/` 指令菜单汉化与标识符保护
- **全量汉化内置斜杠指令说明**：在 `core/dictionary.json` 补全 `/browser`、`/plan`、`/grill-me`、`/teamwork`、`/learn`、`/boost`、`/compact`、`/schedule`、`/goal`、`/swarm` 等内置指令描述及菜单提示文案（词库增至 1,367 条）。
- **修复指令名误翻 Bug**：在 `core/runtime-engine.js` 物理隔离 `[data-testid="menu-option-label"]` 与 `[data-testid="menu-option-trailing-label"]`，彻底避免 `/plan` 被误译为「当前订阅方案」、`/browser` 被译为「浏览器」的问题，同时保持右侧说明文字正常汉化。
- **对抗性审查升级至 30/30**：新增斜杠指令标识符隔离与 9 条内置指令描述回归用例。

## v2.2.1 (2026-12-04)

### 🐛 问题修复与引擎加固
- **补全 `Cloud` 与 12 类动态模板汉化**：补齐 `Cloud`、`Network Permissions`、`Cloud/Remote` 权限系列共 17 条词条（总计 1,355 条），并在 `core/runtime-engine.js` 新增动态模板匹配，彻底解决 `Controls permissions for cloud conversations.` 等拼接句漏翻问题。
- **打通 Electron 沙箱跨进程 IPC 桥接**：在 `core/inject.mjs` 向主进程 `dist/ipcHandlers.js` 注入幂等 IPC 通道（`agy-cn:get-config-sync` / `agy-cn:record-missed`），修复沙箱 `preload.js` 无法直接读写配置与 `.data/runtime-missed.json` 的问题，使运行期漏词精准捕获与免还原中英切换在沙箱内稳定生效。
- **对抗性审查与文档升级**：新增 `Cloud`、动态模板与主进程 IPC 桥接回归校验（全量 **28/28 项通过**）；中英 README 替换为脱敏后的 3K/2K 无损 WebP 实机预览图。

## v2.2.0 (2026-12-04)

### ✨ 核心升级与精准优化
- **控制中心单屏极简重构**：合并顶栏与状态指标条、精简主操作为单行 3 键（一键应用汉化 / 同步云端词库 / 重启生效）、合并 3 个日常开关为一张分组卡片、折叠高级与维护工具抽屉，一屏清晰展示且零冗余按钮。
- **全面适配 Antigravity v2.38.0**：补全外观设置新增的 `Seasonal touches`（节日氛围点缀）与侧边栏二级菜单（`Archived Only`、`Auto Pin`、`Decorations`、`Filters`、`Subtitle`、`Last Updated`、`Status`、`Advanced` 等 37 项）。
- **一键自检 + 0 Token 自动补译闭环**：在控制面板点击 **「🚀 一键应用汉化」** 时，自动联动 `scan.mjs` + `core/auto-translate.mjs`（Google/MyMemory 0 Token 补译 + 专有名词保护），直接将新增插件/技能/界面漏词写入用户按需词库并完成注入，无需再手动复制发送给 AI。
- **两层“核心精简 + 随用随补”动态词库架构**：精选核心词库（`core/dictionary.json`）与用户按需增量（`.data/user-dictionary.json`）解耦；升级运行期漏词捕获规则（修复 `[data-testid*="setting"]` 单数匹配与设置弹窗覆盖，严格隔离聊天、代码与对话标题），并新增 **「☁️ 同步云端词库」** 自动去重裁剪。
- **免还原一键切换中/英文**：控制面板新增「启用中文界面」开关，关闭后保留补丁不卸载，刷新或重启即可切回英文对照。
- **新手零门槛安装与国内镜像**：`install.ps1`、`一键安装.bat`（联动 `scripts/ensure-node.ps1`）与 `install.sh` 支持未检测到 Node.js >= 18 时自动下载安装 Node.js 22 LTS，并内置 `npmmirror` / `fastly.jsdelivr.net` 国内镜像回退；中英 README 新增脱敏实机效果截图。

## v2.1.1 (2026-12-02)

### 🐛 问题修复与补全
- **窗口菜单栏 `Maximize` 汉化补全**：在 `core/inject.mjs` 菜单映射表中补全 `Maximize`（最大化）、`Unmaximize`（还原大小）、`Bring All to Front` 等原生菜单项并支持移除 `&` 助记符前缀；修复 `menu.js` 二次注入时跳过更新旧菜单字典的 Bug。
- **自制技能描述汉化与扫描修复**：在 `core/scan.mjs` 中补充扫描全局独立技能目录（`~/.gemini/config/skills`），修复“含中文触发词的英文长句（如 `antigravity-cn`）被误判为已翻译”的逻辑缺陷，并补全 `github-open-source-release` 与 `antigravity-cn` 描述翻译。

## v2.1.0 (2026-11-30)

### ✨ 新增功能
- **正式更名为 `Antigravity-CN`**：统一插件目录、侧边栏入口、Skill 名称与 GitHub 仓库规范，并自动清理旧版 `antigravity-i18n-plugin` 残留目录。
- **左侧栏底部双行额度进度条**：在控制面板新增独立开关（0 Token 消耗），开启后在「设置」按钮正上方实时展示 **Gemini** 与 **Claude** 剩余额度百分比进度条及重置倒计时，支持手动 `↻` 刷新。
- **一键安全重启按钮**：在控制面板与提示条中新增二次确认防误触「重启 Antigravity」功能，写入补丁后无需手动查找托盘退出重启。
- **双通道一键安装与自动发版**：新增 `install.ps1`、`install.sh` 一键在线安装脚本与绿色离线安装包 `一键安装.bat`，并接入 GitHub Actions 标签自动发版。

### 🚀 汉化与引擎升级
- **深度适配 Antigravity v2.36.0**：新增 360+ 条设置项、快捷键、浏览器策略、编排器模型与已安装插件描述翻译（词典总计 **1,296 条**）。
- **实时前端扫描器**：`core/scan.mjs` 新增直连语言服务端扫描实时前端主包（`/main.js`）及插件 `plugin.json` 描述的能力，显著提升新版本漏词发现率。
- **面板精简与性能加固**：修复 HTML 打包替换异常，采用 `WeakMap` 跟踪 React 动态节点，对抗性审查扩充至 **25/25 项全绿通过**。
