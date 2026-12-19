import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { execFileSync, spawn } from 'child_process';
import { pathToFileURL } from 'url';
import * as asar from './asar-lite.mjs';
import { resolvePaths } from './paths.mjs';
import { loadCoreDictionary } from './dict-loader.mjs';
import { INJECTION_START, INJECTION_END, injectTranslation, computeFileSha256 } from './inject.mjs';
import { restoreEnglish, canRestoreFromBackup } from './restore.mjs';
import { buildWindowsRestartHelperCjs } from '../server/i18n-core.mjs';
import { runFaultAndContractTests, createTempSandbox, createSyntheticAsar, withEnv } from './review-faults.mjs';

export async function runReview(dataDirArg, options = {}) {
  const useSandbox = Boolean(options.sandbox || process.argv.includes('--sandbox'));
  let sandboxHandle = null;
  let paths = resolvePaths(dataDirArg);
  if (useSandbox || !fs.existsSync(paths.asarFile)) {
    sandboxHandle = createTempSandbox('agy-review-');
    createSyntheticAsar(sandboxHandle.asarFile);
    await withEnv({ ANTIGRAVITY_APP_DIR: sandboxHandle.appDir, ANTIGRAVITY_I18N_DATA_DIR: sandboxHandle.dataDir }, async () => {
      await injectTranslation(sandboxHandle.dataDir);
    });
    paths = resolvePaths(sandboxHandle.dataDir);
    paths.asarFile = sandboxHandle.asarFile;
    paths.backupFile = sandboxHandle.backupFile;
    paths.appDir = sandboxHandle.appDir;
    paths.resourcesDir = sandboxHandle.resourcesDir;
  }

  console.log('========================================================');
  console.log('         Antigravity 汉化全量对抗性审查 (Adversarial Review)');
  console.log('========================================================\n');

  const preloadContent = asar.extractFile(paths.asarFile, 'dist/preload.js').toString('utf8');
  if (!preloadContent.includes(INJECTION_START)) {
    console.error('❌ 未在 app.asar 中找到汉化注入标记！');
    process.exit(1);
  }

  const injectionCode = preloadContent.slice(
    preloadContent.indexOf(INJECTION_START),
    preloadContent.indexOf(INJECTION_END)
  );

  const mockShadowRoot = {
    nodeType: 11,
    childNodes: [{ nodeType: 3, nodeValue: 'Settings', isConnected: true, parentElement: { nodeType: 1, tagName: 'SPAN', className: '', isContentEditable: false, closest: () => null } }],
  };
  const MockElement = function() {};
  MockElement.prototype = {
    attachShadow: () => mockShadowRoot,
  };

  const sandbox = {
    Element: MockElement,
    document: {
      documentElement: { nodeType: 1, tagName: 'HTML', childNodes: [], getAttribute: () => null, setAttribute: () => {} },
      body: { nodeType: 1, tagName: 'BODY', childNodes: [], getAttribute: () => null, setAttribute: () => {} },
      readyState: 'complete',
      addEventListener: () => {},
    },
    MutationObserver: class { observe() {} disconnect() {} },
    console,
    WeakSet,
    WeakMap,
  };

  const wrappedCode = `
let translateTextFunc, translateNodeFunc, shouldSkipElemFunc, parseQuotaDataFunc, parseQuotaSummaryFunc, restoreAllFunc, matchTypedFunc, formatTokenCountFunc, aggregateGenMetaFunc, resolveQuotaMountFunc, extractBuiltinSkillIdFunc, getBuiltinSkillDocsFunc;
${injectionCode.replace('(function() {', '(function() {\n  translateTextFunc = translateText;\n  translateNodeFunc = translateNode;\n  shouldSkipElemFunc = shouldSkipElement;\n  parseQuotaDataFunc = parseQuotaData;\n  parseQuotaSummaryFunc = parseQuotaSummary;\n  restoreAllFunc = restoreAllTranslations;\n  matchTypedFunc = matchTypedTemplates;\n  formatTokenCountFunc = formatTokenCount;\n  aggregateGenMetaFunc = aggregateGeneratorMetadata;\n  resolveQuotaMountFunc = resolveQuotaMount;\n  extractBuiltinSkillIdFunc = extractBuiltinSkillIdFromText;\n  getBuiltinSkillDocsFunc = () => builtinSkillDocs;')}
this.translateText = translateTextFunc;
this.translateNode = translateNodeFunc;
this.shouldSkipElement = shouldSkipElemFunc;
this.parseQuotaData = parseQuotaDataFunc;
this.parseQuotaSummary = parseQuotaSummaryFunc;
this.restoreAllTranslations = restoreAllFunc;
this.matchTypedTemplates = matchTypedFunc;
this.formatTokenCount = formatTokenCountFunc;
this.aggregateGeneratorMetadata = aggregateGenMetaFunc;
this.resolveQuotaMount = resolveQuotaMountFunc;
this.extractBuiltinSkillIdFromText = extractBuiltinSkillIdFunc;
this.getBuiltinSkillDocs = getBuiltinSkillDocsFunc;
`;

  vm.createContext(sandbox);
  vm.runInContext(wrappedCode, sandbox);

  const translateText = sandbox.translateText;
  const translateNode = sandbox.translateNode;
  const shouldSkipElement = sandbox.shouldSkipElement;
  const parseQuotaData = sandbox.parseQuotaData;
  const parseQuotaSummary = sandbox.parseQuotaSummary;
  const restoreAllTranslations = sandbox.restoreAllTranslations;
  const matchTypedTemplates = sandbox.matchTypedTemplates;
  const formatTokenCount = sandbox.formatTokenCount;
  const aggregateGeneratorMetadata = sandbox.aggregateGeneratorMetadata;
  const resolveQuotaMount = sandbox.resolveQuotaMount;
  const extractBuiltinSkillIdFromText = sandbox.extractBuiltinSkillIdFromText;
  const builtinSkillDocs = sandbox.getBuiltinSkillDocs();

  let totalTests = 0;
  let passedTests = 0;

  function assert(desc, condition) {
    totalTests++;
    if (condition) {
      passedTests++;
      console.log(`  ✓ PASS: ${desc}`);
    } else {
      console.error(`  ❌ FAIL: ${desc}`);
    }
  }

  // 1. 自包含死循环炸弹测试
  console.log('【对抗性审查 1】自包含死循环炸弹测试 (Loop Bomb)');
  const loopBombs = [
    'Language Server',
    'Google Chrome',
    'Model Context Protocol',
    '语言服务端 (Language Server)',
    'Google Chrome 浏览器',
    'Configure external tools via Model Context Protocol.',
    'Also includes Global Permissions when working in these conversations. Learn more.',
    'Learn more about Turbo mode',
  ];

  for (const bomb of loopBombs) {
    let current = bomb;
    let iterations = 0;
    while (iterations < 25) {
      const next = translateText(current);
      if (next === current) break;
      current = next;
      iterations++;
    }
    assert(`词条 "${bomb}" 在 1 轮内彻底收敛（实际迭代: ${iterations} 轮）`, iterations <= 1);
  }

  // 2. 万级节点高并发压力测试
  console.log('\n【对抗性审查 2】万级节点高并发压力测试 (10,000 Nodes Stress Test)');
  const samplePhrases = [
    'Create Project', 'Settings', 'Turbo Mode', 'Conversations', 'Command Palette',
    'Configure allowed terminal commands.', 'Show in File Explorer', 'Delete Project',
    'General', 'Appearance', 'Models & Usage', 'Shortcuts', 'Documentation',
    'const x = "Language Server";', 'function test() { return true; }',
    'This is a long chat message explaining how to write a React component.',
    '42', 'v2.1.0', 'http://localhost:8080', '中文内容不需要翻译', 'Already translated text',
    'Learn more about Turbo mode', 'Subagents 4', 'Files Changed 12', 'just now', '5 hours ago',
  ];
  const nodes = [];
  for (let i = 0; i < 10000; i++) nodes.push(samplePhrases[i % samplePhrases.length]);

  const startTime = process.hrtime.bigint();
  for (let i = 0; i < nodes.length; i++) translateText(nodes[i]);
  const durationMs = Number(process.hrtime.bigint() - startTime) / 1e6;
  console.log(`  -> 处理 10,000 个混合节点耗时: ${durationMs.toFixed(2)} ms`);
  assert('10,000 节点总耗时低于 30ms', durationMs < 30);

  // 3. 聊天正文、代码区与表单控件隔离测试
  console.log('\n【对抗性审查 3】聊天正文、代码与表单属性隔离测试');
  const mockPre = { nodeType: 1, tagName: 'PRE', className: '', isContentEditable: false };
  const mockCode = { nodeType: 1, tagName: 'CODE', className: '', isContentEditable: false };
  const mockChat = { nodeType: 1, tagName: 'DIV', className: 'chat-container prose', isContentEditable: false };
  const mockEditor = { nodeType: 1, tagName: 'DIV', className: 'monaco-editor', isContentEditable: false };
  const mockEditable = { nodeType: 1, tagName: 'DIV', className: '', isContentEditable: true };
  const mockUiButton = { nodeType: 1, tagName: 'BUTTON', className: 'btn-primary', isContentEditable: false };
  const mockUiSidebar = { nodeType: 1, tagName: 'DIV', className: 'sidebar-nav-item', isContentEditable: false };

  assert('代码块 PRE 元素被跳过', shouldSkipElement(mockPre) === true);
  assert('行内代码 CODE 元素被跳过', shouldSkipElement(mockCode) === true);
  assert('聊天正文容器被跳过', shouldSkipElement(mockChat) === true);
  assert('Monaco 编辑器被跳过', shouldSkipElement(mockEditor) === true);
  assert('contenteditable 被跳过', shouldSkipElement(mockEditable) === true);
  assert('原生按钮 BUTTON 允许翻译', shouldSkipElement(mockUiButton) === false);
  assert('侧边栏 UI 导航项允许翻译', shouldSkipElement(mockUiSidebar) === false);

  // Regression: <input placeholder> translates outside chat, skipped inside chat, user .value untouched
  const uiInput = {
    nodeType: 1, tagName: 'INPUT', type: 'text', className: 'search-box', isContentEditable: false,
    placeholder: 'Search customizations...', value: 'Settings', closest: () => null, getAttribute: () => null,
  };
  translateNode(uiInput);
  assert('普通 UI <input> 的 placeholder 被正常翻译且不改写用户输入 .value', uiInput.placeholder === '搜索自定义项...' && uiInput.value === 'Settings');

  const chatInput = {
    nodeType: 1, tagName: 'INPUT', type: 'text', className: '', isContentEditable: false,
    placeholder: 'Search customizations...', value: 'Settings', closest: () => mockChat, getAttribute: () => null,
  };
  translateNode(chatInput);
  assert('聊天容器内 <input> 的 placeholder 被完整跳过', chatInput.placeholder === 'Search customizations...' && chatInput.value === 'Settings');

  // Regression: WeakMap React text-node re-render
  const reactTextNode = { nodeType: 3, nodeValue: 'Settings', parentElement: mockUiButton };
  translateNode(reactTextNode);
  const firstVal = reactTextNode.nodeValue;
  reactTextNode.nodeValue = 'Account';
  translateNode(reactTextNode);
  const secondVal = reactTextNode.nodeValue;
  translateNode(reactTextNode);
  assert('React 复用同一文本节点更新内容时能继续正确汉化 (WeakMap)', firstVal === '设置' && secondVal === '账户' && reactTextNode.nodeValue === '账户');

  // Regression: Quota widget protection & parser
  const mockWidget = {
    nodeType: 1, tagName: 'DIV', className: '', isContentEditable: false,
    closest: (sel) => (sel.includes('data-agy-cn-widget') ? {} : null),
  };
  assert('自身额度进度条组件 [data-agy-cn-widget] 被隔离跳过', shouldSkipElement(mockWidget) === true);

  const mockSlashLabel = {
    nodeType: 1, tagName: 'SPAN', className: '', isContentEditable: false,
    closest: (sel) => (sel.includes('menu-option-label') ? {} : null),
  };
  assert('斜杠指令标识符 [data-testid="menu-option-label"] 被隔离跳过', shouldSkipElement(mockSlashLabel) === true);

  const mockSlashDesc = {
    nodeType: 1, tagName: 'SPAN', className: '', isContentEditable: false,
    closest: () => null,
  };
  assert('斜杠指令说明 [data-testid="menu-option-description"] 允许翻译', shouldSkipElement(mockSlashDesc) === false);

  const futureIso = new Date(Date.now() + 2 * 3600000 + 15 * 60000).toISOString();
  const parsedQuota = parseQuotaData({
    userStatus: {
      cascadeModelConfigData: {
        clientModelConfigs: [
          { label: 'Gemini 4 Neon (High)', quotaInfo: { remainingFraction: 0.646, resetTime: futureIso } },
          { label: 'Claude Opus 5.5 (High)', quotaInfo: { remainingFraction: 1.0, resetTime: futureIso } },
        ],
      },
    },
  });
  assert('双行额度解析器正确提取 Gemini 与 Claude 百分比', parsedQuota?.gemini?.pct === 65 && parsedQuota?.claude?.pct === 100 && parsedQuota?.gemini?.reset?.includes('时'));

  // 4. 单向幂等性测试
  console.log('\n【对抗性审查 4】字典单向幂等性测试 (Idempotence Test)');
  const testKeys = [
    'Copy Project Name', 'Project Settings', 'Show in File Explorer', 'Delete Project',
    'Create Project', 'Command Palette', 'Conversations', 'Turbo Mode', 'MCP Tools',
    'Full machine', 'Autonomous Mode', 'Strict Mode', 'Review Policy',
  ];
  let idempotencePassed = true;
  for (const k of testKeys) {
    const t1 = translateText(k);
    const t2 = translateText(t1);
    if (t1 !== t2) idempotencePassed = false;
  }
  assert('所有核心词条具备 100% 幂等性', idempotencePassed);

  // 5. 全量词条与修复后正则回归测试
  console.log('\n【对抗性审查 5】全量词条与动态正则回归测试');
  const cases = [
    { in: 'Feedback Type', out: '反馈类型' },
    { in: 'Bug Report', out: '缺陷报告 (Bug Report)' },
    { in: 'Send feedback as user@example.com', out: '以此身份发送反馈：user@example.com' },
    { in: 'Describe the bug you encountered...', out: '请描述您遇到的 Bug 缺陷...' },
    { in: 'Describe the crash you encountered...', out: '请描述您遇到的 crash 缺陷...' },
    { in: 'LAYOUT CONTROLS', out: '界面布局与视图' },
    { in: 'CONVERSATION', out: '会话控制' },
    { in: 'Plugin: modern-web-guidance-plugin', out: '插件：modern-web-guidance-plugin' },
    { in: 'Modified in 3 projects', out: '修改于 3 个项目' },
    { in: 'You have used some of your weekly limit, it will fully refresh in 2 days, 4 hours.', out: '您已使用部分本周配额，将在 2 天 4 小时后完全刷新重置。' },
    { in: 'Configure the browser subagent. It requires Google Chrome to be installed. The browser subagent can be invoked by typing /browser in the conversation input box.', out: '配置浏览器子智能体。此功能需要安装谷歌浏览器。可以在对话输入框中输入 /browser 来唤起浏览器子智能体。' },
    { in: 'Configure the browser subagent. It requires Chromium to be installed. The browser subagent can be invoked by typing /browser in the conversation input box.', out: '配置浏览器子智能体。此功能需要安装 Chromium。可以在对话输入框中输入 /browser 来唤起浏览器子智能体。' },
    { in: "Migrates the user's MCP servers, skills, slash commands, subagents, and instruction files from other coding agents.", out: '将用户来自其他编程智能体（Claude Code、Codex、Cursor、Gemini CLI）的 MCP 服务端、技能、斜杠指令、子智能体和指令文件迁移到一个新的 Antigravity 插件中。当用户希望从其他智能体或工具迁移设置或配置时使用。不要用于安装应用市场插件或从头编写新插件（请使用 plugin 技能）。' },
    { in: 'Account', out: '账户' },
    { in: 'Command \n Palette', out: '命令面板' },
    { in: 'Also includes Global Permissions when working in these conversations. Learn more.', out: '在此类独立会话中操作时，基础规则亦包含全局权限。了解更多。' },
    // v2.36.0 全量 7 张截图回归用例
    { in: 'Interface Layout', out: '界面布局模式' },
    { in: 'Knowledge Work', out: '知识办公模式' },
    { in: 'Software Engineering', out: '软件工程模式' },
    { in: 'Configure global allowed and denied resource permissions.', out: '配置全局允许与拒绝的资源权限。' },
    { in: "Default and Auto need the terminal sandbox, which isn't available on this host.", out: 'Default and Auto 需要终端沙箱环境，当前主机暂不支持。' },
    { in: 'Input Box', out: '输入框设置' },
    { in: 'Voice mode', out: '语音模式' },
    { in: 'The voice used in Voice mode. Powered by Gemini Live.', out: '语音模式使用的音色（由 Gemini Live 驱动）。' },
    { in: 'Not set', out: '未设置' },
    { in: 'System default', out: '系统默认' },
    { in: "How loud Antigravity's voice is.", out: '调整 Antigravity 语音播报音量。' },
    { in: 'Device name', out: '设备名称' },
    { in: 'Scan the code to open this device in Remote Control, or', out: '扫描二维码在远程控制中打开此设备，或' },
    { in: 'Conversation steps', out: '对话步骤详情' },
    { in: 'Verbose', out: '详细模式' },
    { in: 'Font size', out: '字号' },
    { in: 'Code Preview', out: '代码预览' },
    { in: 'Chat Layout', out: '对话布局' },
    { in: 'Fill', out: '铺满' },
    { in: 'Accessibility', out: '辅助功能' },
    { in: 'Screen reader mode', out: '屏幕阅读器模式' },
    { in: 'Search shortcuts...', out: '搜索快捷键...' },
    { in: 'Reopen Closed Tab', out: '重新打开关闭的标签页' },
    { in: 'Select Sidebar Item 3', out: '切换到侧边栏第 3 项' },
    { in: 'Manage your notification preferences.', out: '管理您的通知偏好设置。' },
    { in: 'Sound', out: '提示音效' },
    { in: 'Set the volume of agent sounds.', out: '设置智能体提示音效的音量。' },
    { in: 'Orchestrator Settings', out: '编排器模型设置' },
    { in: 'Orchestrator Model', out: '规划编排模型 (Orchestrator)' },
    { in: 'Executor Model', out: '执行模型 (Executor)' },
    { in: 'Built-in Browser', out: '内置浏览器' },
    { in: 'Open links in', out: '链接默认打开方式' },
    { in: 'External Browser', out: '外部浏览器' },
    { in: 'Download location', out: '下载位置' },
    { in: 'Change...', out: '更改...' },
    { in: 'Browsing history', out: '浏览历史记录' },
    { in: 'Clear', out: '清除' },
    { in: 'Browser Subagent', out: '浏览器子智能体' },
    { in: 'Show All', out: '显示全部' },
    { in: 'Show Less', out: '收起' },
    { in: 'Give Feedback', out: '提供反馈' },
    // 插件列表名称与描述回归用例
    { in: 'Search, upload, download, and share files.', out: '搜索、上传、下载与共享云端文件。' },
    { in: 'Build applications and shell workflows with the Gemini Interactions API, Live API, and Gemini API CLI, including text, image, video, and speech generation, managed agents...', out: '使用 Gemini Interactions API、Live API 与 Gemini API CLI 构建应用和命令行工作流，涵盖文本、图像、视频、语音生成、托管智能体与实时多模态流。' },
    { in: 'Using the Google Antigravity Python SDK to build AI agents', out: '使用 Google Antigravity Python SDK 构建 AI 智能体。' },
    { in: 'Keep your coding agent up to date with the latest web best practices.', out: '让您的编程智能体始终紧跟最新的现代 Web 开发最佳实践。' },
    { in: 'Unlock the power of agent swarms.', out: '释放多智能体蜂群（Swarm）协同能力。' },
    // 菜单与自制技能描述回归用例
    { in: 'Maximize', out: '最大化' },
    { in: 'Unmaximize', out: '还原大小' },
    { in: 'Use this skill whenever the user asks to publish, open-source, release, re-release (vNext tag), package, or upload a project...', out: '用于将项目、脚本、CLI 工具或 Antigravity 插件/Skill/MCP 规范化开源并发布到 GitHub（含版本迭代发版）。涵盖发布前隐私与 Git 历史审计、0 Token 环境检测、中英双语 README 生成、SHA256 校验的云端自动 Release 及仓库 About 元数据配置。' },
    { in: 'Use this skill whenever the user says "汉化antigravity", "汉化 antigravity", "更新汉化", or asks to translate/localize...', out: '当用户发送「汉化antigravity」或提出界面汉化、增量翻译需求时自动激活。全自动执行 Antigravity-CN 插件流水线：增量未翻译检测（core/scan.mjs）、词典更新、打包注入（core/inject.mjs）与对抗性审查（core/review.mjs）。' },
    // 侧边栏自定义二级菜单回归用例
    { in: 'Archived Only', out: '仅显示已归档' },
    { in: 'Auto Pin', out: '自动置顶' },
    { in: 'Decorations', out: '状态徽标' },
    { in: 'Filters', out: '筛选条件' },
    { in: 'Subtitle', out: '副标题' },
    { in: 'Last Updated', out: '最近更新' },
    { in: 'Status', out: '状态' },
    { in: 'Advanced', out: '高级选项' },
    { in: 'Locked while grouped by Status', out: '按状态分组时已锁定排序' },
    { in: 'Automatically pin conversations when you send a message. Unpin as needed to keep your Pinned list focused.', out: '发送消息时自动置顶当前对话。可按需取消置顶以保持置顶列表精简。' },
    // v2.38.0 外观新增设置回归用例
    { in: 'Seasonal touches', out: '节日氛围点缀' },
    { in: 'Small holiday details through Jan 1', out: '在 1 月 1 日前展示节日细节装饰' },
    // v2.38.0 Cloud / 动态模板回归用例
    { in: 'Cloud', out: '云端' },
    { in: 'Controls permissions for cloud conversations.', out: '控制云端对话的权限。' },
    { in: 'Controls permissions for enterprise conversations.', out: '控制企业对话的权限。' },
    { in: 'Configure what the agent can do in local and cloud conversations.', out: '配置智能体在本地和云端对话中可执行的操作。' },
    { in: 'Manage workspace folders, agent settings, and permissions.', out: '管理工作区文件夹、智能体设置和权限。' },
    { in: 'Show 3 more subagents', out: '展开其余 3 个子智能体' },
    // 对话框斜杠指令菜单回归用例
    { in: 'Invoke a browser agent for web tasks.', out: '唤起浏览器智能体执行网页交互任务。' },
    { in: 'Plan carefully before executing a task.', out: '在执行任务前先进行审慎的分步规划。' },
    { in: 'Interview me to align on a plan.', out: '通过交互式问答访谈对齐方案细节。' },
    { in: 'Invoke a team of agents to autonomously tackle large projects.', out: '唤起多智能体团队自主协同完成大型项目。' },
    { in: 'Reflect on recent successes or corrections to capture reusable skills or rules.', out: '复盘近期成功经验或纠错记录，沉淀为可复用的技能或规则。' },
    { in: 'Invoke the Boost multi-agent orchestrator for complex tasks.', out: '唤起 Boost 多智能体编排器处理复杂工程与研究任务。' },
    { in: 'Compact the conversation now (summarize history to free up the context window).', out: '立即压缩当前对话（总结历史记录以释放上下文窗口）。' },
    { in: 'Run an instruction on a recurring schedule or as a one-time timer.', out: '按定时周期循环或一次性定时器执行指令。' },
    { in: 'Run until the specified goal is completely finished.', out: '持续自主执行直至指定目标彻底达成。' },
    // 模型选择器 / 用量统计回归用例
    { in: 'View Usage', out: '查看用量' },
    { in: 'Higher limits on AI Ultra', out: 'AI Ultra 享有更高额度上限' },
    { in: 'Resets in 4h 56m', out: '将在 4 小时 56 分钟后重置' },
    { in: 'Resets in 4d', out: '将在 4 天后重置' },
    { in: 'Model', out: '模型' },
    { in: 'Low', out: '低' },
    { in: 'Medium', out: '中' },
    { in: 'High', out: '高' },
    { in: 'For your hardest, long-horizon tasks', out: '适用于最复杂、长周期的深度任务' },
    { in: 'For speed and efficiency in execution tasks', out: '适用于追求速度与效率的执行类任务' },
    { in: 'Offloads routine steps to a faster executor. Same quality, fewer tokens used.', out: '将常规步骤分流给更快的执行模型：同等质量，更省 Token。' },
    { in: 'Controls how much time and quota the model spends reasoning before responding. Higher effort improves accuracy on hard problems, at the cost of slower responses and higher quota use.', out: '控制模型在作答前用于深度推理的时间与配额。提高思考深度可增强复杂问题的准确率，但响应会更慢且消耗更多配额。' },
  ];

  const properNouns = [
    'Gemini 4 Neon',
    'Gemini 4 Hydrogen',
    'Gemini 4 Carbon',
    'Gemini 4 Neon High',
    'Claude Opus 5.5',
    'Claude Sonnet 5.5',
    'Google AI Pro',
    'Google Drive',
    'Orchestrator',
    'Obsidian_Vault',
  ];
  let properNounProtected = true;
  for (const pn of properNouns) {
    const out = translateText(pn);
    if (out !== pn) {
      properNounProtected = false;
      console.error(`  专有名词被误译: "${pn}" -> "${out}"`);
    }
  }
  assert('专有名词与模型名（Gemini/Claude/Google AI Pro 等）受保护不被误译', properNounProtected);

  const menuJsText = asar.extractFile(paths.asarFile, 'dist/menu.js').toString('utf8');
  assert('原生菜单 dist/menu.js 已包含 Maximize 最大化映射', menuJsText.includes("'Maximize': '最大化'"));

  const ipcJsText = asar.extractFile(paths.asarFile, 'dist/ipcHandlers.js').toString('utf8');
  assert(
    '主进程 dist/ipcHandlers.js 已包含沙箱配置与漏词桥接通道，且已移除临时调试通道',
    ipcJsText.includes('agy-cn:record-missed') &&
      ipcJsText.includes('agy-cn:get-config-sync') &&
      !ipcJsText.includes('agy-cn:quota-debug')
  );

  // P0 防误翻堵漏与微任务热切回归测试
  const extraProtectedCases = [
    { name: '[data-markdown-root]', elem: { nodeType: 1, tagName: 'DIV', className: '', isContentEditable: false, closest: (s) => (s.includes('[data-markdown-root]') ? {} : null) } },
    { name: '.monaco-diff-editor', elem: { nodeType: 1, tagName: 'DIV', className: 'monaco-diff-editor', isContentEditable: false, closest: () => null } },
    { name: '.google-symbols', elem: { nodeType: 1, tagName: 'SPAN', className: 'google-symbols', isContentEditable: false, closest: () => null } },
    { name: '[role="treeitem"]', elem: { nodeType: 1, tagName: 'DIV', className: '', isContentEditable: false, closest: (s) => (s.includes('[role="treeitem"]') ? {} : null) } },
    { name: '[data-project-card="true"]', elem: { nodeType: 1, tagName: 'DIV', className: '', isContentEditable: false, closest: (s) => (s.includes('[data-project-card="true"]') ? {} : null) } },
  ];
  assert(
    'P0 防误翻容器 ([data-markdown-root]/Diff/图标字体/文件树/项目卡片) 全量隔离',
    extraProtectedCases.every((c) => shouldSkipElement(c.elem) === true)
  );

  // Regression: Tailwind arbitrary selector classes referencing icon classes must NOT block menu translation
  const menuCls = 'agy-overlay-item group w-full pr-2 pl-2 [&:has(>svg:first-child)]:pl-1.5 [&:has(>[data-icon]:first-child)]:pl-1.5 [&:has(>.material-symbols-outlined:first-child)]:pl-1.5';
  const googleSymArbitraryCls = 'flex items-center [&_.google-symbols]:leading-none';
  const menuItemsCheck = [
    ['File', '文件'],
    ['Zoom', '缩放'],
    ['Check for Updates', '检查更新'],
    ['Zoom In', '放大'],
    ['Zoom Out', '缩小'],
    ['Reset Zoom', '重置缩放'],
  ];
  let menuArbitraryOk = shouldSkipElement({
    nodeType: 1, tagName: 'DIV', className: googleSymArbitraryCls, isContentEditable: false, closest: () => null,
  }) === false;
  for (const [enLabel, zhLabel] of menuItemsCheck) {
    const itemEl = {
      nodeType: 1, tagName: 'DIV', className: menuCls, isContentEditable: false, closest: () => null,
      getAttribute: () => null, childNodes: [],
    };
    const spanEl = {
      nodeType: 1, tagName: 'SPAN', className: '', isContentEditable: false, closest: () => null,
      getAttribute: () => null, childNodes: [],
    };
    const tn = { nodeType: 3, nodeValue: enLabel, isConnected: true, parentElement: spanEl };
    spanEl.childNodes = [tn];
    itemEl.childNodes = [spanEl];
    if (shouldSkipElement(itemEl) !== false) menuArbitraryOk = false;
    translateNode(itemEl);
    if (tn.nodeValue !== zhLabel) menuArbitraryOk = false;
  }
  assert(
    'Tailwind 任意选择器类 ([&:has(>.material-symbols-outlined:first-child)] 等) 不误伤菜单项翻译 (File/Zoom/Check for Updates 等)',
    menuArbitraryOk
  );

  const realIconEls = [
    { nodeType: 1, tagName: 'SPAN', className: 'material-symbols-outlined shrink-0 opacity-50', isContentEditable: false, closest: () => null },
    { nodeType: 1, tagName: 'SPAN', className: 'google-symbols', isContentEditable: false, closest: () => null },
    { nodeType: 1, tagName: 'SPAN', className: 'codicon codicon-error', isContentEditable: false, closest: () => null },
  ];
  assert(
    '真实图标字体元素 (material-symbols-outlined / google-symbols / codicon) 仍保持隔离不被误译',
    realIconEls.every((el) => shouldSkipElement(el) === true)
  );

  // Regression: Quota widget mount climbs out of horizontal flex wrapper into vertical sidebar footer column
  const footerCol = { nodeType: 1, tagName: 'DIV', className: 'flex flex-col gap-px pt-2 px-2', parentElement: { nodeType: 1, tagName: 'DIV', className: 'sidebar' } };
  const settingsRow = { nodeType: 1, tagName: 'DIV', className: 'flex items-center min-w-0', parentElement: footerCol };
  const wrappedSettingsBtn = { nodeType: 1, tagName: 'BUTTON', parentElement: settingsRow };
  const directSettingsBtn = { nodeType: 1, tagName: 'BUTTON', parentElement: footerCol };
  const wrappedMount = resolveQuotaMount(wrappedSettingsBtn);
  const directMount = resolveQuotaMount(directSettingsBtn);
  assert(
    '额度浮窗挂载解析器正确跳过横向 flex 行容器并挂载到纵向侧边栏底栏 (直接子元素保持原位)',
    Boolean(
      wrappedMount && wrappedMount.container === footerCol && wrappedMount.beforeNode === settingsRow &&
      directMount && directMount.container === footerCol && directMount.beforeNode === directSettingsBtn
    )
  );

  assert(
    '已移除高危裸时间正则 ("3D" / "2m" / "5h" 保持原样不被误译)',
    translateText('3D') === '3D' && translateText('2m') === '2m' && translateText('5h') === '5h'
  );

  let cancelAria = 'Cancel';
  let settingsAria = 'Settings';
  const mockCancelBtn = { nodeType: 1, tagName: 'BUTTON', className: '', isContentEditable: false, closest: () => null, getAttribute: (k) => (k === 'aria-label' ? cancelAria : null), setAttribute: (k, v) => { if (k === 'aria-label') cancelAria = v; } };
  const mockSettingsBtn = { nodeType: 1, tagName: 'BUTTON', className: '', isContentEditable: false, closest: () => null, getAttribute: (k) => (k === 'aria-label' ? settingsAria : null), setAttribute: (k, v) => { if (k === 'aria-label') settingsAria = v; } };
  translateNode(mockCancelBtn);
  translateNode(mockSettingsBtn);
  assert(
    'aria-label="Cancel" 受豁免不被误译，常规 aria-label="Settings" 正常翻译',
    cancelAria === 'Cancel' && settingsAria === '设置'
  );

  const mockNoValOption = { nodeType: 1, tagName: 'OPTION', className: '', isContentEditable: false, hasAttribute: () => false, closest: () => null };
  assert('无 value 属性的 <option> 元素被跳过以防受控下拉框失配', shouldSkipElement(mockNoValOption) === true);

  const hotToggleText = { nodeType: 3, nodeValue: 'Settings', isConnected: true, parentElement: { nodeType: 1, tagName: 'SPAN', className: '', isContentEditable: false, closest: () => null } };
  translateNode(hotToggleText);
  const afterTrans = hotToggleText.nodeValue;
  restoreAllTranslations();
  assert(
    '零重启热切 WeakMap 原地还原验证 (Settings -> 设置 -> Settings)',
    afterTrans === '设置' && hotToggleText.nodeValue === 'Settings'
  );

  const backupCheck = canRestoreFromBackup(paths);
  assert(
    '防降级还原校验 (canRestoreFromBackup) 正常工作',
    typeof canRestoreFromBackup === 'function' && Boolean(backupCheck && typeof backupCheck.ok === 'boolean')
  );

  // P1 专项回归测试
  const integrityRes = asar.verifyAsarIntegrity(paths.asarFile, ['package.json', 'dist/preload.js', 'dist/menu.js', 'dist/ipcHandlers.js', 'dist/updater.js']);
  assert('asar-lite 块级 SHA-256 integrity 校验全部通过', integrityRes.ok === true && integrityRes.checkedCount === 5);

  const shardedDict = loadCoreDictionary(paths.coreDir);
  assert(`分片词库规模达标 (>= 4,500 条，当前 ${Object.keys(shardedDict).length} 条)`, Object.keys(shardedDict).length >= 4500);

  assert(
    '类型化模板编译器与首字符 O(1) 路由正确转换动态次数与时长',
    matchTypedTemplates('5 files changed') === '5 个文件已更改' &&
      matchTypedTemplates('Thought for 12s') === '思考用时 12s' &&
      translateText('3 items') === '3 项'
  );

  const splitParent = { nodeType: 1, tagName: 'SPAN', className: '', isContentEditable: false, closest: () => null };
  const sChild1 = { nodeType: 1, tagName: 'SPAN', className: '', isContentEditable: false, closest: () => null, childNodes: [] };
  const sChild2 = { nodeType: 1, tagName: 'SPAN', className: '', isContentEditable: false, closest: () => null, childNodes: [] };
  const sTn1 = { nodeType: 3, nodeValue: '5', isConnected: true, parentElement: sChild1 };
  const sTn2 = { nodeType: 3, nodeValue: ' files changed', isConnected: true, parentElement: sChild2 };
  sChild1.childNodes = [sTn1];
  sChild2.childNodes = [sTn2];
  splitParent.childNodes = [sChild1, sChild2];
  translateNode(splitParent);
  const splitTranslated = sTn1.nodeValue === '5 个文件已更改' && sTn2.nodeValue === '';
  restoreAllTranslations();
  const splitRestored = sTn1.nodeValue === '5' && sTn2.nodeValue === ' files changed';
  assert('React 拆节点整体重组与 WeakMap 逐节点还原', splitTranslated && splitRestored);

  const attachedShadow = new MockElement().attachShadow({ mode: 'open' });
  assert(
    'Shadow DOM attachShadow 穿透钩子生效并自动翻译 open ShadowRoot',
    MockElement.prototype.__agyCnShadowHooked === true && attachedShadow.childNodes[0].nodeValue === '设置'
  );

  assert(
    '主进程 dist/ipcHandlers.js 已注入影子菜单代理 (Menu.prototype.popup) 与 Swarm plugin:// 子框架钩子',
    ipcJsText.includes('Antigravity I18n Host Bridge') &&
      ipcJsText.includes('MenuMod.prototype.popup') &&
      ipcJsText.includes("u.indexOf('plugin://')")
  );

  const updaterJsText = asar.extractFile(paths.asarFile, 'dist/updater.js').toString('utf8');
  assert('主进程 dist/updater.js 已注入一次性更新自愈桥', updaterJsText.includes('Antigravity Updater Bridge'));

  let helperSyntaxOk = true;
  try {
    execFileSync(process.execPath, ['-c', path.join(paths.coreDir, 'macos-dual-track.mjs')], { stdio: 'ignore' });
    execFileSync(process.execPath, ['-c', path.join(paths.pluginRoot, 'hooks', 'post-update-heal.mjs')], { stdio: 'ignore' });
  } catch {
    helperSyntaxOk = false;
  }
  assert('macOS 双轨脚本与更新自愈脚本语法校验 (node -c) 通过', helperSyntaxOk);

  // 输入框内 contenteditable="false" 的命令 chip 保护测试
  const mockChip = {
    nodeType: 1,
    tagName: 'SPAN',
    className: '',
    isContentEditable: false,
    closest: (sel) => (sel.includes('[contenteditable]') ? { nodeType: 1, isContentEditable: true } : null),
  };
  const mockChipText = { nodeType: 3, nodeValue: 'plan', parentElement: mockChip };
  translateNode(mockChipText);
  assert('输入框内 contenteditable=false 的命令 chip 文本 "plan" 不被翻译', mockChipText.nodeValue === 'plan');

  assert(
    '小写命令词 "plan" / "browser" 与 kebab-case / 斜杠命令不被误译',
    translateText('plan') === 'plan' &&
      translateText('browser') === 'browser' &&
      translateText('grill-me') === 'grill-me' &&
      translateText('/plan') === '/plan'
  );

  const summaryParsed = parseQuotaSummary({
    buckets: [
      { bucketId: 'gemini-weekly', displayName: 'Gemini', window: 'weekly', remainingFraction: 0.68 },
      { bucketId: 'gemini-5h', displayName: 'Gemini', window: '5h', remainingFraction: 0.96 },
      { bucketId: 'claude-5h', displayName: 'Claude', window: '5h', remainingFraction: 0.7 },
      { bucketId: 'claude-weekly', displayName: 'Claude', window: 'weekly', remainingFraction: 0.42 },
    ],
  });
  assert(
    'parseQuotaSummary 优先提取 5 小时额度而非周额度 (Claude=70%, Gemini=96%)',
    Boolean(summaryParsed && summaryParsed.claude && summaryParsed.claude.pct === 70 && summaryParsed.gemini && summaryParsed.gemini.pct === 96)
  );

  const wrappedSummaryParsed = parseQuotaSummary({
    response: {
      groups: [
        {
          displayName: 'Gemini Models',
          buckets: [
            { bucketId: 'gemini-weekly', window: 'weekly', remainingFraction: 0.68884 },
            { bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.88 },
            { bucketId: 'gemini-disabled', window: '5h', remainingFraction: 0.1, disabled: true },
          ],
        },
        {
          displayName: 'Claude and GPT models',
          buckets: [
            { bucketId: '3p-weekly', window: 'weekly', remainingFraction: 0.5 },
            { bucketId: '3p-5h', window: '5h', remainingFraction: 1 },
          ],
        },
      ],
    },
  });
  assert(
    'parseQuotaSummary 解包真实分组并跳过 disabled，优先返回 5h 额度与缺失 resetTime (Claude=100%/--, Gemini=88%)',
    Boolean(
      wrappedSummaryParsed &&
        wrappedSummaryParsed.claude &&
        wrappedSummaryParsed.claude.pct === 100 &&
        wrappedSummaryParsed.claude.reset === '--' &&
        wrappedSummaryParsed.gemini &&
        wrappedSummaryParsed.gemini.pct === 88
    )
  );

  const detailParsed = parseQuotaSummary({
    groups: [
      {
        displayName: 'Gemini Models',
        description: 'Models within this group: Gemini 4 Neon, Gemini 4 Carbon',
        buckets: [
          { bucketId: 'gemini-weekly', window: 'weekly', remainingFraction: 0.88, resetTime: '2026-12-13T18:37:13Z' },
          { bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.53, resetTime: '2026-12-06T23:37:13Z' },
        ],
      },
      {
        displayName: 'Claude and GPT models',
        description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5',
        buckets: [
          { bucketId: '3p-weekly', window: 'weekly', remainingFraction: 0.5, resetTime: '2026-12-13T18:42:18Z' },
          {
            bucketId: '3p-5h',
            window: '5h',
            remainingFraction: 0,
            description: 'You have hit your 5-hour limit, it will refresh in 4 hours, 19 minutes. If on a supported paid plan, you can use AI credits in the interim.',
            resetTime: '2026-12-06T23:42:18Z',
          },
        ],
      },
    ],
  });
  const gemGrp = detailParsed && Array.isArray(detailParsed.groups) ? detailParsed.groups[0] : null;
  const claudeGrp = detailParsed && Array.isArray(detailParsed.groups) ? detailParsed.groups[1] : null;
  assert(
    'parseQuotaSummary 详情分组按 5h->weekly 排序、提取模型列表并生成中文触顶提示',
    Boolean(
      detailParsed &&
        detailParsed.gemini &&
        detailParsed.gemini.pct === 53 &&
        detailParsed.claude &&
        detailParsed.claude.pct === 0 &&
        detailParsed.groups.length === 2 &&
        gemGrp &&
        gemGrp.buckets[0].windowKey === '5h' &&
        gemGrp.buckets[0].pct === 53 &&
        gemGrp.buckets[1].windowKey === 'weekly' &&
        gemGrp.buckets[1].pct === 88 &&
        gemGrp.modelsText === 'Gemini 4 Neon, Gemini 4 Carbon' &&
        claudeGrp &&
        claudeGrp.buckets[0].pct === 0 &&
        claudeGrp.buckets[0].hitLimit === true &&
        Boolean(claudeGrp.buckets[0].note) &&
        claudeGrp.buckets[1].pct === 50
    )
  );

  const mockPopoverEl = {
    nodeType: 1,
    tagName: 'DIV',
    id: 'agy-cn-quota-popover',
    className: '',
    isContentEditable: false,
    closest: (sel) => (sel.includes('[data-agy-cn-widget]') ? { nodeType: 1 } : null),
  };
  const mockPopoverText = { nodeType: 3, nodeValue: 'Settings', parentElement: mockPopoverEl };
  translateNode(mockPopoverText);
  assert('悬停详情浮窗 [data-agy-cn-widget] 内部文本不被翻译监听器改写', mockPopoverText.nodeValue === 'Settings');

  let missedNodeSafe = true;
  try {
    translateNode({
      nodeType: 3,
      nodeValue: 'Untranslated Test Label',
      parentElement: {
        nodeType: 1,
        tagName: 'SPAN',
        closest: () => null,
      },
    });
  } catch {
    missedNodeSafe = false;
  }
  assert('运行期漏词捕获逻辑在沙箱中安全无异常', missedNodeSafe);

  let casesPassed = true;
  for (const tc of cases) {
    const actual = translateText(tc.in);
    if (actual !== tc.out) {
      casesPassed = false;
      console.error(`  翻译不匹配: "${tc.in}" -> 期望 "${tc.out}"，实际 "${actual}"`);
    }
  }
  assert('全量核心词条与修复后正则 100% 匹配', casesPassed);

  assert(
    'formatTokenCount 正确格式化 0 / K / M 级 Token 数值',
    formatTokenCount(0) === '0' &&
      formatTokenCount(856) === '856' &&
      formatTokenCount(12500) === '12.5K' &&
      formatTokenCount(252700000) === '252.7M'
  );

  const tokBatch1 = aggregateGeneratorMetadata(null, [
    { chatModel: { usage: { inputTokens: '1000', cacheReadTokens: '4000', outputTokens: '300', thinkingOutputTokens: '100', responseOutputTokens: '200' } } },
    { chatModel: { usage: { inputTokens: '500', cacheReadTokens: '4500', outputTokens: '200', thinkingOutputTokens: '50', responseOutputTokens: '150' } } },
  ]);
  const tokBatch2 = aggregateGeneratorMetadata(tokBatch1, [
    { chatModel: { usage: { inputTokens: '200', cacheReadTokens: '5000', outputTokens: '400', thinkingOutputTokens: '120', responseOutputTokens: '280' } } },
  ]);
  assert(
    'aggregateGeneratorMetadata 支持增量 offset 累加并准确计算输入/缓存/输出/上下文',
    tokBatch2.offset === 3 &&
      tokBatch2.calls === 3 &&
      tokBatch2.inputTokens === 1700 &&
      tokBatch2.cacheReadTokens === 13500 &&
      tokBatch2.outputTokens === 900 &&
      tokBatch2.thinkingTokens === 270 &&
      tokBatch2.responseTokens === 630 &&
      tokBatch2.totalTokens === 16100 &&
      tokBatch2.lastContextTokens === 5200
  );

  assert(
    '主进程 dist/ipcHandlers.js 已注入原生 app.quit() 冷重启信号桥且无 relaunch 锁竞争',
    ipcJsText.includes('restart-request.json') &&
      ipcJsText.includes('appMod.quit()') &&
      !ipcJsText.includes('appMod.relaunch()')
  );

  const i18nCoreSrc = fs.readFileSync(path.join(paths.pluginRoot, 'server', 'i18n-core.mjs'), 'utf8');
  assert(
    'scheduleRestart 使用 WMI node.exe 守护重启、含就绪握手与 explorer 兜底且无 /T 自杀参数',
    i18nCoreSrc.includes('Win32_Process') &&
      (i18nCoreSrc.includes('restart-helper.cjs') || i18nCoreSrc.includes('restart-helper-${nonce}.cjs')) &&
      i18nCoreSrc.includes('NONCE=') &&
      i18nCoreSrc.includes('explorer.exe') &&
      i18nCoreSrc.includes('delete cleanEnv.ELECTRON_RUN_AS_NODE') &&
      !i18nCoreSrc.includes('taskkill /F /T /IM Antigravity.exe')
  );

  let restartHelperSyntaxOk = true;
  try {
    const sampleHelper = buildWindowsRestartHelperCjs({
      reqPath: 'C:\\Program Files\\My "App"\\restart-request.json',
      exePath: 'C:\\Program Files\\My "App"\\Antigravity.exe',
      appDir: 'C:\\Program Files\\My "App"',
      logPath: 'C:\\Program Files\\My "App"\\restart.log',
      selfPath: 'C:\\Program Files\\My "App"\\restart-helper.cjs',
      nonce: '12345-abc',
    });
    new vm.Script(sampleHelper, { filename: 'restart-helper.cjs' });
  } catch {
    restartHelperSyntaxOk = false;
  }
  assert('buildWindowsRestartHelperCjs 生成的重启脚本语法有效', restartHelperSyntaxOk);

  // 6. 往返无损测试（与当前官方备份 app.asar.bak 校验 SHA256）
  console.log('\n【对抗性审查 6】一键还原与重编译往返无损测试 (Round-trip Test)');
  const origLog = console.log;
  const runRoundTrip = async () => {
    const rtDataDir = sandboxHandle ? sandboxHandle.dataDir : dataDirArg;
    console.log = () => {};
    try {
      await restoreEnglish(rtDataDir);
    } finally {
      console.log = origLog;
    }

    const restoredHash = computeFileSha256(paths.asarFile);
    const officialHash = computeFileSha256(paths.backupFile);
    assert('restore.mjs 还原后与当前官方原版备份 SHA256 100% 一致', restoredHash === officialHash);

    console.log = () => {};
    try {
      await injectTranslation(rtDataDir);
    } finally {
      console.log = origLog;
    }
  };

  if (sandboxHandle) {
    await withEnv({ ANTIGRAVITY_APP_DIR: sandboxHandle.appDir, ANTIGRAVITY_I18N_DATA_DIR: sandboxHandle.dataDir }, runRoundTrip);
  } else {
    await runRoundTrip();
  }

  const repackedPreload = asar.extractFile(paths.asarFile, 'dist/preload.js').toString('utf8');
  assert('重新注入后汉化引擎正常加载且完整存在', repackedPreload.includes(INJECTION_START));

  // 7. MCP Server stdio 启动与 hooks.json 结构烟雾测试
  console.log('\n【对抗性审查 7】MCP Server Stdio 协议与 hooks.json 结构烟雾测试');
  const hooksJsonPath = path.join(paths.pluginRoot, 'hooks.json');
  const hooksObj = JSON.parse(fs.readFileSync(hooksJsonPath, 'utf8'));
  let hooksSchemaValid = true;
  for (const [, hookCfg] of Object.entries(hooksObj)) {
    const arr = hookCfg && hookCfg.SessionStart;
    if (!Array.isArray(arr) || arr.length === 0) {
      hooksSchemaValid = false;
      break;
    }
    for (const h of arr) {
      if (!h || h.type !== 'command' || typeof h.command !== 'string' || !h.command.trim() || Array.isArray(h.hooks)) {
        hooksSchemaValid = false;
        break;
      }
    }
  }
  assert('hooks.json 符合 Antigravity 扁平 SessionStart 命令钩子格式', hooksSchemaValid);

  const serverDistPath = path.join(paths.pluginRoot, 'server', 'dist', 'server.mjs');
  const serverDistExists = fs.existsSync(serverDistPath);
  assert('server/dist/server.mjs 单文件包已构建', serverDistExists);
  if (serverDistExists) {
    const serverCode = fs.readFileSync(serverDistPath, 'utf8');
    assert('server/dist/server.mjs 未错误打包 core/inject.mjs', !serverCode.includes('async function injectTranslation'));

    const pluginPkg = JSON.parse(fs.readFileSync(path.join(paths.pluginRoot, 'plugin.json'), 'utf8'));
    const mcpSmoke = await new Promise((resolve) => {
      const child = spawn(process.execPath, [serverDistPath], {
        cwd: paths.pluginRoot,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stdoutBuf = '';
      let stderrBuf = '';
      let initRes = null;
      let statusRes = null;
      let nonJsonLine = false;
      const timer = setTimeout(() => {
        try { child.kill(); } catch {}
        resolve({ ok: false, reason: 'timeout', stdoutBuf, stderrBuf, nonJsonLine });
      }, 10000);

      child.stdout.on('data', (chunk) => {
        stdoutBuf += chunk.toString('utf8');
        const lines = stdoutBuf.split(/\r?\n/);
        stdoutBuf = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const msg = JSON.parse(trimmed);
            if (msg.id === 1 && !initRes) {
              initRes = msg;
              child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
              child.stdin.write(JSON.stringify({
                jsonrpc: '2.0',
                id: 2,
                method: 'tools/call',
                params: { name: 'get_status', arguments: {} },
              }) + '\n');
            } else if (msg.id === 2 && !statusRes) {
              statusRes = msg;
              clearTimeout(timer);
              try { child.kill(); } catch {}
              resolve({ ok: true, initRes, statusRes, stderrBuf, nonJsonLine });
            }
          } catch {
            nonJsonLine = true;
          }
        }
      });
      child.stderr.on('data', (chunk) => { stderrBuf += chunk.toString('utf8'); });
      child.on('error', (err) => {
        clearTimeout(timer);
        resolve({ ok: false, reason: err.message, stderrBuf, nonJsonLine });
      });
      child.on('exit', (code) => {
        if (!statusRes) {
          clearTimeout(timer);
          resolve({ ok: false, reason: `exited_${code}`, stdoutBuf, stderrBuf, nonJsonLine });
        }
      });

      child.stdin.write(JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'review-smoke', version: '1.0.0' },
        },
      }) + '\n');
    });

    assert('MCP Server Stdio initialize 返回纯净 JSON-RPC 握手', Boolean(mcpSmoke.ok && !mcpSmoke.nonJsonLine && mcpSmoke.initRes?.result?.serverInfo?.name === 'Antigravity-CN'));
    let parsedStatus = null;
    try {
      const txt = mcpSmoke.statusRes?.result?.content?.find((c) => c.type === 'text')?.text;
      if (txt) parsedStatus = JSON.parse(txt);
    } catch {}
    assert(
      'MCP Server tools/call get_status 状态准确 (isInjected/coreDictCount>=5000/pluginVersion)',
      Boolean(
        parsedStatus &&
        parsedStatus.isInjected === true &&
        Number(parsedStatus.envHealth?.coreDictCount) >= 5000 &&
        parsedStatus.scriptsExist === true &&
        parsedStatus.pluginVersion === pluginPkg.version
      )
    );
  }

  // 15. 拼接句防吞并与内置技能正文只读显示层映射测试
  console.log('\n【对抗性审查 15】拼接句防吞并与内置技能只读显示层映射');
  {
    const combinedAuto = translateText("Controls the actions the agent can take. Auto needs the terminal sandbox, which isn't available on this host.");
    assert(
      '权限预设拼接句（Auto）完整翻译且不残留英文前缀',
      combinedAuto.includes('控制智能体可以执行的操作') && combinedAuto.includes('终端沙箱') && !combinedAuto.includes('Controls the actions')
    );
    const combinedDefault = translateText("Controls the actions the agent can take. Default needs the terminal sandbox, which isn't available on this host.");
    assert(
      '权限预设拼接句（Default）完整翻译且不残留英文前缀',
      combinedDefault.includes('控制智能体可以执行的操作') && combinedDefault.includes('终端沙箱') && !combinedDefault.includes('Controls the actions')
    );
    const unknownPrefix = translateText("Unknown prefix sentence. Auto needs the terminal sandbox, which isn't available on this host.");
    assert(
      '收紧后的 terminal sandbox 正则不会吞并未知前缀句造出半中半英',
      !unknownPrefix.includes('Unknown prefix sentence. Auto 需要终端沙箱')
    );
    const runtimeEnvDesc = translateText('Configure remote control, network secrets, environment variables, and runtime settings for your local and remote environments.');
    assert(
      '运行环境设置描述句（local and remote environments）完整翻译',
      runtimeEnvDesc.includes('远程控制') && runtimeEnvDesc.includes('环境变量') && !runtimeEnvDesc.includes('Configure remote control')
    );

    const docKeys = Object.keys(builtinSkillDocs || {});
    assert(`内置技能只读映射表已注入且覆盖完整（实际: ${docKeys.length} 项）`, docKeys.length >= 20);
    assert(
      'Windows 内置技能路径精确命中 migrate-agent-settings',
      extractBuiltinSkillIdFromText('C:\\Users\\demo\\.gemini\\antigravity\\builtin\\skills\\migrate-agent-settings\\SKILL.md') === 'migrate-agent-settings'
    );
    assert(
      'macOS/Linux 内置技能路径精确命中 plugin',
      extractBuiltinSkillIdFromText('/Users/demo/.gemini/antigravity/builtin/skills/plugin/SKILL.md') === 'plugin'
    );
    assert(
      '用户自定义技能路径绝不误触发内置技能显示层',
      extractBuiltinSkillIdFromText('C:\\Users\\demo\\.gemini\\config\\skills\\my-skill\\SKILL.md') === null &&
      extractBuiltinSkillIdFromText('/Users/demo/.gemini/config/plugins/Antigravity-CN/skills/antigravity-cn/SKILL.md') === null
    );
    const mdRendererSrc = injectionCode.slice(
      injectionCode.indexOf('function renderReadonlyMarkdown('),
      injectionCode.indexOf('function findSkillDialogRoot(')
    );
    assert(
      '内置技能只读 Markdown 渲染器零 innerHTML/outerHTML/insertAdjacentHTML（防 XSS）',
      mdRendererSrc.length > 100 && !/(?:innerHTML|outerHTML|insertAdjacentHTML)/i.test(mdRendererSrc)
    );
  }

  await runFaultAndContractTests({ assert, paths });
  if (sandboxHandle) {
    sandboxHandle.cleanup();
  }

  console.log('\n========================================================');
  console.log(`✨ 对抗性审查全部完成：通过 ${passedTests}/${totalTests} 项测试！`);
  console.log('========================================================\n');

  if (passedTests !== totalTests) {
    process.exit(1);
  }
  return { totalTests, passedTests };
}

if (process.argv[1] && path.basename(process.argv[1]) === 'review.mjs' && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runReview().catch((err) => {
    console.error('❌ 对抗性审查异常:', err);
    process.exit(1);
  });
}
