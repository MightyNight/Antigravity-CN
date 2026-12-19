// --- Antigravity Translation Injection ---
try {
(function() {
    // 基础对照词典
    const dict = /*__DICT_JSON__*/{};

    // 大小写不敏感快速查找表 (O(1)，解决 CSS uppercase 导致 LAYOUT CONTROLS 匹配不到问题)
    const lowerDict = Object.create(null);
    for (const k in dict) {
        if (!Object.prototype.hasOwnProperty.call(dict, k)) continue;
        if (typeof dict[k] !== 'string') continue;
        lowerDict[k.toLowerCase()] = dict[k];
    }

    // 技能库动态长句前缀匹配表
    const skillPrefixes = /*__SKILL_PREFIXES_JSON__*/[];
    // 内置技能正文只读显示层映射表（仅限 builtin/skills/<id>/SKILL.md，绝不改动磁盘原文件）
    const builtinSkillDocs = /*__BUILTIN_SKILL_DOCS_JSON__*/{};
    let minSkillPrefixLen = Infinity;
    for (let i = 0; i < skillPrefixes.length; i++) {
        if (skillPrefixes[i] && skillPrefixes[i].prefix && skillPrefixes[i].prefix.length < minSkillPrefixLen) {
            minSkillPrefixLen = skillPrefixes[i].prefix.length;
        }
    }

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
        { re: /^Controls the actions the agent can take\.\s+Auto\s+needs?\s+the terminal sandbox,\s+which isn't available on this host\.$/i, rep: '控制智能体可以执行的操作。「自动审查」需要终端沙箱环境，当前主机暂不支持。' },
        { re: /^Controls the actions the agent can take\.\s+Default\s+needs?\s+the terminal sandbox,\s+which isn't available on this host\.$/i, rep: '控制智能体可以执行的操作。默认模式需要终端沙箱环境，当前主机暂不支持。' },
        { re: /^Controls the actions the agent can take\.\s+([^.!?]{1,40}?)\s+needs?\s+the terminal sandbox,\s+which isn't available on this host\.$/i, rep: '控制智能体可以执行的操作。$1 需要终端沙箱环境，当前主机暂不支持。' },
        { re: /^([^.!?]{1,40}?)\s+needs?\s+the terminal sandbox,\s+which isn't available on this host\.$/i, rep: '$1 需要终端沙箱环境，当前主机暂不支持。' },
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
    const SHOW_TOKEN_WIDGET_DEFAULT = /*__SHOW_TOKEN_WIDGET__*/true;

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

    const DEFAULT_DATA_DIR = /*__DEFAULT_DATA_DIR__*/'';
    function getPluginDataDir() {
        try {
            if (typeof process !== 'undefined' && process.env && process.env.ANTIGRAVITY_I18N_DATA_DIR) {
                return process.env.ANTIGRAVITY_I18N_DATA_DIR;
            }
            if (DEFAULT_DATA_DIR) return DEFAULT_DATA_DIR;
            if (typeof require !== 'function') return null;
            const pathMod = require('path');
            const osMod = require('os');
            const home = (typeof process !== 'undefined' && process.env && (process.env.USERPROFILE || process.env.HOME)) || osMod.homedir();
            return pathMod.join(home, '.gemini', 'config', 'plugins', 'Antigravity-CN', '.data');
        } catch {
            return null;
        }
    }

    let ipcConfigHooked = false;
    function readPluginConfig() {
        const ipc = getIpcRenderer();
        if (ipc && typeof ipc.on === 'function' && !ipcConfigHooked) {
            ipcConfigHooked = true;
            try {
                ipc.on('agy-cn:config-changed', (_ev, nextCfg) => {
                    if (nextCfg && typeof nextCfg === 'object') {
                        cachedCfg = nextCfg;
                        cachedCfgAt = Date.now();
                    }
                });
            } catch {}
        }
        const now = Date.now();
        if (cachedCfg && now - cachedCfgAt < 2000) return cachedCfg;
        cachedCfgAt = now;
        try {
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

    function getConfigBool(key, defVal) {
        const cfg = readPluginConfig();
        return typeof cfg[key] === 'boolean' ? cfg[key] : defVal;
    }

    function isTranslationEnabled() {
        return getConfigBool('enableTranslation', ENABLE_TRANSLATION_DEFAULT);
    }

    function isCollectMissedEnabled() {
        return getConfigBool('collectMissedUi', COLLECT_MISSED_UI_DEFAULT);
    }

    const UI_CHROME_SELECTOR = '[role="menu"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="listbox"], [role="option"], [role="dialog"], [role="alertdialog"], [role="tooltip"], [role="tab"], [role="tablist"], [role="switch"], [data-testid*="customize"], [data-testid*="filter"], [data-testid*="setting"]';
    const CONVERSATION_ROW_SELECTOR = '[data-testid="conversation-item"], [data-testid="conversation-title"], [data-testid="settings-nav-item-Account"]';
    const missedBuffer = new Set();
    let missedFlushTimer = null;

    /*__PROPER_NOUNS_CODE__*/function isNonTranslatableProperNoun() { return false; }

    function isSafeRuntimeUiCandidate(trimmed) {
        if (!trimmed || trimmed.length < 2 || trimmed.length > 180) return false;
        if (!/^[A-Z]/.test(trimmed)) return false;
        if (!/[a-z]/.test(trimmed)) return false;
        if (/[\u4e00-\u9fa5]/.test(trimmed)) return false;
        if (isNonTranslatableProperNoun(trimmed)) return false;
        if (/https?:\/\/|:\/\/|@|\/|\\|\{|\}|\[|\]|<|>|=|;|`/.test(trimmed)) return false;
        if (/\.(js|ts|tsx|jsx|json|md|css|html|exe|bat|ps1|sh|py|png|jpg|svg)$/i.test(trimmed)) return false;
        if (/^(?:Ctrl|Alt|Cmd|Shift|Meta)\+/i.test(trimmed)) return false;
        if (/^(?:Google Sans|Inter|Roboto|Consolas|Menlo|Cascadia Code|JetBrains Mono|SF Pro)(?:\s+Mono)?$/i.test(trimmed)) return false;
        if (/^(?:AIza[0-9A-Za-z_-]{12,}|sk-[A-Za-z0-9]{12,}|ghp_[A-Za-z0-9]{12,}|gho_[A-Za-z0-9]{12,})/.test(trimmed)) return false;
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
            const tmpMissed = missedPath + '.tmp.' + Date.now();
            fsMod.writeFileSync(tmpMissed, JSON.stringify(Array.from(merged), null, 2), 'utf8');
            fsMod.renameSync(tmpMissed, missedPath);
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
    const originalTextMap = new WeakMap();
    const originalAttrMap = new WeakMap();
    const trackedNodes = new Set();
    const trackedAttrElements = new Set();
    const SKIP_ARIA_LABEL_VALUES = new Set(['Cancel']);

    function trackTranslatedTextNode(node, origVal, transVal) {
        if (!originalTextMap.has(node)) {
            originalTextMap.set(node, { orig: origVal, trans: transVal });
        } else {
            const rec = originalTextMap.get(node);
            if (rec && rec.trans !== origVal) rec.orig = origVal;
            if (rec) rec.trans = transVal;
        }
        trackedNodes.add(node);
        if (trackedNodes.size > 4000) {
            for (const n of trackedNodes) {
                if (n && n.isConnected === false) trackedNodes.delete(n);
                if (trackedNodes.size <= 3000) break;
            }
        }
    }

    function restoreAllTranslations() {
        isTranslating = true;
        try {
            for (const node of trackedNodes) {
                if (!node) { trackedNodes.delete(node); continue; }
                const rec = originalTextMap.get(node);
                if (rec && node.nodeValue === rec.trans) {
                    node.nodeValue = rec.orig;
                    translatedNodeValues.delete(node);
                }
                if (node.isConnected === false) trackedNodes.delete(node);
            }
            for (const el of trackedAttrElements) {
                if (!el) { trackedAttrElements.delete(el); continue; }
                const rec = originalAttrMap.get(el);
                if (rec) {
                    if (rec.placeholder && el.placeholder === rec.placeholder.trans) el.placeholder = rec.placeholder.orig;
                    if (rec.title && el.title === rec.title.trans) el.title = rec.title.orig;
                    if (rec.ariaLabel && typeof el.getAttribute === 'function' && el.getAttribute('aria-label') === rec.ariaLabel.trans && typeof el.setAttribute === 'function') {
                        el.setAttribute('aria-label', rec.ariaLabel.orig);
                    }
                    if (rec.value && el.value === rec.value.trans) el.value = rec.value.orig;
                }
                if (el.isConnected === false) trackedAttrElements.delete(el);
            }
            restoreBuiltinSkillOverlays();
        } finally {
            isTranslating = false;
        }
    }

    // ========================================================
    // 内置技能详情弹窗：只读中文显示层映射（绝不修改磁盘 SKILL.md）
    // ========================================================
    const BUILTIN_SKILL_PATH_RE = /(?:^|[\\/])builtin[\\/]skills[\\/]([a-z0-9_-]+)[\\/]SKILL\.md$/i;
    const BUILTIN_SKILL_FORBIDDEN_ANCESTOR = '[data-message], .chat-message, [data-testid="message-body"], [data-testid="planner-response-text"], [data-testid="user-message-content"], .monaco-editor, .monaco-diff-editor, .cm-editor, .xterm, [data-agy-cn-widget]';
    const builtinSkillOverlayMap = new WeakMap();
    const trackedBuiltinSkillContainers = new Set();

    function extractBuiltinSkillIdFromText(text) {
        if (!text || typeof text !== 'string') return null;
        const trimmed = text.trim();
        if (trimmed.length < 18 || trimmed.length > 360) return null;
        if (trimmed.indexOf('SKILL.md') === -1 && trimmed.indexOf('skill.md') === -1) return null;
        const m = trimmed.match(BUILTIN_SKILL_PATH_RE);
        if (!m || !m[1]) return null;
        const id = m[1].toLowerCase();
        return Object.prototype.hasOwnProperty.call(builtinSkillDocs, id) ? id : null;
    }

    function appendInlineMarkdown(parent, text) {
        if (!text || typeof document === 'undefined' || !document.createElement) return;
        const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*)/g;
        let lastIdx = 0;
        let m;
        while ((m = tokenRe.exec(text)) !== null) {
            if (m.index > lastIdx) {
                parent.appendChild(document.createTextNode(text.slice(lastIdx, m.index)));
            }
            const tok = m[0];
            if (tok.startsWith('`') && tok.endsWith('`')) {
                const code = document.createElement('code');
                code.textContent = tok.slice(1, -1);
                parent.appendChild(code);
            } else if (tok.startsWith('**') && tok.endsWith('**')) {
                const strong = document.createElement('strong');
                strong.textContent = tok.slice(2, -2);
                parent.appendChild(strong);
            }
            lastIdx = m.index + tok.length;
        }
        if (lastIdx < text.length) {
            parent.appendChild(document.createTextNode(text.slice(lastIdx)));
        }
    }

    function parseTableCells(line) {
        let s = line.trim();
        if (s.startsWith('|')) s = s.slice(1);
        if (s.endsWith('|')) s = s.slice(0, -1);
        return s.split('|').map((c) => c.trim());
    }

    function renderReadonlyMarkdown(markdownText) {
        const frag = document.createDocumentFragment();
        const lines = String(markdownText || '').replace(/\r\n/g, '\n').split('\n');
        let i = 0;

        while (i < lines.length) {
            const line = lines[i];
            const trimmed = line.trim();

            if (!trimmed) {
                i++;
                continue;
            }

            // 围栏代码块
            if (trimmed.startsWith('```')) {
                const codeLines = [];
                i++;
                while (i < lines.length && !lines[i].trim().startsWith('```')) {
                    codeLines.push(lines[i]);
                    i++;
                }
                if (i < lines.length) i++;
                const pre = document.createElement('pre');
                const code = document.createElement('code');
                code.textContent = codeLines.join('\n');
                pre.appendChild(code);
                frag.appendChild(pre);
                continue;
            }

            // 水平分割线
            if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
                frag.appendChild(document.createElement('hr'));
                i++;
                continue;
            }

            // 标题
            const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
            if (headingMatch) {
                const level = headingMatch[1].length;
                const h = document.createElement('h' + level);
                appendInlineMarkdown(h, headingMatch[2]);
                frag.appendChild(h);
                i++;
                continue;
            }

            // 表格
            if (trimmed.includes('|') && i + 1 < lines.length && /^\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1].trim())) {
                const table = document.createElement('table');
                const thead = document.createElement('thead');
                const headTr = document.createElement('tr');
                const headers = parseTableCells(lines[i]);
                for (let c = 0; c < headers.length; c++) {
                    const th = document.createElement('th');
                    appendInlineMarkdown(th, headers[c]);
                    headTr.appendChild(th);
                }
                thead.appendChild(headTr);
                table.appendChild(thead);
                i += 2;
                const tbody = document.createElement('tbody');
                while (i < lines.length && lines[i].trim().includes('|')) {
                    const rowCells = parseTableCells(lines[i]);
                    const tr = document.createElement('tr');
                    for (let c = 0; c < rowCells.length; c++) {
                        const td = document.createElement('td');
                        appendInlineMarkdown(td, rowCells[c]);
                        tr.appendChild(td);
                    }
                    tbody.appendChild(tr);
                    i++;
                }
                table.appendChild(tbody);
                frag.appendChild(table);
                continue;
            }

            // 引用块
            if (trimmed.startsWith('>')) {
                const bq = document.createElement('blockquote');
                const quoteLines = [];
                while (i < lines.length && lines[i].trim().startsWith('>')) {
                    quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
                    i++;
                }
                const p = document.createElement('p');
                appendInlineMarkdown(p, quoteLines.join(' '));
                bq.appendChild(p);
                frag.appendChild(bq);
                continue;
            }

            // 无序列表
            if (/^[-*+]\s+/.test(trimmed)) {
                const ul = document.createElement('ul');
                while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
                    const li = document.createElement('li');
                    appendInlineMarkdown(li, lines[i].replace(/^\s*[-*+]\s+/, ''));
                    ul.appendChild(li);
                    i++;
                }
                frag.appendChild(ul);
                continue;
            }

            // 有序列表
            if (/^\d+\.\s+/.test(trimmed)) {
                const ol = document.createElement('ol');
                while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
                    const li = document.createElement('li');
                    appendInlineMarkdown(li, lines[i].replace(/^\s*\d+\.\s+/, ''));
                    ol.appendChild(li);
                    i++;
                }
                frag.appendChild(ol);
                continue;
            }

            // 普通段落
            const paraLines = [];
            while (i < lines.length) {
                const cur = lines[i].trim();
                if (!cur || cur.startsWith('```') || /^(#{1,4})\s+/.test(cur) || cur.startsWith('>') || /^[-*+]\s+/.test(cur) || /^\d+\.\s+/.test(cur) || /^(?:---+|\*\*\*+|___+)$/.test(cur)) {
                    break;
                }
                if (cur.includes('|') && i + 1 < lines.length && /^\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1].trim())) {
                    break;
                }
                paraLines.push(cur);
                i++;
            }
            if (paraLines.length > 0) {
                const p = document.createElement('p');
                appendInlineMarkdown(p, paraLines.join(' '));
                frag.appendChild(p);
            } else {
                i++;
            }
        }
        return frag;
    }

    function findSkillDialogRoot(pathElem) {
        if (!pathElem || !pathElem.closest) return null;
        if (pathElem.closest(BUILTIN_SKILL_FORBIDDEN_ANCESTOR)) return null;
        const explicitDialog = pathElem.closest('[role="dialog"], [aria-modal="true"]');
        if (explicitDialog && !explicitDialog.closest(BUILTIN_SKILL_FORBIDDEN_ANCESTOR)) {
            return explicitDialog;
        }
        let cur = pathElem.parentElement;
        for (let depth = 0; depth < 8 && cur; depth++) {
            if (cur === document.body || cur === document.documentElement) break;
            if (cur.matches && cur.matches(BUILTIN_SKILL_FORBIDDEN_ANCESTOR)) return null;
            if (cur.querySelector && cur.querySelector('.prose, [data-markdown-root], [class*="markdown"]')) {
                return cur;
            }
            cur = cur.parentElement;
        }
        return null;
    }

    function findSkillMarkdownContainer(dialogRoot, pathElem) {
        if (!dialogRoot || !dialogRoot.querySelectorAll) return null;
        const candidates = dialogRoot.querySelectorAll('.prose, [data-markdown-root], [class*="markdown"]');
        for (let i = 0; i < candidates.length; i++) {
            const c = candidates[i];
            if (!c || (c.getAttribute && c.getAttribute('data-agy-cn-skill-doc'))) continue;
            if (c.contains && c.contains(pathElem)) continue;
            if (c.closest && c.closest('[data-agy-cn-widget]')) continue;
            return c;
        }
        return null;
    }

    function restoreBuiltinSkillOverlays() {
        for (const origEl of trackedBuiltinSkillContainers) {
            const rec = builtinSkillOverlayMap.get(origEl);
            if (rec) {
                try {
                    if (rec.overlayEl && rec.overlayEl.parentElement) {
                        rec.overlayEl.parentElement.removeChild(rec.overlayEl);
                    }
                    if (origEl && origEl.style) {
                        origEl.style.display = rec.prevDisplay || '';
                    }
                } catch {}
                builtinSkillOverlayMap.delete(origEl);
            }
            trackedBuiltinSkillContainers.delete(origEl);
        }
    }

    function mountBuiltinSkillOverlay(mdContainer, skillId) {
        if (!mdContainer || !mdContainer.parentElement || typeof document === 'undefined' || !document.createElement) return false;
        const mdText = builtinSkillDocs[skillId];
        if (!mdText) return false;

        const existing = builtinSkillOverlayMap.get(mdContainer);
        if (existing) {
            if (existing.skillId === skillId && existing.overlayEl && existing.overlayEl.isConnected) {
                return true;
            }
            try {
                if (existing.overlayEl && existing.overlayEl.parentElement) {
                    existing.overlayEl.parentElement.removeChild(existing.overlayEl);
                }
                if (mdContainer.style) mdContainer.style.display = existing.prevDisplay || '';
            } catch {}
            builtinSkillOverlayMap.delete(mdContainer);
        }

        const overlayEl = document.createElement('div');
        if (mdContainer.className && typeof mdContainer.className === 'string') {
            overlayEl.className = mdContainer.className;
        }
        overlayEl.setAttribute('data-agy-cn-widget', 'builtin-skill-doc');
        overlayEl.setAttribute('data-agy-cn-skill-doc', skillId);

        const banner = document.createElement('div');
        banner.setAttribute('data-agy-cn-skill-banner', '1');
        banner.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;margin:0 0 12px 0;border-radius:8px;font-size:12px;line-height:1.4;background:rgba(128,128,128,0.10);color:inherit;opacity:0.88;';

        const note = document.createElement('span');
        note.textContent = '只读中文显示层（Antigravity-CN 提供，未修改本地 SKILL.md 原文件）';

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.textContent = '查看英文原文';
        toggleBtn.style.cssText = 'flex-shrink:0;padding:2px 8px;border-radius:6px;border:1px solid rgba(128,128,128,0.35);background:transparent;color:inherit;font-size:12px;cursor:pointer;';

        const bodyWrap = document.createElement('div');
        bodyWrap.appendChild(renderReadonlyMarkdown(mdText));

        let showingOriginal = false;
        const prevDisplay = (mdContainer.style && mdContainer.style.display) || '';

        toggleBtn.addEventListener('click', () => {
            showingOriginal = !showingOriginal;
            if (showingOriginal) {
                bodyWrap.style.display = 'none';
                mdContainer.style.display = prevDisplay;
                toggleBtn.textContent = '切换中文显示层';
            } else {
                mdContainer.style.display = 'none';
                bodyWrap.style.display = '';
                toggleBtn.textContent = '查看英文原文';
            }
        });

        banner.appendChild(note);
        banner.appendChild(toggleBtn);
        overlayEl.appendChild(banner);
        overlayEl.appendChild(bodyWrap);

        isTranslating = true;
        try {
            mdContainer.style.display = 'none';
            mdContainer.parentElement.insertBefore(overlayEl, mdContainer);
            builtinSkillOverlayMap.set(mdContainer, { skillId, overlayEl, prevDisplay });
            trackedBuiltinSkillContainers.add(mdContainer);
        } finally {
            isTranslating = false;
        }
        return true;
    }

    function tryApplyBuiltinSkillOverlayFromMarkdownEl(mdEl) {
        if (!mdEl || mdEl.nodeType !== 1 || !mdEl.closest) return false;
        if (mdEl.getAttribute && mdEl.getAttribute('data-agy-cn-skill-doc')) return false;
        if (mdEl.closest(BUILTIN_SKILL_FORBIDDEN_ANCESTOR)) return false;
        const dialogRoot = mdEl.closest('[role="dialog"], [aria-modal="true"]');
        if (!dialogRoot || dialogRoot.closest(BUILTIN_SKILL_FORBIDDEN_ANCESTOR)) return false;
        if (typeof document === 'undefined' || !document.createTreeWalker) return false;
        try {
            const walker = document.createTreeWalker(dialogRoot, 4);
            let cur;
            while ((cur = walker.nextNode())) {
                if (!cur.nodeValue || (cur.nodeValue.indexOf('SKILL.md') === -1 && cur.nodeValue.indexOf('skill.md') === -1)) continue;
                if (mdEl.contains && mdEl.contains(cur)) continue;
                const skillId = extractBuiltinSkillIdFromText(cur.nodeValue);
                if (skillId) {
                    return mountBuiltinSkillOverlay(mdEl, skillId);
                }
            }
        } catch {}
        return false;
    }

    function tryApplyBuiltinSkillOverlayFromTextNode(textNode) {
        if (!textNode || textNode.nodeType !== 3 || !textNode.parentElement) return false;
        const skillId = extractBuiltinSkillIdFromText(textNode.nodeValue);
        if (!skillId) return false;
        const dialogRoot = findSkillDialogRoot(textNode.parentElement);
        if (!dialogRoot) return false;
        const mdContainer = findSkillMarkdownContainer(dialogRoot, textNode.parentElement);
        if (!mdContainer) return false;
        return mountBuiltinSkillOverlay(mdContainer, skillId);
    }

    function replaceTrimmed(text, trimmed, replacement) {
        const idx = text.indexOf(trimmed);
        if (idx === -1) return replacement;
        return text.slice(0, idx) + replacement + text.slice(idx + trimmed.length);
    }

    const PROTECTED_SELECTOR = '.prose, [data-message], .chat-message, .monaco-editor, .monaco-diff-editor, .cm-editor, .shiki, .hljs, .xterm, [data-testid="conversation-item"], [data-testid="message-body"], [data-agy-cn-widget], [data-testid="menu-option-label"], [data-testid="menu-option-trailing-label"], [data-markdown-root], [data-testid="planner-response-text"], [data-testid="user-message-content"], [data-testid="user-input-step"], [data-testid="thinking-collapsible-trigger"], [data-testid*="diff"], [data-testid*="code-viewer"], [data-file-uri], [role="treeitem"], [data-testid="file-tree-node-icon"], [data-project-card="true"], .google-symbols, .material-symbols-outlined, .codicon';

    const PROTECTED_CLASS_TOKENS = new Set([
        'monaco-editor',
        'monaco-diff-editor',
        'xterm',
        'prose',
        'markdown',
        'chat-history',
        'chat-container',
        'message-content',
        'conversation-turn',
        'google-symbols',
        'material-symbols-outlined',
        'codicon',
    ]);

    function hasProtectedClass(cls) {
        if (typeof cls !== 'string' || !cls) return false;
        const parts = cls.trim().split(whitespaceRe);
        for (let i = 0; i < parts.length; i++) {
            const tok = parts[i];
            if (!tok) continue;
            if (PROTECTED_CLASS_TOKENS.has(tok)) return true;
            // 跳过 Tailwind 任意选择器/变体类（如 [&:has(>.material-symbols-outlined:first-child)]:pl-1.5）
            if (tok.indexOf(':') !== -1 || tok.indexOf('[') !== -1 || tok.indexOf(']') !== -1) continue;
            if (tok.startsWith('markdown-') || tok.endsWith('-markdown') || tok.startsWith('codicon-')) return true;
        }
        return false;
    }

    function isProtectedContainer(elem) {
        if (!elem || elem.nodeType !== 1) return false;
        if (elem.isContentEditable) return true;
        if (elem.closest && elem.closest('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"], [role="textbox"], [data-lexical-editor], .ProseMirror, [data-slate-editor]')) {
            return true;
        }

        if (hasProtectedClass(elem.className)) {
            return true;
        }
        if (elem.closest && elem.closest(PROTECTED_SELECTOR)) {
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
        if (tag === 'OPTION' && typeof elem.hasAttribute === 'function' && !elem.hasAttribute('value')) {
            return true;
        }
        return isProtectedContainer(elem);
    }

    const SURFACE_WORD_MAP = {
        cloud: '云端',
        remote: '远程',
        local: '本地',
        enterprise: '企业',
        project: '项目',
        workspace: '工作区',
        folders: '文件夹',
        resources: '资源',
    };
    function mapSurfaceWord(w) {
        const lw = String(w || '').trim().toLowerCase();
        return SURFACE_WORD_MAP[lw] || w;
    }

    function translateText(text) {
        if (!text || typeof text !== 'string') return text;
        const trimmed = text.trim();
        if (!trimmed || !hasLatinRe.test(trimmed)) return text;
        if (isNonTranslatableProperNoun(trimmed)) return text;

        // 1. 精确全匹配（最高优先级，O(1) 字典查表）
        if (Object.prototype.hasOwnProperty.call(dict, trimmed) && typeof dict[trimmed] === 'string') {
            return replaceTrimmed(text, trimmed, dict[trimmed]);
        }

        // 2. 空白字符规范化匹配（应对 HTML/CSS 换行导致的多行文本）
        const normalized = /[\r\n\t]|  /.test(trimmed) ? trimmed.replace(whitespaceRe, ' ') : trimmed;
        if (normalized !== trimmed && Object.prototype.hasOwnProperty.call(dict, normalized) && typeof dict[normalized] === 'string') {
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
        if (trimmed.length >= minSkillPrefixLen) {
            const clean = trimmed.replace(/^["'`]+|["'`]+$/g, '');
            for (let i = 0; i < skillPrefixes.length; i++) {
                const sp = skillPrefixes[i];
                if (trimmed.startsWith(sp.prefix) || clean.startsWith(sp.prefix)) {
                    return replaceTrimmed(text, trimmed, sp.chinese);
                }
            }
        }

        // 5. 动态正则模式匹配（时间戳、徽标数字、Plugin: xxx、Send feedback as 等）
        for (let i = 0; i < patterns.length; i++) {
            if (patterns[i].re.test(trimmed)) {
                return replaceTrimmed(text, trimmed, trimmed.replace(patterns[i].re, patterns[i].rep));
            }
            if (normalized !== trimmed && patterns[i].re.test(normalized)) {
                return replaceTrimmed(text, trimmed, normalized.replace(patterns[i].re, patterns[i].rep));
            }
        }

        // 5.5 类型化安全模板 + 首字符 O(1) 路由
        const typedHit = matchTypedTemplates(normalized);
        if (typedHit !== null) {
            return replaceTrimmed(text, trimmed, typedHit);
        }

        // 6. 受控动态模板长句处理
        const firstCh6 = normalized.length >= 11 ? normalized[0].toLowerCase() : '';
        if (firstCh6 === 'c' || firstCh6 === 'm' || firstCh6 === 'w' || firstCh6 === 's' || firstCh6 === 'a' || firstCh6 === 'r' || firstCh6 === 'e' || firstCh6 === 't' || firstCh6 === 'p' || firstCh6 === 'n' || firstCh6 === 'f') {
            let m;
            if ((m = normalized.match(/^Controls permissions for (.+?) conversations\.$/i))) {
                return replaceTrimmed(text, trimmed, '控制' + mapSurfaceWord(m[1]) + '对话的权限。');
            }
            if ((m = normalized.match(/^Configure what the agent can do in local and (.+?) conversations\.$/i))) {
                return replaceTrimmed(text, trimmed, '配置智能体在本地和' + mapSurfaceWord(m[1]) + '对话中可执行的操作。');
            }
            if ((m = normalized.match(/^Configure remote control, network secrets, environment variables, and runtime settings for your local and (.+?) environments\.$/i))) {
                return replaceTrimmed(text, trimmed, '为您的本地和' + mapSurfaceWord(m[1]) + '环境配置远程控制、网络密钥、环境变量与运行时设置。');
            }
            if ((m = normalized.match(/^Configure global network secrets and environment variables for your (.+?) environments\.$/i))) {
                return replaceTrimmed(text, trimmed, '为您的' + mapSurfaceWord(m[1]) + '环境配置全局网络密钥和环境变量。');
            }
            if ((m = normalized.match(/^Configure global network secrets for your (.+?) environments\.$/i))) {
                return replaceTrimmed(text, trimmed, '为您的' + mapSurfaceWord(m[1]) + '环境配置全局网络密钥。');
            }
            if ((m = normalized.match(/^Error: Artifacts from (.+?) conversations are not available here\.$/i))) {
                return replaceTrimmed(text, trimmed, '错误：此处无法访问来自' + mapSurfaceWord(m[1]) + '对话的产物工件。');
            }
            if ((m = normalized.match(/^The (.+?) workspace is not running$/i))) {
                return replaceTrimmed(text, trimmed, mapSurfaceWord(m[1]) + '工作区当前未运行');
            }
            if ((m = normalized.match(/^Messaging subagents isn't supported in (.+?) conversations yet\.$/i))) {
                return replaceTrimmed(text, trimmed, mapSurfaceWord(m[1]) + '对话暂不支持向子智能体发送消息。');
            }
            if ((m = normalized.match(/^Permanently delete your (.+?) conversations, projects, scheduled tasks, connected plugins and settings\. Data in the desktop app and your Google account are not affected\.$/i))) {
                return replaceTrimmed(text, trimmed, '永久删除您的' + mapSurfaceWord(m[1]) + '对话、项目、定时任务、已连接插件和设置。桌面应用和您的 Google 账号中的数据不受影响。');
            }
            if ((m = normalized.match(/^No server is listening on port (\d+) inside the (.+?) workspace\. Start it, or ask the agent to, then retry\.$/i))) {
                return replaceTrimmed(text, trimmed, mapSurfaceWord(m[2]) + '工作区内的 ' + m[1] + ' 端口没有正在监听的服务。请手动启动或让智能体启动后重试。');
            }
            if ((m = normalized.match(/^Failed to create (.+?) project$/i))) {
                return replaceTrimmed(text, trimmed, '创建' + mapSurfaceWord(m[1]) + '项目失败');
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

        // (B) 针对包含独立链接拆分的 "Also includes ... when working in ..." 句子
        if (trimmed.includes('Also includes') || trimmed.includes('when working')) {
            let res = text.replace(/Also includes/gi, '亦包含');
            res = res.replace(/when working in these conversations\.?/gi, '（在此类独立会话中生效）。');
            res = res.replace(/when working in this project\.?/gi, '（在当前项目中生效）。');
            res = res.replace(/when working/gi, '生效于');
            return res;
        }

        return text;
    }

    function recordOriginalAttr(node, field, orig, trans) {
        let rec = originalAttrMap.get(node);
        if (!rec) {
            rec = {};
            originalAttrMap.set(node, rec);
        }
        if (!rec[field] || rec[field].trans !== orig) {
            rec[field] = { orig: orig, trans: trans };
        } else {
            rec[field].trans = trans;
        }
        trackedAttrElements.add(node);
        if (trackedAttrElements.size > 2000) {
            for (const el of trackedAttrElements) {
                if (el && el.isConnected === false) trackedAttrElements.delete(el);
                if (trackedAttrElements.size <= 1600) break;
            }
        }
    }

    function translateElementAttributes(node) {
        isTranslating = true;
        try {
            if (node.placeholder && hasLatinRe.test(node.placeholder)) {
                const orig = node.placeholder;
                const t = translateText(orig);
                if (t !== orig) {
                    recordOriginalAttr(node, 'placeholder', orig, t);
                    node.placeholder = t;
                }
            }
            if (node.title && hasLatinRe.test(node.title)) {
                const orig = node.title;
                const t = translateText(orig);
                if (t !== orig) {
                    recordOriginalAttr(node, 'title', orig, t);
                    node.title = t;
                }
            }
            const aria = typeof node.getAttribute === 'function' ? node.getAttribute('aria-label') : null;
            if (aria && !SKIP_ARIA_LABEL_VALUES.has(aria.trim()) && hasLatinRe.test(aria)) {
                const t = translateText(aria);
                if (t !== aria && typeof node.setAttribute === 'function') {
                    recordOriginalAttr(node, 'ariaLabel', aria, t);
                    node.setAttribute('aria-label', t);
                }
            }
            if (node.tagName === 'INPUT' && (node.type === 'button' || node.type === 'submit')) {
                if (node.value && hasLatinRe.test(node.value)) {
                    const orig = node.value;
                    const t = translateText(orig);
                    if (t !== orig) {
                        recordOriginalAttr(node, 'value', orig, t);
                        node.value = t;
                    }
                }
            }
        } finally {
            isTranslating = false;
        }
    }

    function translateTextNode(node) {
        const val = node.nodeValue;
        if (!val || translatedNodeValues.get(node) === val) return;
        if (hasLatinRe.test(val)) {
            if (val.indexOf('SKILL.md') !== -1 || val.indexOf('skill.md') !== -1) {
                tryApplyBuiltinSkillOverlayFromTextNode(node);
            }
            if (node.parentElement && shouldSkipElement(node.parentElement)) {
                return;
            }
            const trans = translateText(val);
            if (trans !== val) {
                isTranslating = true;
                try {
                    trackTranslatedTextNode(node, val, trans);
                    node.nodeValue = trans;
                    translatedNodeValues.set(node, trans);
                } finally {
                    isTranslating = false;
                }
            } else if (node.parentElement) {
                recordMissedUiText(node.parentElement, val);
            }
        }
    }

    // 类型化安全模板定义与首字符 O(1) 路由编译
    const TYPED_TEMPLATE_SPECS = [
        ['{n} files changed', '{n} 个文件已更改'],
        ['{n} file changed', '{n} 个文件已更改'],
        ['{n} steps', '{n} 个步骤'],
        ['{n} step', '{n} 个步骤'],
        ['{n} items', '{n} 项'],
        ['{n} item', '{n} 项'],
        ['{n} selected', '已选择 {n} 项'],
        ['{n} unread', '{n} 条未读'],
        ['{n} running', '{n} 个正在运行'],
        ['{n} active', '{n} 个活跃'],
        ['{n} errors', '{n} 个错误'],
        ['{n} warnings', '{n} 个警告'],
        ['{n} matches', '{n} 个匹配项'],
        ['{n} results', '{n} 条结果'],
        ['Thought for {d}', '思考用时 {d}'],
        ['Worked for {d}', '执行用时 {d}'],
        ['Waiting ({d})', '等待中（{d}）'],
        ['{n}% remaining', '剩余 {n}%'],
        ['{n}% used', '已使用 {n}%'],
        ['Show all {n} items', '显示全部 {n} 项'],
        ['Delete {x}', '删除 {x}'],
        ['Rename {x}', '重命名 {x}'],
        ['Open {x}', '打开 {x}'],
        ['Version {x}', '版本 {x}'],
    ];

    const typedBuckets = Object.create(null);
    const wildcardTemplates = [];
    (function compileTypedTemplates() {
        const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const PH_RE = /\{(n|d|x)\}/g;
        const PH_PATTERNS = {
            n: '(\\d+(?:\\.\\d+)?)',
            d: '(<1m|(?:\\d+\\s*(?:days?|hours?|minutes?|seconds?|hrs?|mins?|secs?|d|h|m|s)\\b[\\s,]*)+)',
            x: '([^<>]{1,80})',
        };
        for (let i = 0; i < TYPED_TEMPLATE_SPECS.length; i++) {
            const en = TYPED_TEMPLATE_SPECS[i][0];
            const zh = TYPED_TEMPLATE_SPECS[i][1];
            let reStr = '^';
            let lastIdx = 0;
            let m;
            PH_RE.lastIndex = 0;
            while ((m = PH_RE.exec(en)) !== null) {
                reStr += escapeRe(en.slice(lastIdx, m.index)) + PH_PATTERNS[m[1]];
                lastIdx = m.index + m[0].length;
            }
            reStr += escapeRe(en.slice(lastIdx)) + '$';
            const compiled = {
                re: new RegExp(reStr, 'i'),
                zh: zh,
            };
            const firstCh = en[0];
            if (firstCh === '{') {
                wildcardTemplates.push(compiled);
            } else {
                const bk = firstCh.toLowerCase();
                if (!typedBuckets[bk]) typedBuckets[bk] = [];
                typedBuckets[bk].push(compiled);
            }
        }
    })();

    function matchTypedTemplates(normalized) {
        if (!normalized) return null;
        const bk = normalized[0].toLowerCase();
        const lists = typedBuckets[bk] ? [typedBuckets[bk], wildcardTemplates] : [wildcardTemplates];
        for (let l = 0; l < lists.length; l++) {
            const arr = lists[l];
            for (let i = 0; i < arr.length; i++) {
                const tpl = arr[i];
                const m = normalized.match(tpl.re);
                if (!m) continue;
                let idx = 0;
                return tpl.zh.replace(/\{(n|d|x)\}/g, () => {
                    idx++;
                    return String(m[idx] || '').trim();
                });
            }
        }
        return null;
    }

    const BLOCK_TAGS = new Set(['DIV', 'P', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'NAV', 'ASIDE', 'MAIN', 'UL', 'OL', 'LI', 'TABLE', 'TBODY', 'TR', 'TD', 'TH', 'PRE', 'CODE', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON']);

    function tryTranslateSplitElement(elem) {
        if (!elem || !elem.childNodes || elem.childNodes.length < 2 || elem.childNodes.length > 8) return false;
        const textNodes = [];
        let hasText = false;
        function collect(n) {
            if (!n) return true;
            if (n.nodeType === 3) {
                if (n.nodeValue) {
                    if (n.nodeValue.trim()) hasText = true;
                    textNodes.push(n);
                }
                return true;
            }
            if (n.nodeType === 1) {
                if (n !== elem && (BLOCK_TAGS.has(n.tagName) || shouldSkipElement(n))) return false;
                const ch = n.childNodes;
                if (ch) {
                    for (let i = 0; i < ch.length; i++) {
                        if (!collect(ch[i])) return false;
                    }
                }
                return true;
            }
            return false;
        }
        if (!collect(elem) || !hasText || textNodes.length < 2) return false;
        let rawJoined = '';
        for (let i = 0; i < textNodes.length; i++) rawJoined += textNodes[i].nodeValue;
        const joined = rawJoined.replace(whitespaceRe, ' ').trim();
        if (!joined || !hasLatinRe.test(joined) || isNonTranslatableProperNoun(joined)) return false;

        const trans = translateText(joined);
        if (trans === joined) return false;

        isTranslating = true;
        try {
            let assigned = false;
            for (let i = 0; i < textNodes.length; i++) {
                const tn = textNodes[i];
                const orig = tn.nodeValue;
                if (!assigned && orig.trim()) {
                    trackTranslatedTextNode(tn, orig, trans);
                    tn.nodeValue = trans;
                    translatedNodeValues.set(tn, trans);
                    assigned = true;
                } else if (orig !== '') {
                    trackTranslatedTextNode(tn, orig, '');
                    tn.nodeValue = '';
                    translatedNodeValues.set(tn, '');
                }
            }
        } finally {
            isTranslating = false;
        }
        return true;
    }

    const observedShadowRoots = typeof WeakSet === 'function' ? new WeakSet() : null;

    function translateNodeInner(node) {
        if (!node) return;

        // 文本节点
        if (node.nodeType === 3) {
            translateTextNode(node);
            return;
        }

        // ShadowRoot / DocumentFragment (nodeType === 11)
        if (node.nodeType === 11) {
            const children = node.childNodes;
            if (children) {
                for (let i = 0; i < children.length; i++) {
                    translateNodeInner(children[i]);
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

            if (shouldSkipElement(node)) {
                if (node.matches && node.matches('.prose, [data-markdown-root], [class*="markdown"]')) {
                    tryApplyBuiltinSkillOverlayFromMarkdownEl(node);
                }
                return;
            }

            translateElementAttributes(node);

            if (node.shadowRoot) {
                try {
                    if (observedShadowRoots && !observedShadowRoots.has(node.shadowRoot)) {
                        observedShadowRoots.add(node.shadowRoot);
                        observer.observe(node.shadowRoot, OBSERVER_OPTS);
                    }
                } catch {}
                translateNodeInner(node.shadowRoot);
            }

            if (tryTranslateSplitElement(node)) return;

            const children = node.childNodes;
            if (children) {
                for (let i = 0; i < children.length; i++) {
                    translateNodeInner(children[i]);
                }
            }
        }
    }

    function translateNode(node) {
        if (!node || !isTranslationEnabled()) return;
        translateNodeInner(node);
    }

    // 微任务首片 + 宏任务 6ms 时间切片批处理（防止长对话/流式输出阻塞渲染帧）
    const pendingElementQueue = new Set();
    const pendingTextQueue = new Set();
    const pendingAttrQueue = new Set();
    let flushScheduled = false;

    function scheduleMicrotaskFlush(useMacrotask) {
        if (flushScheduled) return;
        flushScheduled = true;
        const runner = () => {
            flushScheduled = false;
            if (isTranslating || !isTranslationEnabled()) {
                pendingElementQueue.clear();
                pendingTextQueue.clear();
                pendingAttrQueue.clear();
                return;
            }
            const start = Date.now();
            const BUDGET_MS = 6;

            for (const el of pendingAttrQueue) {
                pendingAttrQueue.delete(el);
                try {
                    if (el && el.nodeType === 1 && !shouldSkipElement(el)) {
                        translateElementAttributes(el);
                    }
                } catch {}
                if (Date.now() - start >= BUDGET_MS) {
                    scheduleMicrotaskFlush(true);
                    return;
                }
            }
            for (const tn of pendingTextQueue) {
                pendingTextQueue.delete(tn);
                try {
                    if (tn && tn.nodeType === 3) {
                        translateTextNode(tn);
                    }
                } catch {}
                if (Date.now() - start >= BUDGET_MS) {
                    scheduleMicrotaskFlush(true);
                    return;
                }
            }
            for (const n of pendingElementQueue) {
                pendingElementQueue.delete(n);
                try {
                    translateNodeInner(n);
                } catch {}
                if (Date.now() - start >= BUDGET_MS) {
                    scheduleMicrotaskFlush(true);
                    return;
                }
            }
        };
        if (useMacrotask && typeof setTimeout === 'function') setTimeout(runner, 0);
        else if (typeof queueMicrotask === 'function') queueMicrotask(runner);
        else if (typeof setTimeout === 'function') setTimeout(runner, 0);
        else runner();
    }

    // 核心变动监听器（支持 attributes + childList + characterData，带 isTranslating 互斥锁）
    const observer = new MutationObserver((mutations) => {
        if (isTranslating || !isTranslationEnabled()) return;
        for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            if (m.type === 'childList') {
                for (let j = 0; j < m.addedNodes.length; j++) {
                    const added = m.addedNodes[j];
                    if (added && added.nodeType === 3) pendingTextQueue.add(added);
                    else if (added) pendingElementQueue.add(added);
                }
            } else if (m.type === 'characterData') {
                if (m.target) pendingTextQueue.add(m.target);
            } else if (m.type === 'attributes') {
                if (m.target && m.target.nodeType === 1) pendingAttrQueue.add(m.target);
            }
        }
        if (pendingElementQueue.size > 0 || pendingTextQueue.size > 0 || pendingAttrQueue.size > 0) {
            scheduleMicrotaskFlush();
        }
    });

    // ========================================================
    // 左侧栏底部双行额度进度条 (Antigravity-CN Quota Widget)
    // ========================================================
    function isQuotaWidgetEnabled() {
        return getConfigBool('showQuotaWidget', SHOW_QUOTA_WIDGET_DEFAULT);
    }

    const pad2 = (n) => (n < 10 ? '0' + n : String(n));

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

    function formatResetClock(resetTimeIso) {
        if (!resetTimeIso) return '';
        const target = new Date(resetTimeIso);
        const ms = target.getTime();
        if (Number.isNaN(ms)) return '';
        const hm = pad2(target.getHours()) + ':' + pad2(target.getMinutes());
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
        const dayDiff = Math.round((startOfTarget - startOfToday) / 86400000);
        if (dayDiff === 0) return '今天 ' + hm;
        if (dayDiff === 1) return '明天 ' + hm;
        return pad2(target.getMonth() + 1) + '-' + pad2(target.getDate()) + ' ' + hm;
    }

    function formatClockTime(tsMs) {
        if (!tsMs) return '';
        const d = new Date(tsMs);
        if (Number.isNaN(d.getTime())) return '';
        return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
    }

    function localizeQuotaGroupTitle(rawTitle) {
        const s = String(rawTitle || '').trim();
        if (!s) return '模型分组';
        if (s === 'Gemini Models') return 'Gemini 模型组';
        if (/claude.*gpt/i.test(s)) return 'Claude / GPT 模型组';
        if (/claude/i.test(s)) return 'Claude 模型组';
        if (/gemini/i.test(s)) return 'Gemini 模型组';
        return s;
    }

    function localizeQuotaWindow(win, displayName) {
        const w = String(win || '').trim().toLowerCase();
        const dn = String(displayName || '').trim();
        if (w === '5h' || /five\s*hour|5-?hour/i.test(dn)) return '5 小时限额';
        if (w === 'weekly' || /weekly/i.test(dn)) return '每周限额';
        if (w === 'daily' || /daily/i.test(dn)) return '每日限额';
        return dn || win || '配额窗口';
    }

    function extractGroupModelsText(desc) {
        const s = String(desc || '').trim();
        if (!s) return '';
        const m = s.match(/^Models within this group:\s*(.+)$/i);
        return m ? m[1].trim() : '';
    }

    function localizeBucketNote(desc, pct) {
        const s = String(desc || '').trim();
        if (pct === 0 || /hit your 5-hour limit/i.test(s)) {
            if (/AI credits/i.test(s)) return '已达 5 小时上限，付费套餐可临时使用 AI Credits';
            if (/weekly limit does not currently apply/i.test(s)) return '已达 5 小时上限，当前优先受 5 小时限额约束';
            return '当前窗口额度已用尽，等待自动重置';
        }
        return '';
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
        const groups = [];

        function extractRawFrac(b) {
            if (typeof b.remainingFraction === 'number') return b.remainingFraction;
            if (typeof b.remaining_fraction === 'number') return b.remaining_fraction;
            if (b.remaining && typeof b.remaining.value === 'number') return b.remaining.value;
            return undefined;
        }

        function windowRank(w) {
            const k = String(w || '').toLowerCase();
            if (k === '5h' || /five|5-?hour/.test(k)) return 0;
            if (k === 'daily') return 1;
            if (k === 'weekly') return 2;
            return 3;
        }

        function buildBucketDetail(b) {
            const rawFrac = extractRawFrac(b);
            const hasFrac = typeof rawFrac === 'number';
            const frac = hasFrac ? rawFrac : 1;
            const pct = Math.max(0, Math.min(100, Math.round(frac * 100)));
            const resetIso = b.resetTime || b.reset_time || b.nextResetTime || b.next_reset_time || b.resetAt || b.reset_at || b.windowResetTime || null;
            const winKey = String(b.window || b.bucketId || b.bucket_id || '').toLowerCase();
            const desc = b.description || '';
            const note = localizeBucketNote(desc, pct);
            return {
                windowKey: winKey,
                windowLabel: localizeQuotaWindow(b.window, b.displayName || b.display_name || b.name),
                pct: pct,
                reset: formatResetCountdown(resetIso),
                resetAtText: formatResetClock(resetIso),
                note: note,
                hitLimit: pct === 0 || Boolean(note),
            };
        }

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
            const rawFrac = extractRawFrac(b);
            const hasFrac = typeof rawFrac === 'number';
            const win = String(b.window || '').toLowerCase();
            const is5h = win === '5h' || /(?:\b5h\b|-5h\b|five[\s-]*hour)/i.test(label);
            const isWeekly = win === 'weekly' || /weekly/i.test(label);
            if (label || hasFrac) {
                candidates.push({
                    label: label,
                    hasFrac: hasFrac,
                    frac: hasFrac ? rawFrac : 1,
                    reset: reset,
                    is5h: is5h,
                    isWeekly: isWeekly,
                    explicit: hasFrac || Boolean(id || name || b.window),
                });
            }
        }

        if (Array.isArray(root.buckets)) {
            const gemBuckets = [];
            const claudeBuckets = [];
            for (let i = 0; i < root.buckets.length; i++) {
                const b = root.buckets[i];
                collectBucket(b, '');
                if (!b || typeof b !== 'object' || b.disabled === true) continue;
                const tag = [b.bucketId, b.bucket_id, b.id, b.displayName, b.display_name, b.name, b.description].filter(Boolean).join(' ');
                if (/claude|anthropic|opus|sonnet|haiku/i.test(tag)) claudeBuckets.push(buildBucketDetail(b));
                else if (/gemini|neon|carbon|hydrogen|orchestrator/i.test(tag)) gemBuckets.push(buildBucketDetail(b));
            }
            if (!Array.isArray(root.groups) || root.groups.length === 0) {
                if (gemBuckets.length > 0) {
                    gemBuckets.sort((a, b) => windowRank(a.windowKey) - windowRank(b.windowKey));
                    groups.push({ title: 'Gemini 模型组', modelsText: '', buckets: gemBuckets });
                }
                if (claudeBuckets.length > 0) {
                    claudeBuckets.sort((a, b) => windowRank(a.windowKey) - windowRank(b.windowKey));
                    groups.push({ title: 'Claude 模型组', modelsText: '', buckets: claudeBuckets });
                }
            }
        }
        if (Array.isArray(root.groups)) {
            for (let i = 0; i < root.groups.length; i++) {
                const g = root.groups[i];
                if (!g || typeof g !== 'object' || g.disabled === true) continue;
                const gModels = Array.isArray(g.models)
                    ? g.models.join(' ')
                    : (Array.isArray(g.modelNames) ? g.modelNames.join(' ') : '');
                const gTitleRaw = g.displayName || g.display_name || g.name || g.groupId || g.group_id || g.id || '';
                const gCtx = [g.groupId || g.group_id || g.id, g.displayName || g.display_name || g.name, g.description, gModels].filter(Boolean).join(' ');
                const gBuckets = [];
                if (Array.isArray(g.buckets)) {
                    for (let j = 0; j < g.buckets.length; j++) {
                        collectBucket(g.buckets[j], gCtx);
                        if (g.buckets[j] && typeof g.buckets[j] === 'object' && g.buckets[j].disabled !== true) {
                            gBuckets.push(buildBucketDetail(g.buckets[j]));
                        }
                    }
                } else {
                    collectBucket(g, gCtx);
                    gBuckets.push(buildBucketDetail(g));
                }
                if (gBuckets.length > 0) {
                    gBuckets.sort((a, b) => windowRank(a.windowKey) - windowRank(b.windowKey));
                    const modelsText = extractGroupModelsText(g.description) || (Array.isArray(g.models) ? g.models.join(', ') : (Array.isArray(g.modelNames) ? g.modelNames.join(', ') : ''));
                    groups.push({
                        title: localizeQuotaGroupTitle(gTitleRaw),
                        modelsText: modelsText,
                        buckets: gBuckets,
                    });
                }
            }
        }

        if (candidates.length === 0) return null;

        function summarize(re) {
            const matched = [];
            for (let i = 0; i < candidates.length; i++) {
                const c = candidates[i];
                if (c.explicit && re.test(c.label)) matched.push(c);
            }
            if (matched.length === 0) return null;

            const fiveHourList = matched.filter((c) => c.is5h);
            const nonWeeklyList = fiveHourList.length === 0 ? matched.filter((c) => !c.isWeekly) : [];
            const pool = fiveHourList.length > 0 ? fiveHourList : (nonWeeklyList.length > 0 ? nonWeeklyList : matched);

            let minFrac = null;
            let earliestReset = null;
            let fallbackReset = null;
            for (let i = 0; i < pool.length; i++) {
                const c = pool[i];
                if (fallbackReset === null && c.reset) fallbackReset = c.reset;
                if (c.hasFrac) {
                    if (minFrac === null || c.frac < minFrac) {
                        minFrac = c.frac;
                        earliestReset = c.reset;
                    }
                }
            }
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
        return { gemini: gemini, claude: claude, groups: groups, updatedAt: Date.now() };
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

    function isHorizontalQuotaContainer(el) {
        if (!el) return false;
        try {
            if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
                const cs = window.getComputedStyle(el);
                if (cs) {
                    const disp = cs.display || '';
                    const dir = cs.flexDirection || '';
                    if ((disp === 'flex' || disp === 'inline-flex') && (dir === 'row' || dir === 'row-reverse')) {
                        return true;
                    }
                    if (disp === 'inline' || disp === 'inline-block') {
                        return true;
                    }
                    return false;
                }
            }
        } catch {}
        const cls = typeof el.className === 'string' ? el.className : '';
        if (!cls) return false;
        const tokens = cls.trim().split(whitespaceRe);
        const hasFlex = tokens.includes('flex') || tokens.includes('inline-flex');
        const hasFlexCol = tokens.includes('flex-col') || tokens.includes('flex-col-reverse');
        return hasFlex && !hasFlexCol;
    }

    function resolveQuotaMount(settingsBtn) {
        let beforeNode = settingsBtn;
        let container = settingsBtn && settingsBtn.parentElement;
        let hops = 0;
        while (container && container.parentElement && hops < 4 && isHorizontalQuotaContainer(container)) {
            beforeNode = container;
            container = container.parentElement;
            hops++;
        }
        if (!container) return null;
        return { container: container, beforeNode: beforeNode };
    }

    function initQuotaWidget() {
        if (typeof window === 'undefined' || typeof fetch !== 'function' || !document.querySelector) return;

        let lastData = null;
        let isFetching = false;
        let showTimer = null;
        let hideTimer = null;
        let popoverVisible = false;

        function detectDarkTheme() {
            try {
                if (document.documentElement && document.documentElement.classList && document.documentElement.classList.contains('dark')) {
                    return true;
                }
                if (document.body && typeof window.getComputedStyle === 'function') {
                    const bg = window.getComputedStyle(document.body).backgroundColor || '';
                    const m = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
                    if (m) {
                        const lum = (Number(m[1]) * 299 + Number(m[2]) * 587 + Number(m[3]) * 114) / 1000;
                        return lum < 128;
                    }
                }
                if (typeof window.matchMedia === 'function') {
                    return window.matchMedia('(prefers-color-scheme: dark)').matches;
                }
            } catch {}
            return true;
        }

        function removePopover() {
            if (showTimer) { clearTimeout(showTimer); showTimer = null; }
            if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
            popoverVisible = false;
            const pop = document.getElementById('agy-cn-quota-popover');
            if (pop && pop.parentElement) pop.parentElement.removeChild(pop);
        }

        function removeWidget() {
            removePopover();
            const existing = document.getElementById('agy-cn-quota-widget');
            if (existing && existing.parentElement) existing.parentElement.removeChild(existing);
        }

        function ensurePopover() {
            if (!document.body) return null;
            let pop = document.getElementById('agy-cn-quota-popover');
            const isDark = detectDarkTheme();
            if (!pop) {
                pop = document.createElement('div');
                pop.id = 'agy-cn-quota-popover';
                pop.setAttribute('data-agy-cn-widget', 'true');
                pop.addEventListener('mouseenter', () => {
                    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
                });
                pop.addEventListener('mouseleave', () => {
                    scheduleHidePopover();
                });
                document.body.appendChild(pop);
            }
            const bg = isDark ? 'rgba(24, 24, 27, 0.96)' : 'rgba(255, 255, 255, 0.97)';
            const fg = isDark ? '#e4e4e7' : '#18181b';
            const border = isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(15, 23, 42, 0.14)';
            const shadow = isDark ? '0 10px 30px rgba(0,0,0,0.5)' : '0 10px 28px rgba(15,23,42,0.14)';
            pop.style.cssText = 'position:fixed; z-index:2147483640; width:300px; max-height:calc(100vh - 24px); overflow-y:auto; border-radius:10px; padding:11px 12px; font-size:11px; line-height:1.45; user-select:none; box-sizing:border-box; backdrop-filter:blur(12px); -webkit-backdrop-filter:blur(12px); background:' + bg + '; color:' + fg + '; border:1px solid ' + border + '; box-shadow:' + shadow + ';';
            return pop;
        }

        function positionPopover(widget, pop) {
            if (!widget || !pop || typeof widget.getBoundingClientRect !== 'function') return;
            const rect = widget.getBoundingClientRect();
            const vw = window.innerWidth || 1280;
            const vh = window.innerHeight || 720;
            const left = Math.min(Math.max(8, vw - 312), Math.max(8, rect.right + 10));
            const bottom = Math.max(10, vh - rect.bottom);
            pop.style.left = left + 'px';
            pop.style.bottom = bottom + 'px';
            pop.style.top = 'auto';
        }

        function renderPopover(data) {
            if (!popoverVisible) return;
            const widget = document.getElementById('agy-cn-quota-widget');
            if (!widget || widget.style.display === 'none') {
                removePopover();
                return;
            }
            const pop = ensurePopover();
            if (!pop) return;
            positionPopover(widget, pop);
            pop.innerHTML = '';

            const isDark = detectDarkTheme();
            const cardBg = isDark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.035)';
            const cardBorder = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(15,23,42,0.09)';

            const topBar = document.createElement('div');
            topBar.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;';
            const heading = document.createElement('span');
            heading.style.cssText = 'font-weight:600; font-size:12px;';
            heading.textContent = '模型额度明细';

            const rightMeta = document.createElement('div');
            rightMeta.style.cssText = 'display:flex; align-items:center; gap:6px; font-size:10px; opacity:0.75;';
            const timeSpan = document.createElement('span');
            const updatedStr = data && data.updatedAt ? formatClockTime(data.updatedAt) : '';
            timeSpan.textContent = isFetching ? '刷新中...' : (updatedStr ? '更新于 ' + updatedStr : '等待加载');
            const popRefreshBtn = document.createElement('button');
            popRefreshBtn.type = 'button';
            popRefreshBtn.textContent = '↻';
            popRefreshBtn.title = '立即刷新额度';
            popRefreshBtn.style.cssText = 'background:transparent; border:none; color:inherit; cursor:pointer; padding:0 2px; font-size:12px; line-height:1;';
            popRefreshBtn.onclick = function(e) {
                e.stopPropagation();
                fetchAndRender();
            };
            rightMeta.appendChild(timeSpan);
            rightMeta.appendChild(popRefreshBtn);
            topBar.appendChild(heading);
            topBar.appendChild(rightMeta);
            pop.appendChild(topBar);

            const groups = data && Array.isArray(data.groups) ? data.groups : [];
            if (groups.length === 0) {
                const empty = document.createElement('div');
                empty.style.cssText = 'padding:10px 6px; text-align:center; opacity:0.7;';
                empty.textContent = '正在获取实时额度信息...';
                pop.appendChild(empty);
                return;
            }

            for (let i = 0; i < groups.length; i++) {
                const g = groups[i];
                const card = document.createElement('div');
                card.style.cssText = 'padding:8px 9px; border-radius:8px; border:1px solid ' + cardBorder + '; background:' + cardBg + ';' + (i < groups.length - 1 ? ' margin-bottom:8px;' : '');

                const gTitle = document.createElement('div');
                gTitle.style.cssText = 'font-weight:600; font-size:11.5px; margin-bottom:' + (g.modelsText ? '2px;' : '6px;');
                gTitle.textContent = g.title || '模型分组';
                card.appendChild(gTitle);

                if (g.modelsText) {
                    const modelsEl = document.createElement('div');
                    modelsEl.style.cssText = 'font-size:10px; opacity:0.68; margin-bottom:6px; line-height:1.35;';
                    modelsEl.textContent = g.modelsText;
                    card.appendChild(modelsEl);
                }

                const buckets = Array.isArray(g.buckets) ? g.buckets : [];
                for (let j = 0; j < buckets.length; j++) {
                    const b = buckets[j];
                    const bWrap = document.createElement('div');
                    bWrap.style.cssText = j < buckets.length - 1 ? 'margin-bottom:7px;' : '';

                    const line = document.createElement('div');
                    line.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:3px;';
                    const wName = document.createElement('span');
                    wName.style.cssText = 'font-weight:500;';
                    wName.textContent = b.windowLabel || '配额窗口';

                    const wVal = document.createElement('span');
                    wVal.style.cssText = 'opacity:0.85; font-variant-numeric:tabular-nums; text-align:right;';
                    const clockPart = b.resetAtText ? ' (' + b.resetAtText + ')' : '';
                    wVal.textContent = b.pct + '% · ' + (b.reset || '--') + clockPart;
                    if (b.hitLimit) wVal.style.color = '#ef4444';

                    line.appendChild(wName);
                    line.appendChild(wVal);
                    bWrap.appendChild(line);

                    const track = document.createElement('div');
                    track.style.cssText = 'height:4px; border-radius:999px; background:rgba(148,163,184,0.22); overflow:hidden;';
                    const fill = document.createElement('div');
                    fill.style.cssText = 'height:100%; border-radius:999px; transition:width 0.3s ease; width:' + b.pct + '%; background:' + getBarColor(b.pct) + ';';
                    track.appendChild(fill);
                    bWrap.appendChild(track);

                    if (b.note) {
                        const noteEl = document.createElement('div');
                        noteEl.style.cssText = 'margin-top:3px; font-size:10px; color:#f59e0b; line-height:1.3;';
                        noteEl.textContent = b.note;
                        bWrap.appendChild(noteEl);
                    }

                    card.appendChild(bWrap);
                }
                pop.appendChild(card);
            }
        }

        function scheduleShowPopover() {
            if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
            if (popoverVisible) return;
            if (showTimer) clearTimeout(showTimer);
            showTimer = setTimeout(() => {
                showTimer = null;
                popoverVisible = true;
                renderPopover(lastData);
            }, 120);
        }

        function scheduleHidePopover() {
            if (showTimer) { clearTimeout(showTimer); showTimer = null; }
            if (hideTimer) clearTimeout(hideTimer);
            hideTimer = setTimeout(() => {
                hideTimer = null;
                removePopover();
            }, 180);
        }

        function ensureWidget() {
            if (!isQuotaWidgetEnabled()) {
                removeWidget();
                return null;
            }
            const settingsBtn = document.querySelector('[data-testid="settings-button"]');
            const mount = settingsBtn ? resolveQuotaMount(settingsBtn) : null;
            if (!mount) return null;
            const { container, beforeNode } = mount;

            const parentWidth = container.getBoundingClientRect ? container.getBoundingClientRect().width : 200;
            let widget = document.getElementById('agy-cn-quota-widget');
            if (parentWidth > 0 && parentWidth < 100) {
                removePopover();
                if (widget) widget.style.display = 'none';
                return null;
            }
            if (widget && widget.style.display === 'none') {
                widget.style.display = 'block';
            }

            if (!widget) {
                widget = document.createElement('div');
                widget.id = 'agy-cn-quota-widget';
                widget.setAttribute('data-agy-cn-widget', 'true');
                widget.style.cssText = 'margin: 2px 0 6px; padding: 8px 10px; border-radius: 8px; border: 1px solid rgba(148,163,184,0.2); background: rgba(148,163,184,0.06); font-size: 11px; line-height: 1.4; user-select: none; cursor: default; box-sizing: border-box; width: auto; max-width: 100%; align-self: stretch; flex-shrink: 0; transition: border-color 0.15s ease;';
                widget.addEventListener('mouseenter', () => {
                    widget.style.borderColor = 'rgba(148,163,184,0.45)';
                    scheduleShowPopover();
                });
                widget.addEventListener('mouseleave', () => {
                    widget.style.borderColor = 'rgba(148,163,184,0.2)';
                    scheduleHidePopover();
                });
            }
            if (widget.parentElement !== container || widget.nextSibling !== beforeNode) {
                container.insertBefore(widget, beforeNode);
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
            header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px; opacity:0.75; font-size:10px; min-width:0;';
            const title = document.createElement('span');
            title.style.cssText = 'white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0;';
            title.textContent = '模型剩余额度';
            const refreshBtn = document.createElement('button');
            refreshBtn.type = 'button';
            refreshBtn.textContent = isFetching ? '刷新中' : '↻';
            refreshBtn.title = '立即刷新额度';
            refreshBtn.style.cssText = 'background:transparent; border:none; color:inherit; cursor:pointer; padding:0 2px; font-size:11px; opacity:0.85; flex-shrink:0; white-space:nowrap;';
            refreshBtn.onclick = function(e) {
                e.stopPropagation();
                if (Date.now() - lastManualForceAt < 5000) return;
                lastManualForceAt = Date.now();
                fetchAndRender(true);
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
                labelLine.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:3px; min-width:0;';
                const nameSpan = document.createElement('span');
                nameSpan.style.cssText = 'font-weight:600; flex-shrink:0; white-space:nowrap;';
                nameSpan.textContent = r.key;
                const valSpan = document.createElement('span');
                valSpan.style.cssText = 'opacity:0.8; font-variant-numeric:tabular-nums; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; text-align:right;';
                valSpan.textContent = r.info ? (reset === '--' ? (pct + '%') : (pct + '% · ' + reset)) : '加载中';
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
        let lastManualForceAt = 0;
        let rpcFailures = 0;
        let rpcOpenUntil = 0;

        async function postLs(method, csrf, bodyObj) {
            if (Date.now() < rpcOpenUntil) return null;
            let ac = null;
            let timer = null;
            try {
                if (typeof AbortController === 'function') {
                    ac = new AbortController();
                    timer = setTimeout(() => { try { ac.abort(); } catch {} }, 8000);
                }
                const res = await fetch('/exa.language_server_pb.LanguageServerService/' + method, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-codeium-csrf-token': csrf,
                    },
                    body: JSON.stringify(bodyObj || {}),
                    ...(ac ? { signal: ac.signal } : {}),
                });
                if (res && res.ok) {
                    rpcFailures = 0;
                    return await res.json();
                }
                if (res && (res.status === 404 || res.status === 405 || res.status === 501)) {
                    rpcFailures += 3;
                } else {
                    rpcFailures++;
                }
            } catch {
                rpcFailures++;
            } finally {
                if (timer) clearTimeout(timer);
            }
            if (rpcFailures >= 3) {
                const backoff = Math.min(300000, 15000 * Math.pow(2, Math.min(rpcFailures - 3, 4)));
                rpcOpenUntil = Date.now() + backoff;
                try {
                    window.__AGY_CN_DIAG__ = Object.assign(window.__AGY_CN_DIAG__ || {}, {
                        quotaRpcFailures: rpcFailures,
                        quotaRpcBackoffUntil: rpcOpenUntil,
                    });
                } catch {}
            }
            return null;
        }

        async function fetchAndRender(forceRefresh) {
            if (!isQuotaWidgetEnabled()) {
                removeWidget();
                return;
            }
            if (isFetching) return;
            isFetching = true;
            lastFetchAt = Date.now();
            renderQuota(lastData);
            if (popoverVisible) renderPopover(lastData);
            try {
                const csrf = (window.__APP_CONFIG__ && window.__APP_CONFIG__.csrfToken) ||
                    (typeof localStorage !== 'undefined' && localStorage.getItem('agy_session_csrf_token')) || '';

                const summaryRaw = await postLs('RetrieveUserQuotaSummary', csrf, { forceRefresh: Boolean(forceRefresh) });
                const summaryParsed = summaryRaw ? parseQuotaSummary(summaryRaw) : null;

                let statusRaw = null;
                let statusParsed = null;
                const needStatusFallback = !summaryParsed || !summaryParsed.gemini || !summaryParsed.claude;
                if (needStatusFallback) {
                    statusRaw = await postLs('GetUserStatus', csrf, {});
                    if (statusRaw) statusParsed = parseQuotaData(statusRaw);
                }

                if (summaryParsed || statusParsed) {
                    const fallbackGroups = [];
                    if (!summaryParsed || !Array.isArray(summaryParsed.groups) || summaryParsed.groups.length === 0) {
                        if (statusParsed && statusParsed.gemini) {
                            fallbackGroups.push({
                                title: 'Gemini 模型组',
                                modelsText: '',
                                buckets: [{ windowKey: 'current', windowLabel: '当前可用额度', pct: statusParsed.gemini.pct, reset: statusParsed.gemini.reset, resetAtText: '', note: '', hitLimit: statusParsed.gemini.pct === 0 }],
                            });
                        }
                        if (statusParsed && statusParsed.claude) {
                            fallbackGroups.push({
                                title: 'Claude 模型组',
                                modelsText: '',
                                buckets: [{ windowKey: 'current', windowLabel: '当前可用额度', pct: statusParsed.claude.pct, reset: statusParsed.claude.reset, resetAtText: '', note: '', hitLimit: statusParsed.claude.pct === 0 }],
                            });
                        }
                    }
                    lastData = {
                        gemini: (summaryParsed && summaryParsed.gemini) || (statusParsed && statusParsed.gemini) || null,
                        claude: (summaryParsed && summaryParsed.claude) || (statusParsed && statusParsed.claude) || null,
                        groups: (summaryParsed && Array.isArray(summaryParsed.groups) && summaryParsed.groups.length > 0) ? summaryParsed.groups : fallbackGroups,
                        updatedAt: Date.now(),
                    };
                }
            } catch {} finally {
                isFetching = false;
                renderQuota(lastData);
                if (popoverVisible) renderPopover(lastData);
            }
        }

        function triggerThrottledFetch() {
            try {
                if (!isQuotaWidgetEnabled()) return;
                if (Date.now() - lastFetchAt < 60000) return;
                fetchAndRender(false);
            } catch {}
        }

        let quotaMissCount = 0;
        setInterval(() => {
            try {
                if (isQuotaWidgetEnabled()) {
                    const existingW = document.getElementById('agy-cn-quota-widget');
                    if (existingW) {
                        quotaMissCount = 0;
                        const settingsBtn = document.querySelector('[data-testid="settings-button"]');
                        const mount = settingsBtn ? resolveQuotaMount(settingsBtn) : null;
                        if (existingW.style.display === 'none' || (mount && existingW.parentElement !== mount.container)) {
                            renderQuota(lastData);
                        }
                    } else if (document.querySelector('[data-testid="settings-button"]')) {
                        quotaMissCount = 0;
                        renderQuota(lastData);
                        if (!lastData) fetchAndRender(false);
                    } else {
                        quotaMissCount++;
                    }
                } else {
                    removeWidget();
                }
            } catch {}
        }, 1500);

        setInterval(() => {
            try {
                if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
                if (isQuotaWidgetEnabled()) fetchAndRender(false);
            } catch {}
        }, 300000);

        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('focus', triggerThrottledFetch);
            window.addEventListener('resize', () => {
                if (popoverVisible) {
                    const w = document.getElementById('agy-cn-quota-widget');
                    const p = document.getElementById('agy-cn-quota-popover');
                    if (w && p) positionPopover(w, p);
                    else removePopover();
                }
            });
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
                    fetchAndRender(false);
                }
            } catch {}
        }, 1200);
    }

    // ========================================================
    // 对话框顶部实时 Token 消耗栏 (Antigravity-CN Token Bar)
    // ========================================================
    function isTokenWidgetEnabled() {
        const cfg = readPluginConfig();
        return typeof cfg.showTokenWidget === 'boolean' ? cfg.showTokenWidget : SHOW_TOKEN_WIDGET_DEFAULT;
    }

    function formatTokenCount(n) {
        const v = Number(n);
        if (!Number.isFinite(v) || v <= 0) return '0';
        if (v < 1000) return String(Math.round(v));
        if (v < 1000000) {
            const k = (v / 1000).toFixed(v >= 100000 ? 0 : 1);
            return (k.endsWith('.0') ? k.slice(0, -2) : k) + 'K';
        }
        const m = (v / 1000000).toFixed(v >= 100000000 ? 1 : 2);
        return m.replace(/\.?0+$/, '') + 'M';
    }

    function aggregateGeneratorMetadata(prevState, items) {
        const base = prevState || {};
        const state = {
            offset: Number(base.offset || 0),
            inputTokens: Number(base.inputTokens || 0),
            cacheReadTokens: Number(base.cacheReadTokens || 0),
            outputTokens: Number(base.outputTokens || 0),
            thinkingTokens: Number(base.thinkingTokens || 0),
            responseTokens: Number(base.responseTokens || 0),
            totalTokens: 0,
            lastContextTokens: Number(base.lastContextTokens || 0),
            calls: Number(base.calls || 0),
        };
        if (Array.isArray(items) && items.length > 0) {
            state.offset += items.length;
            for (let i = 0; i < items.length; i++) {
                const item = items[i];
                const u = item && item.chatModel && item.chatModel.usage;
                if (!u || typeof u !== 'object') continue;
                const inTok = Number(u.inputTokens || 0);
                const cacheTok = Number(u.cacheReadTokens || 0);
                const outTok = Number(u.outputTokens || 0);
                const thinkTok = Number(u.thinkingOutputTokens || 0);
                const respTok = Number(u.responseOutputTokens || 0);
                if (Number.isFinite(inTok) && inTok > 0) state.inputTokens += inTok;
                if (Number.isFinite(cacheTok) && cacheTok > 0) state.cacheReadTokens += cacheTok;
                if (Number.isFinite(outTok) && outTok > 0) state.outputTokens += outTok;
                if (Number.isFinite(thinkTok) && thinkTok > 0) state.thinkingTokens += thinkTok;
                if (Number.isFinite(respTok) && respTok > 0) state.responseTokens += respTok;
                const ctx = (Number.isFinite(inTok) ? inTok : 0) + (Number.isFinite(cacheTok) ? cacheTok : 0);
                if (ctx > 0) state.lastContextTokens = ctx;
                state.calls += 1;
            }
        }
        state.totalTokens = state.inputTokens + state.cacheReadTokens + state.outputTokens;
        return state;
    }

    function initTokenWidget() {
        if (typeof window === 'undefined' || typeof fetch !== 'function' || !document.querySelectorAll) return;
        if (window.self && window.top && window.self !== window.top) return;

        const tokenCache = new Map();
        const inFlight = new Set();
        let tokenRpcFailures = 0;
        let tokenRpcOpenUntil = 0;
        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const URL_UUID_RE = /\/c\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

        function resolveCascadeIdForBox(box, totalBoxes) {
            try {
                if (box && box.closest) {
                    const view = box.closest('[data-testid="conversation-view"], [data-quotable-pane-cascade-id], [data-cascade-id]');
                    if (view && typeof view.getAttribute === 'function') {
                        const qid = view.getAttribute('data-quotable-pane-cascade-id');
                        if (qid && UUID_RE.test(qid)) return qid;
                        const cid = view.getAttribute('data-cascade-id');
                        if (cid && UUID_RE.test(cid)) return cid;
                    }
                }
                if ((!totalBoxes || totalBoxes <= 1) && typeof window !== 'undefined' && window.location) {
                    const locStr = String(window.location.pathname || '') + ' ' + String(window.location.hash || '');
                    const m = locStr.match(URL_UUID_RE);
                    if (m && m[1]) return m[1];
                }
            } catch {}
            return '';
        }

        function removeAllTokenBars() {
            const bars = document.querySelectorAll('[data-agy-cn-token-bar="true"]');
            for (let i = 0; i < bars.length; i++) {
                const b = bars[i];
                if (b && b.parentElement) b.parentElement.removeChild(b);
            }
        }

        function ensureTokenBar(box) {
            if (!box || !box.children) return null;
            for (let i = 0; i < box.children.length; i++) {
                const ch = box.children[i];
                if (ch && typeof ch.getAttribute === 'function' && ch.getAttribute('data-agy-cn-token-bar') === 'true') {
                    return ch;
                }
            }
            const bar = document.createElement('div');
            bar.setAttribute('data-agy-cn-widget', 'true');
            bar.setAttribute('data-agy-cn-token-bar', 'true');
            bar.style.cssText = 'order:-1; display:flex; align-items:center; justify-content:space-between; gap:8px; margin:0 2px 6px; padding:4px 10px; border-radius:8px; border:1px solid rgba(148,163,184,0.22); background:rgba(148,163,184,0.07); font-size:11px; line-height:1.35; user-select:none; font-variant-numeric:tabular-nums; flex-wrap:wrap;';
            box.insertBefore(bar, box.firstChild || null);
            return bar;
        }

        function renderBar(bar, cascadeId, state, loading) {
            if (!bar) return;
            const sig = [
                cascadeId || '',
                loading ? '1' : '0',
                state ? `${state.totalTokens}:${state.inputTokens}:${state.cacheReadTokens}:${state.outputTokens}:${state.lastContextTokens}:${state.calls}` : 'none',
            ].join('|');
            if (bar.__agyCnSig === sig && bar.__agyCnTitleEl && bar.__agyCnDetailEl && bar.__agyCnBtnEl) {
                return;
            }
            bar.__agyCnSig = sig;
            bar.setAttribute('data-cascade-id', cascadeId || '');
            bar.__agyCnCascadeId = cascadeId || '';

            if (!bar.__agyCnTitleEl || !bar.__agyCnDetailEl || !bar.__agyCnBtnEl) {
                bar.innerHTML = '';
                const left = document.createElement('div');
                left.style.cssText = 'display:flex; align-items:center; gap:6px; flex-wrap:wrap; min-width:0;';

                const titleSpan = document.createElement('span');
                titleSpan.style.cssText = 'font-weight:600;';
                const detailSpan = document.createElement('span');
                detailSpan.style.cssText = 'opacity:0.78;';
                left.appendChild(titleSpan);
                left.appendChild(detailSpan);
                bar.appendChild(left);

                const refreshBtn = document.createElement('button');
                refreshBtn.type = 'button';
                refreshBtn.title = '刷新当前对话 Token 统计（Shift+点击 全量重算）';
                refreshBtn.style.cssText = 'background:transparent; border:none; color:inherit; cursor:pointer; padding:0 2px; font-size:11px; opacity:0.75; flex-shrink:0;';
                refreshBtn.onclick = function(e) {
                    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
                    const cid = bar.__agyCnCascadeId;
                    if (!cid) return;
                    fetchTokenUsage(cid, Boolean(e && e.shiftKey));
                };
                bar.appendChild(refreshBtn);

                bar.__agyCnTitleEl = titleSpan;
                bar.__agyCnDetailEl = detailSpan;
                bar.__agyCnBtnEl = refreshBtn;
            }

            const titleSpan = bar.__agyCnTitleEl;
            const detailSpan = bar.__agyCnDetailEl;
            const refreshBtn = bar.__agyCnBtnEl;

            if (!cascadeId) {
                titleSpan.textContent = '⚡ 本对话消耗';
                detailSpan.textContent = '0 Token（新对话）';
                bar.title = '当前为新对话，发送消息后将自动统计累计 Token 消耗';
            } else if (!state) {
                titleSpan.textContent = '⚡ 本对话消耗';
                detailSpan.textContent = loading ? '读取中...' : '0 Token';
                bar.title = '正在读取当前对话的累计 Token 消耗';
            } else {
                titleSpan.textContent = '⚡ 对话消耗 ' + formatTokenCount(state.totalTokens);
                let detail = '输入 ' + formatTokenCount(state.inputTokens) + ' · 缓存 ' + formatTokenCount(state.cacheReadTokens) + ' · 输出 ' + formatTokenCount(state.outputTokens);
                if (state.lastContextTokens > 0) {
                    detail += ' · 上下文 ~' + formatTokenCount(state.lastContextTokens);
                }
                detailSpan.textContent = detail;
                bar.title =
                    '当前对话累计 Token 消耗\n' +
                    '总计: ' + state.totalTokens.toLocaleString() + '\n' +
                    '新输入: ' + state.inputTokens.toLocaleString() + '\n' +
                    '缓存命中: ' + state.cacheReadTokens.toLocaleString() + '\n' +
                    '模型输出: ' + state.outputTokens.toLocaleString() +
                    ' (思考 ' + state.thinkingTokens.toLocaleString() + ' / 正文 ' + state.responseTokens.toLocaleString() + ')\n' +
                    '最近请求上下文: ~' + state.lastContextTokens.toLocaleString() + '\n' +
                    '累计模型调用: ' + state.calls + ' 次';
            }
            refreshBtn.textContent = loading ? '...' : '↻';
        }

        function rerenderMatchingBars(cascadeId) {
            const bars = document.querySelectorAll('[data-agy-cn-token-bar="true"]');
            const state = tokenCache.get(cascadeId) || null;
            const loading = inFlight.has(cascadeId);
            for (let i = 0; i < bars.length; i++) {
                const b = bars[i];
                if (b && b.getAttribute('data-cascade-id') === cascadeId) {
                    renderBar(b, cascadeId, state, loading);
                }
            }
        }

        async function fetchTokenUsage(cascadeId, resetOffset) {
            if (!cascadeId || inFlight.has(cascadeId) || !isTokenWidgetEnabled()) return;
            if (!resetOffset && Date.now() < tokenRpcOpenUntil) return;
            inFlight.add(cascadeId);
            if (resetOffset) tokenCache.delete(cascadeId);
            rerenderMatchingBars(cascadeId);
            let ac = null;
            let timer = null;
            try {
                if (typeof AbortController === 'function') {
                    ac = new AbortController();
                    timer = setTimeout(() => { try { ac.abort(); } catch {} }, 8000);
                }
                const csrf = (window.__APP_CONFIG__ && window.__APP_CONFIG__.csrfToken) ||
                    (typeof localStorage !== 'undefined' && localStorage.getItem('agy_session_csrf_token')) || '';
                const prev = tokenCache.get(cascadeId) || null;
                const offset = prev ? prev.offset : 0;
                const res = await fetch('/exa.language_server_pb.LanguageServerService/GetCascadeTrajectoryGeneratorMetadata', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-codeium-csrf-token': csrf,
                    },
                    body: JSON.stringify({
                        cascadeId: cascadeId,
                        generatorMetadataOffset: offset,
                    }),
                    ...(ac ? { signal: ac.signal } : {}),
                });
                if (res && res.ok) {
                    tokenRpcFailures = 0;
                    const data = await res.json();
                    const items = Array.isArray(data && data.generatorMetadata) ? data.generatorMetadata : [];
                    const next = aggregateGeneratorMetadata(prev, items);
                    tokenCache.set(cascadeId, next);
                    if (tokenCache.size > 200) {
                        const oldestKey = tokenCache.keys().next().value;
                        if (oldestKey !== undefined) tokenCache.delete(oldestKey);
                    }
                } else if (res && (res.status === 404 || res.status === 405 || res.status === 501)) {
                    tokenRpcFailures += 3;
                } else {
                    tokenRpcFailures++;
                }
            } catch {
                tokenRpcFailures++;
            } finally {
                if (timer) clearTimeout(timer);
                if (tokenRpcFailures >= 3) {
                    tokenRpcOpenUntil = Date.now() + Math.min(300000, 15000 * Math.pow(2, Math.min(tokenRpcFailures - 3, 4)));
                    try {
                        window.__AGY_CN_DIAG__ = Object.assign(window.__AGY_CN_DIAG__ || {}, {
                            tokenRpcFailures: tokenRpcFailures,
                            tokenRpcBackoffUntil: tokenRpcOpenUntil,
                        });
                    } catch {}
                }
                inFlight.delete(cascadeId);
                rerenderMatchingBars(cascadeId);
            }
        }

        function syncTokenBars(shouldFetch) {
            try {
                if (!isTokenWidgetEnabled()) {
                    removeAllTokenBars();
                    return;
                }
                const boxes = document.querySelectorAll('[data-testid="agent-input-box"]');
                const seenIds = new Set();
                for (let i = 0; i < boxes.length; i++) {
                    const box = boxes[i];
                    const cascadeId = resolveCascadeIdForBox(box, boxes.length);
                    const bar = ensureTokenBar(box);
                    const cached = cascadeId ? (tokenCache.get(cascadeId) || null) : null;
                    renderBar(bar, cascadeId, cached, cascadeId ? inFlight.has(cascadeId) : false);
                    if (cascadeId && !seenIds.has(cascadeId)) {
                        seenIds.add(cascadeId);
                        if (shouldFetch || !tokenCache.has(cascadeId)) {
                            fetchTokenUsage(cascadeId, false);
                        }
                    }
                }
            } catch {}
        }

        setInterval(() => syncTokenBars(false), 1200);
        setInterval(() => {
            try {
                if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
                syncTokenBars(true);
            } catch {}
        }, 4000);

        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('focus', () => syncTokenBars(true));
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') syncTokenBars(true);
            });
        }
        setTimeout(() => syncTokenBars(true), 800);
    }

    // 极速初始化：在文档最早可观测阶段立即挂载，支持零重启中英热切与 Shadow DOM 穿透
    let lastTranslationEnabled = isTranslationEnabled();
    const OBSERVER_OPTS = {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['title', 'placeholder', 'aria-label'],
    };

    function hookShadowDom() {
        try {
            if (typeof Element !== 'function' || !Element.prototype || !Element.prototype.attachShadow) return;
            if (Element.prototype.__agyCnShadowHooked) return;
            const origAttach = Element.prototype.attachShadow;
            Element.prototype.attachShadow = function(initOpts) {
                const shadowRoot = origAttach.call(this, initOpts);
                try {
                    if (shadowRoot && initOpts && initOpts.mode === 'open') {
                        observer.observe(shadowRoot, OBSERVER_OPTS);
                        if (isTranslationEnabled()) translateNode(shadowRoot);
                    }
                } catch {}
                return shadowRoot;
            };
            Element.prototype.__agyCnShadowHooked = true;
        } catch {}
    }

    function rescanVisibleDom() {
        try {
            if (!isTranslationEnabled()) return;
            const r = document.body || document.documentElement;
            if (r) translateNode(r);
        } catch {}
    }

    function init() {
        const root = document.documentElement || document.body || document;
        if (root) {
            try {
                observer.observe(root, OBSERVER_OPTS);
            } catch {
                try {
                    observer.observe(root, { childList: true, subtree: true, characterData: true });
                } catch {}
            }
            if (lastTranslationEnabled) translateNode(root);
        }
        hookShadowDom();
        try {
            if (typeof window === 'undefined' || !window.self || !window.top || window.self === window.top) {
                initQuotaWidget();
            }
        } catch {}
        try {
            if (typeof window === 'undefined' || !window.self || !window.top || window.self === window.top) {
                initTokenWidget();
            }
        } catch {}
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('load', rescanVisibleDom);
        }
        if (typeof setTimeout === 'function') {
            setTimeout(rescanVisibleDom, 400);
            setTimeout(rescanVisibleDom, 1500);
            setTimeout(rescanVisibleDom, 3500);
        }
        if (typeof setInterval === 'function') {
            setInterval(() => {
                try {
                    const cur = isTranslationEnabled();
                    if (cur !== lastTranslationEnabled) {
                        lastTranslationEnabled = cur;
                        if (!cur) {
                            restoreAllTranslations();
                        } else {
                            const r = document.body || document.documentElement;
                            if (r) translateNode(r);
                        }
                    }
                } catch {}
            }, 2000);
        }
    }

    if (typeof globalThis === 'undefined' || !globalThis.__AGY_CN_EXPORT_ONLY__) {
        if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
            init();
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', rescanVisibleDom);
            }
        }
    }
})();
} catch (e) {
    if (typeof console !== 'undefined' && console.warn) console.warn('[Antigravity-CN] degraded:', e);
}
// --- End Injection ---
