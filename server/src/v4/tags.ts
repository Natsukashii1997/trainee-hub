// v4.0 用途标签（PRD v4.0 第 2、6 节，issue #123）：全员能读；新增、改名、排序、删除只给管理者。
// 资源上直接存标签名。改名和删除先改标签行、再改资源；用到标签的写入（checkTags）先锁标签、再锁资源，两边顺序一致，不会互相等。
import type http from 'node:http';
import type pg from 'pg';
import { readJson, send } from '../http.ts';
import { ApiError, tx } from './resources.ts';
import type { Member } from './session.ts';

const MAX = 30;
const bad = (message: string) => new ApiError(400, message);

/** 存资源前在同一个事务里查：标签都在，并锁到提交，期间不会被改名或删掉 */
export async function checkTags(c: pg.PoolClient, tags: string[]) {
  const { rows } = await c.query<{ name: string }>('select name from resource_tag where name = any ($1) order by name for share', [tags]);
  const unknown = tags.find(t => !rows.some(r => r.name === t));
  if (unknown !== undefined) throw bad(`没有「${unknown}」这个用途标签，可能刚被改名或删掉了，取消选它再保存`);
}

const names = async (pool: pg.Pool) => (await pool.query<{ name: string }>('select name from resource_tag order by sort, name')).rows.map(r => r.name);
/** 每种资源的哪些标签下有已上架的内容，分享页只显示这些 */
async function inUse(pool: pg.Pool) {
  const { rows } = await pool.query<{ type: 'prompt' | 'skill'; tag: string }>(`select distinct r.type, u.tag from resource r, unnest(r.tags) u (tag) where r.status = 'published'`);
  const of = (type: string) => rows.filter(r => r.type === type).map(r => r.tag);
  return { prompt: of('prompt'), skill: of('skill') };
}
/** 归类时给 AI 看的：一行一个，名字后面跟着这一类放什么 */
export const tagsForAi = async (pool: pg.Pool) =>
  (await pool.query<{ name: string; about: string }>('select name, about from resource_tag order by sort, name')).rows.map(t => `- ${t.name}${t.about && `：${t.about}`}`).join('\n');
const withUse = async (pool: pg.Pool) =>
  (await pool.query('select t.name, t.about, (select count(*)::int from resource r where t.name = any (r.tags)) as used from resource_tag t order by t.sort, t.name')).rows;

function nameOf(raw: unknown, label = '标签名'): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) throw bad(`${label}不能为空`);
  if (s.length > 20) throw bad(`${label}最多 20 个字`);
  return s;
}
function aboutOf(raw: unknown): string | null {
  if (raw === undefined) return null;
  const s = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : null;
  if (s === null || s.length > 200) throw bad('「放什么」要是文字，最多 200 个字');
  return s;
}
const missing = (name: string) => new ApiError(404, `没有「${name}」这个用途标签`);

/** 资源上的旧标签换成新的；并入时可能已经有了，去掉重复、保持顺序 */
const replaceOnResources = (c: pg.PoolClient, from: string, to: string) => c.query(
  `update resource set tags = (select array_agg(x.t order by x.i) from (select t, min(i) as i from unnest(array_replace(tags, $1, $2)) with ordinality u (t, i) group by t) x)
    where $1 = any (tags)`,
  [from, to],
);

async function add(pool: pg.Pool, name: string) {
  await tx(pool, async c => {
    await c.query('lock table resource_tag in share row exclusive mode');
    const { rows } = await c.query<{ n: number; last: number }>('select count(*)::int as n, coalesce(max(sort), 0)::int as last from resource_tag');
    if (rows[0].n >= MAX) throw new ApiError(409, `用途标签最多 ${MAX} 个`);
    const made = await c.query('insert into resource_tag (name, sort) values ($1, $2) on conflict do nothing', [name, rows[0].last + 1]);
    if (!made.rowCount) throw new ApiError(409, `已经有「${name}」了`);
  });
}

