// v4.0 从飞书收录（PRD v4.0 第 5.6 节，issue #128）：Agent 写候选，收录人在「我的资源」里改好、确认，才写成资源草稿、收藏或问答。
// 平台不发飞书消息：上架后要通知原作者的，由 Agent 来取（/agent/notices），发完回报。
// 收录人和原作者用飞书编号认，open_id、union_id 都行：同一个人在不同应用里 open_id 不同，Agent 和平台不是同一个应用时要给 union_id。
import type http from 'node:http';
import type pg from 'pg';
import { send } from '../http.ts';
import { allow, bad, type Body, bodyOf, text } from './input.ts';
import { ApiError, favoriteIn, insertResource, isAuthor, tx } from './resources.ts';
import type { Member } from './session.ts';

const DESTINATIONS = ['favorite', 'share', 'faq', 'experience'] as const;
type Destination = (typeof DESTINATIONS)[number];
function destinationOf(body: Body): Destination {
  const d = DESTINATIONS.find(x => x === body.destination);
  if (!d) throw bad(`去向只能是 ${DESTINATIONS.join('、')}`);
  return d;
}

/* ---------- Agent ---------- */

/** 通过密钥认出来的 Agent；tenant 是生成密钥的人所在企业，只能给同企业的人写 */
export interface AgentKey { id: string; name: string; tenant: string }

