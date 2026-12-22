// v4.0 知识库卡片（PRD v4.0 第 4.3、5.3 节，issue #127）：从飞书知识库同步，成员浏览和搜索，点开跳飞书。
// 收哪些：只收配置里指定的一个空间（常浩 2026-12-22 定）。配置里点名跳过的目录、应用没有权限的子树不收。
// 快捷方式和普通文档一样收；原文档已经删了的不收，点开是死链。
// 只存标题、一句摘要、链接、空间、主题，正文读完就丢。同步中途失败保留上次的卡片，应用被移出空间时全删。
import type http from 'node:http';
import type pg from 'pg';
import { send } from '../http.ts';
import { hasWords, offsetOf, wordsOf } from './paging.ts';
import { ApiError, tx } from './resources.ts';
import type { Member } from './session.ts';
import { type WikiClient, WikiError, type WikiNode } from './wiki.ts';

const SUMMARY_MAX = 100;
const LIMIT = 48;
const EVERY_MS = 6 * 3600_000;
const RETRY_MS = 3600_000;

/** 图片和附件在纯文本里只剩文件名，单独占一行 */
const FILE_NAME = /\.(jpe?g|png|gif|webp|svg|mp4|mov|pdf|pptx?|docx?|xlsx?|zip)$/i;

/** 一句摘要：正文里第一段像样的话（不是标题、文件名，不是一两个字的小标题），太长就截断 */
export function summaryOf(text: string, title: string): string {
  const lines = text.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l && l !== title && !FILE_NAME.test(l));
  const line = lines.find(l => l.length >= 10) ?? lines[0] ?? '';
  return line.length > SUMMARY_MAX ? `${line.slice(0, SUMMARY_MAX - 1)}…` : line;
}

/** 从哪同步：一个空间，以及其中不收的目录（节点编号，连同下级） */
export interface WikiSource { wiki: WikiClient; spaceId: string; skip: ReadonlySet<string> }

type Card = WikiNode & { topic: string };

/** 一层层往下走；主题是上级节点的标题 */
async function walk({ wiki, spaceId, skip }: WikiSource): Promise<Card[]> {
  const cards: Card[] = [];
  const seen = new Set<string>();
  const queue = [{ token: '', title: '' }];
  for (let at = queue.shift(); at; at = queue.shift()) {
    let nodes: WikiNode[];
    try {
      nodes = await wiki.children(spaceId, at.token);
    } catch (e) {
      if (at.token && e instanceof WikiError && e.denied) continue;
      throw e;
    }
    for (const n of nodes) {
      if (skip.has(n.token) || seen.has(n.token)) continue;
      seen.add(n.token);
      if (n.title) cards.push({ ...n, topic: at.title });
      if (n.hasChild) queue.push({ token: n.token, title: n.title });
    }
  }
  return cards;
}

