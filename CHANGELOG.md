# 更新日志 (Changelog)

## v4.1.2 (2026-12-20)

### 🐛 修复 Windows 10 跨语言环境运行 `.bat` 安装脚本乱码与截断报错

- **根因彻底修复（`.gitattributes` + 打包层双重防御）**：
  - 修复 Linux CI（GitHub Actions `ubuntu-latest`）打包 Release ZIP 或 GitHub 源码下载时，因缺少 `.gitattributes` 导致 `一键安装.bat` 被输出为 Unix 换行符（LF），在 Windows 10 `cmd.exe` 配合 `chcp 65001` 执行时触发字节偏移错乱（如 `echo` 被截断为 `cho`、中文提示被当成命令报错）的问题；
  - 新增 `.gitattributes` 强制约束 `*.bat` / `*.cmd` / `*.ps1` 使用 Windows 换行符（CRLF）、`*.sh` 使用 Unix 换行符（LF）；
  - `scripts/pack-release.mjs` 打包前自动规范化所有暂存脚本编码与换行符（`.bat`/`.cmd` 强制 UTF-8 无 BOM + CRLF、`.ps1` 强制 UTF-8 带 BOM + CRLF、`.sh` 强制 UTF-8 无 BOM + LF），确保无论在何种操作系统构建发行包，下载解压即用。
- **跨系统语言兼容增强**：
  - `install.ps1` 与 `scripts/ensure-node.ps1` 保持 UTF-8 带 BOM + CRLF，并显式初始化 `[Console]::InputEncoding` / `[Console]::OutputEncoding` / `$OutputEncoding` 为 UTF-8，确保英文、日文、简繁中文等任意系统语言的 Windows 10/11 均能正常解析与显示；
  - `一键安装.bat` 保持首行纯 ASCII `@echo off` + `chcp 65001 >nul` 优先切换 UTF-8 代码页，移除过时的硬编码版本号标头。
- **对抗性审查升级至 101/101 全部通过**：
  - 新增 `F23` 跨语言/跨系统脚本编码与换行符自动校验用例，防止未来迭代引入裸 LF 或错误 BOM 回归。

## v4.1.1 (2026-12-20)

### 🚀 官方全量词表接入 + 核心词库扩充至 6,909 条 + 追加翻译全覆盖修补

- **全量覆盖 Antigravity 官方 UI 词表（+1,706 条，总计 6,909 条核心词条）**：
  - 接入并全量对齐 Antigravity 语言服务端官方 `/i18n/en.json` UI 词表，补全设置页「运行环境」、远程控制、网络密钥、环境变量、定时任务、账号与工作区等全部剩余英文说明与弹窗文案，6 分片词库（`core/dict/*.json`）与总词库保持 100% 同步；
  - 补充全部 7 条 `$SURFACE_NAME$` 受控动态模板（含 `Configure remote control, network secrets, environment variables, and runtime settings for your local and remote environments.` 等），彻底消除参数化长句漏翻。
- **插件面板「扫描新增英文 / 一键应用汉化」全源防漏升级**：
  - `core/scan.mjs` 新增 `(B3)` 轻量级官方 `/i18n/en.json` 自动拉取（耗时 <100ms，离线静默跳过）并在扫描报告与日志中显式输出扫描状态与条数，确保未来版本新增的静态英文词条无需手动逐页点击即可第一时间检出；
  - `core/runtime-engine.js` 放宽运行期漏词捕获字符上限（`120 → 180` 字符，保留 18 词上限以兼顾聊天防误抓），确保设置页动态参数长句也可被精准捕获；
  - `core/auto-translate.mjs` 提升单次 0-Token 自动补译上限（`50 → 150` 条），统一改用 `loadCoreDictionary()` 读取核心分片词库，并修复云端词库同步（`syncCloudDictionary`）仅写总词库未同步至 `core/dict/common.json` 的缺陷；
  - `core/proper-nouns.mjs` 补充 `Gemini Flash Next`、`Google Chat`、`MCP App`、`Nano Banana`、`Neon Banana`、`VS Code` 专有名词保护，实现深度扫描 0 误报且不被机翻破坏。
- **对抗性审查 100/100 全部通过**：
  - 新增「运行环境」长句模板回归断言，核心审查与故障注入沙箱审查全部通过。

## v4.1.0 (2026-12-16)

### ✨ 新增内置技能正文只读中文显示层 + 权限设置拼接句修复

