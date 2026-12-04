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
- Strictly isolates chat messages, code blocks, editors, and terminals, backed by a **26-test adversarial review suite** and **SHA-256 lossless restoration**;
- Combines an **MCP App sidebar panel + `SessionStart` hook** to detect official updates and re-apply patches automatically, alongside a **0-Token dual-row quota progress bar** (Gemini / Claude) above Settings;
- Pairs a live frontend bundle scanner (`/main.js`) with the bundled `antigravity-cn` Skill so localization evolves smoothly with every Antigravity release.

---

## ✨ Key Features

- **Left Sidebar「Antigravity-CN」Control Center**: One-click localization, incremental English scanner, two-step confirmed safe app restart, and one-click restore to official English.
- **Auto-Sync on Client Updates**: When enabled, automatically checks on `SessionStart` or panel open whether an Antigravity update overwrote `app.asar`, re-injects the dictionary, and scans for new untranslated strings.
- **Dual-Row Quota Progress Bar**: Displays live remaining percentage and reset countdown for both **Gemini** and **Claude** right above the sidebar Settings button (reads local status RPC directly, 0 Token cost, manual `↻` refresh).
- **Safe & Lossless**: `WeakMap`-tracked React node updates, `26/26` adversarial test checks, and exact SHA-256 restore against the current version's `app.asar.bak`.
- **Native Skill Integration**: Send **`汉化antigravity`** in any conversation to trigger the bundled `antigravity-cn` Skill for AI-assisted incremental dictionary updates.

---

## 📦 Installation

> **Prerequisites**: [Node.js](https://nodejs.org/) (`>= 18`) and Google Antigravity Desktop installed.

### Method 1: One-Line Online Install (Recommended)

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/MightyNight/Antigravity-CN/main/install.ps1 | iex
```

**macOS / Linux (Terminal):**
```bash
curl -fsSL https://raw.githubusercontent.com/MightyNight/Antigravity-CN/main/install.sh | bash
```

### Method 2: Portable Release Package (No CLI Needed)

1. Download `Antigravity-CN-v2.1.1.zip` from [**Latest Releases**](https://github.com/MightyNight/Antigravity-CN/releases/latest);
2. Extract the archive and double-click **`一键安装.bat`** (automatically installs the plugin, dependencies, and initial patch);
3. **Fully quit and restart Antigravity** (on Windows, right-click the system tray icon to quit first).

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
3. Whenever a patch is written, click **「🔄 重启 Antigravity」** (click twice within 5s to confirm) to reload cleanly.

---

## 🛠️ CLI Commands (Optional)

```bash
npm run inject   # Unpack and inject localization into app.asar
npm run scan     # Scan native files, SKILL.md, plugin.json, and live /main.js
npm run review   # Run all 26 adversarial tests (including SHA-256 round-trip)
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
