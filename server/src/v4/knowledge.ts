// v4.0 知识库：平台自己存的 Wiki（取代原来的飞书知识库映射）。
// 三层：原料（原文照存，只有管理者看得到）→ 页面（AI 按原料自动新建、更新并发布，见 wikiAuto.ts；管理者也能自己写）→ 页面之间用 [[标题]] 互相链接。
// 每存一次留一版，能恢复到任何一版。
import type http from 'node:http';
import type pg from 'pg';
import { send } from '../http.ts';
import { planOf } from './ai.ts';
import { allow, bad, type Body, bodyOf, needAdmin, text } from './input.ts';
import { hasWords, offsetOf, wordsOf } from './paging.ts';
import { ApiError, TRACE, tx } from './resources.ts';
import type { Member } from './session.ts';
import { autoView, keepVersion, linkNames, MAX_CONTENT } from './wikiAuto.ts';

const LIMIT = 48;

/* ---------- 页面 ---------- */

type Status = 'draft' | 'published';
type CardRow = { id: string; title: string; summary: string; topic: string; status: Status; updated_at: Date; excerpt?: string };
const toCard = (r: CardRow) => ({ id: r.id, title: r.title, summary: r.summary, topic: r.topic, status: r.status, updatedAt: r.updated_at });

/** excerpt 是正文开头要几个字，给 Agent 答疑用 */
export async function listKnowledge(pool: pg.Pool, f: { words?: string[]; topic?: string; status?: Status; limit: number; offset?: number; excerpt?: number }) {
  const from = `from wiki_page k where k.status = $1 and ($2::text is null or k.topic = $2) and ${hasWords('$3', `concat_ws(' ', k.title, k.summary, k.topic, k.content)`)}`;
  const params = [f.status ?? 'published', f.topic ?? null, f.words ?? []];
  const [page, all] = await Promise.all([
    pool.query<CardRow>(
      `select k.id, k.title, k.summary, k.topic, k.status, k.updated_at, left(k.content, $6) as excerpt ${from}
        order by ${hasWords('$3', 'k.title')} desc, k.updated_at desc, k.id limit $4 offset $5`,
      [...params, f.limit, f.offset ?? 0, f.excerpt ?? 0]),
    pool.query<{ n: number }>(`select count(*)::int as n ${from}`, params),
  ]);
  return { cards: page.rows.map(r => ({ ...toCard(r), ...(f.excerpt ? { content: r.excerpt } : {}) })), total: all.rows[0].n };
}

const topicsOf = async (pool: pg.Pool) =>
  (await pool.query<{ name: string; count: number }>(
    `select topic as name, count(*)::int as count from wiki_page where status = 'published' and topic <> '' group by topic order by topic`)).rows;

/** 正文里 [[标题]] 指向哪些页面；并掉的指到并进的那一页，看不到的草稿不给链接 */
async function linksOf(pool: pg.Pool, content: string, isAdmin: boolean): Promise<Record<string, string>> {
  const names = linkNames(content);
  if (!names.length) return {};
  const { rows } = await pool.query<{ name: string; id: string }>(
    `select n.name, p.id from unnest($1::text[]) as n (name) join wiki_page o on lower(o.title) = lower(n.name) join wiki_page p on p.id = coalesce(o.merged_into, o.id) where $2 or p.status = 'published'`, [names, isAdmin]);
  return Object.fromEntries(rows.map(r => [r.name, r.id]));
}