- **内置技能详情弹窗只读中文显示层（绝不修改本地 `SKILL.md`）**：
  - 完整收录全部 **20 个** Antigravity 内置技能（`builtin/skills/*/SKILL.md`）的简体中文正文映射（`core/builtin-skill-docs.json`），在打开插件设置页的内置技能详情弹窗时自动挂载只读中文显示层，保留原文代码块、命令与文件路径；
  - 仅通过纯 DOM API（零 `innerHTML`）安全渲染，顶部附带「查看英文原文 / 切换中文显示层」一键切换按钮，并完全兼容免重启中英热切（`restoreAllTranslations()` 无损还原）；
  - 严格限定白名单路径（`builtin/skills/<id>/SKILL.md`）且彻底隔离聊天消息、代码编辑器、终端与用户自定义技能，绝不误伤其他区域，磁盘上的原 `SKILL.md` 文件保持 100% 原封不动。
- **修复设置页「权限预设」拼接句漏翻**：
  - 修复 `Controls the actions the agent can take. Auto needs the terminal sandbox, which isn't available on this host.` 因两句合并为同一文本节点、被动态正则 `^(.+?)` 吞并前半句导致中英夹杂的问题；
  - 新增 `Auto` / `Default` 拼接句精确词条与前置优先正则，并收紧独立句通配符边界防止同类吞并回归。
- **对抗性审查升级至 99/99 全部通过**：
  - 新增 8 项专项回归测试，覆盖权限拼接句防吞并、20 个内置技能只读映射完整性、Windows/macOS/Linux 路径精准命中、用户自定义技能零误触以及只读渲染器零 `innerHTML` 防 XSS 校验。

## v4.0.1 (2026-12-09)

### 🐛 适配 Antigravity v2.39.0 热修复

- **修复左下角额度浮窗排版错位**：适配 v2.39.0 侧边栏底部将设置按钮包裹在横向 `flex` 容器（WSL 标签并排布局）中的 DOM 变化，`resolveQuotaMount()` 自动向上跳过横向容器并挂载到纵向侧边栏底栏，同时补充 `align-self: stretch`、`min-width: 0` 与 `white-space: nowrap` 防挤压样式。
- **修复顶部应用菜单（`File`、`Zoom`、`Check for Updates` 及子菜单）未翻译**：`isProtectedContainer()` 由子串匹配改为精确 CSS class token 匹配，避免 Tailwind 任意选择器类名（如 `[&:has(>.material-symbols-outlined:first-child)]:pl-1.5`、`[&_.google-symbols]:leading-none`）误伤菜单项，同时保持真实图标字体节点隔离。
- **性能优化与回归验证**：为 `translateText()` 补充空白规范化、技能前缀最小长度与动态模板首字符快速路径；对抗性审查扩充至 **91 项测试全部通过**。

## v4.0.0 (2026-12-08)

### 🎉 重大升级：更稳、更安全、更好用（零功能删减）

- **更稳妥的底层保护，不怕损坏和中断**：
  - 配置文件与补丁改为原子写入并增加文件锁，避免断电、杀软占用或并发操作导致配置损坏；
  - 备份与还原新增完整性与 **SHA-256** 校验，损坏备份自动拦截，确保随时可无损还原官方英文版；
  - 插件在线更新强制校验 `SHA256SUMS.txt` 并支持失败自动回滚；重装或升级时自动保留个人配置与增量词库。
- **更流畅的日常体验与跨平台兼容**：
  - 翻译引擎增加异常隔离与异步时间切片，避免长页面卡顿或白屏；免重启中英切换同步覆盖 Shadow DOM 与扩展面板；
  - **对话框顶部 Token 消耗栏**优化刷新策略，减少界面抖动并防止多窗口/分屏串号；**左侧栏双行额度条**窄屏收起后拉宽自动恢复，接口异常自动超时降级；
  - 修复 macOS / Linux 无系统 Node 环境下的重启异常，优化 Windows 重启兼容性与 macOS 独立副本签名校验，默认拦截直接覆写带完整性保护的 macOS 官方包。
- **词库更完整，体积更精简**：
  - 核心词库扩充至 **5,201 条**，补全常见漏词与 15 条内置/插件技能前缀，并保护 `Catppuccin`、`Everforest`、`Vesper`、`Arlo` 等 9 款常用主题名称不被误译；
  - 移除废弃第三方依赖并精简冗余代码，内置 **88 项自动化回归与故障注入测试**全部通过。

## v3.1.2 (2026-12-08)

