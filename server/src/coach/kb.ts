// 机械邪龙兽的知识库：只读「路觅管培知识库」，在本机存一份全文索引，按关键词查（issue #160）。
// 查用索引，读原文时先问飞书版本号，变了就现取，所以引用的总是当前版本。
// 暂不做向量检索：全库一百多篇，按词扫一遍不到一百毫秒；真实问题测出不够再加。
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type AppCredentials, createFeishuApp, obj, str } from '../v4/feishuApp.ts';
import { createWikiClient, type WikiClient, type WikiNode } from '../v4/wiki.ts';
import { beijing, renderBlocks, renderGrid, renderRecords, renderRows, sheetTokens } from './render.ts';

type Obj = Record<string, unknown>;
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);

export type Status = '已确认' | '待验证' | '草稿' | '已废止' | '未标注';
export interface Doc {
  id: string; docToken: string; kind: string; title: string; path: string[]; url: string;
  editedAt: string | null; revision: number; status: Status; body: string; sheets?: boolean;
}
export interface Index { spaceId: string; syncedAt: string; docs: Doc[]; failed: string[] }

export interface Source {
  revision(docToken: string): Promise<number>;
  /** sheets：里面有没有嵌电子表格；partial：有表格这次没读到（不是权限问题） */
  docx(docToken: string): Promise<{ body: string; sheets: boolean; partial: boolean }>;
  sheet(token: string): Promise<string>;
  bitable(token: string): Promise<string>;
}

/** 飞书明确说没有权限、找不到或已删除，不是一时读不到 */
class Gone extends Error {}

/** 电子表格每张最多收这么多行、整份最多这么多字，超出的只能打开原文看 */
const MAX_ROWS = 300;
const MAX_SHEET_CHARS = 60_000;
const GAP_MS = 220;

export function createSource(
  config: AppCredentials, get: typeof fetch = fetch,
  sleep: (ms: number) => Promise<void> = ms => new Promise(resolve => { setTimeout(resolve, ms); }),
): Source {
  const app = createFeishuApp(config, message => new Error(message), get);
  let nextAt = 0;
  async function read(path: string): Promise<Obj> {
    for (let tried = 0; ; tried++) {
      const wait = nextAt - Date.now();
      nextAt = Math.max(nextAt, Date.now()) + GAP_MS;
      if (wait > 0) await sleep(wait);
      const { status, body } = await app.request(path);
      if (body.code === 0) return obj(body.data);
      if ((status === 429 || body.code === 99991400) && tried < 3) {
        await sleep(1500 * 2 ** tried);
        continue;
      }
      const message = `飞书返回错误（${String(body.code ?? `HTTP ${status}`)}）`;
      throw status === 403 || status === 404 || body.code === 1770003 ? new Gone(message) : new Error(message);
    }
  }
  async function pages(path: string, size: number): Promise<Obj[]> {
    const out: Obj[] = [];
    for (let page = '', n = 0; n < 200; n++) {
      const got = await read(`${path}?${new URLSearchParams({ page_size: String(size), ...(page && { page_token: page }) })}`);
      out.push(...arr(got.items));
      const next = got.has_more === true ? str(got.page_token) : '';
      if (!next || next === page) break;
      page = next;
    }
    return out;
  }
  const enc = encodeURIComponent;
  async function rowsOf(token: string, sheetId: string): Promise<unknown[]> {
    const got = await read(`/sheets/v2/spreadsheets/${enc(token)}/values/${enc(sheetId)}?valueRenderOption=FormattedValue&dateTimeRenderOption=FormattedString`);
    const rows = obj(got.valueRange).values;
    return Array.isArray(rows) ? rows.slice(0, MAX_ROWS) : [];
  }
  return {
    async revision(token) {
      return Number(obj((await read(`/docx/v1/documents/${enc(token)}`)).document).revision_id) || 0;
    },
    async docx(token) {
      const blocks = await pages(`/docx/v1/documents/${enc(token)}/blocks`, 500);
      const sheets = new Map<string, string>();
      const embedded = sheetTokens(blocks);
      let partial = false;
      for (const id of embedded) {
        const cut = id.lastIndexOf('_');
        // 某一张读不到就留占位说明，不连累整篇
        try {
          sheets.set(id, renderGrid(await rowsOf(id.slice(0, cut), id.slice(cut + 1))));
        } catch (e) {
          partial ||= !(e instanceof Gone);
        }
      }
      return { body: renderBlocks(blocks, sheets), sheets: embedded.length > 0, partial };
    },
    async sheet(token) {
      const sheets = arr((await read(`/sheets/v3/spreadsheets/${enc(token)}/sheets/query`)).sheets).filter(s => s.hidden !== true && s.resource_type !== 'bitable');
      let out = '';
      for (const s of sheets) {
        if (out.length > MAX_SHEET_CHARS) break;
        out += renderRows(str(s.title), await rowsOf(token, str(s.sheet_id)));
      }
      return out.length > MAX_SHEET_CHARS ? `${out.slice(0, MAX_SHEET_CHARS)}\n[表太大，后面的没收，要打开原文看]` : out.trim();
    },
    async bitable(token) {
      let out = '';
      for (const t of await pages(`/bitable/v1/apps/${enc(token)}/tables`, 100)) {
        const base = `/bitable/v1/apps/${enc(token)}/tables/${enc(str(t.table_id))}`;
        const fields = (await pages(`${base}/fields`, 100)).map(f => ({ name: str(f.field_name), type: Number(f.type) }));
        out += renderRecords(str(t.name), fields, await pages(`${base}/records`, 500));
      }
      return out.trim();
    },
  };
}

