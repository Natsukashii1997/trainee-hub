// 批量上传（issue #176）：把一段带序号的文本拆成多条 Prompt。只按序号切，不改正文里的字。
// 难点是一条 Prompt 自己也常带「1. 2. 3.」的步骤：先认出最外层的序号，里面重新从 1 数的算这一条自己的。
// 有歧义时把别的拆法一起给出来，由人选。

export interface PromptPart {
  /** 正文前面去掉的序号和标题行；把一条并回上一条时原样接上 */
  lead: string;
  /** 原文里明确写成标题的：加粗或【】后面跟着冒号、或独占一行，井号标题；没有就空着 */
  title: string;
  content: string;
}
export interface SplitWay { label: string; /** 第一个序号之前的文字，没有录进任何一条 */ before: string; parts: PromptPart[] }

/** 一次最多几条，和 server/src/v4/ai.ts 的一样 */
export const MAX_BATCH = 30;
/** 整批给 AI 看多少字，每条平分，和 server/src/v4/ai.ts 的一样；整篇发过去会超过接口的 256 KB */
export const BATCH_READS = 60000;
const TITLE_MAX = 40;

interface Mark { line: number; n: number; key: string; indent: number; /** 序号本身，连同前面的井号、加粗 */ mark: string; /** 加粗从序号前面就开始了：开头的那对符号 */ bold: string; heading: boolean; shown: string; blank: boolean }

const CN = '零一二三四五六七八九';
const CN_NO = '[一二三四五六七八九十]{1,3}';
function numberOf(raw: string): number {
  const s = raw.replace(/[０-９]/g, c => String(c.charCodeAt(0) - 0xff10));
  if (/^\d+$/.test(s)) return Number(s);
  if (/^[①-⑳]$/.test(s)) return s.charCodeAt(0) - 0x245f;
  const [tens, ones] = s.includes('十') ? s.split('十') : ['', s];
  return (s.includes('十') ? (tens ? CN.indexOf(tens) : 1) * 10 : 0) + (ones ? CN.indexOf(ones) : 0);
}

const NO = '[0-9０-９]{1,3}';
/** 序号的写法；名字相同、标点相同的才算同一串 */
const KINDS: [string, RegExp][] = [
  ['named', new RegExp(`^(?:第\\s*(${NO}|${CN_NO})\\s*[条个则]|(?:prompts?|提示词|指令|模板)\\s*[#＃]?\\s*(${NO}|${CN_NO})(?![0-9年月日个条]))\\s*[：:、.．)）\\-—]?\\s*`, 'i')],
  ['paren', new RegExp(`^[（(【\\[]\\s*(${NO}|${CN_NO})\\s*[)）】\\]]\\s*[、.．：:]?\\s*`)],
  ['circled', /^([①-⑳])\s*[、.．]?\s*/],
  ['keycap', /^([0-9])\ufe0f?\u20e3\s*[、.．]?\s*/],
  ['cn', new RegExp(`^(${CN_NO})\\s*[、.．]\\s*`)],
  ['no', new RegExp(`^(${NO})\\s*([.．、)）:：])(?![0-9])\\s*`)],
  ['tab', new RegExp(`^(${NO})(?:\\t\\s*|$)`)],
];
const HALF: Record<string, string> = { '．': '.', '）': ')', '：': ':' };

function markOf(text: string, line: number, blank: boolean): Mark | null {
  const [front, spaces, hashes, , stars] = text.match(/^(\s*)(#{1,6}\s+)?(>\s*)?(\*\*|__)?\s*/)!;
  const rest = text.slice(front.length);
  for (const [kind, re] of KINDS) {
    const hit = rest.match(re);
    if (!hit) continue;
    const raw = hit[1] ?? hit[2];
    const n = numberOf(raw);
    if (n < 1) return null;
    const point = kind === 'no' ? HALF[hit[2]] ?? hit[2] : '';
    return {
      line, n, blank, indent: spaces.replace(/\t/g, '    ').length, mark: front + hit[0], bold: stars ?? '', heading: Boolean(hashes),
      key: [kind, point, hashes ? '#' : '', stars ? '*' : ''].join(''), shown: hit[0].trim(),
    };
  }
  return null;
}

/** 代码块里的编号属于正文；围栏没成对时不管它 */
function marksOf(lines: string[]): Mark[] {
  const fences = lines.filter(l => /^\s*```/.test(l)).length;
  let inside = false;
  return lines.flatMap((l, i) => {
    if (fences % 2 === 0 && /^\s*```/.test(l)) { inside = !inside; return []; }
    const m = inside ? null : markOf(l, i, i === 0 || !lines[i - 1].trim());
    return m ? [m] : [];
  });
}

