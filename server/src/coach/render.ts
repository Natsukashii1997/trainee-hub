// 把飞书文档块、表格转成给模型读的 Markdown（issue #160）。
// 纯文本接口（raw_content）会把表格拆成一行一格，价格、规则这类表读不准，所以按块来转。
// 块类型依据飞书开放平台「块的数据结构」：2 文本，3–11 标题，12 无序，13 有序，14 代码，15 引用，17 待办，18 多维表格，19 高亮块，
// 22 分割线，24/25 分栏，27 图片，30 电子表格，31 表格，32 单元格，34 引用容器，43 画板。
import { obj, str } from '../v4/feishuApp.ts';

type Obj = Record<string, unknown>;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function inline(block: Obj): string {
  const holder = Object.values(block).map(obj).find(v => Array.isArray(v.elements));
  return arr(holder?.elements).map(obj).map(e => {
    if (e.text_run) return str(obj(e.text_run).content);
    if (e.mention_doc) return `《${str(obj(e.mention_doc).title)}》`;
    if (e.mention_user) return '@同事';
    if (e.equation) return str(obj(e.equation).content);
    return '';
  }).join('').trim();
}

const PLACEHOLDER: Record<number, string> = { 18: '[内嵌多维表格，内容要打开原文看]', 27: '[图片]', 30: '[内嵌电子表格，内容要打开原文看]', 43: '[画板，内容要打开原文看]' };
const cell = (text: string) => text.replace(/^\s*#{1,6} /gm, '').trim().replace(/\s*\n\s*/g, ' / ').replaceAll('|', '｜');

/** 文档里内嵌的电子表格，写成「表格编号_工作表编号」 */
export const sheetTokens = (items: unknown[]) => items.map(obj).filter(b => b.block_type === 30).map(b => str(obj(b.sheet).token)).filter(Boolean);

/** sheets：内嵌电子表格的内容，按上面的编号取；没给的留占位说明 */
export function renderBlocks(items: unknown[], sheets: ReadonlyMap<string, string> = new Map()): string {
  const blocks = new Map(items.map(obj).map(b => [str(b.block_id), b]));
  const root = [...blocks.values()].find(b => b.block_type === 1);
  const seen = new Set<string>();

  function children(b: Obj, depth: number): string[] {
    return arr(b.children).flatMap(id => walk(str(id), depth));
  }
  function walk(id: string, depth: number): string[] {
    const b = blocks.get(id);
    if (!b || seen.has(id)) return [];
    seen.add(id);
    const type = Number(b.block_type);
    const text = inline(b);
    const pad = '  '.repeat(depth);
    if (type >= 3 && type <= 11) return [text && `\n${'#'.repeat(Math.min(type - 2, 6))} ${text}`, ...children(b, depth)];
    if (type === 12 || type === 13) return [`${pad}${type === 12 ? '-' : '1.'} ${text}`, ...children(b, depth + 1)];
    if (type === 17) return [`${pad}- [${obj(obj(b.todo).style).done === true ? 'x' : ' '}] ${text}`, ...children(b, depth + 1)];
    if (type === 14) return ['```', text, '```'];
    if (type === 31) return [table(b)];
    if (type === 30 && sheets.has(str(obj(b.sheet).token))) return [sheets.get(str(obj(b.sheet).token)) ?? ''];
    if (PLACEHOLDER[type]) return [PLACEHOLDER[type]];
    return [text && pad + text, ...children(b, depth)];
  }
  function table(b: Obj): string {
    const t = obj(b.table);
    const cols = Number(obj(t.property).column_size) || 1;
    const cells = arr(t.cells).map(id => cell(walk(str(id), 0).filter(Boolean).join('\n')));
    const rows: string[] = [];
    for (let i = 0; i < cells.length; i += cols) rows.push(`| ${cells.slice(i, i + cols).join(' | ')} |`);
    if (rows.length) rows.splice(1, 0, `|${' --- |'.repeat(cols)}`);
    return `\n${rows.join('\n')}\n`;
  }
  const lines = root ? children(root, 0) : [...blocks.keys()].flatMap(id => walk(id, 0));
  return lines.filter(Boolean).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** 单元格的值：文本、数字、富文本数组、链接、人员、选项 */
export function plain(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(plain).filter(Boolean).join(v.some(x => obj(x).type === 'text') ? '' : '、');
  const o = obj(v);
  // @同事在表格里带的是头像地址，不要
  if (o.link && o.text && o.type !== 'mention' && !plain(o.link).includes('feishucdn.com')) return `${plain(o.text)}（${plain(o.link)}）`;
  return plain(o.text ?? o.name ?? o.value ?? o.content ?? '');
}

/** 电子表格：每行一条，只留有字的格子，标上列号；整行空的不要 */
export function renderRows(title: string, rows: unknown[]): string {
  const name = (i: number): string => (i < 26 ? '' : name(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
  const lines = rows.map((row, r) => {
    const cells = arr(row).map((v, i) => [name(i), cell(plain(v))]).filter(([, t]) => t);
    return cells.length ? `${r + 1} 行：${cells.map(([c, t]) => `${c}=${t}`).join('；')}` : '';
  }).filter(Boolean);
  return lines.length ? `\n## ${title}\n${lines.join('\n')}` : '';
}

/** 文档里内嵌的小表：照原样排成表格，去掉整行、整列都空的 */
export function renderGrid(rows: unknown[]): string {
  const grid = rows.map(r => arr(r).map(v => cell(plain(v)))).filter(r => r.some(Boolean));
  const cols = Math.max(0, ...grid.map(r => r.findLastIndex(Boolean) + 1));
  if (!cols) return '';
  const lines = grid.map(r => `| ${Array.from({ length: cols }, (_, i) => r[i] ?? '').join(' | ')} |`);
  lines.splice(1, 0, `|${' --- |'.repeat(cols)}`);
  return `\n${lines.join('\n')}\n`;
}

const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short' });
/** 给模型看的时间一律写成北京时间；零点整的只写日期 */
export const beijing = (at: string | number): string => clock.format(new Date(at)).replace(/ 00:00$/, '');

/** 多维表格里值是毫秒数的字段类型：日期、创建时间、最后更新时间 */
const DATE_FIELDS = new Set([5, 1001, 1002]);

/** 多维表格：一条记录一节，用第一个有值的字段当标题 */
export function renderRecords(title: string, fields: { name: string; type: number }[], records: unknown[]): string {
  const parts = records.map(obj).map(r => {
    const f = obj(r.fields);
    const got = fields.map(({ name, type }) => {
      const v = f[name];
      return [name, DATE_FIELDS.has(type) && typeof v === 'number' ? beijing(v) : plain(v).trim()] as const;
    }).filter(([, t]) => t);
    return got.length ? `\n### ${got[0][1].split('\n')[0].slice(0, 60)}\n${got.map(([k, t]) => `**${k}**：${t}`).join('\n')}` : '';
  }).filter(Boolean);
  return parts.length ? `\n## ${title}\n${parts.join('\n')}` : '';
}
