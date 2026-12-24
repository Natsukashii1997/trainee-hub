// v4.0 知识库：平台自己存的 Wiki（取代原来的飞书知识库映射）。
// 三层：原料（原文照存，只有管理者看得到）→ 页面（AI 按原料提建议，管理者确认后才存、才发布）→ 页面之间用 [[标题]] 互相链接。
// 每存一次留一版。AI 只提建议，不直接写页面（ai.ts 的 wiki 功能）。
import type http from 'node:http';
import type pg from 'pg';
import { send } from '../http.ts';
import { allow, bad, type Body, bodyOf, needAdmin, text } from './input.ts';
import { hasWords, offsetOf, wordsOf } from './paging.ts';
import { ApiError, TRACE, tx } from './resources.ts';
import type { Member } from './session.ts';

const LIMIT = 48;
export const MAX_CONTENT = 40000;
const MAX_SOURCES = 20;

/* ---------- 页面 ---------- */

type Status = 'draft' | 'published';
type CardRow = { id: string; title: string; summary: string; topic: string; status: Status; updated_at: Date };
const toCard = (r: CardRow) => ({ id: r.id, title: r.title, summary: r.summary, topic: r.topic, status: r.status, updatedAt: r.updated_at });

export async function listKnowledge(pool: pg.Pool, f: { words?: string[]; topic?: string; status?: Status; limit: number; offset?: number }) {
  const from = `from wiki_page k where k.status = $1 and ($2::text is null or k.topic = $2) and ${hasWords('$3', `concat_ws(' ', k.title, k.summary, k.topic, k.content)`)}`;
  const params = [f.status ?? 'published', f.topic ?? null, f.words ?? []];
  const [page, all] = await Promise.all([
    pool.query<CardRow>(
      `select k.id, k.title, k.summary, k.topic, k.status, k.updated_at ${from}
        order by ${hasWords('$3', 'k.title')} desc, k.updated_at desc, k.id limit $4 offset $5`,
      [...params, f.limit, f.offset ?? 0]),
    pool.query<{ n: number }>(`select count(*)::int as n ${from}`, params),
  ]);
  return { cards: page.rows.map(toCard), total: all.rows[0].n };
}

const topicsOf = async (pool: pg.Pool) =>
  (await pool.query<{ name: string; count: number }>(
    `select topic as name, count(*)::int as count from wiki_page where status = 'published' and topic <> '' group by topic order by topic`)).rows;

/** 正文里 [[标题]] 指向哪些页面；看不到的草稿不给链接 */
async function linksOf(pool: pg.Pool, content: string, isAdmin: boolean): Promise<Record<string, string>> {
  const names = [...new Set([...content.matchAll(/\[\[([^[\]\n]{1,100})\]\]/g)].map(m => m[1].trim()))];
  if (!names.length) return {};
  const { rows } = await pool.query<{ name: string; id: string }>(
    `select n.name, p.id from unnest($1::text[]) as n (name) join wiki_page p on lower(p.title) = lower(n.name) where $2 or p.status = 'published'`, [names, isAdmin]);
  return Object.fromEntries(rows.map(r => [r.name, r.id]));
}

async function readPage(pool: pg.Pool, m: Member, id: string) {
  const { rows } = await pool.query<CardRow & { content: string; version: number; trace: unknown }>(
    `select k.id, k.title, k.summary, k.topic, k.status, k.updated_at, k.content, k.version,
            (select ${TRACE} from wiki_page_version v join ai_task t on t.id = v.ai_task_id where v.page_id = k.id and v.version = k.version) as trace
       from wiki_page k where k.id = $1 and ($2 or k.status = 'published')`, [id, m.isAdmin]);
  const page = rows[0];
  if (!page) throw new ApiError(404, '没有这一页');
  // 成员只看得到有公开地址的来源；原料的标题和原文只给管理者
  const sources = (await pool.query<{ id: string; title: string; url: string }>(
    `select s.id, s.title, s.url from wiki_page_source ps join wiki_source s on s.id = ps.source_id where ps.page_id = $1 and ($2 or s.url <> '') order by s.created_at, s.id`, [id, m.isAdmin])).rows;
  return {
    ...toCard(page), content: page.content, version: page.version, ai: page.trace ?? null, links: await linksOf(pool, page.content, m.isAdmin),
    sources: m.isAdmin ? sources : sources.map(({ title, url }) => ({ title, url })),
  };
}

