# Antigravity-CN

[中文](README.md) | **English**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/MightyNight/Antigravity-CN?color=10b981)](https://github.com/MightyNight/Antigravity-CN/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-slate.svg)](#installation)

A Simplified Chinese localization and utility plugin for the **Google Antigravity** desktop client — combining full UI translation, live EN/ZH switching, a real-time **Gemini / Claude quota bar (with hover breakdown)**, a **live conversation Token bar**, and **auto-recovery after client updates**.  
Runs 100% locally at **0 Token cost**, accesses zero account credentials, and supports one-click install plus **SHA-256 lossless restoration**.

---

## 📸 Preview

**Control Center (v4.0) & Quota Hover Breakdown**
![Antigravity-CN Control Center and Quota Hover Breakdown](docs/images/control-panel-overview.webp)

**Localized Main UI, Sidebar Quota Bar & Conversation Token Bar**
![Antigravity Localized Main UI and Conversation Token Bar](docs/images/main-ui-token-bar.webp)

**Localized Settings View**
![Antigravity Localized Settings View](docs/images/settings-localized.webp)

---

## ✨ Key Features

- **Full UI Localization Without Touching Your Content**: Translates Settings, top menus, native context menus, dialogs, and extension panels with **5,200+ curated entries** — while strictly skipping chat messages, code blocks, editors, terminals, and protected theme/proper names.
- **Instant EN/ZH Toggle Without Restart**: Flip the Chinese UI switch in the sidebar Control Center to switch between English and Chinese in ~2 seconds.
- **Dual-Row Quota Bar + Hover Breakdown**: Displays remaining **Gemini / Claude** quota and reset countdowns right above Settings; hover to inspect per-group quotas, model lists, and limit tips (reads local cache by default; manual refresh on demand).
- **Live Conversation Token Bar**: Shows cumulative **Input / Cache / Output Tokens** and context usage above the chat box with zero extra overhead.
- **Survives Official Updates**: Enable **Auto-Sync** to automatically re-apply localization after Antigravity updates; use **One-Click Apply** for offline auto-translation of new strings or sync from the cloud dictionary.
- **Safe & Lossless (v4.0 Hardened)**: Atomic file writes with cross-process locking, **SHA-256 backup verification** against corrupt snapshots, hash-verified plugin updates with rollback, and **88 automated regression & fault-injection tests** — restore the official English app anytime.

---

## 📦 Installation

> Installers automatically check for and install **Node.js 22 LTS** if missing, and the plugin reuses Antigravity's built-in runtime — no manual dev setup required.

### Method 1: One-Line Online Install (Recommended)

**Windows (PowerShell):**
```powershell
# CDN mirror (fast in China)
irm https://fastly.jsdelivr.net/gh/MightyNight/Antigravity-CN@main/install.ps1 | iex

# Direct GitHub Raw
irm https://raw.githubusercontent.com/MightyNight/Antigravity-CN/main/install.ps1 | iex
```

**macOS / Linux (Terminal):**
```bash
# CDN mirror
curl -fsSL https://fastly.jsdelivr.net/gh/MightyNight/Antigravity-CN@main/install.sh | bash

# Direct GitHub Raw
curl -fsSL https://raw.githubusercontent.com/MightyNight/Antigravity-CN/main/install.sh | bash
```

### Method 2: Windows Portable Package (No CLI Needed)

1. Download `Antigravity-CN-v4.0.0.zip` from [**Latest Releases**](https://github.com/MightyNight/Antigravity-CN/releases/latest);
2. Extract it and double-click **`一键安装.bat`** (auto-installs Node.js if needed, sets up the plugin, and applies the first patch);
3. **Fully quit and reopen Antigravity** (on Windows, right-click the system tray icon to quit first).

> 🍎 **macOS Dual-Track (Signature-Safe)**: To keep Apple notarization and ShipIt auto-updates untouched, run `node core/macos-dual-track.mjs --launch-signed` (zero-patch launch), or `--clone-app` to create an isolated Chinese copy at `~/Applications/Antigravity 中文.app`.

<details>
<summary>AI-Assisted Install / Manual Git Clone</summary>

**AI-Assisted Install**: Send this prompt to Antigravity or any coding assistant:
```text
Clone https://github.com/MightyNight/Antigravity-CN.git to ~/.gemini/config/plugins/Antigravity-CN, run npm install && node core/inject.mjs to install and localize Antigravity.
```

**Manual Git Clone**:
```bash
git clone https://github.com/MightyNight/Antigravity-CN.git ~/.gemini/config/plugins/Antigravity-CN
cd ~/.gemini/config/plugins/Antigravity-CN
npm install --no-audit --no-fund
npm run build
npm run inject
```

</details>

---

## 🖥️ Quick Start

1. Restart Antigravity after installation and open **「Antigravity-CN」** from the left sidebar.
2. Toggle what you want:
   - **Enable Chinese UI**: Live EN/ZH switching with no restart needed.
   - **Auto-Sync**: Automatically re-applies localization after official client updates.
   - **Left Sidebar Quota Bar**: Shows Gemini / Claude quota above Settings (hover for details).
   - **Conversation Token Bar**: Shows live Input / Cache / Output Token usage above the chat input.
   - *(Optional runtime miss capture and plugin update notifications are available under **Advanced & Maintenance Tools**.)*
3. Only the initial patch or dictionary updates require clicking **「🔄 重启生效」**; EN/ZH toggle, quota bar, and Token bar take effect immediately.
4. **Plugin Updates**: The panel silently checks GitHub Releases every 24h and shows an **「⬆️ 一键更新插件」** banner when a new version is ready, or run `node scripts/check-update.mjs --apply` (`DISABLE_UPDATE_CHECK=1` to opt out).

---

## ❓ FAQ

- **Why is the UI still English after installation?**  
  Electron caches `app.asar` in memory while running. After the first patch, **fully quit Antigravity** (from the system tray icon, not just closing the window) and reopen it, or click **「🔄 重启生效」** in the panel.
- **Does it consume AI tokens or touch my account?**  
  **No.** Localization, auto-sync, the quota bar, and the Token bar all run locally (**0 Token cost**) without reading OAuth tokens, proxying traffic, or polling APIs. Tokens are only used if you explicitly send `汉化antigravity` in chat for AI-assisted translation.
- **How do I restore the official English client?**  
  Open **Advanced & Maintenance Tools** at the bottom of the panel and click **「↩️ 还原官方原版」**, then restart — or run `npm run restore`.
- **What if a new client update introduces a few untranslated labels?**  
  Click **「🚀 一键应用汉化」** (offline auto-translate) or **「☁️ 同步云端词库」** in the panel, or send `汉化antigravity` in chat to refine entries with the bundled Skill.

---

<details>
<summary>🛠️ Developer Commands & Directory Structure</summary>

```bash
npm run inject   # Unpack and inject localization into app.asar
npm run scan     # Scan native files, plugins/skills, and runtime misses
npm run review   # Run all 88 adversarial & fault-injection tests
npm run restore  # Restore official unpatched English app.asar
```

```text
Antigravity-CN/
├── plugin.json                 # Antigravity plugin manifest
├── mcp_config.json             # MCP Server configuration
├── hooks.json                  # SessionStart auto-sync hook
├── CHANGELOG.md                # Release history
├── install.ps1 / install.sh    # Cross-platform one-line installers
├── 一键安装.bat                 # Windows portable installer
├── app/                        # MCP App sidebar UI source & single-file build
├── core/                       # Core engine (dicts, runtime, inject, scan, review, restore, macOS dual-track)
├── hooks/                      # SessionStart auto-sync & heal scripts
├── server/                     # MCP Server, config/state & safe restart helper
└── skills/antigravity-cn/      # Incremental localization Skill
```

</details>

---

## 📄 License

Licensed under the [MIT License](LICENSE).
