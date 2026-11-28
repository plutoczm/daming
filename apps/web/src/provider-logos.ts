// 真实原厂品牌图标（simple-icons / lobehub 与 damingd GUI 的 icons 资源，本地托管于 public/logos）。
// 只做「provider id → logo 资源」的归一映射；找不到时由调用方回退到彩色字母徽标。
// 厂商级图标（AWS / 腾讯 / 智谱）已删除：它们会被误当成 Kiro / WorkBuddy / ZCode 的标，宁可回退字母徽标。
const LOGOS: Record<string, string> = {
  kiro: '/logos/kiro.svg',
  qoder: '/logos/qoder.svg',
  workbuddy: '/logos/workbuddy.svg',
  zcode: '/logos/zcode.png',
  deepseek: '/logos/deepseek.svg',
  anthropic: '/logos/anthropic.svg',
  claude: '/logos/anthropic.svg',
  openai: '/logos/openai.svg',
  gemini: '/logos/gemini.svg',
  ollama: '/logos/ollama.svg',
  mistral: '/logos/mistral.svg',
  groq: '/logos/groq.svg',
  xai: '/logos/xai.svg',
  baidu: '/logos/baidu.svg',
  qwen: '/logos/qwen.svg',
  alibaba: '/logos/alibaba.svg',
  meta: '/logos/meta.svg',
  huggingface: '/logos/huggingface.svg',
  microsoft: '/logos/microsoft.svg',
  nvidia: '/logos/nvidia.svg',
  cohere: '/logos/cohere.svg',
  perplexity: '/logos/perplexity.svg',
  bytedance: '/logos/bytedance.svg',
  kimi: '/logos/kimi.svg',
  minimax: '/logos/minimax.svg',
  stepfun: '/logos/stepfun.svg'
};

const RULES: ReadonlyArray<readonly [RegExp, string]> = [
  // 具体产品排在所属厂商前面：否则 kiro 会落到 AWS、workbuddy 落到腾讯混元、zcode 落到智谱
  [/kiro/, 'kiro'],
  [/qoder/, 'qoder'],
  [/workbuddy|codebuddy/, 'workbuddy'],
  [/zcode/, 'zcode'],
  [/deepseek/, 'deepseek'],
  [/anthropic|claude/, 'anthropic'],
  [/openai|codex|chatgpt|\bgpt/, 'openai'],
  [/gemini|google/, 'gemini'],
  [/ollama/, 'ollama'],
  [/mistral/, 'mistral'],
  [/groq/, 'groq'],
  [/xai|grok|^x$/, 'xai'],
  [/baidu|qianfan|ernie/, 'baidu'],
  [/qwen|bailian|dashscope|tongyi/, 'qwen'],
  [/alibaba|aliyun/, 'alibaba'],
  [/meta|llama/, 'meta'],
  [/huggingface|hugging_face|\bhf\b/, 'huggingface'],
  [/microsoft|azure/, 'microsoft'],
  [/nvidia/, 'nvidia'],
  [/cohere/, 'cohere'],
  [/perplexity/, 'perplexity'],
  [/bytedance|doubao|volcengine|volc|\bark\b/, 'bytedance'],
  [/kimi|moonshot/, 'kimi'],
  [/minimax/, 'minimax'],
  [/stepfun|step-?fun/, 'stepfun']
];

/** provider / 模型 / 账号名 → 原厂 logo 资源路径（找不到返回 undefined）。 */
export function providerLogo(...candidates: (string | undefined)[]): string | undefined {
  const text = candidates.filter(Boolean).join(' ').toLowerCase();
  if (!text.trim()) return undefined;
  for (const [pattern, key] of RULES) if (pattern.test(text)) return LOGOS[key];
  return undefined;
}

/** Agent runtime/agentId → 该 Harness 背后厂商的 logo（DSH=DeepSeek、Codex=OpenAI、Claude=Anthropic）。 */
export function agentLogo(runtime?: string, agentId?: string): string | undefined {
  const text = ((runtime || '') + ' ' + (agentId || '')).toLowerCase();
  if (text.includes('kiro')) return LOGOS.kiro;
  if (text.includes('qoder')) return LOGOS.qoder;
  if (text.includes('workbuddy') || text.includes('codebuddy')) return LOGOS.workbuddy;
  if (text.includes('zcode')) return LOGOS.zcode;
  if (text.includes('dsh') || text.includes('deepseek')) return LOGOS.deepseek;
  if (text.includes('codex') || text.includes('openai')) return LOGOS.openai;
  if (text.includes('claude') || text.includes('anthropic')) return LOGOS.anthropic;
  if (text.includes('gemini')) return LOGOS.gemini;
  if (text.includes('qwen')) return LOGOS.qwen;
  return undefined;
}