const idsOf = (raw: unknown): string[] => {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_SOURCES || raw.some(x => typeof x !== 'string')) throw bad(`来源要是编号列表，最多 ${MAX_SOURCES} 个`);
  return [...new Set(raw as string[])];
};

/** 新建或更新一页；更新时要带读到的版本号，中间被改过就不覆盖 */
async function savePage(pool: pg.Pool, m: Member, b: Body, id: string | null): Promise<string> {
  const title = text(b, 'title', '标题', 100, true);
  if (/[[\]\n]/.test(title)) throw bad('标题里不能有方括号或换行');
  const values = [title, text(b, 'topic', '主题', 30), text(b, 'summary', '摘要', 200), text(b, 'content', '正文', MAX_CONTENT, true)];
  const sources = idsOf(b.sourceIds);
  const task = text(b, 'aiTaskId', 'AI 建议的编号', 36) || null;
  if (typeof b.publish !== 'boolean') throw bad('要写明存成草稿还是发布');
  const status: Status = b.publish ? 'published' : 'draft';
  try {
    return await tx(pool, async c => {
      if (task) {
        const { rowCount } = await c.query(`select 1 from ai_task where id = $1 and member_id = $2 and status = 'done' and feature = 'wiki'`, [task, m.id]);
        if (!rowCount) throw bad('AI 建议的编号不对，请重新生成一次');
      }
      const { rows } = id
        ? await c.query<{ id: string; version: number }>(
          `update wiki_page set title = $1, topic = $2, summary = $3, content = $4, status = $5, version = version + 1, updated_at = now() where id = $6 and version = $7 returning id, version`,
          [...values, status, id, typeof b.version === 'number' ? b.version : 0])
        : await c.query<{ id: string; version: number }>('insert into wiki_page (title, topic, summary, content, status) values ($1, $2, $3, $4, $5) returning id, version', [...values, status]);
      if (!rows[0]) {
        const { rowCount } = await c.query('select 1 from wiki_page where id = $1', [id]);
        throw rowCount ? new ApiError(409, '这一页刚被改过，请重新打开再改') : new ApiError(404, '没有这一页');
      }
      const saved = rows[0];
      await c.query('insert into wiki_page_version (page_id, version, title, topic, summary, content, ai_task_id, saved_by) values ($1, $2, $3, $4, $5, $6, $7, $8)', [saved.id, saved.version, ...values, task, m.id]);
      // 来源只加不减：旧结论的出处不能因为补了新原料就丢
      const added = await c.query('insert into wiki_page_source (page_id, source_id) select $1, s.id from wiki_source s where s.id = any($2) on conflict do nothing returning source_id', [saved.id, sources]);
      if (added.rowCount !== sources.length) {
        const known = await c.query('select 1 from wiki_source where id = any($1)', [sources]);
        if (known.rowCount !== sources.length) throw bad('有的来源不存在');
      }
      return saved.id;
    });
  } catch (e) {
    if ((e as { constraint?: string }).constraint === 'wiki_page_title_idx') throw new ApiError(409, '已经有同名的页面，换个标题或更新那一页');
    throw e;
  }
}

/* ---------- 原料 ---------- */

