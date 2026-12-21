// v4.0 知识库卡片（PRD v4.0 第 4.3、5.3 节，issue #127）：从飞书知识库同步，成员浏览和搜索，点开跳飞书。
// 收哪些：只收全员可见的空间。快捷方式不收（可能指向私有文档）；应用没有权限的子树不收。
// 只存标题、一句摘要、链接、空间、主题，正文读完就丢。同步中途失败保留上次的卡片，只有空间不再公开时先删。
import type http from 'node:http';
import type pg from 'pg';
import { send } from '../http.ts';
import { hasWords, offsetOf, wordsOf } from './paging.ts';
import { ApiError, tx } from './resources.ts';
import type { Member } from './session.ts';
import { type WikiClient, WikiError, type WikiNode, type WikiSpace } from './wiki.ts';

const SUMMARY_MAX = 100;
const LIMIT = 48;
const EVERY_MS = 6 * 3600_000;
const RETRY_MS = 3600_000;

/** 一句摘要：正文里第一段像样的话（不是标题、不是一两个字的小标题），太长就截断 */
export function summaryOf(text: string, title: string): string {
  const lines = text.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l && l !== title);
  const line = lines.find(l => l.length >= 10) ?? lines[0] ?? '';
  return line.length > SUMMARY_MAX ? `${line.slice(0, SUMMARY_MAX - 1)}…` : line;
}

type Card = WikiNode & { topic: string };

/** 一层层往下走；主题是上级节点的标题 */
async function walk(wiki: WikiClient, spaceId: string): Promise<Card[]> {
  const cards: Card[] = [];
  const seen = new Set<string>();
  const queue = [{ token: '', title: '' }];
  for (let at = queue.shift(); at; at = queue.shift()) {
    let nodes: WikiNode[];
    try {
      nodes = await wiki.children(spaceId, at.token);
    } catch (e) {
      if (e instanceof WikiError && e.denied) continue;
      throw e;
    }
    for (const n of nodes) {
      if (n.isShortcut || seen.has(n.token)) continue;
      seen.add(n.token);
      if (n.title) cards.push({ ...n, topic: at.title });
      if (n.hasChild) queue.push({ token: n.token, title: n.title });
    }
  }
  return cards;
}

/** 同步一遍，返回要告诉管理者的话（没有就是空） */
async function syncAll(pool: pg.Pool, wiki: WikiClient, onSpaces: (all: WikiSpace[]) => void): Promise<string> {
  const all = await wiki.spaces();
  onSpaces(all);
  const spaces = all.filter(s => s.isPublic);
  await pool.query('delete from knowledge_card where not (space_id = any ($1::text[]))', [spaces.map(s => s.id)]);
  let canRead = true;
  let unread = 0;
  for (const space of spaces) {
    const cards = await walk(wiki, space.id);
    const { rows } = await pool.query<{ node_token: string; summary: string; summary_of: Date | null }>(
      'select node_token, summary, summary_of from knowledge_card where space_id = $1', [space.id]);
    const old = new Map(rows.map(r => [r.node_token, r]));
    const ready: (Card & { summary: string; summaryOf: Date | null })[] = [];
    for (const c of cards) {
      const had = old.get(c.token);
      const row = { ...c, summary: had?.summary ?? '', summaryOf: had?.summary_of ?? null };
      // 只有新版文档能读文字；没改过的不重读
      if (c.kind === 'docx' && c.docToken && c.editedAt && row.summaryOf?.getTime() !== c.editedAt.getTime()) {
        if (canRead) {
          try {
            row.summary = summaryOf(await wiki.text(c.docToken), c.title);
            row.summaryOf = c.editedAt;
          } catch (e) {
            if (!(e instanceof WikiError)) throw e;
            if (e.noScope) canRead = false;
            // 应用已经读不了的文档，旧摘要也不留
            if (e.denied) Object.assign(row, { summary: '', summaryOf: null });
          }
        }
        if (row.summaryOf?.getTime() !== c.editedAt.getTime()) unread++;
      }
      ready.push(row);
    }
    await tx(pool, async c => {
      // 从别的空间挪过来的也先删，免得撞编号
      await c.query('delete from knowledge_card where space_id = $1 or node_token = any ($2::text[])', [space.id, ready.map(r => r.token)]);
      for (const r of ready) {
        await c.query(
          `insert into knowledge_card (node_token, space_id, space_name, title, url, summary, topic, kind, edited_at, summary_of)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [r.token, space.id, space.name.slice(0, 200), r.title.slice(0, 500), r.url, r.summary, r.topic.slice(0, 500), r.kind, r.editedAt, r.summaryOf],
        );
      }
    });
  }
  if (!canRead) return '飞书应用没开读文档的权限，卡片暂时没有摘要';
  return unread ? `${unread} 篇文档没读到摘要，下次再试` : '';
}

export interface Knowledge {
  /** 配了飞书应用才能同步 */
  readonly configured: boolean;
  readonly running: boolean;
  /** 同步一遍；正在跑就等那一次 */
  sync(): Promise<void>;
  /** 定时跑：成功后每 6 小时一次，失败后隔 1 小时。返回停止的办法 */
  schedule(): () => void;
}

export function createKnowledge(pool: pg.Pool, wiki: WikiClient | null): Knowledge {
  let job: Promise<void> | null = null;

  async function run() {
    let seen = 0;
    let open = 0;
    let ok = false;
    let message: string;
    try {
      message = await syncAll(pool, wiki!, all => { seen = all.length; open = all.filter(s => s.isPublic).length; });
      ok = true;
    } catch (e) {
      message = e instanceof WikiError ? e.message : '同步出错，原因在后端日志里';
      console.error(`知识库没同步成功：${(e as Error).message}`);
    }
    await pool.query(
      `insert into knowledge_sync (finished_at, ok, message, seen_spaces, public_spaces) values (now(), $1, $2, $3, $4)
       on conflict (id) do update set finished_at = excluded.finished_at, ok = excluded.ok, message = excluded.message,
         seen_spaces = excluded.seen_spaces, public_spaces = excluded.public_spaces`,
      [ok, message, seen, open],
    );
  }

  const self: Knowledge = {
    configured: wiki !== null,
    get running() { return job !== null; },
    sync() {
      if (!wiki) return Promise.resolve();
      job ??= run().finally(() => { job = null; });
      return job;
    },
    schedule() {
      const tick = async () => {
        const { rows } = await pool.query<{ finished_at: Date; ok: boolean }>('select finished_at, ok from knowledge_sync');
        if (!rows[0] || Date.now() - rows[0].finished_at.getTime() >= (rows[0].ok ? EVERY_MS : RETRY_MS)) await self.sync();
      };
      const safely = () => void tick().catch(e => console.error(`知识库定时同步出错：${(e as Error).message}`));
      if (!wiki) return () => {};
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
  const { rows } = await pool.query(
    'select finished_at as "finishedAt", ok, message, seen_spaces as "seenSpaces", public_spaces as "publicSpaces" from knowledge_sync');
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
        if (!k.configured) throw new ApiError(409, '服务端没配飞书应用，不能同步');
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
