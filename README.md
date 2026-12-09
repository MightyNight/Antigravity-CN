# Antigravity-CN

**中文** | [English](README.en.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/MightyNight/Antigravity-CN?color=10b981)](https://github.com/MightyNight/Antigravity-CN/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-slate.svg)](#安装方式)

面向 **Google Antigravity** 桌面客户端的简体中文汉化与实用增强插件：集全界面中文、免重启中英切换、**Gemini / Claude 实时额度条（含悬停明细）**、**对话顶部 Token 消耗栏**与**官方更新自动恢复**于一体。  
纯本地运行、**0 Token 消耗**、不读取账号凭据，支持一键安装与 **SHA-256 无损还原**。

---

## 📸 效果预览

**控制中心（v4.0）与模型额度悬停明细**
![Antigravity-CN 控制中心与模型额度悬停明细](docs/images/control-panel-overview.webp)

**主界面中文化、双行额度条与对话顶部 Token 消耗栏**
![Antigravity 主界面中文化与对话顶部 Token 消耗栏](docs/images/main-ui-token-bar.webp)

**设置页面全量中文本地化效果**
![Antigravity 设置页面全量中文本地化效果](docs/images/settings-localized.webp)

---

## ✨ 核心功能

- **全界面中文，不误伤内容**：覆盖设置页、顶部菜单、原生右键菜单、弹窗与扩展面板，内置 **5,200+ 条精选词库**；严格跳过聊天正文、代码块、编辑器与终端，保留常用主题与专有名词原名。
- **免重启中英热切**：在侧边栏控制中心一键开关中文界面，约 2 秒即时生效，随时中英对照。
- **左侧栏双行额度条 + 悬停明细**：在「设置」上方显示 **Gemini / Claude** 剩余额度与重置倒计时；鼠标悬停可展开各模型分组配额、模型列表与触顶提示（默认读取本地缓存，支持手动刷新）。
- **对话框顶部 Token 消耗条**：实时显示当前对话累计的 **输入 / 缓存 / 输出 Token** 与上下文用量，开关随控、零额外开销。
- **官方更新不失效，漏词自动补**：开启「官方更新自动覆盖」后，客户端升级自动重注；遇到新版本漏词，点「🚀 一键应用汉化」即可离线补译，或同步云端词库。
- **安全稳妥，随时无损还原（v4.0 升级）**：原子写入与文件锁防损坏、备份 **SHA-256 校验**拦截坏包、插件更新强制校验哈希并支持失败回滚，内置 **88 项自动回归与故障注入测试**，随时一键还原官方英文原版。

---

## 📦 安装方式

> 安装脚本会自动检测并补装 **Node.js 22 LTS**，插件运行也会直接复用客户端自带环境，无需提前配置开发环境。

### 方式一：命令行一键安装（推荐）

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

### 方式二：Windows 免命令行安装包

1. 前往 [**Releases 最新版本页**](https://github.com/MightyNight/Antigravity-CN/releases/latest) 下载 `Antigravity-CN-v4.0.0.zip`；
2. 解压后，双击运行文件夹内的 **`一键安装.bat`**（自动补装环境、安装插件并完成首次汉化）；
3. **完全退出并重开 Antigravity**（Windows 请在右下角托盘右键退出后再打开）。

> 🍎 **macOS 进阶模式（双轨免改包）**：如不想修改原版应用签名与官方自动更新，可使用 `node core/macos-dual-track.mjs --launch-signed`（零改包启动，完整保留官方签名与公证），或使用 `--clone-app` 生成独立中文副本（`~/Applications/Antigravity 中文.app`）。

<details>
<summary>让 AI 助手代装 / 手动 Git 克隆安装</summary>

**让 AI 助手代装**：把下面这句话发给 Antigravity 或任意 AI 编程助手即可：
```text
请帮我克隆 https://github.com/MightyNight/Antigravity-CN.git 到 ~/.gemini/config/plugins/Antigravity-CN，运行 npm install && node core/inject.mjs 完成安装与首次汉化。
```

**手动 Git 克隆安装**：
```bash
git clone https://github.com/MightyNight/Antigravity-CN.git ~/.gemini/config/plugins/Antigravity-CN
cd ~/.gemini/config/plugins/Antigravity-CN
npm install --no-audit --no-fund
npm run build
npm run inject
```

</details>

---

## 🖥️ 快速上手

1. 安装后重启 Antigravity，点击左侧边栏 **「Antigravity-CN」** 图标打开控制中心。
2. 按需开启开关：
   - **启用中文界面**：免重启实时切换中/英文。
   - **官方更新自动覆盖（Auto-Sync）**：客户端更新后自动重注，不怕变回英文。
   - **左侧栏双行额度条**：在「设置」上方查看 Gemini / Claude 剩余额度，悬停看明细。
   - **对话框顶部 Token 消耗条**：在对话框上方实时查看输入 / 缓存 / 输出 Token。
   - （可在底部「高级与维护工具」中按需开启运行期漏词捕获或插件更新提醒。）
3. 仅首次注入或更新词库后需要点击 **「🔄 重启生效」**；开关中文界面、额度条与 Token 栏均即时生效，无需重启。
4. **插件更新**：控制中心每 24 小时静默检查一次新版本，有更新时顶部会提示 **「⬆️ 一键更新插件」**；也可运行 `node scripts/check-update.mjs --apply` 更新（设置 `DISABLE_UPDATE_CHECK=1` 可关闭检测）。

---

## ❓ 常见问题

- **为什么安装后界面还是英文？**  
  客户端运行期间会把 `app.asar` 缓存在内存中。首次写入补丁后需要**完全退出 Antigravity**（托盘图标右键退出，而非仅关闭窗口）再重新打开，或直接点击面板中的 **「🔄 重启生效」**。
- **会消耗我的 AI 额度，或者读取账号信息吗？**  
  **都不会。** 汉化、更新恢复、额度条与 Token 栏全部在本地离线执行（**0 Token 消耗**），不读取 OAuth 凭据、不做代理也不高频轮询接口。只有当你主动在对话里发送 `汉化antigravity` 请 AI 精修词库时，才会正常使用对话额度。
- **如何还原回官方英文原版？**  
  在控制中心展开底部的 **「高级与维护工具」**，点击 **「↩️ 还原官方原版」** 后重启即可，或运行 `npm run restore`。
- **客户端更新后出现少量新词没翻译怎么办？**  
  点击控制中心的 **「🚀 一键应用汉化」**（自动扫描并用本地词库补译）或 **「☁️ 同步云端词库」**；也可以在对话里发送 `汉化antigravity`，让原生 Skill 帮你增量精修。

---

<details>
<summary>🛠️ 开发者命令与目录结构</summary>

```bash
npm run inject   # 解包并注入汉化补丁到 app.asar
npm run scan     # 扫描原生文件、插件/技能与运行期漏词
npm run review   # 运行全量 88 项对抗性与故障注入测试
npm run restore  # 一键还原为当前版本官方纯净英文版
```

```text
Antigravity-CN/
├── plugin.json                 # Antigravity 插件清单
├── mcp_config.json             # MCP Server 配置
├── hooks.json                  # SessionStart 自动检测钩子
├── install.ps1 / install.sh    # Windows / macOS / Linux 一键安装脚本
├── 一键安装.bat                 # Windows 离线安装包入口
├── app/                        # MCP App 侧边栏控制中心源码与单文件产物
├── core/                       # 核心引擎（词库、运行时注入、扫描、审查、还原、macOS 双轨）
├── hooks/                      # 会话启动自动检查与自愈脚本
├── server/                     # MCP Server、配置状态管理与安全重启服务
└── skills/antigravity-cn/      # 增量翻译自动化 Skill
```

</details>

---

## 📄 开源协议

基于 [MIT License](LICENSE) 开源。
