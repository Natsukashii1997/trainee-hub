// 分享详情「使用示范」预置组件库契约与服务端校验（issue #202）。
// AI 只填 4 个闭环字段（kind / input / items / result），绝不产出 HTML/CSS/SVG；
// 服务端按 kind 做严格条数、字数、必填/必空与敏感信息过滤，不合格直接拒收而非机械截断。
import { closed, data, DATA_ONLY, obj, type Spec, str } from './aiSpec.ts';
import type { Body } from './input.ts';

export const DEMO_KINDS = ['compare', 'before_after', 'steps', 'clarify', 'insights', 'dialogue'] as const;
export type DemoKind = (typeof DEMO_KINDS)[number];
export const ALL_DEMO_KINDS = [...DEMO_KINDS, 'skip'] as const;

export interface DemoItem {
  label: string;
  text: string;
}

export interface DemoSpec {
  schemaVersion: 1;
  kind: DemoKind;
  input: string;
  items: DemoItem[];
  result: string;
}

const STRING_FIELD = { type: 'string' };

export const DEMO_SCHEMA = closed({
  kind: { type: 'string', enum: [...ALL_DEMO_KINDS] },
  input: STRING_FIELD,
  items: {
    type: 'array',
    items: closed({ label: STRING_FIELD, text: STRING_FIELD }),
  },
  result: STRING_FIELD,
});

const MAX_CONTEXT = 3000;
const MAX_SOURCE_READ = 6000;

const SECRET_PATTERNS = [
  /-----BEGIN [A-Z0-9 ]+ PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]+ PRIVATE KEY-----/g,
  /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
  /\bBearer\s+[A-Za-z0-9._-]{16,}\b/gi,
  /(?<!\d)1[3-9]\d{9}(?!\d)/g,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
];

/** 浏览器附带的 SKILL.md 短上下文：做基础脱敏与限长，绝不原样带入密钥或个人联系方式 */
export function sanitizeDemoContext(raw: string): string {
  let clean = raw.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  for (const re of SECRET_PATTERNS) clean = clean.replace(re, '[已隐藏]');
  return clean.slice(0, MAX_CONTEXT).trim();
}

/** 生成结果里不应出现明显密钥、邮箱或手机号 */
export function hasSensitiveLeak(text: string): boolean {
  return SECRET_PATTERNS.some(re => {
    re.lastIndex = 0;
    return re.test(text);
  });
}

const normLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const normText = (s: string) => s.replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
const inRange = (s: string, min: number, max: number) => s.length >= min && s.length <= max;

type CheckResult = { skip: true } | { spec: DemoSpec } | null;

/** 严格按版式验语义：越界、缺必填项、多余字段或敏感泄露一律拒收 */
export function checkDemoOutput(raw: Body): CheckResult {
  const kind = str(raw.kind);
  if (!ALL_DEMO_KINDS.includes(kind as (typeof ALL_DEMO_KINDS)[number])) return null;
  if (!Array.isArray(raw.items)) return null;

  const input = typeof raw.input === 'string' ? normLine(raw.input) : null;
  const result = typeof raw.result === 'string' ? normLine(raw.result) : null;
  if (input === null || result === null) return null;

  if (kind === 'skip') {
    if (input === '' && raw.items.length === 0 && result === '') return { skip: true };
    return null;
  }

  if (!inRange(input, 2, 42)) return null;
  const items: DemoItem[] = [];
  for (const entry of raw.items) {
    const o = obj(entry);
    if (typeof o.label !== 'string' || typeof o.text !== 'string') return null;
    items.push({ label: normLine(o.label), text: kind === 'dialogue' ? normText(o.text) : normLine(o.text) });
  }

  const allStrings = [input, result, ...items.flatMap(i => [i.label, i.text])];
  if (allStrings.some(s => hasSensitiveLeak(s))) return null;

  switch (kind as DemoKind) {
    case 'compare':
      if (items.length < 2 || items.length > 3) return null;
      if (items.some(i => !inRange(i.label, 1, 16) || !inRange(i.text, 2, 64))) return null;
      if (!inRange(result, 2, 64)) return null;
      break;
    case 'before_after':
      if (items.length !== 2) return null;
      if (items.some(i => i.label !== '' || !inRange(i.text, 2, 64))) return null;
      if (result !== '' && !inRange(result, 2, 64)) return null;
      break;
    case 'steps':
      if (items.length < 2 || items.length > 3) return null;
      if (items.some(i => !inRange(i.label, 1, 16) || !inRange(i.text, 2, 64))) return null;
      if (!inRange(result, 2, 64)) return null;
      break;
    case 'clarify':
      if (items.length < 1 || items.length > 3) return null;
      if (items.some(i => !inRange(i.label, 0, 16) || !inRange(i.text, 2, 64))) return null;
      // 澄清类必须停在提问这一步，不允许抢跑给出最终方案
      if (result !== '') return null;
      break;
    case 'insights':
      if (items.length < 2 || items.length > 3) return null;
      if (items.some(i => !inRange(i.label, 1, 16) || !inRange(i.text, 2, 64))) return null;
      if (result !== '' && !inRange(result, 2, 64)) return null;
      break;
    case 'dialogue':
      if (items.length !== 1) return null;
      if (items[0].label !== '' || !inRange(items[0].text, 2, 120)) return null;
      if (result !== '' && !inRange(result, 2, 64)) return null;
      break;
  }

  return {
    spec: {
      schemaVersion: 1,
      kind: kind as DemoKind,
      input,
      items,
      result,
    },
  };
}