/** 一种读法：哪几个是最外层；odd：对不上号的地方有几处，越少越可信；steps：各条里自己带几步，越整齐越可信 */
interface Reading { outer: Mark[]; inner: Mark | null; restarts: number; odd: number; steps: number[] }
const doubt = (r: Reading) => r.odd + new Set(r.inner ? [...r.steps, r.inner.n] : r.steps).size / 1000;
const KEEP = 24;

/** 逐个序号往下读：又像里面那串的下一个、又像外层下一个的，两种都留着，最后看哪种最顺。最可信的排第一，一样可信的才留着给人选 */
function readings(marks: Mark[]): Mark[][] {
  // 有人每条都写「1.」
  if (marks.every(m => m.n === marks[0].n)) return [marks];
  let all: Reading[] = [{ outer: [marks[0]], inner: null, restarts: 0, odd: 0, steps: [] }];
  for (const m of marks.slice(1)) {
    all = all.flatMap(r => {
      const steps = r.inner ? [...r.steps, r.inner.n] : r.steps;
      if (m.n === 1) return [{ ...r, inner: m, steps, restarts: r.restarts + 1, odd: r.odd + (r.restarts ? 1 : 0) }];
      const last = r.outer[r.outer.length - 1].n;
      const next: Reading[] = [];
      // 前面几条都用空行隔开，这一个没有，多半是里面的
      const crowded = r.inner !== null && !m.blank && r.outer.slice(1).some(o => o.blank);
      if (m.n > last && m.n <= last + 3) next.push({ outer: [...r.outer, m], inner: null, restarts: 0, steps, odd: r.odd + (m.n === last + 1 ? 0 : 1) + (crowded ? 0.1 : 0) });
      // 空行隔开了、里面那串原来没隔开，多半是外层的
      if (r.inner && m.n === r.inner.n + 1) next.push({ ...r, inner: m, odd: r.odd + (m.blank && !r.inner.blank ? 0.1 : 0) });
      return next.length ? next : [{ ...r, odd: r.odd + 1 }];
    }).sort((x, y) => doubt(x) - doubt(y)).slice(0, KEEP);
  }
  return all.filter(r => doubt(r) < doubt(all[0]) + 0.05).map(r => r.outer);
}