/** 同步一遍，返回要告诉管理者的话（没有就是空） */
async function syncAll(pool: pg.Pool, source: WikiSource): Promise<string> {
  const { wiki, spaceId } = source;
  // 换了空间，旧空间的卡片先删
  await pool.query('delete from knowledge_card where space_id <> $1', [spaceId]);
  let name: string;
  let cards: Card[];
  try {
    name = await wiki.spaceName(spaceId);
    cards = await walk(source);
  } catch (e) {
    if (!(e instanceof WikiError && e.denied)) throw e;
    await pool.query('delete from knowledge_card');
    throw new WikiError('飞书应用还没被加进这个知识库');
  }
  const { rows } = await pool.query<{ node_token: string; summary: string; summary_of: Date | null }>('select node_token, summary, summary_of from knowledge_card');
  const old = new Map(rows.map(r => [r.node_token, r]));
  let canRead = true;
  let unread = 0;
  const gone: string[] = [];
  const ready: (Card & { summary: string; summaryOf: Date | null })[] = [];
  for (const c of cards) {
    // 只有新版文档能读文字；没改过的不重读
    const readable = c.kind === 'docx' && c.docToken && c.editedAt;
    const had = readable ? old.get(c.token) : undefined;
    const row = { ...c, summary: had?.summary ?? '', summaryOf: had?.summary_of ?? null };
    if (readable && row.summaryOf?.getTime() !== readable.getTime()) {
      if (canRead) {
        try {
          row.summary = summaryOf(await wiki.text(c.docToken), c.title);
          row.summaryOf = readable;
        } catch (e) {
          if (!(e instanceof WikiError)) throw e;
          if (e.gone) {
            gone.push(c.title);
            continue;
          }
          if (e.noScope) canRead = false;
          // 应用已经读不了的文档，旧摘要也不留
          if (e.denied) Object.assign(row, { summary: '', summaryOf: null });
        }
      }
      if (row.summaryOf?.getTime() !== readable.getTime()) unread++;
    }
    ready.push(row);
  }
  await tx(pool, async c => {
    await c.query('delete from knowledge_card');
    for (const r of ready) {
      await c.query(
        `insert into knowledge_card (node_token, space_id, space_name, title, url, summary, topic, kind, edited_at, summary_of)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [r.token, spaceId, name.slice(0, 200), r.title.slice(0, 500), r.url, r.summary, r.topic.slice(0, 500), r.kind, r.editedAt, r.summaryOf],
      );
    }
  });
  return [
    !canRead ? '飞书应用没开读文档的权限，卡片暂时没有摘要' : unread ? `${unread} 篇文档没读到摘要，下次再试` : '',
    gone.length ? `${gone.length} 篇的原文档已经删除，没有收：${gone.join('、')}` : '',
  ].filter(Boolean).join('；').slice(0, 500);
}

export interface Knowledge {
  /** 配了飞书应用和知识库编号才能同步 */
  readonly configured: boolean;
  readonly running: boolean;
  /** 同步一遍；正在跑就等那一次 */
  sync(): Promise<void>;
  /** 定时跑：成功后每 6 小时一次，失败后隔 1 小时。返回停止的办法 */
  schedule(): () => void;
}

export function createKnowledge(pool: pg.Pool, source: WikiSource | null): Knowledge {
  let job: Promise<void> | null = null;

  async function run() {
    let ok = false;
    let message: string;
    try {
      message = await syncAll(pool, source!);
      ok = true;
    } catch (e) {
      message = e instanceof WikiError ? e.message : '同步出错，原因在后端日志里';
      console.error(`知识库没同步成功：${(e as Error).message}`);
    }
    await pool.query(
      `insert into knowledge_sync (finished_at, ok, message) values (now(), $1, $2)
       on conflict (id) do update set finished_at = excluded.finished_at, ok = excluded.ok, message = excluded.message`,
      [ok, message],
    );
  }

  const self: Knowledge = {
    configured: source !== null,
    get running() { return job !== null; },
    sync() {
      if (!source) return Promise.resolve();
      job ??= run().finally(() => { job = null; });
      return job;
    },
    schedule() {
      const tick = async () => {
        const { rows } = await pool.query<{ finished_at: Date; ok: boolean }>('select finished_at, ok from knowledge_sync');
        if (!rows[0] || Date.now() - rows[0].finished_at.getTime() >= (rows[0].ok ? EVERY_MS : RETRY_MS)) await self.sync();
      };
      const safely = () => void tick().catch(e => console.error(`知识库定时同步出错：${(e as Error).message}`));
      if (!source) return () => {};
      safely();
      const timer = setInterval(safely, 10 * 60_000);
      return () => clearInterval(timer);
    },
  };
  return self;
}

/* ---------- 成员看 ---------- */

type CardRow = { node_token: string; space_id: string; space_name: string; title: string; url: string; summary: string; topic: string; edited_at: Date | null };

export async function listKnowledge(pool: pg.Pool, f: { words?: string[]; space?: string; topic?: string; limit: number; offset?: number }) {
  const from = `from knowledge_card k
      where ($1::text is null or k.space_id = $1) and ($2::text is null or k.topic = $2)
        and ${hasWords('$3', `concat_ws(' ', k.title, k.summary, k.topic, k.space_name)`)}`;
  const params = [f.space ?? null, f.topic ?? null, f.words ?? []];
  const [page, all] = await Promise.all([
    pool.query<CardRow>(
      `select k.node_token, k.space_id, k.space_name, k.title, k.url, k.summary, k.topic, k.edited_at
         ${from} order by ${hasWords('$3', 'k.title')} desc, k.edited_at desc nulls last, k.node_token limit $4 offset $5`,
      [...params, f.limit, f.offset ?? 0],
    ),
    pool.query<{ n: number }>(`select count(*)::int as n ${from}`, params),
  ]);
  return {
    cards: page.rows.map(r => ({ id: r.node_token, space: r.space_name, title: r.title, url: r.url, summary: r.summary, topic: r.topic, editedAt: r.edited_at })),
    total: all.rows[0].n,
  };
}

/** 有哪些空间、每个空间有哪些主题，各有几篇 */
async function spacesOf(pool: pg.Pool) {
  const { rows } = await pool.query<{ space_id: string; space_name: string; topic: string; n: number }>(
    'select space_id, max(space_name) as space_name, topic, count(*)::int as n from knowledge_card group by space_id, topic order by max(space_name), space_id, topic');
  const spaces: { id: string; name: string; count: number; topics: { name: string; count: number }[] }[] = [];
  for (const r of rows) {
    let s = spaces.at(-1);
    if (s?.id !== r.space_id) spaces.push((s = { id: r.space_id, name: r.space_name, count: 0, topics: [] }));
    s!.count += r.n;
    if (r.topic) s!.topics.push({ name: r.topic, count: r.n });
  }
  return spaces;
}

async function stateOf(pool: pg.Pool, k: Knowledge) {
  const { rows } = await pool.query('select finished_at as "finishedAt", ok, message from knowledge_sync');
  const cards = await pool.query<{ n: number }>('select count(*)::int as n from knowledge_card');
  return { configured: k.configured, running: k.running, cards: cards.rows[0].n, last: rows[0] ?? null };
}

/** 处理了返回 true；调用前已确认登录 */
export async function handleKnowledge(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, member: Member, k: Knowledge): Promise<boolean> {
  const { pathname } = url;
  const allow = (method: string) => { if ((req.method ?? 'GET') !== method) throw new ApiError(405, `只支持 ${method}`); };
  try {
    if (pathname === '/api/v4/knowledge') {
      allow('GET');
      const p = url.searchParams;
      send(res, 200, await listKnowledge(pool, { words: wordsOf(url), space: p.get('space') || undefined, topic: p.get('topic') || undefined, limit: LIMIT, offset: offsetOf(url) }));
    } else if (pathname === '/api/v4/knowledge/spaces') {
      allow('GET');
      send(res, 200, { spaces: await spacesOf(pool) });
    } else if (pathname === '/api/v4/admin/knowledge' || pathname === '/api/v4/admin/knowledge/sync') {
      if (!member.isAdmin) throw new ApiError(403, '只有管理者能用');
      if (pathname.endsWith('/sync')) {
        allow('POST');
        if (!k.configured) throw new ApiError(409, '服务端没配飞书应用或知识库编号，不能同步');
        // 大的知识库要跑几分钟，不让页面等着
        void k.sync().catch(e => console.error(`知识库同步出错：${(e as Error).message}`));
        send(res, 202, await stateOf(pool, k));
      } else {
        allow('GET');
        send(res, 200, await stateOf(pool, k));
      }
    } else return false;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    send(res, e.status, { error: e.message });
  }
  return true;
}
