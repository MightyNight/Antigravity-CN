# Antigravity-CN

[中文](README.md) | **English**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/MightyNight/Antigravity-CN?color=10b981)](https://github.com/MightyNight/Antigravity-CN/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-slate.svg)](#installation)

Native **Antigravity Plugin** for the **Google Antigravity** desktop client — combining full Simplified Chinese localization (i18n), a real-time dual-row **Gemini / Claude** quota progress bar, and self-healing update sync.  
Bundles an **MCP App sidebar control center + `SessionStart` hook + native Skill**, running 100% locally at **0 Token cost** with one-line install and **SHA-256 lossless restoration**.

---

## 💡 Why This Project

Google Antigravity's English-only Settings (permission presets, Orchestrator models, shortcuts, browser rules, and workspace policies) can slow down fine-grained configuration for Chinese users. What started as a simple patch script quickly ran into real-world hurdles: **silent client updates wiping translations, aggressive replacements breaking SSE chat streams, and React split text nodes slipping past static dictionaries**.

Unlike one-off regex patchers, **Antigravity-CN** packages those lessons into a complete native **Antigravity Plugin**:
- **Zero Account Risk & Offline-First**: Never reads OAuth credentials, switches accounts, or proxies traffic. The optional quota widget reads local cache by default and only refreshes upstream on manual click.
- **Zero External Dependencies & 5,100+ Sharded Entries**: Powered by a zero-dependency `core/asar-lite.mjs` append-only patcher and pre-bundled single-file MCP server, automatically reusing the host `Antigravity` runtime (`ELECTRON_RUN_AS_NODE=1`).
- **Full-Surface Localization & macOS Dual-Track**: Main-process shadow menu proxy for native context menus, Swarm `plugin://` subframe & Shadow DOM penetration, plus macOS `--launch-signed` (zero-patch notarized) / `--clone-app` dual-track launcher.
- Strictly isolates chat messages, code blocks, editors, and terminals, backed by an **88-test adversarial & fault-injection suite** and **SHA-256 block integrity verification**;
- Combines an **MCP App sidebar panel + `SessionStart` hook** to detect official updates and re-apply patches automatically, alongside a **0-Token dual-row quota progress bar** (Gemini / Claude) above Settings;
- Pairs a live frontend bundle scanner (`/main.js`) with the bundled `antigravity-cn` Skill so localization evolves smoothly with every Antigravity release (verified on **Antigravity v2.38.0**).

---

## 📸 Preview

**Control Center & Dual-Row Sidebar Quota Widget (0 Token)**
![Antigravity-CN Control Center and Sidebar Quota Widget](docs/images/control-panel-overview.webp)

**Localized Settings View**
![Antigravity Localized Settings View](docs/images/settings-localized.webp)

---

## ✨ Key Features

- **Left Sidebar「Antigravity-CN」Control Center**: One-click self-check + auto-translate + inject, non-destructive EN/ZH toggle, cloud dictionary sync, two-step confirmed safe app restart, and one-click restore to official English.
- **Two-Layer On-Demand Dynamic Dictionary (0 Token Auto-Translate)**: Keeps `core/dictionary.json` lean and curated; clicking **「🚀 一键应用汉化」** scans installed plugins/`SKILL.md` and safely captured runtime UI misses, auto-translates them at 0 Token cost into `.data/user-dictionary.json`, and injects immediately.
- **Auto-Sync on Client Updates**: When enabled, automatically checks on `SessionStart` or panel open whether an Antigravity update overwrote `app.asar`, re-injects the dictionary, and auto-translates any new strings.
- **Dual-Row Quota Progress Bar**: Displays live remaining percentage and reset countdown for both **Gemini** and **Claude** right above the sidebar Settings button (reads local status RPC directly, 0 Token cost, manual `↻` refresh).
- **Safe & Lossless**: `WeakMap`-tracked React node updates, `88/88` adversarial & fault-injection checks, and exact SHA-256 restore against the current version's `app.asar.bak`.
- **Native Skill Integration**: Send **`汉化antigravity`** in any conversation to trigger the bundled `antigravity-cn` Skill for AI-assisted dictionary refinement.

---

## 📦 Installation

> **Zero-Barrier Setup**: Installers include **automatic Node.js 22 LTS detection & installation** (via `winget` or `npmmirror` `.msi` on Windows, `brew` on macOS).

> 🤖 **AI-Assisted Install (Recommended)**: Copy and send this prompt to Antigravity or any coding agent:  
> `Clone https://github.com/MightyNight/Antigravity-CN.git to ~/.gemini/config/plugins/Antigravity-CN, run npm install && node core/inject.mjs to install and localize Antigravity.`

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

### Method 2: Portable Release Package (No CLI Needed)

1. Download `Antigravity-CN-v4.0.0.zip` from [**Latest Releases**](https://github.com/MightyNight/Antigravity-CN/releases/latest);
2. Extract the archive and double-click **`一键安装.bat`** (auto-installs Node.js if missing, installs dependencies, and applies the initial patch);
3. **Fully quit and restart Antigravity** (on Windows, right-click the system tray icon to quit first).

> 🍎 **macOS Dual-Track (Recommended)**: Use `node core/macos-dual-track.mjs --launch-signed` (zero-patch anonymous CDP pipe preserving Apple notarization & ShipIt auto-updates) or `--clone-app` (clones an isolated `~/Applications/Antigravity 中文.app` with `plutil` `ElectronAsarIntegrity` update). `inject.mjs` also performs a read-only Fuse check before modifying `app.asar`.

### Method 3: Manual Git Clone

```bash
git clone https://github.com/MightyNight/Antigravity-CN.git ~/.gemini/config/plugins/Antigravity-CN
cd ~/.gemini/config/plugins/Antigravity-CN
npm install --no-audit --no-fund
npm run build
npm run inject
```

---

## 🖥️ Usage

1. After restarting Antigravity, open **「Antigravity-CN」** from the left sidebar.
2. Toggle the switches as needed:
   - **Auto-Sync**: Automatically re-applies localization after silent client updates.
   - **Left Sidebar Quota Bar**: Shows real-time Gemini / Claude remaining quota above Settings.
3. Whenever `app.asar` is patched, click **「🔄 重启生效」** (click twice within 5s to confirm). Toggling **Enable Chinese UI** or **Left Sidebar Quota Bar** takes effect live without restarting.

### 🔄 Check & Apply Plugin Updates
- **One-Click Panel Update**: The sidebar panel silently checks GitHub Releases every 24h (offline-safe). When a newer version is found, click **「⬆️ 一键更新插件」** in the top banner to safely update (`git pull --ff-only` or SHA-256 verified Release ZIP) and re-inject automatically.
- **CLI & Opt-out**:
  ```bash
  node scripts/check-update.mjs           # Check for updates
  node scripts/check-update.mjs --apply   # Apply safe update
  DISABLE_UPDATE_CHECK=1                  # Disable online update checks
  ```

---

## 🛠️ CLI Commands (Optional)

```bash
npm run inject   # Unpack and inject localization into app.asar
npm run scan     # Scan native files, SKILL.md, plugin.json, and live /main.js
npm run review   # Run all 51 adversarial tests (including SHA-256 round-trip)
npm run restore  # Restore official unpatched English app.asar
```

---

## 📁 Directory Structure

```text
Antigravity-CN/
├── plugin.json                 # Antigravity plugin manifest
├── mcp_config.json             # MCP Server configuration
├── hooks.json                  # SessionStart auto-sync hook
├── CHANGELOG.md                # Release history (Chinese)
├── install.ps1 / install.sh    # Cross-platform one-line online installers
├── 一键安装.bat                 # Windows portable ZIP installer
├── app/                        # MCP App single-file UI source & build output
├── core/                       # Core engine (paths, runtime-engine, dictionary, inject, scan, review, restore)
├── hooks/session-check.mjs     # SessionStart auto-sync script
├── server/                     # MCP Server, config/state & detached restart helper
└── skills/antigravity-cn/      # Incremental localization Skill specification
```

---

## 📄 License

Licensed under the [MIT License](LICENSE).