/** 构造示范生成提示词：只读版本定稿内容，要求演示真实第一轮回复，严禁编造实测数据或抢跑 */
export function demoPrompt(input: Body): string {
  const type = str(input.type) === 'skill' ? 'Skill' : 'Prompt';
  const title = str(input.title);
  const summary = str(input.summary).slice(0, 600);
  const content = str(input.content).slice(0, MAX_SOURCE_READ);
  const context = str(input.demoContext).slice(0, MAX_CONTEXT);
  const files = Array.isArray(input.files) ? input.files.filter((x): x is string => typeof x === 'string').slice(0, 20) : [];

  const blocks = [
    ...(title ? [data('标题', title)] : []),
    ...(summary ? [data('简介', summary)] : []),
    ...(content ? [data(type === 'Skill' ? '使用说明' : 'Prompt 正文', content)] : []),
    ...(context ? [data('SKILL.md 摘录', context)] : []),
    ...(files.length ? [data('包内文件列表', files.join('\n'))] : []),
  ];

  return [
    `你在为一个团队分享平台的 ${type} 编写一段「第一轮模拟使用示范」，帮助读者一眼看懂：给 AI 这样一段虚拟输入后，第一轮真实会回什么。`,
    '只输出 4 个字段的 JSON：{ kind, input, items, result }。全部用简体中文，严禁输出 HTML/Markdown 标记，严禁包含任何真实个人隐私、手机号、邮箱、密钥。',
    [
      '一、版式选择（按第一轮最核心的真实产出挑 1 种）：',
      '- clarify：指令要求先问清问题、对齐偏好、再继续。items 写 1–3 个关键问题（label 可选填 2–8 字维度，text 写具体问题），result 必须留空字符串 ""！绝不能替用户回答或提前给方案。',
      '- before_after：对同一份材料做改写、润色、精简或优化。items 固定 2 项且 label 必须都为 ""：第 1 项写原句/原做法，第 2 项写改后句/新做法；result 可选写 1 句改动要点。严禁凭空捏造提速倍数、耗时毫秒数、销量或成绩。',
      '- compare：围绕同一目标在 2–3 个独立候选间取舍。items 写 2–3 项（label 写候选名，text 写适用理由或取舍点），result 必填 1 句选择建议。不要用红绿灯或虚构客观评分。',
      '- steps：用户需要可执行的先后步骤，或 Skill 依次走 2–3 步再产出结果。items 写 2–3 项（label 写步骤名，text 写具体动作），result 必填一小段交付结果示意。不要展示内部推理，不要声称已经实际改了文件或发了消息。',
      '- insights：给出 2–3 个彼此独立、交换顺序仍成立的视角或判断。items 写 2–3 项（label 写角度名，text 写具体判断），result 可选留空或写 1 句行动建议。不要把同一句话换种说法拆成多条。',
      '- dialogue：直接给出单个答案、成品邮件、短代码或字段填值。items 固定 1 项且 label 为 ""，text 直接写具体可用的内容片段（不要写「会帮你生成一封邮件」这种空话）；result 可选写 1 句提示或留空。',
      '- skip：资料太少、看不出明确用途或无法可靠示意时，填 kind="skip"，input=""，items=[]，result=""。绝不硬猜。',
    ].join('\n'),
    [
      '二、字数上限（严格遵守，超出会被拒收）：',
      '- input：2–42 字，一句贴近真实场景的简短虚拟输入（若有 {{变量}}，直接用合理虚拟值代入）。',
      '- items[].label：1–12 字（steps 允许至 14 字；before_after 和 dialogue 必须为 ""；clarify 允许 "" 或 1–12 字）。',
      '- items[].text：2–46 字（dialogue 单项允许 2–96 字）。',
      '- result：非空时 2–48 字（compare / steps 必填；clarify 必须为 ""）。',
    ].join('\n'),
    DATA_ONLY,
    ...blocks,
  ].join('\n\n');
}

export const DEMO_SPEC: Spec = {
  input: b => b,
  schema: DEMO_SCHEMA,
  prompt: i => demoPrompt(i),
  check(out) {
    const checked = checkDemoOutput(out);
    if (!checked) return null;
    return checked as unknown as Body;
  },
};
