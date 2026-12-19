const AI_MODEL_NAME_RE =
  /^(?:Gemini|Claude|GPT|Llama|Mistral|DeepSeek|Qwen|Grok)(?:[-\s]+(?:\d+(?:\.\d+)*|Pro|Flash|Ultra|Lite|Mini|Nano|Opus|Sonnet|Haiku|Neon|Carbon|Hydrogen|Argon|Helium|Oxygen|Xenon|Krypton|Omni|Live|Thinking|Preview|Exp|Next|High|Medium|Low|Fast|Max|API|CLI|SDK|Web))+$/i;

const BRAND_OR_PRODUCT_RE =
  /^(?:Google\s+AI\s+(?:Pro|Ultra|Plus|Studio)|AI\s+(?:Pro|Ultra)|Google\s+(?:Drive|Docs|Sheets|Slides|Calendar|Chat|Gmail|Chrome|Cloud|Antigravity(?:\s+SDK)?)|Antigravity(?:-CN)?|Orchestrator|Turbo|Mendel|Default\s*\(Mendel\)|MCP\s+App|Nano\s+Banana|Neon\s+Banana|VS\s+Code|Firebase|Figma|Canva|Cloudflare|Netlify|Databricks|Auth0|Looker|ClickUp|Harvey|Bigin|Arize\s+AX|GitHub|Chromium|Electron|Node\.js|Gemini\s+API|Google\s+Antigravity\s+SDK|Gruvbox(?:\s+Material)?|One\s+Dark\s+Pro|Solarized(?:\s+(?:Dark|Light))?|Tokyo\s+Night|Dracula|Nord|Monokai|Catppuccin|Everforest|Vesper|Arlo|Kanagawa|Rose\s+Pine|Ayu)$/i;

const KEYCAP_RE =
  /^(?:Ctrl|Alt|Shift|Cmd|Meta|Enter|Esc|Tab|Space|Backspace|Delete|Up|Down|Left|Right)$/;

const SNAKE_ID_RE = /^[A-Za-z0-9-]+_[A-Za-z0-9_.-]+$/;
const PAREN_ID_RE = /\([A-Za-z0-9_-]+_[A-Za-z0-9_-]+\)$/;
const SLUG_ID_RE = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+){2,}$/;
const SLASH_TOKEN_RE = /^\/[A-Za-z][\w-]*$/;
const KEBAB_ID_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
const LOWERCASE_RESERVED_IDS = new Set([
  'plan',
  'browser',
  'teamwork',
  'learn',
  'boost',
  'compact',
  'schedule',
  'goal',
  'swarm',
  'automation',
  'conversations',
  'plugin',
  'skills',
  'rules',
  'grill-me',
  'agy-customizations',
  'antigravity-cn',
]);

export function isNonTranslatableProperNoun(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return false;
  if (LOWERCASE_RESERVED_IDS.has(trimmed)) return true;
  if (SLASH_TOKEN_RE.test(trimmed)) return true;
  if (KEBAB_ID_RE.test(trimmed)) return true;
  if (AI_MODEL_NAME_RE.test(trimmed)) return true;
  if (BRAND_OR_PRODUCT_RE.test(trimmed)) return true;
  if (KEYCAP_RE.test(trimmed)) return true;
  if (SNAKE_ID_RE.test(trimmed)) return true;
  if (PAREN_ID_RE.test(trimmed)) return true;
  if (SLUG_ID_RE.test(trimmed)) return true;
  if (trimmed.includes('↵')) return true;
  if (
    trimmed.split(/\s+/).length <= 3 &&
    !/[.,!?;:()[\]]/.test(trimmed) &&
    /\b(?:Enter|Ctrl|Alt|Shift|Cmd)$/.test(trimmed)
  ) {
    return true;
  }
  return false;
}