### 🐛 热修复 — 彻底解决点击重启“只退不启”的时序竞态与 WMI 脚本静默失效
- **根因实证定位**：
  1. `v3.1.1` 先写入 `restart-request.json` 再调用 WMI 启动守护，导致宿主 `HOST_BRIDGE` 在 800ms 内先一步触发 `app.quit() → killLanguageServer()`，把正在等待 WMI 返回的父进程直接终止；
  2. 实测在本机 WMI `Win32_Process.Create` 下直接传入 `powershell.exe -File ...` 会返回 `0:PID` 但脚本体静默不执行，而改为通过 WMI 启动 `"<node.exe>" "<restart-helper.cjs>"` 则可在交互桌面 Session 1（`WmiPrvSE.exe` 父进程）稳定运行。
- **v3.1.2 无竞态重启机制**：
  - Windows 端守护脚本改为 `.cjs`（由 `node.exe` 执行，无系统 `node` 时自动降级 `wscript.exe` `.vbs`），通过 WMI 在交互桌面 Session 1 启动后先写入 `NONCE` 日志完成“就绪握手”；`scheduleRestart()` 确认握手成功后再返回前端；
  - 由已脱离宿主进程树的守护脚本自身延迟 400ms 写入 `restart-request.json` 触发宿主温和退出，若仍有托盘驻留进程再通过 `taskkill /F /IM Antigravity.exe`（无 `/T`）清零，等待 1.2s 释放单实例锁与文件句柄后直接拉起新实例，并在未检测到进程存活时自动启用 `explorer.exe` 兜底拉起。

## v3.1.1 (2026-12-08)

### 🐛 热修复 — Windows 独立进程树 WMI 彻底冷重启
- **彻底解决点击「🔄 重启生效」只关闭窗口而不退出右下角托盘图标、再次激活仍为英文的问题**：
  - **定位三大根因**：① `taskkill /F /T /IM Antigravity.exe` 的 `/T` 参数会连带杀掉作为其子孙进程的重启脚本自身；② Electron 主进程强制 `requestSingleInstanceLock()`，在 `before-quit` 异步清理未结束前调用 `app.relaunch()` 会因单实例锁冲突被静默丢弃；③ 若重启助手直接挂在 `language_server.exe` 进程树下，宿主退出时会触发 Job Object 级联终止。
  - **全新脱离进程树 WMI 守护架构**：
    - 主进程 `HOST_BRIDGE` 仅保留温和 `app.quit()`（含 4s `app.exit(0)` 兜底），移除存在锁竞争的 `app.relaunch()`；
    - Windows 端 `scheduleRestart()` 通过 WMI `Win32_Process.Create` 在交互桌面 Session 1（`WmiPrvSE.exe` 父进程）启动隐藏 `powershell.exe` 守护脚本：先等待 `HOST_BRIDGE` 温和退出，若仍有托盘驻留进程（`RUN_IN_BACKGROUND`）则调用 `Stop-Process -Name 'Antigravity' -Force`（不含 `/T`）清零全部客户端进程与内置语言服务，等待 1 秒单实例锁与 `app.asar` 句柄彻底释放后，清除 `ELECTRON_RUN_AS_NODE` 并通过 `Start-Process` 前台拉起全新 GUI 实例，同时将诊断日志写入 `.data/restart.log`（自动覆盖、不入库）。

## v3.1.0 (2026-12-08)

### ✨ 对话顶部实时 Token 消耗栏 + 彻底冷重启修复
- **彻底修复「🔄 重启生效」仅关闭窗口未完全退出的问题**：
  - 修复 Windows 开启后台托盘驻留（`RUN_IN_BACKGROUND`）时，`taskkill /IM` 仅隐藏窗口到系统托盘而不退出 Electron 主进程、导致既不重开新窗口也未重新加载新 `app.asar` 的缺陷；
  - 在主进程 `HOST_BRIDGE` 新增原生 `app.relaunch() + app.quit()`（含 3s `app.exit(0)` 兜底）信号监听器，并升级 `server/i18n-core.mjs` `scheduleRestart()` 为双阶段冷重启：优先触发宿主原生冷重启；旧版进程未消费信号时自动升级为强清进程树（`taskkill /F /T /IM Antigravity.exe` / macOS `killall` / Linux `pkill -9`），并在拉起新实例前清理 `ELECTRON_RUN_AS_NODE` 环境变量，确保 100% 彻底退出并自动打开加载最新汉化的全新窗口。