/** about 不传就不动 */
async function rename(pool: pg.Pool, from: string, to: string, about: string | null) {
  await tx(pool, async c => {
    await c.query('lock table resource_tag in share row exclusive mode');
    if (from !== to && (await c.query('select 1 from resource_tag where name = $1', [to])).rowCount) throw new ApiError(409, `已经有「${to}」了。想合成一个，就删除「${from}」并选择并入「${to}」`);
    if (!(await c.query('update resource_tag set name = $2, about = coalesce($3, about) where name = $1', [from, to, about])).rowCount) throw missing(from);
    if (from !== to) await replaceOnResources(c, from, to);
  });
}

/** 有资源在用时必须说并入哪个标签，不让资源上的分类凭空消失 */
async function remove(pool: pg.Pool, name: string, into: string | null) {
  if (into === name) throw bad('不能并入它自己');
  await tx(pool, async c => {
    await c.query('lock table resource_tag in share row exclusive mode');
    if ((await c.query('select 1 from resource_tag')).rowCount === 1) throw new ApiError(409, '至少留一个用途标签');
    if (!(await c.query('delete from resource_tag where name = $1', [name])).rowCount) throw missing(name);
    if (into !== null) {
      if (!(await c.query('select 1 from resource_tag where name = $1', [into])).rowCount) throw missing(into);
      await replaceOnResources(c, name, into);
    } else {
      const { rows } = await c.query<{ n: number }>('select count(*)::int as n from resource where $1 = any (tags)', [name]);
      if (rows[0].n) throw new ApiError(409, `还有 ${rows[0].n} 个资源在用「${name}」，要选一个并入的标签`);
    }
  });
}

async function reorder(pool: pg.Pool, raw: unknown) {
  if (!Array.isArray(raw) || raw.some(n => typeof n !== 'string')) throw bad('顺序要是标签名的列表');
  await tx(pool, async c => {
    await c.query('lock table resource_tag in share row exclusive mode');
    const now = (await c.query<{ name: string }>('select name from resource_tag')).rows.map(r => r.name);
    if (raw.length !== now.length || new Set(raw).size !== raw.length || raw.some(n => !now.includes(n as string))) throw new ApiError(409, '标签刚被改过，刷新后再排');
    await c.query('update resource_tag t set sort = o.n from unnest($1::text[]) with ordinality as o (name, n) where o.name = t.name', [raw]);
  });
}

/** 处理了返回 true；调用前已确认登录 */
export async function handleTags(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, member: Member): Promise<boolean> {
  const action = url.pathname.match(/^\/api\/v4\/admin\/tags(?:\/(rename|remove|order))?$/);
  if (url.pathname !== '/api/v4/tags' && !action) return false;
  const method = req.method ?? 'GET';
  try {
    if (!action) {
      if (method !== 'GET') throw new ApiError(405, '只支持 GET');
      send(res, 200, { tags: await names(pool), used: await inUse(pool) });
      return true;
    }
    if (!member.isAdmin) throw new ApiError(403, '只有管理者能用');
    if (method === 'POST') {
      const body = await readJson(req);
      if (!body) throw bad('请求体要是 JSON 对象');
      if (action[1] === 'rename') await rename(pool, nameOf(body.from, '原来的标签名'), nameOf(body.to, '新的标签名'), aboutOf(body.about));
      else if (action[1] === 'remove') await remove(pool, nameOf(body.name), body.into === undefined || body.into === null ? null : nameOf(body.into, '并入的标签'));
      else if (action[1] === 'order') await reorder(pool, body.names);
      else await add(pool, nameOf(body.name));
    } else if (method !== 'GET' || action[1]) throw new ApiError(405, action[1] ? '只支持 POST' : '只支持 GET、POST');
    send(res, 200, { tags: await withUse(pool) });
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    send(res, e.status, { error: e.message });
  }
  return true;
}