async function addCapture(pool: pg.Pool, key: AgentKey, b: Body) {
  const destination = destinationOf(b);
  const collector = text(b, 'collectorId', '收录人', 100, true);
  const { rows: people } = await pool.query<{ id: string; is_admin: boolean }>(
    'select id, is_admin from member where (open_id = $1 or union_id = $1) and tenant_key = $2 and disabled_at is null', [collector, key.tenant]);
  if (!people[0]) throw new ApiError(404, '收录人还没登录过平台，请先让他用飞书登录一次');
  const messageUrl = text(b, 'messageUrl', '原消息链接', 2000, true);
  if (!/^https?:\/\//.test(messageUrl)) throw bad('原消息链接要以 http:// 或 https:// 开头');
  const target = text(b, 'resourceId', '资源编号', 36) || null;
  if (target) {
    const seen = await pool.query('select 1 from resource where id = $1 and (status = $2 or owner_id = $3)', [target, 'published', people[0].id]);
    if (!seen.rowCount) throw new ApiError(404, '平台上没有这个资源，或收录人看不到');
  }
  const values = [
    key.name, text(b, 'externalId', '编号', 200, true), key.id, text(b, 'model', '模型', 100), people[0].id, messageUrl,
    text(b, 'authorName', '原作者名字', 100, true), text(b, 'authorId', '原作者', 100, true), destination,
    text(b, 'title', '标题', 5000), text(b, 'summary', '一句话介绍', 300), text(b, 'content', '正文', 50000, !target), target,
  ];
  const { rows } = await pool.query<{ id: string; status: string; created: boolean }>(
    `insert into capture (agent_name, external_id, key_id, model, collector_id, message_url, author_name, author_feishu_id, destination, title, summary, content, target_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     on conflict (agent_name, external_id) do update set key_id = excluded.key_id, model = excluded.model, message_url = excluded.message_url,
       author_name = excluded.author_name, author_feishu_id = excluded.author_feishu_id, destination = excluded.destination,
       title = excluded.title, summary = excluded.summary, content = excluded.content, target_id = excluded.target_id
       where capture.status = 'pending' and capture.collector_id = excluded.collector_id
     returning id, status, (xmax = 0) as created`,
    values,
  );
  // 已经确认过、不要了，或编号是别人那条的：不改
  if (!rows[0]) throw new ApiError(409, '这个编号的收录已经处理过了，或属于另一位收录人');
  return { status: rows[0].created ? 201 : 200, body: { id: rows[0].id, path: '/v4/me?tab=captures' } };
}

/** 已上架、署了别人名字、还没通知过原作者的 */
const NOTICES = `from resource r join member o on o.id = r.owner_id
  where r.author_feishu_id is not null and r.status = 'published' and r.author_notified_at is null and o.tenant_key = $1`;

/** 处理了返回 true；密钥已在 qa.ts 的 handleAgent 里认过 */
export async function agentCaptures(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, key: AgentKey): Promise<boolean> {
  if (url.pathname === '/api/v4/agent/captures') {
    allow(req, 'POST');
    const done = await addCapture(pool, key, await bodyOf(req));
    send(res, done.status, done.body);
  } else if (url.pathname === '/api/v4/agent/notices') {
    if (req.method === 'POST') {
      const b = await bodyOf(req);
      const done = await pool.query(`update resource set ${b.failed === true ? 'author_notify_failed_at' : 'author_notified_at'} = now() where id in (select r.id ${NOTICES} and r.id = $2)`,
        [key.tenant, text(b, 'resourceId', '资源编号', 36, true)]);
      if (!done.rowCount) throw new ApiError(404, '没有这条待通知，可能已经通知过或已下架');
      send(res, 200, { ok: true });
    } else {
      allow(req, 'GET');
      // Agent 说发不到的隔一天再给，免得占满这 50 条；回报「已通知」不受这个限制
      const { rows } = await pool.query(
        `select r.id as "resourceId", r.title, r.author_feishu_id as "authorId", r.author_name as "authorName", o.name as "collectorName",
                r.published_at as "publishedAt", '/v4/share/' || r.id as path ${NOTICES}
            and (r.author_notify_failed_at is null or r.author_notify_failed_at < now() - interval '1 day') order by r.published_at limit 50`, [key.tenant]);
      send(res, 200, { notices: rows });
    }
  } else return false;
  return true;
}

/* ---------- 收录人 ---------- */

type Row = {
  id: string; agent_name: string; model: string; key_id: string; message_url: string; author_name: string; author_feishu_id: string; destination: Destination;
  title: string; summary: string; content: string; target_id: string | null; target_title: string | null; status: string; created_at: Date;
};

async function listPending(pool: pg.Pool, m: Member) {
  const { rows } = await pool.query<Row>(
    `select c.*, r.title as target_title from capture c left join resource r on r.id = c.target_id
      where c.collector_id = $1 and c.status = 'pending' order by c.created_at desc, c.id limit 100`, [m.id]);
  return rows.map(r => ({
    id: r.id, agent: r.agent_name, model: r.model, messageUrl: r.message_url, authorName: r.author_name, destination: r.destination,
    title: r.title, summary: r.summary, content: r.content, target: r.target_id ? { id: r.target_id, title: r.target_title } : null, createdAt: r.created_at,
  }));
}

/** 锁住自己的一条待确认；别人的当不存在 */
async function lockMine(c: pg.PoolClient, m: Member, id: string): Promise<Row> {
  const { rows } = await c.query<Row>('select * from capture where id = $1 and collector_id = $2 for update', [id, m.id]);
  if (!rows[0]) throw new ApiError(404, '没有这条收录');
  if (rows[0].status !== 'pending') throw new ApiError(409, '这条已经处理过了');
  return rows[0];
}

/** 确认：按收录人改过的内容写到去向对应的地方，返回写成了什么 */
async function confirm(pool: pg.Pool, m: Member, id: string, b: Body) {
  const destination = destinationOf(b);
  return tx(pool, async c => {
    const cap = await lockMine(c, m, id);
    let resourceId: string | null = null;
    let qaId: string | null = null;
    if (destination === 'favorite' && cap.target_id) {
      resourceId = cap.target_id;
      await favoriteIn(c, m, resourceId);
    } else if (destination === 'faq') {
      const { rows } = await c.query<{ id: string }>(
        `insert into qa_entry (agent_name, external_id, key_id, model, question, answer, sources, asked_at, collected_by, author_name)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
        [cap.agent_name, `capture:${cap.id}`, cap.key_id, cap.model, text(b, 'title', '问题', 5000, true), text(b, 'content', '答案', 20000, true),
          JSON.stringify([{ title: '飞书原消息', url: cap.message_url }]), cap.created_at, m.id, cap.author_name],
      );
      qaId = rows[0].id;
    } else {
      const tags = b.tags ?? [];
      if (!Array.isArray(tags) || tags.some(t => typeof t !== 'string') || new Set(tags).size > 3) throw bad('用途标签最多选 3 个');
      const own = await isAuthor(c, m, cap.author_feishu_id);
      resourceId = await insertResource(c, m, 'prompt', {
        title: text(b, 'title', '标题', 100, true), summary: text(b, 'summary', '一句话介绍', 300, true), tags: [...new Set(tags as string[])], original: false,
      }, {
        content: text(b, 'content', '正文', 50000, true), exampleInput: '', exampleOutput: text(b, 'exampleOutput', '效果样例', 20000), changelog: '', package: null,
      }, own ? null : { name: cap.author_name, feishuId: cap.author_feishu_id });
      if (destination === 'favorite') await favoriteIn(c, m, resourceId);
    }
    await c.query(`update capture set status = 'confirmed', decided_at = now(), destination = $2, resource_id = $3, qa_id = $4 where id = $1`, [id, destination, resourceId, qaId]);
    return { resourceId, qaId };
  });
}

/** 处理了返回 true；调用前已确认登录 */
export async function handleCaptures(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, member: Member): Promise<boolean> {
  const one = url.pathname.match(/^\/api\/v4\/captures\/([0-9a-f-]{36})\/(confirm|dismiss)$/);
  if (url.pathname !== '/api/v4/captures' && !one) return false;
  try {
    if (!one) {
      allow(req, 'GET');
      send(res, 200, { captures: await listPending(pool, member) });
    } else if (one[2] === 'confirm') {
      allow(req, 'POST');
      send(res, 200, await confirm(pool, member, one[1], await bodyOf(req)));
    } else {
      allow(req, 'POST');
      await tx(pool, async c => {
        await lockMine(c, member, one[1]);
        await c.query(`update capture set status = 'dismissed', decided_at = now() where id = $1`, [one[1]]);
      });
      send(res, 200, { ok: true });
    }
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    send(res, e.status, { error: e.message });
  }
  return true;
}