- **新增「对话框顶部实时 Token 消耗条」**：
  - 在每个对话输入框（`[data-testid="agent-input-box"]`）上方自动挂载紧凑消耗条（支持多栏/分栏独立统计），通过 `GetCascadeTrajectoryGeneratorMetadata` 的 `generatorMetadataOffset` 增量拉取并累加当前对话的 **总消耗、新输入、缓存命中、模型输出（含思考/正文）及最近请求上下文大小**，悬停查看完整明细，支持手动刷新与 `Shift+点击` 全量重算；
  - 控制中心与 `set_config` 同步新增「对话框顶部 Token 消耗条」实时开关（默认开启，约 1.5 秒内免重启热切换）。
- **对抗性审查升级至 60/60**：新增 `formatTokenCount`、`aggregateGeneratorMetadata` 增量累加、主进程 `app.relaunch()` 桥接与 `scheduleRestart()` 托盘兜底及环境变量清理 4 项验证。

## v3.0.1 (2026-12-08)

### 🐛 热修复 — MCP Server 启动崩溃、渲染器稳定性与 Hooks 格式兼容
- **修复 MCP Server 启动即崩溃 (`ENOENT .../server/dist/dictionary.json`)**：
  - 将共享注入标记 `INJECTION_START` / `INJECTION_END` 迁移至 `core/paths.mjs`，使 `server/i18n-core.mjs` 不再引入 `core/inject.mjs`，避免 `esbuild` 打包 `server/dist/server.mjs` 时误把 `inject.mjs` 顶层 CLI 入口一并打包执行、污染 JSON-RPC `stdout`；
  - `core/paths.mjs` 改为向上定位 `plugin.json` 动态解析 `PLUGIN_ROOT` 与 `coreDir`，并同步在 `core/inject.mjs`、`core/restore.mjs`、`core/scan.mjs`、`core/review.mjs`、`core/macos-dual-track.mjs` 加固 CLI 入口文件名校验；
  - `server/i18n-core.mjs` 的 `coreDictCount` 改用 `loadCoreDictionary(paths.coreDir)` 读取分片词库实际规模（5,199 条）。
- **渲染器汉化与 ASAR 注入加固**：
  - `core/runtime-engine.js` 为 `translateElementAttributes()` 补齐 `isTranslating` 互斥锁防止 `attributes` 监听循环，收窄 `[contenteditable]` 为仅可编辑属性避免 `contenteditable="false"` 误跳过，为微任务队列批处理逐节点包裹异常隔离，并补充 `load` 与 React 水合后增量重扫；
  - `core/inject.mjs` 在版本匹配时优先基于纯净备份 `app.asar.bak` 重构补丁消除重复追加体积膨胀，并在影子菜单代理中跳过 `undefined` 属性与已翻译菜单。
- **修复 `hooks.json` 格式警告**：将 `SessionStart` 调整为 Antigravity 要求的扁平命令钩子数组。
- **对抗性审查新增 4 项烟雾测试**：覆盖 `hooks.json` 扁平结构校验、`server/dist/server.mjs` 未误打包校验、真实 MCP Stdio `initialize` 握手与 `tools/call get_status` 实时校验。

## v3.0.0 (2026-12-08)

### 🚀 P1 代际跃升 — 零依赖 ASAR 引擎、5,199 语义分片词库、影子菜单与 macOS 双轨
- **零外部依赖与秒级增量注入（P1-4）**：
  - 自研零 npm 依赖 `core/asar-lite.mjs`（支持 Pickle Header 解析、block 级 SHA-256 `integrity` 计算、流式局部追加补丁 `patchAsarFiles` 与完整性校验），彻底取代重型整包解包，注入耗时降至毫秒级且 100% 保持未修改官方文件逐字节不动；
  - 新增预打包单文件 MCP Server（`server/dist/server.mjs`），`一键安装.bat` / `install.ps1` / `install.sh` 支持自动复用宿主 `Antigravity` 运行时（`ELECTRON_RUN_AS_NODE=1`）并跳过 `npm install`，实现真正离线双击即用；
  - 新增 `hooks/post-update-heal.mjs` 与 `dist/updater.js` 一次性更新自愈桥，官方点击更新退出瞬间自动无感重注。
- **5,199 条语义分片词库 + 类型化模板 + React 拆节点重组（P1-1）**：
  - 按语义拆分建设 `core/dict/`（6 个 JSON 分片 + `core/dict-loader.mjs` + `THIRD_PARTY_NOTICES.md` MIT 声明），精选扩容至 **5,199 条**（经 5 层专有名词/路径词/歧义词/幂等性清洗）；
  - 新增 **类型化安全模板编译器 + 首字符 O(1) 路由** 与 **React 拆分多文本节点整体重组**（支持 `WeakMap` 逐节点完整还原）。