async function readPage(pool: pg.Pool, m: Member, id: string) {
  const { rows } = await pool.query<CardRow & { content: string; version: number; trace: unknown }>(
    `select k.id, k.title, k.summary, k.topic, k.status, k.updated_at, k.content, k.version,
            (select ${TRACE} from wiki_page_version v join ai_task t on t.id = v.ai_task_id where v.page_id = k.id and v.version = k.version) as trace
       from wiki_page k where k.id = (select coalesce(merged_into, id) from wiki_page where id = $1) and ($2 or k.status = 'published')`, [id, m.isAdmin]);
  const page = rows[0];
  if (!page) throw new ApiError(404, '没有这一页');
  // 成员只看得到有公开地址的来源；原料的标题和原文只给管理者
  const sources = (await pool.query<{ id: string; title: string; url: string }>(
    `select s.id, s.title, s.url from wiki_page_source ps join wiki_source s on s.id = ps.source_id where ps.page_id = $1 and ($2 or s.url <> '') order by s.created_at, s.id`, [page.id, m.isAdmin])).rows;
  return {
    ...toCard(page), content: page.content, version: page.version, ai: page.trace ?? null, links: await linksOf(pool, page.content, m.isAdmin),
    // 并进来的页面在这里恢复：它们自己的地址会转到这一页
    merged: m.isAdmin ? (await pool.query<{ id: string; title: string; version: number }>('select id, title, version from wiki_page where merged_into = $1 order by updated_at desc', [page.id])).rows : [],
    sources: m.isAdmin ? sources : sources.map(({ title, url }) => ({ title, url })),
  };
}

/** 页面改名：别的页面里的 [[旧标题]] 跟着改，链接不断 */
async function relink(c: pg.PoolClient, m: Member, from: string, to: string) {
  const { rows } = await c.query<{ id: string }>(
    `update wiki_page set content = replace(content, $1, $2), version = version + 1, updated_at = now()
      where status <> 'merged' and strpos(content, $1) > 0 and length(replace(content, $1, $2)) <= ${MAX_CONTENT} returning id`, [`[[${from}]]`, `[[${to}]]`]);
  for (const r of rows) await keepVersion(c, r.id, { action: 'edit', why: `「${from}」改名为「${to}」，链接跟着改`, member: m.id });
}

const listVersions = async (pool: pg.Pool, id: string) =>
  (await pool.query(
    `select v.version, v.title, v.action, v.why, v.created_at as at, m.name as by, v.version = p.version as current
       from wiki_page_version v join wiki_page p on p.id = v.page_id left join member m on m.id = v.saved_by where v.page_id = $1 order by v.version desc limit 100`, [id])).rows;

/** 恢复到旧的一版：存成新的一版，中间的都还在。并掉的、自动撤成草稿的一恢复就重新发布。恢复后算已经自查过，AI 不会马上又改回去 */
async function restore(pool: pg.Pool, m: Member, id: string, b: Body) {
  if (typeof b.version !== 'number' || !Number.isInteger(b.version)) throw bad('要写明恢复到哪一版');
  if (typeof b.current !== 'number') throw bad('要写明现在是哪一版');
  try {
    await tx(pool, async c => {
      const { rows: [old] } = await c.query<{ title: string; version: number }>('select title, version from wiki_page where id = $1 for update', [id]);
      if (!old) throw new ApiError(404, '没有这一页');
      if (old.version !== b.current) throw new ApiError(409, '这一页刚被改过，请刷新再看要不要恢复');
      const { rows: [now] } = await c.query<{ title: string }>(
        `update wiki_page p set title = v.title, topic = v.topic, summary = v.summary, content = v.content, version = p.version + 1, checked_version = p.version + 1, checked_at = now(), updated_at = now(),
                status = case when p.status = 'merged' or p.withdrawn then 'published' else p.status end, merged_into = null, withdrawn = false
           from wiki_page_version v where p.id = $1 and v.page_id = p.id and v.version = $2 returning p.title`, [id, b.version]);
      if (!now) throw new ApiError(404, '没有这一版');
      await keepVersion(c, id, { action: 'restore', why: `恢复到第 ${b.version} 版`, member: m.id });
      if (now.title !== old.title) await relink(c, m, old.title, now.title);
    });
  } catch (e) {
    if ((e as { constraint?: string }).constraint === 'wiki_page_title_idx') throw new ApiError(409, '那一版的标题现在被别的页面用着，先改掉那一页的标题');
    throw e;
  }
}

