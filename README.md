# Antigravity-CN

**中文** | [English](README.en.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/MightyNight/Antigravity-CN?color=10b981)](https://github.com/MightyNight/Antigravity-CN/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-slate.svg)](#安装方式)

面向 **Google Antigravity** 桌面客户端的原生插件（Antigravity Plugin），集全量简体中文汉化（i18n）、左侧栏 **Gemini / Claude** 实时双行额度进度条与官方更新自愈覆盖于一体。  
集成 **MCP App 侧边栏控制中心 + `SessionStart` Hook + 原生 Skill**，纯本地执行、**0 Token 消耗**，支持一键安装与 **SHA-256 无损还原**。

---

## 💡 项目初衷

Google Antigravity 的全英文 Settings（权限模式、编排器模型、快捷键、浏览器策略、工作区规则）对日常高效理解与精细调参存在一定门槛。最初只是想写个小脚本翻译设置页，但在实际使用中接连踩过**官方静默更新覆盖补丁、误替换通信字段导致对话假死、React 拆分节点与动态后缀漏翻**等坑。

与市面上“一次性静态正则替换脚本”不同，**Antigravity-CN** 将这些实践工程化沉淀为完整的 **Antigravity 原生插件（Plugin）**：
- 严格隔离聊天正文、代码块与通信流，内置 **88 项对抗性审查与故障注入测试**与当前版本 **SHA-256 块级无损还原**；
- **零外部依赖 · 开箱 5,100+ 词条**：内置 `core/asar-lite.mjs` 增量补丁器与预打包单文件 MCP Server，自动复用宿主 `Antigravity` 运行时，离线 ZIP 双击即可运行；
- **全表面覆盖**：主进程影子菜单代理覆盖原生右键菜单、Swarm `plugin://` 子框架与 Shadow DOM 穿透；macOS 提供 `--launch-signed`（零改包保公证）与 `--clone-app`（独立副本）双轨方案；
- **纯本地离线 · 零账号风险**：不提取 OAuth Token、不做多账号切换或免 TUN 代理；双行额度条默认仅读取本地缓存（仅手动点击刷新才按需刷新），绝不高频轮询私有接口。
- 通过 **MCP App 侧边栏图形面板 + `SessionStart` 钩子**，在官方升级后自动检测并重注补丁，同时内置 **0 Token 左侧栏双行额度进度条**（实时显示 Gemini / Claude 剩余额度）；
- 配合实时前端主包（`/main.js`）增量扫描器与原生 `antigravity-cn` Skill，让本地化可随客户端版本持续自愈演进（已适配 **Antigravity v2.38.0**）。

---

## 📸 效果预览

**控制中心与左侧栏双行额度进度条（0 Token）**
![Antigravity-CN 控制中心与左侧栏双行额度进度条](docs/images/control-panel-overview.webp)

**设置页面全量中文本地化效果**
![Antigravity 设置页面全量中文本地化效果](docs/images/settings-localized.webp)

---

## ✨ 核心特性

- **左侧边栏「Antigravity-CN」控制中心**：常驻侧边栏，一键自检补译并应用汉化、免还原切换中/英文、同步云端最新词库、一键安全重启、一键还原官方英文版。
- **两层“核心精简 + 随用随补”动态词库（0 Token 自动补译）**：核心词库保持精简精准；点击「🚀 一键应用汉化」自动扫描已安装插件/`SKILL.md` 及运行期捕获的 UI 漏词，调用 0 Token 引擎补译写入用户按需词库并立即注入，无需手动复制发给 AI。
- **更新后自动覆盖（Auto-Sync）**：开启后，每次开启会话（`SessionStart` Hook）或打开面板时自动检测官方升级，发现 `app.asar` 被覆盖即自动重注词库并按需补译。
- **左侧栏底部双行额度进度条**：在面板内开启「左侧栏底部额度显示」开关后，会在左侧栏「设置」按钮正上方实时展示 **Gemini** 与 **Claude** 剩余额度百分比进度条及重置倒计时（直连本地状态接口，0 Token 消耗，支持手动 `↻` 刷新）。
- **深度隔离防假死**：严格跳过聊天正文、代码块、终端与编辑器区域；基于 `WeakMap` 跟踪 React 动态节点更新；内置 88/88 对抗性审查与当前版本 SHA-256 无损还原校验。
- **原生 AI Skill 联动**：在对话中发送 **`汉化antigravity`** 即可自动触发 `antigravity-cn` Skill，由 AI 读取未翻译报告并增量精修词典。

---

## 📦 安装方式

> **零门槛依赖**：安装脚本内置 **Node.js 22 LTS 自动检测与一键安装**（Windows 支持 `winget` 与 `npmmirror` 国内镜像自动安装 `.msi`），无需手动配置环境。

> 🤖 **AI 助手一键代装（推荐）**：直接复制下面这句话发给 Antigravity 或任意 AI 编程助手即可自动完成安装：  
> `请帮我克隆 https://github.com/MightyNight/Antigravity-CN.git 到 ~/.gemini/config/plugins/Antigravity-CN，运行 npm install && node core/inject.mjs 完成安装与首次汉化。`

### 方式一：指令一键在线安装（推荐）

**Windows（PowerShell）：**
```powershell
# 国内镜像加速（推荐）
irm https://fastly.jsdelivr.net/gh/MightyNight/Antigravity-CN@main/install.ps1 | iex

# GitHub Raw 直连
irm https://raw.githubusercontent.com/MightyNight/Antigravity-CN/main/install.ps1 | iex
```

**macOS / Linux（Terminal）：**
```bash
# 国内镜像加速（推荐）
curl -fsSL https://fastly.jsdelivr.net/gh/MightyNight/Antigravity-CN@main/install.sh | bash

# GitHub Raw 直连
curl -fsSL https://raw.githubusercontent.com/MightyNight/Antigravity-CN/main/install.sh | bash
```

### 方式二：下载一键安装包（免命令行）

1. 前往 [**Releases 最新版本页**](https://github.com/MightyNight/Antigravity-CN/releases/latest) 下载 `Antigravity-CN-v4.0.0.zip`；
2. 解压后，双击运行文件夹内的 **`一键安装.bat`**（自动检测并补装 Node.js、复制到插件目录、安装依赖并完成首次汉化注入）；
3. **完全退出并重启 Antigravity**（Windows 请在右下角托盘右键退出后重开）。

> 🍎 **macOS 双轨方案（推荐）**：为避免直接改包影响 Apple 公证与官方 ShipIt 更新，新增 `node core/macos-dual-track.mjs --launch-signed`（匿名管道零改包，100% 保留官方签名）与 `--clone-app`（克隆独立中文副本至 `~/Applications/Antigravity 中文.app` 并自动更新 `ElectronAsarIntegrity`）。`inject.mjs` 也会在改包前执行只读 Fuse 检测并给出安全提示。

### 方式三：手动克隆安装

```bash
git clone https://github.com/MightyNight/Antigravity-CN.git ~/.gemini/config/plugins/Antigravity-CN
cd ~/.gemini/config/plugins/Antigravity-CN
npm install --no-audit --no-fund
npm run build
npm run inject
```

---

## 🖥️ 使用说明

1. 安装并重启 Antigravity 后，点击左侧边栏 **「Antigravity-CN」** 图标打开控制中心。
2. 按需开启开关：
   - **自动检查更新并覆盖应用（Auto-Sync）**：以后官方静默更新也不怕失效。
   - **左侧栏底部额度显示（双行进度条）**：在「设置」上方实时查看 Gemini / Claude 剩余额度与重置倒计时。
3. 当写入新词库补丁后，点击面板中的 **「🔄 重启生效」**（二次点击确认）即可；日常切换 **「启用中文界面」** 与 **「左侧栏双行额度条」** 均支持免重启实时热生效。

### 🔄 检查与更新插件
- **控制中心一键更新**：侧边栏控制中心每 24 小时静默检查一次 GitHub 新版本，检测到更新后会在顶部显示提示条，点击 **「⬆️ 一键更新插件」** 即可完成安全更新（干净 Git 仓走 `git pull --ff-only`，ZIP 安装走 `SHA256SUMS.txt` 校验覆盖）并自动重注词库。
- **命令行更新 / 关闭提醒**：
  ```bash
  node scripts/check-update.mjs           # 检查是否有新版本
  node scripts/check-update.mjs --apply   # 立即安全更新插件
  DISABLE_UPDATE_CHECK=1                  # 设置环境变量可关闭自动更新检测
  ```

---

## 🛠️ 常用命令行（可选）

```bash
npm run inject   # 解包并注入全量汉化到 app.asar
npm run scan     # 扫描原生文件、插件/技能 SKILL.md 及实时 /main.js 新增未翻译词条
npm run review   # 运行全量对抗性审查（含还原与重注 SHA-256 往返测试）
npm run restore  # 一键还原为当前版本官方纯净英文版
```

---

## 📁 目录结构

```text
Antigravity-CN/
├── plugin.json                 # Antigravity 插件清单
├── mcp_config.json             # MCP Server 配置
├── hooks.json                  # SessionStart 自动检测钩子
├── install.ps1 / install.sh    # Windows / macOS / Linux 一键在线安装脚本
├── 一键安装.bat                 # Windows 离线安装包双击安装入口
├── app/                        # MCP App 单文件前端面板源码与构建产物
├── core/                       # 核心引擎（paths / runtime-engine / dictionary / inject / scan / review / restore）
├── hooks/session-check.mjs     # 会话启动自动检查与重注脚本
├── server/                     # MCP Server 入口、状态管理与安全重启服务
└── skills/antigravity-cn/      # 增量翻译自动化 Skill 规范
```

---

## ❓ 常见问题

- **为什么注入后界面还是英文？**  
  Electron 启动时会将 `app.asar` 缓存在内存中。写入补丁后需**完全退出客户端**（托盘图标右键退出，而非仅关闭窗口）再重新打开，或直接点击控制面板中的「🔄 重启 Antigravity」。
- **会消耗我的 AI 模型额度或 Token 吗？**  
  **不会。** 控制面板的全部按钮、Auto-Sync 钩子与双行额度条均由本地 Node.js 与本地接口完成，**0 Token 消耗**。只有当你主动在对话里发送“汉化antigravity”让 AI 帮你翻译新词时才会使用对话额度。
- **如何还原官方英文版？**  
  在「Antigravity-CN」面板点击 **「↩️ 还原官方英文」** 后重启即可，或运行 `npm run restore`。

---

## 📄 开源协议

基于 [MIT License](LICENSE) 开源。
