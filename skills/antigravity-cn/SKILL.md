---
name: antigravity-cn
description: >-
  Use this skill whenever the user says "汉化antigravity", "汉化 antigravity", "更新汉化",
  or asks to translate/localize the Antigravity desktop app into Chinese. Automatically
  executes the self-contained Antigravity-CN plugin pipeline: incremental detection
  (core/scan.mjs), dictionary updates (core/dictionary.json & core/skill-prefixes.json),
  injection & repacking (core/inject.mjs), and adversarial review (core/review.mjs).
---

# Antigravity-CN 自动化汉化与增量维护技能规范

当用户发送完整指令 **“汉化antigravity”** 或提出汉化、增量翻译需求时，直接在插件根目录（`~/.gemini/config/plugins/Antigravity-CN`）按顺序执行以下流水线：

## 核心路径与资产（100% 插件自包含）
- 插件根目录: `~/.gemini/config/plugins/Antigravity-CN`
- 词典数据: `core/dictionary.json`、`core/skill-prefixes.json`（精选核心）与 `.data/user-dictionary.json`、`.data/user-skill-prefixes.json`（按需增量）
- 运行时引擎: `core/runtime-engine.js`（含运行期漏词精准捕获至 `.data/runtime-missed.json`）
- 增量检测: `node core/scan.mjs`（报告输出至 `.data/untranslated_report.json`，追加 `--deep` 可扫描实时 `/main.js`）
- 0 Token 自动补译 & 云端词库同步: `node core/auto-translate.mjs` / `node core/auto-translate.mjs --sync-cloud`
- 汉化打包: `node core/inject.mjs`
- 对抗审查: `node core/review.mjs`
- 无损还原: `node core/restore.mjs`

## 核心红线 (Hard Rules)
1. **绝对禁止杀死主进程**: 严禁执行 `taskkill /f /im Antigravity.exe`（仅用户主动在控制面板点击“重启 Antigravity”时由独立后台进程安全重启）。
2. **严禁侵入聊天与代码区**: `shouldSkipElement` / `isProtectedContainer` 必须跳过 `.prose`、`[data-message]`、`.monaco-editor`、`.xterm`、`pre`、`code`、`contenteditable`、`[data-agy-cn-widget]` 与表单输入正文。
3. **支持 React 节点与属性更新**: 保持 `WeakMap` 节点状态跟踪与安全切片替换，确保 React 复用节点与非聊天区 `<input placeholder>` 正常汉化。
4. **必须跑通对抗审查**: 每次改动后运行 `node core/review.mjs`，确保全部测试项 100% PASS。

## 自动化增量维护流水线
1. 执行 `node core/scan.mjs` 检测未翻译词条并读取 `.data/untranslated_report.json`；
2. 将新增词条增量追加至 `core/dictionary.json`（长描述技能前缀追加至 `core/skill-prefixes.json`）；
3. 执行 `node core/inject.mjs` 重编译注入 `app.asar`；
4. 执行 `node core/review.mjs` 验证全部对抗性测试用例 PASS。