/** 新建或更新一页；更新时要带读到的版本号，中间被改过就不覆盖 */
async function savePage(pool: pg.Pool, m: Member, b: Body, id: string | null): Promise<string> {
  const title = text(b, 'title', '标题', 100, true);
  if (/[[\]\n]/.test(title)) throw bad('标题里不能有方括号或换行');
  const values = [title, text(b, 'topic', '主题', 30), text(b, 'summary', '摘要', 200), text(b, 'content', '正文', MAX_CONTENT, true)];
  if (typeof b.publish !== 'boolean') throw bad('要写明存成草稿还是发布');
  const status: Status = b.publish ? 'published' : 'draft';
  try {
    return await tx(pool, async c => {
      const old = id ? (await c.query<{ title: string; status: string }>('select title, status from wiki_page where id = $1 for update', [id])).rows[0] : null;
      if (id && !old) throw new ApiError(404, '没有这一页');
      if (old?.status === 'merged') throw new ApiError(409, '这一页已经并到别的页面，要改请先恢复它');
      const { rows } = id
        ? await c.query<{ id: string; version: number }>(
          `update wiki_page set title = $1, topic = $2, summary = $3, content = $4, status = $5, withdrawn = false, version = version + 1, updated_at = now() where id = $6 and version = $7 returning id, version`,
          [...values, status, id, typeof b.version === 'number' ? b.version : 0])
        : await c.query<{ id: string; version: number }>('insert into wiki_page (title, topic, summary, content, status) values ($1, $2, $3, $4, $5) returning id, version', [...values, status]);
      if (!rows[0]) throw new ApiError(409, '这一页刚被改过，请重新打开再改');
      const saved = rows[0];
      await keepVersion(c, saved.id, { action: id ? 'edit' : 'create', member: m.id });
      if (old && old.title !== title) await relink(c, m, old.title, title);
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
    `select s.id, s.title, s.url, length(s.content) as size, s.created_at as "createdAt", s.status, s.note, s.qa_id is not null as "fromQa",
            (select coalesce(json_agg(json_build_object('id', p.id, 'title', p.title) order by p.title), '[]') from wiki_page_source ps join wiki_page p on p.id = ps.page_id where ps.source_id = s.id and p.status <> 'merged') as pages
       from wiki_source s order by s.status = 'failed' desc, s.created_at desc, s.id limit 100`)).rows;

/* ---------- 路由 ---------- */

/** 处理了返回 true；调用前已确认登录 */
export async function handleKnowledge(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, member: Member): Promise<boolean> {
  const { pathname } = url;
  const page = pathname.match(/^\/api\/v4\/knowledge\/pages\/([0-9a-f-]{36})$/);
  const versions = pathname.match(/^\/api\/v4\/knowledge\/pages\/([0-9a-f-]{36})\/versions$/);
  const retry = pathname.match(/^\/api\/v4\/knowledge\/sources\/([0-9a-f-]{36})\/retry$/);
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
    } else if (versions) {
      needAdmin(member);
      if (req.method === 'POST') await restore(pool, member, versions[1], await bodyOf(req));
      else allow(req, 'GET');
      send(res, 200, { versions: await listVersions(pool, versions[1]) });
    } else if (retry) {
      allow(req, 'POST');
      needAdmin(member);
      const done = await pool.query(`update wiki_source set status = 'waiting', score = 0, next_at = now(), note = '' where id = $1 and status = 'failed'`, [retry[1]]);
      if (!done.rowCount) throw new ApiError(409, '这份原料没有失败，不用重试');
      // 正在歇着的也马上接着做
      await pool.query(`update ai_setting set updated_at = now() where feature = 'wiki'`);
      send(res, 200, { ok: true });
    } else if (pathname === '/api/v4/knowledge/auto') {
      needAdmin(member);
      if (req.method === 'PUT') {
        const { paused } = await bodyOf(req);
        if (typeof paused !== 'boolean') throw bad('要写明暂停还是继续');
        await pool.query(`update ai_setting set paused = $1, updated_by = $2, updated_at = now() where feature = 'wiki'`, [paused, member.id]);
      } else allow(req, 'GET');
      send(res, 200, await autoView(pool, (await planOf(pool, 'wiki')).problem));
    } else return false;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    send(res, e.status, { error: e.message });
  }
  return true;
}
