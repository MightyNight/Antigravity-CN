// --- Antigravity Translation Injection ---
(function() {
    // 基础对照词典
    const dict = /*__DICT_JSON__*/{};

    // 大小写不敏感快速查找表 (O(1)，解决 CSS uppercase 导致 LAYOUT CONTROLS 匹配不到问题)
    const lowerDict = Object.create(null);
    for (const k in dict) {
        lowerDict[k.toLowerCase()] = dict[k];
    }

    // 技能库动态长句前缀匹配表
    const skillPrefixes = /*__SKILL_PREFIXES_JSON__*/[];

    // 动态模式正则匹配器 (真实 JS 正则字面量，无模板字符串转义丢失)
    const patterns = [
        { re: /^Send feedback as\s+(.+)$/i, rep: '以此身份发送反馈：$1' },
        { re: /^Plugin:[ \t]*(.+)$/i, rep: '插件：$1' },
        { re: /^Describe the (.+?) you encountered\.\.\.$/i, rep: '请描述您遇到的 $1 缺陷...' },

        // --- 动态正则补充 ---
        { re: /^Learn more about\s+(.+)$/i, rep: '了解更多关于 $1' },
        { re: /^When toggled on, (.+?) collects usage data to help Google enhance performance and features\.$/i, rep: '开启后，$1 将收集用量数据以帮助 Google 提升性能与功能特性。' },
        { re: /^Receive product updates, tips, and promotions from Google (.+?) via email\.$/i, rep: '通过电子邮件接收来自 Google $1 的产品更新、技巧与推广资讯。' },
        { re: /^Google (.+?) Terms of Service$/i, rep: 'Google $1 服务条款' },
        { re: /^Modified in\s+(\d+)\s+projects?$/i, rep: '修改于 $1 个项目' },
        { re: /^(.+?)\s+needs?\s+the terminal sandbox,\s+which isn't available on this host\.$/i, rep: '$1 需要终端沙箱环境，当前主机暂不支持。' },
        { re: /^Select Sidebar Item (\d+)$/i, rep: '切换到侧边栏第 $1 项' },
        { re: /^Resume (\d+) comment drafts?$/i, rep: '恢复 $1 条评论草稿' },
        { re: /^Configure the browser subagent\. It requires (.+?) to be installed\. The browser subagent can be invoked by typing \/browser in the conversation input box\.$/i, rep: '配置浏览器子智能体。此功能需要安装 $1。可以在对话输入框中输入 /browser 来唤起浏览器子智能体。' },

        { re: /^Subagents\s*(\d+)$/i, rep: '子智能体 $1' },
        { re: /^Files Changed\s*(\d+)$/i, rep: '已修改文件 $1' },
        { re: /^Artifacts\s*(\d+)$/i, rep: '产物工件 $1' },
        { re: /^Uploads\s*(\d+)$/i, rep: '上传文件 $1' },
        { re: /^Background Tasks\s*(\d+)$/i, rep: '后台任务 $1' },
        { re: /^Terminals\s*(\d+)$/i, rep: '终端列表 $1' },
        { re: /^Show (\d+) breakdowns?$/i, rep: '显示 $1 项细分明细' },
        { re: /^Skills (\d+)$/i, rep: '技能 ($1)' },
        { re: /^Modified in (.+)$/i, rep: '修改于 $1' },
        { re: /^Your Plan: (.+)$/i, rep: '当前订阅方案：$1' },
        { re: /^Models within this group:\s*(.+)$/i, rep: '该分组包含的模型：$1' },
        { re: /^Exit code:\s*(\d+)$/i, rep: '退出码: $1' },
        { re: /^Exit code\s*(\d+)$/i, rep: '退出码 $1' },
        { re: /^(\d+)\s*d$/i, rep: '$1 天前' },
        { re: /^(\d+)\s*h$/i, rep: '$1 小时前' },
        { re: /^(\d+)\s*m$/i, rep: '$1 分钟前' },
        { re: /^(\d+)\s*s$/i, rep: '$1 秒前' },
        { re: /^(\d+)\s*w$/i, rep: '$1 周前' },
        { re: /^(\d+)\s*mo$/i, rep: '$1 个月前' },
        { re: /^(\d+)\s*y$/i, rep: '$1 年前' },
        { re: /^(\d+)\s*days?\s*ago$/i, rep: '$1 天前' },
        { re: /^(\d+)\s*hours?\s*ago$/i, rep: '$1 小时前' },
        { re: /^(\d+)\s*minutes?\s*ago$/i, rep: '$1 分钟前' },
        { re: /^(\d+)\s*seconds?\s*ago$/i, rep: '$1 秒前' },
        { re: /^just now$/i, rep: '刚刚' },
        { re: /^today$/i, rep: '今天' },
        { re: /^yesterday$/i, rep: '昨天' },
        { re: /^(\d+)\s*days?,?\s*(\d+)\s*hours?$/i, rep: '$1 天 $2 小时' },
        { re: /^(\d+)\s*hours?,?\s*(\d+)\s*minutes?$/i, rep: '$1 小时 $2 分钟' },
        { re: /^(\d+)\s*days?$/i, rep: '$1 天' },
        { re: /^(\d+)\s*hours?$/i, rep: '$1 小时' },
        { re: /^(\d+)\s*minutes?$/i, rep: '$1 分钟' },
        { re: /^(\d+)\s*seconds?$/i, rep: '$1 秒' }
    ];

    const hasLatinRe = /[a-zA-Z]/;
    const whitespaceRe = /\s+/g;

    const ENABLE_TRANSLATION_DEFAULT = /*__ENABLE_TRANSLATION__*/true;
    const COLLECT_MISSED_UI_DEFAULT = /*__COLLECT_MISSED_UI__*/true;
    const SHOW_QUOTA_WIDGET_DEFAULT = /*__SHOW_QUOTA_WIDGET__*/false;

    let cachedCfg = null;
    let cachedCfgAt = 0;
    let cachedIpc = undefined;

    function getIpcRenderer() {
        if (cachedIpc !== undefined) return cachedIpc;
        try {
            if (typeof require === 'function') {
                const el = require('electron');
                cachedIpc = (el && el.ipcRenderer) || null;
                return cachedIpc;
            }
        } catch {}
        cachedIpc = null;
        return null;
    }

    function getPluginDataDir() {
        try {
            if (typeof require !== 'function') return null;
            const pathMod = require('path');
            const osMod = require('os');
            const home = (typeof process !== 'undefined' && process.env && (process.env.USERPROFILE || process.env.HOME)) || osMod.homedir();
            return pathMod.join(home, '.gemini', 'config', 'plugins', 'Antigravity-CN', '.data');
        } catch {
            return null;
        }
    }

    function readPluginConfig() {
        const now = Date.now();
        if (cachedCfg && now - cachedCfgAt < 2000) return cachedCfg;
        cachedCfgAt = now;
        try {
            const ipc = getIpcRenderer();
            if (ipc && typeof ipc.sendSync === 'function') {
                const res = ipc.sendSync('agy-cn:get-config-sync');
                if (res && typeof res === 'object') {
                    cachedCfg = res;
                    return cachedCfg;
                }
            }
            if (typeof require === 'function') {
                const fsMod = require('fs');
                const pathMod = require('path');
                const dataDir = getPluginDataDir();
                if (dataDir) {
                    const cfgPath = pathMod.join(dataDir, 'config.json');
                    if (fsMod.existsSync(cfgPath)) {
                        cachedCfg = JSON.parse(fsMod.readFileSync(cfgPath, 'utf8'));
                        return cachedCfg;
                    }
                }
            }
        } catch {}
        cachedCfg = {};
        return cachedCfg;
    }

    function isTranslationEnabled() {
        const cfg = readPluginConfig();
        return typeof cfg.enableTranslation === 'boolean' ? cfg.enableTranslation : ENABLE_TRANSLATION_DEFAULT;
    }

    function isCollectMissedEnabled() {
        const cfg = readPluginConfig();
        return typeof cfg.collectMissedUi === 'boolean' ? cfg.collectMissedUi : COLLECT_MISSED_UI_DEFAULT;
    }

    const UI_CHROME_SELECTOR = '[role="menu"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="listbox"], [role="option"], [role="dialog"], [role="alertdialog"], [role="tooltip"], [role="tab"], [role="tablist"], [role="switch"], [data-testid*="customize"], [data-testid*="filter"], [data-testid*="setting"]';
    const CONVERSATION_ROW_SELECTOR = '[data-testid="conversation-item"], [data-testid="conversation-title"], [data-testid="settings-nav-item-Account"]';
    const missedBuffer = new Set();
    let missedFlushTimer = null;

    const AI_MODEL_NAME_RE = /^(?:Gemini|Claude|GPT|Llama|Mistral|DeepSeek|Qwen|Grok)(?:[-\s]+(?:\d+(?:\.\d+)*|Pro|Flash|Ultra|Lite|Mini|Nano|Opus|Sonnet|Haiku|Neon|Carbon|Hydrogen|Argon|Helium|Oxygen|Xenon|Krypton|Omni|Live|Thinking|Preview|Exp|High|Medium|Low|Fast|Max|API|CLI|SDK|Web))+$/i;
    const BRAND_OR_PRODUCT_RE = /^(?:Google\s+AI\s+(?:Pro|Ultra|Plus|Studio)|AI\s+(?:Pro|Ultra)|Google\s+(?:Drive|Docs|Sheets|Slides|Calendar|Gmail|Chrome|Cloud|Antigravity(?:\s+SDK)?)|Antigravity(?:-CN)?|Orchestrator|Turbo|Mendel|Default\s*\(Mendel\)|Firebase|Figma|Canva|Cloudflare|Netlify|Databricks|Auth0|Looker|ClickUp|Harvey|Bigin|Arize\s+AX|GitHub|Chromium|Electron|Node\.js|Gemini\s+API|Google\s+Antigravity\s+SDK)$/i;
    const KEYCAP_RE = /^(?:Ctrl|Alt|Shift|Cmd|Meta|Enter|Esc|Tab|Space|Backspace|Delete|Up|Down|Left|Right)$/;
    const SNAKE_ID_RE = /^[A-Za-z0-9-]+_[A-Za-z0-9_.-]+$/;
    const PAREN_ID_RE = /\([A-Za-z0-9_-]+_[A-Za-z0-9_-]+\)$/;
    const SLUG_ID_RE = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+){2,}$/;
    const SLASH_TOKEN_RE = /^\/[A-Za-z][\w-]*$/;
    const KEBAB_ID_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
    const LOWERCASE_RESERVED_IDS = new Set([
        'plan', 'browser', 'teamwork', 'learn', 'boost', 'compact',
        'schedule', 'goal', 'swarm', 'automation', 'conversations',
        'plugin', 'skills', 'rules', 'grill-me', 'agy-customizations', 'antigravity-cn',
    ]);

    function isNonTranslatableProperNoun(raw) {
        const s = String(raw || '').trim();
        if (!s) return false;
        if (LOWERCASE_RESERVED_IDS.has(s)) return true;
        if (SLASH_TOKEN_RE.test(s)) return true;
        if (KEBAB_ID_RE.test(s)) return true;
        if (AI_MODEL_NAME_RE.test(s)) return true;
        if (BRAND_OR_PRODUCT_RE.test(s)) return true;
        if (KEYCAP_RE.test(s)) return true;
        if (SNAKE_ID_RE.test(s)) return true;
        if (PAREN_ID_RE.test(s)) return true;
        if (SLUG_ID_RE.test(s)) return true;
        if (s.includes('↵')) return true;
        if (s.split(/\s+/).length <= 3 && !/[.,!?;:()[\]]/.test(s) && /\b(?:Enter|Ctrl|Alt|Shift|Cmd)$/.test(s)) return true;
        return false;
    }

    function isSafeRuntimeUiCandidate(trimmed) {
        if (!trimmed || trimmed.length < 2 || trimmed.length > 120) return false;
        if (!/^[A-Z]/.test(trimmed)) return false;
        if (!/[a-z]/.test(trimmed)) return false;
        if (/[\u4e00-\u9fa5]/.test(trimmed)) return false;
        if (isNonTranslatableProperNoun(trimmed)) return false;
        if (/https?:\/\/|:\/\/|@|\/|\\|\{|\}|\[|\]|<|>|=|;|`/.test(trimmed)) return false;
        if (/\.(js|ts|tsx|jsx|json|md|css|html|exe|bat|ps1|sh|py|png|jpg|svg)$/i.test(trimmed)) return false;
        if (/^(?:Ctrl|Alt|Cmd|Shift|Meta)\+/i.test(trimmed)) return false;
        if (/^(?:Google Sans|Inter|Roboto|Consolas|Menlo|Cascadia Code|JetBrains Mono|SF Pro)(?:\s+Mono)?$/i.test(trimmed)) return false;
        if (trimmed.split(/\s+/).length > 18) return false;
        return true;
    }

    function isInsideUiChrome(elem) {
        if (!elem || !elem.closest) return false;
        if (elem.closest('[data-testid="settings-sidebar"]')) return false;
        if (elem.closest(UI_CHROME_SELECTOR)) return true;
        if (typeof document !== 'undefined' && document.querySelector) {
            const settingsSidebar = document.querySelector('[data-testid="settings-sidebar"]');
            if (settingsSidebar) {
                const modalRoot = settingsSidebar.parentElement && settingsSidebar.parentElement.parentElement;
                if (modalRoot && modalRoot.contains && modalRoot.contains(elem)) {
                    return true;
                }
            }
        }
        return false;
    }

    function flushMissedUiBuffer() {
        missedFlushTimer = null;
        if (missedBuffer.size === 0) return;
        try {
            const ipc = getIpcRenderer();
            if (ipc && typeof ipc.send === 'function') {
                ipc.send('agy-cn:record-missed', Array.from(missedBuffer));
                return;
            }
            if (typeof require !== 'function') return;
            const fsMod = require('fs');
            const pathMod = require('path');
            const dataDir = getPluginDataDir();
            if (!dataDir) return;
            fsMod.mkdirSync(dataDir, { recursive: true });
            const missedPath = pathMod.join(dataDir, 'runtime-missed.json');
            let existing = [];
            if (fsMod.existsSync(missedPath)) {
                try {
                    const parsed = JSON.parse(fsMod.readFileSync(missedPath, 'utf8'));
                    if (Array.isArray(parsed)) existing = parsed;
                } catch {}
            }
            const merged = new Set(existing);
            for (const item of missedBuffer) {
                if (merged.size >= 150) break;
                merged.add(item);
            }
            fsMod.writeFileSync(missedPath, JSON.stringify(Array.from(merged), null, 2), 'utf8');
        } catch {}
    }

    function recordMissedUiText(elem, rawText) {
        try {
            if ((!getIpcRenderer() && typeof require !== 'function') || !elem || !elem.closest || !isCollectMissedEnabled()) return;
            if (missedBuffer.size >= 150) return;
            const trimmed = String(rawText || '').trim().replace(whitespaceRe, ' ');
            if (!isSafeRuntimeUiCandidate(trimmed)) return;
            if (!isInsideUiChrome(elem)) return;
            if (isProtectedContainer(elem) || elem.closest(CONVERSATION_ROW_SELECTOR)) return;
            if (missedBuffer.has(trimmed)) return;
            missedBuffer.add(trimmed);
            if (!missedFlushTimer && typeof setTimeout === 'function') {
                missedFlushTimer = setTimeout(flushMissedUiBuffer, 5000);
            }
        } catch {}
    }

    let isTranslating = false;
    // WeakMap 存储每个节点最近一次翻译后的文本值，解决 React 复用文本节点更新内容时不触发再次翻译的问题
    const translatedNodeValues = new WeakMap();

    function replaceTrimmed(text, trimmed, replacement) {
        const idx = text.indexOf(trimmed);
        if (idx === -1) return replacement;
        return text.slice(0, idx) + replacement + text.slice(idx + trimmed.length);
    }

    function isProtectedContainer(elem) {
        if (!elem || elem.nodeType !== 1) return false;
        if (elem.isContentEditable) return true;
        if (elem.closest && elem.closest('[contenteditable], [role="textbox"], [data-lexical-editor], .ProseMirror, [data-slate-editor]')) {
            return true;
        }

        const cls = elem.className;
        if (typeof cls === 'string') {
            if (
                cls.includes('monaco-editor') ||
                cls.includes('xterm') ||
                cls.includes('prose') ||
                cls.includes('markdown') ||
                cls.includes('chat-history') ||
                cls.includes('chat-container') ||
                cls.includes('message-content') ||
                cls.includes('conversation-turn')
            ) {
                return true;
            }
        }
        if (
            elem.closest &&
            elem.closest('.prose, [data-message], .chat-message, .monaco-editor, .xterm, [data-testid="conversation-item"], [data-testid="message-body"], [data-agy-cn-widget], [data-testid="menu-option-label"], [data-testid="menu-option-trailing-label"]')
        ) {
            return true;
        }
        return false;
    }

    // 跳过特定容器（用户聊天内容、代码编辑器、终端输出、表单输入等，防止污染与卡顿）
    function shouldSkipElement(elem) {
        if (!elem || elem.nodeType !== 1) return false;
        const tag = elem.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CODE' || tag === 'PRE' || tag === 'TEXTAREA' || tag === 'INPUT') {
            return true;
        }
        return isProtectedContainer(elem);
    }

    function translateText(text) {
        if (!text || typeof text !== 'string') return text;
        const trimmed = text.trim();
        if (!trimmed || !hasLatinRe.test(trimmed)) return text;
        if (isNonTranslatableProperNoun(trimmed)) return text;

        // 1. 精确全匹配（最高优先级，O(1) 字典查表）
        if (Object.prototype.hasOwnProperty.call(dict, trimmed)) {
            return replaceTrimmed(text, trimmed, dict[trimmed]);
        }

        // 2. 空白字符规范化匹配（应对 HTML/CSS 换行导致的多行文本）
        const normalized = trimmed.replace(whitespaceRe, ' ');
        if (Object.prototype.hasOwnProperty.call(dict, normalized)) {
            return replaceTrimmed(text, trimmed, dict[normalized]);
        }

        // 3. 大小写自适应匹配（应对 CSS text-transform: uppercase 如 LAYOUT CONTROLS, CONVERSATION）
        // 单个全小写单词（如 plan / browser / learn）多为命令名或标识符，不走大小写不敏感回退
        if (!/^[a-z][a-z0-9_-]*$/.test(normalized)) {
            const lower = normalized.toLowerCase();
            if (Object.prototype.hasOwnProperty.call(lowerDict, lower)) {
                return replaceTrimmed(text, trimmed, lowerDict[lower]);
            }
        }

        // 4. 技能库与扩展描述前缀智能匹配（解决 SKILL.md 动态长句与末尾换行/截断匹配）
        const clean = trimmed.replace(/^["'`]+|["'`]+$/g, '');
        for (let i = 0; i < skillPrefixes.length; i++) {
            const sp = skillPrefixes[i];
            if (trimmed.startsWith(sp.prefix) || clean.startsWith(sp.prefix)) {
                return replaceTrimmed(text, trimmed, sp.chinese);
            }
        }

        // 5. 动态正则模式匹配（时间戳、徽标数字、Plugin: xxx、Send feedback as 等）
        for (let i = 0; i < patterns.length; i++) {
            if (patterns[i].re.test(trimmed)) {
                return replaceTrimmed(text, trimmed, trimmed.replace(patterns[i].re, patterns[i].rep));
            }
            if (patterns[i].re.test(normalized)) {
                return replaceTrimmed(text, trimmed, normalized.replace(patterns[i].re, patterns[i].rep));
            }
        }

        // 6. 受控动态模板长句处理
        const mapSurfaceWord = (w) => {
            const lw = String(w || '').trim().toLowerCase();
            const map = {
                cloud: '云端',
                remote: '远程',
                local: '本地',
                enterprise: '企业',
                project: '项目',
                workspace: '工作区',
                folders: '文件夹',
                resources: '资源',
            };
            return map[lw] || w;
        };

        let m;
        if ((m = normalized.match(/^Controls permissions for (.+?) conversations\.$/i))) {
            return replaceTrimmed(text, trimmed, '控制' + mapSurfaceWord(m[1]) + '对话的权限。');
        }
        if ((m = normalized.match(/^Configure what the agent can do in local and (.+?) conversations\.$/i))) {
            return replaceTrimmed(text, trimmed, '配置智能体在本地和' + mapSurfaceWord(m[1]) + '对话中可执行的操作。');
        }
        if ((m = normalized.match(/^Configure global network secrets and environment variables for your (.+?) environments\.$/i))) {
            return replaceTrimmed(text, trimmed, '为您的' + mapSurfaceWord(m[1]) + '环境配置全局网络密钥和环境变量。');
        }
        if ((m = normalized.match(/^Configure global network secrets for your (.+?) environments\.$/i))) {
            return replaceTrimmed(text, trimmed, '为您的' + mapSurfaceWord(m[1]) + '环境配置全局网络密钥。');
        }
        if ((m = normalized.match(/^Manage (project|workspace) (folders|resources), agent settings, and permissions\.$/i))) {
            return replaceTrimmed(text, trimmed, '管理' + mapSurfaceWord(m[1]) + mapSurfaceWord(m[2]) + '、智能体设置和权限。');
        }
        if ((m = normalized.match(/^Manage (project|workspace) (folders|resources) and settings\.$/i))) {
            return replaceTrimmed(text, trimmed, '管理' + mapSurfaceWord(m[1]) + mapSurfaceWord(m[2]) + '和设置。');
        }
        if ((m = normalized.match(/^Manage (project|workspace) (folders|resources)\.$/i))) {
            return replaceTrimmed(text, trimmed, '管理' + mapSurfaceWord(m[1]) + mapSurfaceWord(m[2]) + '。');
        }
        if ((m = normalized.match(/^When toggled on, (.+?) will use your AI credits to fulfill model requests once you're out of model quota\. \1 will always use your model quota first before using AI credits\.$/i))) {
            return replaceTrimmed(text, trimmed, '开启后，当您的模型配额耗尽时，' + m[1] + ' 将使用您的 AI 积分继续响应模型请求。' + m[1] + ' 始终优先消耗模型配额，再使用 AI 积分。');
        }
        if ((m = normalized.match(/^Show (\d+) more subagents?$/i))) {
            return replaceTrimmed(text, trimmed, '展开其余 ' + m[1] + ' 个子智能体');
        }
        if ((m = normalized.match(/^Show (\d+) more \(([\d,]+) remaining\)$/i))) {
            return replaceTrimmed(text, trimmed, '再显示 ' + m[1] + ' 项（剩余 ' + m[2] + ' 项）');
        }
        if ((m = normalized.match(/^Show in Sidebar \((\d+)\/(\d+)\)$/i))) {
            return replaceTrimmed(text, trimmed, '在侧边栏中显示 (' + m[1] + '/' + m[2] + ')');
        }
        if ((m = normalized.match(/^Automatically create a new (.+?) workspace when the conversation starts$/i))) {
            return replaceTrimmed(text, trimmed, '在对话开始时自动创建新的 ' + m[1] + ' 工作区');
        }
        if ((m = normalized.match(/^Resets in (\d+)\s*d(?:\s+(\d+)\s*h)?$/i))) {
            return replaceTrimmed(text, trimmed, m[2] ? ('将在 ' + m[1] + ' 天 ' + m[2] + ' 小时后重置') : ('将在 ' + m[1] + ' 天后重置'));
        }
        if ((m = normalized.match(/^Resets in (\d+)\s*h(?:\s+(\d+)\s*m)?$/i))) {
            return replaceTrimmed(text, trimmed, m[2] ? ('将在 ' + m[1] + ' 小时 ' + m[2] + ' 分钟后重置') : ('将在 ' + m[1] + ' 小时后重置'));
        }
        if ((m = normalized.match(/^Resets in (\d+)\s*m$/i))) {
            return replaceTrimmed(text, trimmed, '将在 ' + m[1] + ' 分钟后重置');
        }

        // (A) 针对带倒计时的额度刷新提示
        if (trimmed.includes('it will fully refresh in ')) {
            let res = text.replace(
                /You have used some of your weekly limit, it will fully refresh in (\d+)\s*days?,?\s*(\d+)\s*hours?\.?/gi,
                '您已使用部分本周配额，将在 $1 天 $2 小时后完全刷新重置。'
            );
            res = res.replace(
                /You have used some of your 5-hour limit, it will fully refresh in (\d+)\s*hours?,?\s*(\d+)\s*minutes?\.?/gi,
                '您已使用部分 5 小时配额，将在 $1 小时 $2 分钟后完全刷新重置。'
            );
            res = res.replace(/it will fully refresh in /gi, '重置刷新倒计时：');
            return res;
        }

        // (B) 针对 "Learn more about ..." 动态信息提示
        if (/^Learn more about/i.test(trimmed)) {
            const after = trimmed.slice(16).trim();
            if (!after) {
                return replaceTrimmed(text, trimmed, '了解更多关于');
            }
            const transTerm =
                (Object.prototype.hasOwnProperty.call(dict, after) ? dict[after] : null) ||
                (Object.prototype.hasOwnProperty.call(lowerDict, after.toLowerCase()) ? lowerDict[after.toLowerCase()] : null) ||
                after;
            return replaceTrimmed(text, trimmed, '了解更多关于 ' + transTerm);
        }

        // (C) 针对包含独立链接拆分的 "Also includes ... when working in ..." 句子
        if (trimmed.includes('Also includes') || trimmed.includes('when working')) {
            let res = text.replace(/Also includes/gi, '亦包含');
            res = res.replace(/when working in these conversations\.?/gi, '（在此类独立会话中生效）。');
            res = res.replace(/when working in this project\.?/gi, '（在当前项目中生效）。');
            res = res.replace(/when working in these conversations/gi, '（在此类独立会话中生效）');
            res = res.replace(/when working in this project/gi, '（在当前项目中生效）');
            res = res.replace(/when working/gi, '生效于');
            return res;
        }

        return text;
    }

    function translateElementAttributes(node) {
        if (node.placeholder && hasLatinRe.test(node.placeholder)) {
            const t = translateText(node.placeholder);
            if (t !== node.placeholder) node.placeholder = t;
        }
        if (node.title && hasLatinRe.test(node.title)) {
            const t = translateText(node.title);
            if (t !== node.title) node.title = t;
        }
        const aria = typeof node.getAttribute === 'function' ? node.getAttribute('aria-label') : null;
        if (aria && hasLatinRe.test(aria)) {
            const t = translateText(aria);
            if (t !== aria && typeof node.setAttribute === 'function') node.setAttribute('aria-label', t);
        }
        if (node.tagName === 'INPUT' && (node.type === 'button' || node.type === 'submit')) {
            if (node.value && hasLatinRe.test(node.value)) {
                const t = translateText(node.value);
                if (t !== node.value) node.value = t;
            }
        }
    }

    function translateNode(node) {
        if (!node || !isTranslationEnabled()) return;

        // 文本节点
        if (node.nodeType === 3) {
            const val = node.nodeValue;
            if (!val || translatedNodeValues.get(node) === val) return;
            if (hasLatinRe.test(val)) {
                if (node.parentElement && shouldSkipElement(node.parentElement)) {
                    return;
                }
                const trans = translateText(val);
                if (trans !== val) {
                    isTranslating = true;
                    try {
                        node.nodeValue = trans;
                        translatedNodeValues.set(node, trans);
                    } finally {
                        isTranslating = false;
                    }
                } else if (node.parentElement) {
                    recordMissedUiText(node.parentElement, val);
                }
            }
            return;
        }

        // 元素节点
        if (node.nodeType === 1) {
            const tag = node.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA') {
                // 仅翻译非聊天/代码区表单控件的占位符/提示等元数据属性，绝不触碰用户输入内容，且不遍历子节点
                if (!isProtectedContainer(node)) {
                    translateElementAttributes(node);
                }
                return;
            }

            if (shouldSkipElement(node)) return;

            translateElementAttributes(node);

            const children = node.childNodes;
            if (children) {
                for (let i = 0; i < children.length; i++) {
                    translateNode(children[i]);
                }
            }
        }
    }

    // 核心变动监听器（带 isTranslating 互斥锁与 characterData 保护）
    const observer = new MutationObserver((mutations) => {
        if (isTranslating || !isTranslationEnabled()) return;
        for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            if (m.type === 'childList') {
                for (let j = 0; j < m.addedNodes.length; j++) {
                    translateNode(m.addedNodes[j]);
                }
            } else if (m.type === 'characterData') {
                const target = m.target;
                const val = target.nodeValue;
                if (val && translatedNodeValues.get(target) !== val && hasLatinRe.test(val)) {
                    if (target.parentElement && shouldSkipElement(target.parentElement)) {
                        continue;
                    }
                    const trans = translateText(val);
                    if (trans !== val) {
                        isTranslating = true;
                        try {
                            target.nodeValue = trans;
                            translatedNodeValues.set(target, trans);
                        } finally {
                            isTranslating = false;
                        }
                    } else if (target.parentElement) {
                        recordMissedUiText(target.parentElement, val);
                    }
                }
            }
        }
    });

    // ========================================================
    // 左侧栏底部双行额度进度条 (Antigravity-CN Quota Widget)
    // ========================================================
    function isQuotaWidgetEnabled() {
        const cfg = readPluginConfig();
        return typeof cfg.showQuotaWidget === 'boolean' ? cfg.showQuotaWidget : SHOW_QUOTA_WIDGET_DEFAULT;
    }

    function formatResetCountdown(resetTimeIso) {
        if (!resetTimeIso) return '--';
        const target = new Date(resetTimeIso).getTime();
        if (Number.isNaN(target)) return '--';
        const diffMs = target - Date.now();
        if (diffMs <= 0) return '已刷新';
        const totalMins = Math.floor(diffMs / 60000);
        const days = Math.floor(totalMins / (60 * 24));
        const hours = Math.floor((totalMins % (60 * 24)) / 60);
        const mins = totalMins % 60;
        if (days > 0) return days + '天' + hours + '时';
        if (hours > 0) return hours + '时' + mins + '分';
        return mins + '分';
    }

    function unwrapQuotaSummary(payload) {
        let root = payload;
        if (root && root.response && typeof root.response === 'object') root = root.response;
        if (root && root.summary && typeof root.summary === 'object') root = root.summary;
        return root;
    }

    function parseQuotaSummary(payload) {
        const root = unwrapQuotaSummary(payload);
        if (!root || typeof root !== 'object') return null;

        const candidates = [];
        function collectBucket(b, ctxText) {
            if (!b || typeof b !== 'object' || b.disabled === true) return;
            const id = b.bucketId || b.bucket_id || b.id || '';
            const name = b.displayName || b.display_name || b.name || '';
            const desc = b.description || '';
            const modelList = Array.isArray(b.models)
                ? b.models.join(' ')
                : (Array.isArray(b.modelNames) ? b.modelNames.join(' ') : '');
            const label = [ctxText, id, name, desc, modelList].filter(Boolean).join(' ');
            const reset = b.resetTime || b.reset_time || b.nextResetTime || b.next_reset_time || b.resetAt || b.reset_at || b.windowResetTime || null;
            let rawFrac;
            if (typeof b.remainingFraction === 'number') rawFrac = b.remainingFraction;
            else if (typeof b.remaining_fraction === 'number') rawFrac = b.remaining_fraction;
            else if (b.remaining && typeof b.remaining.value === 'number') rawFrac = b.remaining.value;
            const hasFrac = typeof rawFrac === 'number';
            if (label || hasFrac) {
                candidates.push({
                    label: label,
                    hasFrac: hasFrac,
                    frac: hasFrac ? rawFrac : 1,
                    reset: reset,
                    explicit: hasFrac || Boolean(id || name || b.window),
                });
            }
        }

        if (Array.isArray(root.buckets)) {
            for (let i = 0; i < root.buckets.length; i++) {
                collectBucket(root.buckets[i], '');
            }
        }
        if (Array.isArray(root.groups)) {
            for (let i = 0; i < root.groups.length; i++) {
                const g = root.groups[i];
                if (!g || typeof g !== 'object' || g.disabled === true) continue;
                const gModels = Array.isArray(g.models)
                    ? g.models.join(' ')
                    : (Array.isArray(g.modelNames) ? g.modelNames.join(' ') : '');
                const gCtx = [g.groupId || g.group_id || g.id, g.displayName || g.display_name || g.name, g.description, gModels].filter(Boolean).join(' ');
                if (Array.isArray(g.buckets)) {
                    for (let j = 0; j < g.buckets.length; j++) {
                        collectBucket(g.buckets[j], gCtx);
                    }
                } else {
                    collectBucket(g, gCtx);
                }
            }
        }

        if (candidates.length === 0) return null;

        function summarize(re) {
            let minFrac = null;
            let earliestReset = null;
            let matchedAny = false;
            let fallbackReset = null;
            for (let i = 0; i < candidates.length; i++) {
                const c = candidates[i];
                if (!c.explicit || !re.test(c.label)) continue;
                matchedAny = true;
                if (fallbackReset === null && c.reset) fallbackReset = c.reset;
                if (c.hasFrac) {
                    if (minFrac === null || c.frac < minFrac) {
                        minFrac = c.frac;
                        earliestReset = c.reset;
                    }
                }
            }
            if (!matchedAny) return null;
            if (minFrac === null) {
                minFrac = 1;
                earliestReset = fallbackReset;
            }
            const pct = Math.max(0, Math.min(100, Math.round(minFrac * 100)));
            return { pct: pct, reset: formatResetCountdown(earliestReset) };
        }

        const gemini = summarize(/gemini|neon|carbon|hydrogen|orchestrator/i);
        const claude = summarize(/claude|anthropic|opus|sonnet|haiku/i);
        if (!gemini && !claude) return null;
        return { gemini: gemini, claude: claude };
    }

    function sanitizeQuotaDebug(summaryRaw, statusRaw) {
        function pickResetKeys(obj) {
            if (!obj || typeof obj !== 'object') return {};
            const out = {};
            const keys = ['resetTime', 'reset_time', 'nextResetTime', 'next_reset_time', 'resetAt', 'reset_at', 'windowResetTime'];
            for (let i = 0; i < keys.length; i++) {
                if (obj[keys[i]] !== undefined) out[keys[i]] = obj[keys[i]];
            }
            return out;
        }
        function mapBucket(b) {
            if (!b || typeof b !== 'object') return null;
            let frac = null;
            if (typeof b.remainingFraction === 'number') frac = b.remainingFraction;
            else if (typeof b.remaining_fraction === 'number') frac = b.remaining_fraction;
            else if (b.remaining && typeof b.remaining.value === 'number') frac = b.remaining.value;
            return Object.assign({
                keys: Object.keys(b),
                bucketId: b.bucketId || b.bucket_id || b.id || null,
                displayName: b.displayName || b.display_name || b.name || null,
                description: b.description || null,
                window: b.window || null,
                disabled: Boolean(b.disabled),
                remainingFraction: frac,
            }, pickResetKeys(b));
        }
        const root = unwrapQuotaSummary(summaryRaw);
        let summarySnap = null;
        if (root && typeof root === 'object') {
            summarySnap = {
                topKeys: Object.keys(root),
                buckets: Array.isArray(root.buckets) ? root.buckets.map(mapBucket) : null,
                groups: Array.isArray(root.groups) ? root.groups.map((g) => g && typeof g === 'object' ? {
                    keys: Object.keys(g),
                    id: g.groupId || g.group_id || g.id || null,
                    displayName: g.displayName || g.display_name || g.name || null,
                    description: g.description || null,
                    buckets: Array.isArray(g.buckets) ? g.buckets.map(mapBucket) : null,
                } : null) : null,
                modelAvailabilityKeys: (root.modelAvailabilities && typeof root.modelAvailabilities === 'object') ? Object.keys(root.modelAvailabilities) : null,
            };
        }
        let statusSnap = null;
        const models = statusRaw && statusRaw.userStatus && statusRaw.userStatus.cascadeModelConfigData && statusRaw.userStatus.cascadeModelConfigData.clientModelConfigs;
        if (Array.isArray(models)) {
            statusSnap = models.map((m) => ({
                label: m && m.label ? m.label : null,
                remainingFraction: m && m.quotaInfo && typeof m.quotaInfo.remainingFraction === 'number' ? m.quotaInfo.remainingFraction : null,
                resetTime: m && m.quotaInfo ? (m.quotaInfo.resetTime || null) : null,
            }));
        }
        return { capturedAt: new Date().toISOString(), summary: summarySnap, userStatusModels: statusSnap };
    }

    function parseQuotaData(payload) {
        const models = payload && payload.userStatus && payload.userStatus.cascadeModelConfigData && payload.userStatus.cascadeModelConfigData.clientModelConfigs;
        if (!Array.isArray(models) || models.length === 0) return null;

        function summarize(re) {
            let minFrac = null;
            let earliestReset = null;
            for (let i = 0; i < models.length; i++) {
                const m = models[i];
                if (!m || !m.label || !re.test(m.label)) continue;
                const q = m.quotaInfo;
                if (!q || typeof q.remainingFraction !== 'number') continue;
                if (minFrac === null || q.remainingFraction < minFrac) {
                    minFrac = q.remainingFraction;
                    earliestReset = q.resetTime || null;
                }
            }
            if (minFrac === null) return null;
            const pct = Math.max(0, Math.min(100, Math.round(minFrac * 100)));
            return { pct: pct, reset: formatResetCountdown(earliestReset) };
        }

        return {
            gemini: summarize(/gemini|orchestrator/i),
            claude: summarize(/claude/i),
        };
    }

    function getBarColor(pct) {
        if (pct > 40) return '#10b981';
        if (pct >= 15) return '#f59e0b';
        return '#ef4444';
    }

    function initQuotaWidget() {
        if (typeof window === 'undefined' || typeof fetch !== 'function' || !document.querySelector) return;

        let lastData = null;
        let isFetching = false;

        function removeWidget() {
            const existing = document.getElementById('agy-cn-quota-widget');
            if (existing && existing.parentElement) existing.parentElement.removeChild(existing);
        }

        function ensureWidget() {
            if (!isQuotaWidgetEnabled()) {
                removeWidget();
                return null;
            }
            const settingsBtn = document.querySelector('[data-testid="settings-button"]');
            if (!settingsBtn || !settingsBtn.parentElement) return null;

            const parentWidth = settingsBtn.parentElement.getBoundingClientRect ? settingsBtn.parentElement.getBoundingClientRect().width : 200;
            let widget = document.getElementById('agy-cn-quota-widget');
            if (parentWidth > 0 && parentWidth < 100) {
                if (widget) widget.style.display = 'none';
                return null;
            }

            if (!widget) {
                widget = document.createElement('div');
                widget.id = 'agy-cn-quota-widget';
                widget.setAttribute('data-agy-cn-widget', 'true');
                widget.style.cssText = 'margin: 4px 8px 6px; padding: 8px 10px; border-radius: 8px; border: 1px solid rgba(148,163,184,0.2); background: rgba(148,163,184,0.06); font-size: 11px; line-height: 1.4; user-select: none;';
                settingsBtn.parentElement.insertBefore(widget, settingsBtn);
            }
            widget.style.display = 'block';
            return widget;
        }

        function renderQuota(data) {
            const widget = ensureWidget();
            if (!widget) return;

            const rows = [
                { key: 'Gemini', info: data && data.gemini },
                { key: 'Claude', info: data && data.claude },
            ];

            widget.innerHTML = '';

            const header = document.createElement('div');
            header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; opacity:0.75; font-size:10px;';
            const title = document.createElement('span');
            title.textContent = '模型剩余额度';
            const refreshBtn = document.createElement('button');
            refreshBtn.type = 'button';
            refreshBtn.textContent = isFetching ? '刷新中' : '↻';
            refreshBtn.title = '立即刷新额度';
            refreshBtn.style.cssText = 'background:transparent; border:none; color:inherit; cursor:pointer; padding:0 2px; font-size:11px; opacity:0.85;';
            refreshBtn.onclick = function(e) {
                e.stopPropagation();
                fetchAndRender();
            };
            header.appendChild(title);
            header.appendChild(refreshBtn);
            widget.appendChild(header);

            for (let i = 0; i < rows.length; i++) {
                const r = rows[i];
                const pct = r.info ? r.info.pct : 0;
                const reset = r.info ? r.info.reset : '--';

                const rowEl = document.createElement('div');
                rowEl.style.cssText = i === 0 ? 'margin-bottom:6px;' : '';

                const labelLine = document.createElement('div');
                labelLine.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;';
                const nameSpan = document.createElement('span');
                nameSpan.style.cssText = 'font-weight:600;';
                nameSpan.textContent = r.key;
                const valSpan = document.createElement('span');
                valSpan.style.cssText = 'opacity:0.8; font-variant-numeric:tabular-nums;';
                valSpan.textContent = r.info ? (pct + '% · ' + reset) : '加载中';
                labelLine.appendChild(nameSpan);
                labelLine.appendChild(valSpan);

                const track = document.createElement('div');
                track.style.cssText = 'height:4px; border-radius:999px; background:rgba(148,163,184,0.22); overflow:hidden;';
                const fill = document.createElement('div');
                fill.style.cssText = 'height:100%; border-radius:999px; transition:width 0.3s ease; width:' + pct + '%; background:' + getBarColor(pct) + ';';
                track.appendChild(fill);

                rowEl.appendChild(labelLine);
                rowEl.appendChild(track);
                widget.appendChild(rowEl);
            }
        }

        let lastFetchAt = 0;
        let lastDebugSentAt = 0;

        async function postLs(method, csrf, bodyObj) {
            try {
                const res = await fetch('/exa.language_server_pb.LanguageServerService/' + method, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-codeium-csrf-token': csrf,
                    },
                    body: JSON.stringify(bodyObj || {}),
                });
                if (res && res.ok) return await res.json();
            } catch {}
            return null;
        }

        async function fetchAndRender() {
            if (!isQuotaWidgetEnabled()) {
                removeWidget();
                return;
            }
            if (isFetching) return;
            isFetching = true;
            lastFetchAt = Date.now();
            renderQuota(lastData);
            try {
                const csrf = (window.__APP_CONFIG__ && window.__APP_CONFIG__.csrfToken) ||
                    (typeof localStorage !== 'undefined' && localStorage.getItem('agy_session_csrf_token')) || '';

                const summaryRaw = await postLs('RetrieveUserQuotaSummary', csrf, { forceRefresh: true });
                const summaryParsed = summaryRaw ? parseQuotaSummary(summaryRaw) : null;

                let statusRaw = null;
                let statusParsed = null;
                const needStatusFallback = !summaryParsed || !summaryParsed.gemini || !summaryParsed.claude;
                const needDebugDump = Date.now() - lastDebugSentAt >= 600000;
                if (needStatusFallback || needDebugDump) {
                    statusRaw = await postLs('GetUserStatus', csrf, {});
                    if (statusRaw) statusParsed = parseQuotaData(statusRaw);
                }

                if (summaryParsed || statusParsed) {
                    lastData = {
                        gemini: (summaryParsed && summaryParsed.gemini) || (statusParsed && statusParsed.gemini) || null,
                        claude: (summaryParsed && summaryParsed.claude) || (statusParsed && statusParsed.claude) || null,
                    };
                }

                if (needDebugDump && (summaryRaw || statusRaw)) {
                    const ipc = getIpcRenderer();
                    if (ipc && typeof ipc.send === 'function') {
                        lastDebugSentAt = Date.now();
                        ipc.send('agy-cn:quota-debug', sanitizeQuotaDebug(summaryRaw, statusRaw));
                    }
                }
            } catch {} finally {
                isFetching = false;
                renderQuota(lastData);
            }
        }

        function triggerThrottledFetch() {
            try {
                if (!isQuotaWidgetEnabled()) return;
                if (Date.now() - lastFetchAt < 15000) return;
                fetchAndRender();
            } catch {}
        }

        setInterval(() => {
            try {
                if (isQuotaWidgetEnabled()) {
                    if (!document.getElementById('agy-cn-quota-widget') && document.querySelector('[data-testid="settings-button"]')) {
                        renderQuota(lastData);
                        if (!lastData) fetchAndRender();
                    }
                } else {
                    removeWidget();
                }
            } catch {}
        }, 1500);

        setInterval(() => {
            try {
                if (isQuotaWidgetEnabled()) fetchAndRender();
            } catch {}
        }, 30000);

        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('focus', triggerThrottledFetch);
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') triggerThrottledFetch();
            });
        }

        setTimeout(() => {
            try {
                if (isQuotaWidgetEnabled()) {
                    renderQuota(lastData);
                    fetchAndRender();
                }
            } catch {}
        }, 1200);
    }

    // 极速初始化：在文档最早可观测阶段立即挂载，彻底消除闪烁
    function init() {
        const root = document.documentElement || document.body || document;
        if (root) {
            observer.observe(root, { childList: true, subtree: true, characterData: true });
            translateNode(root);
        }
        try { initQuotaWidget(); } catch {}
    }

    if (document.readyState === 'loading') {
        init();
        document.addEventListener('DOMContentLoaded', () => {
            translateNode(document.body || document.documentElement);
        });
    } else {
        init();
    }
})();
// --- End Injection ---