/** 去掉首尾空行、条目之间的分隔线、整段包着的代码围栏，和跟着序号一起缩进的空格 */
function tidy(text: string): string {
  let lines = text.split('\n');
  const edge = (l: string) => !l.trim() || /^\s*([-*_=—])\1{2,}\s*$/.test(l);
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && edge(lines[lines.length - 1])) lines.pop();
  if (lines.length > 2 && /^\s*```/.test(lines[0]) && /^\s*```\s*$/.test(lines[lines.length - 1]) && !lines.slice(1, -1).some(l => /^\s*```/.test(l))) lines = lines.slice(1, -1);
  const indent = Math.min(...lines.slice(1).filter(l => l.trim()).map(l => l.match(/^\s*/)![0].length), 99);
  return lines.map((l, i) => (i ? l.slice(indent) : l)).join('\n').trim();
}

/** 标题后面必须是冒号或行尾：「**只用中文**回答」「【{{产品}}】的卖点」是正文，切走就缺字 */
const TITLED = [/^\*\*([^*]+?)(?:[：:]\*\*|\*\*\s*(?:[：:]|$))\s*/, /^【([^】]+)】\s*(?:[：:]|$)\s*/];
function titleOf(first: string, heading: boolean): { cut: string; title: string } | null {
  const hit = TITLED.map(re => first.match(re)).find(Boolean) ?? (heading ? first.match(/^(.+)$/) : null);
  const title = hit?.[1].replace(/\*\*/g, '').replace(/[：:]\s*$/, '').trim() ?? '';
  return hit && title && title.length <= TITLE_MAX && !title.includes('{{') ? { cut: hit[0], title } : null;
}

function partOf(m: Mark, lines: string[], titled = true): PromptPart {
  let lead = m.mark;
  let first = lines[0].slice(m.mark.length);
  const body = lines.slice(1).join('\n');
  if (m.bold) {
    const closed = first.startsWith(m.bold);
    if (closed) {
      // 「**1.** 你是……」只有序号加粗
      const end = first.match(/^(?:\*\*|__)\s*[：:]?\s*/)![0];
      lead += end;
      first = first.slice(end.length);
    } else {
      // 「**1. 周报助手**：你是……」把加粗的开头还给后面的字，成对了再看
      lead = lead.replace(m.bold, '');
      first = m.bold + first;
      const whole = first.match(/^(\*\*|__)(.+)\1\s*$/);
      if (whole && !whole[2].includes(m.bold) && !body.trim()) first = whole[2];
    }
  }
  const named = titled ? titleOf(first, m.heading) : null;
  if (named) {
    const same = first.slice(named.cut.length);
    const content = tidy(`${same}\n${body}`);
    if (content) return { lead: lead + named.cut.trimEnd() + (same.trim() ? '' : '\n'), title: named.title, content };
  }
  return { lead, title: '', content: tidy(`${first}\n${body}`) };
}

function wayOf(lines: string[], at: Mark[]): SplitWay {
  const cut = (titled: (p: PromptPart) => boolean) => at.map((m, i) => {
    const own = lines.slice(m.line, at[i + 1]?.line);
    const part = partOf(m, own);
    return titled(part) ? part : partOf(m, own, false);
  });
  const all = cut(() => true);
  // 每条都是「【角色】：……」，那是正文的格式，不是名字
  const parts = cut(p => all.filter(x => x.title === p.title).length === 1).filter(p => p.content);
  return { label: `按「${at[0].shown}」拆成 ${parts.length} 条`, before: tidy(lines.slice(0, at[0].line).join('\n')), parts };
}

/** 能怎么拆，最像的排第一；认不出两条以上就是空的 */
export function splitWays(text: string): SplitWay[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const marks = marksOf(lines);
  const ways: SplitWay[] = [];
  const seen = new Set<string>();
  const add = (at: Mark[]) => {
    const id = at.map(m => m.line).join();
    if (at.length < 2 || seen.has(id)) return;
    seen.add(id);
    const way = wayOf(lines, at);
    if (way.parts.length < 2) return;
    // 条数一样、切的地方不一样
    if (ways.some(w => w.label === way.label)) way.label += '（另一种）';
    ways.push(way);
  };
  const keys = [...new Set(marks.map(m => m.key))].map(key => {
    const all = marks.filter(m => m.key === key);
    // 比第一个缩进得更多的，是某一条里面的
    return all.filter(m => m.indent <= all[0].indent);
  });
  const read = keys.map(readings);
  for (const [best] of read) add(best);
  for (const own of keys) add(own);
  for (const [, ...rest] of read) rest.forEach(add);
  return ways.slice(0, 4);
}

/** 没贴引言、开头就是序号，才主动提示像是好几条：一条 Prompt 里列几步很常见，提示错了烦人 */
export const looksLikeBatch = (text: string): number => {
  const way = splitWays(text)[0];
  return way && !way.before ? way.parts.length : 0;
};

/** AI 起名之前先用第一行顶着，免得标题空着 */
export function roughTitle(content: string): string {
  const line = content.split('\n').find(l => l.trim()) ?? '';
  return line.replace(/^[#>*\-\s]+|\*\*|`/g, '').split(/[，。！？；,!?;：:]/)[0].trim().slice(0, 30) || line.trim().slice(0, 30);
}