async function addSource(pool: pg.Pool, m: Member, b: Body): Promise<string> {
  const url = text(b, 'url', '原文地址', 2000);
  if (url && !/^https?:\/\//.test(url)) throw bad('原文地址要以 http:// 或 https:// 开头');
  const { rows } = await pool.query<{ id: string }>('insert into wiki_source (title, url, content, added_by) values ($1, $2, $3, $4) returning id',
    [text(b, 'title', '标题', 200, true), url, text(b, 'content', '原文', MAX_CONTENT, true), m.id]);
  return rows[0].id;
}

const listSources = async (pool: pg.Pool) =>
  (await pool.query(
    `select s.id, s.title, s.url, length(s.content) as size, s.created_at as "createdAt",
            (select count(*)::int from wiki_page_source ps where ps.source_id = s.id) as pages
       from wiki_source s order by s.created_at desc, s.id limit 100`)).rows;

/* ---------- 给 AI 的材料 ---------- */

const FULL_PAGES = 5;
const FULL_CHARS = 30000;
const pairs = (s: string) => {
  const t = s.toLowerCase().replace(/\s+/g, '');
  return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2)));
};

/** 原料全文、最相关的几页全文、其余页面的标题。只有给了全文的页面才允许 AI 建议更新，免得没看过就覆盖；带上版本号，整理期间被人改过的存的时候会撞上 409 */
export async function wikiInput(pool: pg.Pool, m: Member, b: Body): Promise<Body> {
  needAdmin(m);
  const { rows: [source] } = await pool.query<{ title: string; content: string }>('select title, content from wiki_source where id = $1', [text(b, 'sourceId', '原料编号', 36, true)]);
  if (!source) throw new ApiError(404, '没有这份原料');
  const { rows: pages } = await pool.query<{ id: string; title: string; topic: string; summary: string; content: string; version: number }>('select id, title, topic, summary, content, version from wiki_page order by updated_at desc limit 500');
  const about = pairs(`${source.title}${source.content}`);
  const near = pages
    .map(p => { const own = [...pairs(p.title + p.topic + p.summary)]; return { p, score: own.filter(x => about.has(x)).length / (own.length || 1) }; })
    .filter(x => x.score > 0).sort((a, z) => z.score - a.score);
  const full: typeof pages = [];
  let left = FULL_CHARS;
  for (const { p } of near) {
    if (full.length === FULL_PAGES) break;
    if (p.content.length > left) continue;
    full.push(p);
    left -= p.content.length;
  }
  return { title: source.title, content: source.content, pages: full, titles: pages.map(p => p.title) };
}

/* ---------- 路由 ---------- */

/** 处理了返回 true；调用前已确认登录 */
export async function handleKnowledge(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, member: Member): Promise<boolean> {
  const { pathname } = url;
  const page = pathname.match(/^\/api\/v4\/knowledge\/pages\/([0-9a-f-]{36})$/);
  try {
    if (pathname === '/api/v4/knowledge') {
      allow(req, 'GET');
      const status = url.searchParams.get('status') ?? 'published';
      if (status !== 'published' && status !== 'draft') throw bad('状态只能是 published 或 draft');
      if (status === 'draft') needAdmin(member);
      send(res, 200, await listKnowledge(pool, { words: wordsOf(url), topic: url.searchParams.get('topic') || undefined, status, limit: LIMIT, offset: offsetOf(url) }));
    } else if (pathname === '/api/v4/knowledge/topics') {
      allow(req, 'GET');
      send(res, 200, { topics: await topicsOf(pool) });
    } else if (pathname === '/api/v4/knowledge/pages') {
      allow(req, 'POST');
      needAdmin(member);
      send(res, 201, { page: await readPage(pool, member, await savePage(pool, member, await bodyOf(req), null)) });
    } else if (page) {
      if (req.method === 'PUT') {
        needAdmin(member);
        await savePage(pool, member, await bodyOf(req), page[1]);
      } else allow(req, 'GET');
      send(res, 200, { page: await readPage(pool, member, page[1]) });
    } else if (pathname === '/api/v4/knowledge/sources') {
      needAdmin(member);
      if (req.method === 'POST') send(res, 201, { id: await addSource(pool, member, await bodyOf(req)) });
      else {
        allow(req, 'GET');
        send(res, 200, { sources: await listSources(pool) });
      }
    } else return false;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    send(res, e.status, { error: e.message });
  }
  return true;
}
