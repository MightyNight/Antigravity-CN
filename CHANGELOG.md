# 更新日志 (Changelog)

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