/** 文档自己写明的确认状态。没写就是「未标注」，不替它猜 */
export function statusOf(body: string): Status {
  const written = /^[-\s>*|]*(?:规范|知识|页面|文档)?状态\**\s*[：:|]\s*\**\s*(草稿|待验证|待复核|已确认|已废止|已废弃)/m.exec(body)?.[1];
  if (written) return written === '已废弃' ? '已废止' : written === '待复核' ? '待验证' : written as Status;
  return /待常浩核对|汇总初稿|待负责人核对/.test(body.slice(0, 500)) ? '待验证' : '未标注';
}

const indexPath = (home: string) => join(home, 'kb-index.json');
export function loadIndex(home: string): Index {
  try {
    return JSON.parse(readFileSync(indexPath(home), 'utf8')) as Index;
  } catch {
    throw new Error('知识库索引还没有建好，这次查不了');
  }
}
export function saveIndex(home: string, index: Index) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const tmp = `${indexPath(home)}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(index), { mode: 0o600 });
  renameSync(tmp, indexPath(home));
}

export interface SyncOptions { spaceId: string; skip: string[]; exclude: string[]; wiki: WikiClient; source: Source; old: Index | null; now?: () => Date }

/**
 * 走一遍目录，没变的文档沿用旧正文。目录读不全就抛错，不拿半份覆盖旧索引。
 * 单篇一时读不到留旧的，权限收回或已删除的清空正文，都记进 failed。嵌了电子表格的每次重取：只改表格，文档的版本号不一定变。
 */
export async function sync({ spaceId, skip, exclude, wiki, source, old, now = () => new Date() }: SyncOptions): Promise<Index> {
  const before = new Map((old?.spaceId === spaceId ? old.docs : []).map(d => [d.id, d]));
  const found: { node: WikiNode; path: string[] }[] = [];
  const level: { parent: string; path: string[] }[] = [{ parent: '', path: [] }];
  for (let at = level.shift(); at; at = level.shift()) {
    for (const node of await wiki.children(spaceId, at.parent)) {
      if (skip.includes(node.token)) continue;
      if (!exclude.includes(node.token)) found.push({ node, path: at.path });
      if (node.hasChild) level.push({ parent: node.token, path: [...at.path, node.title] });
    }
  }
  const docs: Doc[] = [];
  const failed: string[] = [];
  for (const { node, path } of found) {
    const prev = before.get(node.token);
    const base = { id: node.token, docToken: node.docToken, kind: node.kind, title: node.title, path, url: node.url, editedAt: node.editedAt?.toISOString() ?? null };
    try {
      const revision = node.kind === 'docx' ? await source.revision(node.docToken) : 0;
      const same = node.kind === 'docx' && prev?.docToken === node.docToken && prev.revision === revision ? prev : null;
      if (node.kind === 'docx') {
        const got = same?.sheets === false ? { ...same, partial: false } : await source.docx(node.docToken);
        const body = got.partial && same ? same.body : got.body;
        docs.push({ ...base, revision, sheets: got.sheets, body, status: statusOf(body) });
        continue;
      }
      const body = node.kind === 'sheet' ? await source.sheet(node.docToken) : node.kind === 'bitable' ? await source.bitable(node.docToken) : '';
      docs.push({ ...base, revision, body, status: statusOf(body) });
    } catch (e) {
      failed.push(`${node.title}：${(e as Error).message}`);
      if (e instanceof Gone) docs.push({ ...base, revision: 0, body: '', status: '未标注' });
      else if (prev) docs.push({ ...prev, ...base });
    }
  }
  return { spaceId, syncedAt: now().toISOString(), docs, failed };
}

export interface Chunk { part: number; heading: string; text: string }
const CHUNK = 900;
/** 按标题切，太长的再按行切；part 从 1 数 */
export function chunks(body: string): Chunk[] {
  const out: Chunk[] = [];
  let heading = '';
  let text = '';
  const flush = () => {
    if (text.trim()) out.push({ part: out.length + 1, heading, text: text.trim() });
    text = '';
  };
  for (const line of body.split('\n')) {
    const h = /^#{1,6} (.+)/.exec(line);
    if (h || text.length + line.length > CHUNK) flush();
    if (h) heading = h[1];
    text += `${line}\n`;
  }
  flush();
  return out;
}

const norm = (s: string) => s.toLowerCase().normalize('NFKC');
const pairs = (s: string) => Array.from({ length: Math.max(s.length - 1, 0) }, (_, i) => s.slice(i, i + 2));
/** 一个词在一段里有多像：原样出现记 1，长词没原样出现时按两字片段的重合算，最多 0.6 */
function match(term: string, text: string): number {
  if (text.includes(term)) return 1;
  if (term.length < 4) return 0;
  const ps = pairs(term);
  const hit = ps.filter(p => text.includes(p)).length / ps.length;
  return hit >= 0.5 ? hit * 0.6 : 0;
}

export interface Hit { id: string; title: string; path: string; section: string; part: number; status: Status; editedAt: string | null; url: string; text: string }

export function search(index: Index, query: string, section = '', limit = 8): Hit[] {
  const terms = [...new Set(norm(query).split(/[\s,，、;；]+/).filter(Boolean))].slice(0, 8);
  if (!terms.length) return [];
  const scored: { hit: Hit; score: number }[] = [];
  for (const d of index.docs) {
    const path = d.path.join(' / ');
    if (d.status === '已废止' || (section && !norm(`${path}/${d.title}`).includes(norm(section)))) continue;
    const title = norm(d.title);
    for (const c of chunks(d.body)) {
      const text = norm(c.text);
      const heading = norm(c.heading);
      let score = 0;
      let matched = 0;
      for (const t of terms) {
        const inText = match(t, text);
        const best = Math.max(inText, match(t, title), match(t, heading));
        if (!best) continue;
        matched += best;
        const times = Math.min(text.split(t).length - 1, 4);
        score += inText * 2 + times * 0.4 + match(t, title) * 2.5 + match(t, heading) * 2;
      }
      if (!matched) continue;
      score *= (matched / terms.length) ** 1.5 * (d.status === '已确认' ? 1.15 : 1) * (d.title.includes('副本') ? 0.8 : 1);
      scored.push({ score, hit: { id: d.id, title: d.title, path, section: c.heading, part: c.part, status: d.status, editedAt: d.editedAt, url: d.url, text: c.text.slice(0, 700) } });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  // 同一篇（快捷方式和原文算同一篇）最多三段，免得一篇长文占满
  const perDoc = new Map<string, number>();
  const seen = new Set<string>();
  const out: Hit[] = [];
  for (const { hit } of scored) {
    const n = perDoc.get(hit.title) ?? 0;
    if (n >= 3 || seen.has(hit.text)) continue;
    perDoc.set(hit.title, n + 1);
    seen.add(hit.text);
    out.push(hit);
    if (out.length === limit) break;
  }
  return out;
}

const READ_CHARS = 7000;
/** 读一篇：文档先核版本号，变了就现取；飞书问不到时用索引里的，并写明 */
export async function readDoc(index: Index, source: Source, id: string, part = 1) {
  const d = index.docs.find(x => x.id === id);
  if (!d) throw new Error('知识库里没有这一篇，用 kb_search 返回的 id');
  let body = d.body;
  let checked = d.kind === 'docx' ? '已核对，是飞书上的当前版本' : `索引时间 ${beijing(index.syncedAt)}，之后的改动看不到`;
  if (d.kind === 'docx') {
    try {
      if (await source.revision(d.docToken) !== d.revision) ({ body } = await source.docx(d.docToken));
      else if (d.sheets !== false) checked = `文字已核对，是飞书上的当前版本；里面的表格是 ${beijing(index.syncedAt)} 存下的`;
    } catch (e) {
      if (e instanceof Gone) throw new Error('这一篇的权限被收回或已经删除，不能再当依据');
      checked = `飞书暂时问不到，这是 ${beijing(index.syncedAt)} 存下的`;
    }
  }
  const all = chunks(body);
  const from = Math.min(Math.max(Math.trunc(part) || 1, 1), Math.max(all.length, 1));
  let text = '';
  let last = from - 1;
  for (const c of all.slice(from - 1)) {
    if (text && text.length + c.text.length > READ_CHARS) break;
    text += `${c.text}\n\n`;
    last = c.part;
  }
  return {
    title: d.title, path: d.path.join(' / '), url: d.url, status: statusOf(body), editedAt: d.editedAt, version: checked,
    parts: `第 ${from}–${last} 段，共 ${all.length} 段`, ...(last < all.length && { next: last + 1 }), text: text.trim() || '（这一页没有正文，可能只是目录，看它的下级）',
  };
}

/** 目录：不给栏目时只列一级；给了就列这个栏目下的全部 */
export function outline(index: Index, section = '') {
  const pick = section ? index.docs.filter(d => norm(`${d.path.join('/')}/${d.title}`).includes(norm(section))) : index.docs.filter(d => !d.path.length);
  return pick.slice(0, 80).map(d => ({ id: d.id, title: d.title, path: d.path.join(' / '), kind: d.kind, status: d.status, editedAt: d.editedAt, hasText: d.body.length > 120 }));
}

export const openKb = (config: AppCredentials) => ({ wiki: createWikiClient(config), source: createSource(config) });