- **全表面覆盖：影子菜单代理、Swarm 子框架与 Shadow DOM（P1-3）**：
  - `core/inject.mjs` 升级主进程 `HOST_BRIDGE`，以受控白名单影子菜单代理覆盖 Electron 原生右键菜单、顶部菜单与托盘（绝不篡改原英文 label 或用户自定义命名）；
  - 挂接 `web-contents-created` / `did-frame-finish-load` 自动覆盖 `plugin://` Swarm 子框架，并包装 `Element.prototype.attachShadow` 穿透 `open` Shadow DOM。
- **macOS 双轨破局（P1-2）**：
  - 新增 `core/macos-dual-track.mjs`，提供 `--launch-signed`（匿名管道 `--remote-debugging-pipe` 零改包启动，100% 保留 Apple 公证与 ShipIt 更新）与 `--clone-app`（克隆独立副本至 `~/Applications/Antigravity 中文.app` 并以 `plutil` 同步更新 `ElectronAsarIntegrity`）。
- **对抗性审查升级至 51/51**：新增 `asar-lite` 块级 SHA-256 校验、5,000+ 分片规模校验、类型化模板、React 拆节点重组还原、Shadow DOM 穿透、影子菜单/Swarm 子帧、更新器自愈桥与双轨脚本语法校验；发布工作流同步产出 `SHA256SUMS.txt`。

## v2.3.0 (2026-12-08)

### 🛡️ P0 底座安全加固、防误翻升级与在线自动更新
- **插件在线更新检测与控制中心一键自动更新**：
  - 集成标准化 `scripts/check-update.mjs` 与 `hooks.json`（`SessionStart` 24 小时节流缓存、4 秒超时、离线静默降级、GitHub API 限流 Atom 兜底、支持 `DISABLE_UPDATE_CHECK=1`）；
  - 控制面板顶部新增插件版本徽章与更新提示条，支持「检查插件更新」与「一键更新插件」（干净 Git 仓 `git pull --ff-only` / Release ZIP 强制 `SHA256SUMS.txt` 校验覆盖并保留 `.data/`），更新后已汉化状态自动重注新版词库。
- **底座安全与防降级机制（P0-1 / P0-2）**：
  - `core/inject.mjs` 新增官方 `pending` 更新期熔断、macOS 只读 Electron Fuse 检测、备份元数据 `.data/backup-meta.json`（版本 + SHA-256）以及先打包校验再原子替换写入 `app.asar`（移除临时调试通道 `agy-cn:quota-debug`）；
  - `core/restore.mjs` 新增跨版本防降级门禁（官方已更新纯净包不再倒灌旧备份，还原前严格比对版本与 SHA-256），并将逆向还原升级为全面恢复 `preload.js`、`menu.js`、`ipcHandlers.js`、`wizardHtml.js`、`updater.js`、`tray.js`、`main.js`；
  - `server/i18n-core.mjs` 移除 Windows `taskkill /F` 暴力强杀（改为温和退出 + 8 秒轮询等待，保护 `language_server` WAL 会话库），修复 Linux `pkill -f` 误杀，并将 `Auto-Sync` 合并为单次重打包；
  - `server/index.mjs` 切换中英文、额度条与漏词捕获开关彻底告别重打包，纯运行时配置即时生效。
- **防误翻堵漏、微任务热切与 ToS 合规降噪（P0-3 / P0-4）**：
  - `core/runtime-engine.js` 补齐 `[data-markdown-root]`、Diff、代码查看器、文件树、项目卡片与 `.google-symbols` 图标字体隔离；豁免 `aria-label="Cancel"` 并跳过无 `value` `<option>`；移除 `3D`/`2m` 等高危裸时间正则；
  - 升级 `MutationObserver` 为支持 `attributes` + `queueMicrotask` 6ms 时间切片批处理，并基于原文 `WeakMap` 实现 **零重启中英实时热切换**；
  - 左下角双行额度条 **优先展示 5 小时额度**（满额缺失 `resetTime` 时不显示 `--`），并将自动刷新改为低频读取本地缓存（`forceRefresh: false`，仅手动点击 `↻` 按需强刷），消除高频轮询风险；
  - `install.ps1` 移除无校验第三方反代 `ghfast.top`，改为优先校验 GitHub Release `SHA256SUMS.txt`。
- **对抗性审查升级至 43/43**：新增防误翻容器、裸时间正则、`Cancel` 豁免、无 `value` `<option>`、零重启热还原及防降级校验回归测试，并补充 `Open in Cloud`、`Use banked reset` 等 11 条固定界面词条（核心词库 1,437 条）。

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
