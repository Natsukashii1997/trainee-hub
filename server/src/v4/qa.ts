// v4.0 问答记录、Agent 密钥、使用数据（PRD v4.0 第 5.3、5.5、7 节）。
// Agent 凭密钥写入；成员登录后能搜能看；处理结果、密钥、使用数据只给管理者。
import { randomBytes } from 'node:crypto';
import type http from 'node:http';
import type pg from 'pg';
import { readJson, send } from '../http.ts';
import { coachList, coachingReferences, isCoachOwner, saveCoach } from './coachQa.ts';
import { agentAi } from './ai.ts';
import { agentCaptures } from './captures.ts';
import { allow, bad, type Body, bodyOf, jsonOf, needAdmin, text } from './input.ts';
import { listKnowledge } from './knowledge.ts';
import { hasWords, offsetOf, wordsOf } from './paging.ts';
import { ApiError, listPublished } from './resources.ts';
import { DEMO_TENANT, type Member, sha256hex } from './session.ts';

const TOKEN_RE = /^th_agent_[A-Za-z0-9_-]{43}$/;
const LIMIT = 50;

/* ---------- Agent 写入 ---------- */

function sourcesOf(raw: unknown): { title: string; url: string }[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 20) throw bad('来源要是列表，最多 20 条');
  return raw.map(x => {
    const s = (x && typeof x === 'object' ? x : {}) as Body;
    const url = text(s, 'url', '来源链接', 2000, true);
    if (!/^https?:\/\//.test(url)) throw bad('来源链接要以 http:// 或 https:// 开头');
    return { title: text(s, 'title', '来源标题', 200) || url, url };
  });
}
function feedbackOf(raw: unknown): 'useful' | 'useless' | null {
  if (raw === undefined || raw === null) return null;
  if (raw !== 'useful' && raw !== 'useless') throw bad('反馈只能是 useful 或 useless');
  return raw;
}
/** 时间要带时区，否则北京时间会被当成别的时区 */
function timeOf(raw: unknown): Date {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}T.+(Z|[+-]\d{2}:\d{2})$/.test(raw) || Number.isNaN(Date.parse(raw))) {
    throw bad('提问时间要带时区，例如 2026-12-21T10:30:00+08:00');
  }
  return new Date(raw);
}

/** Agent 答疑前先搜：只给全员可见的，字段精简。owner 是生成密钥的人，只用来满足查询，不带他的私有内容 */
async function searchForAgent(pool: pg.Pool, url: URL, owner: string) {
  const words = wordsOf(url);
  if (!words.length) throw bad('搜索词不能为空');
  const me: Member = { id: owner, name: '', avatarUrl: null, isAdmin: false };
  const [knowledge, tools, qa] = await Promise.all([
    listKnowledge(pool, { words, limit: 8, excerpt: 2000 }), listPublished(pool, me, { words, limit: 5 }), listQa(pool, { words, limit: 5 }),
  ]);
  return {
    knowledge: knowledge.cards.map(k => ({ title: k.title, summary: k.summary, topic: k.topic, content: k.content, path: `/v4/knowledge/${k.id}` })), knowledgeTotal: knowledge.total,
    tools: tools.resources.map(r => ({ type: r.type, title: r.title, summary: r.summary, author: r.authorName, path: `/v4/share/${r.id}` })), toolTotal: tools.total,
    qa: qa.entries.map(e => ({ question: e.question, answer: e.answer.slice(0, 1000), resolution: e.resolution?.text ?? '', feedback: e.feedback, sources: e.sources, askedAt: e.askedAt })), qaTotal: qa.total,
  };
}

/** Agent 接口：不走网页登录，只认 Bearer 密钥。处理了返回 true */
export async function handleAgent(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, demo: boolean): Promise<boolean> {
  if (!url.pathname.startsWith('/api/v4/agent/')) return false;
  try {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1] ?? '';
    // 演示身份生成的密钥只在演示模式有效，和测试会话一个规矩
    // 生成密钥的人停用了、或不再是管理者，他的密钥一起失效：明文他看过
    const { rows } = await pool.query<{ id: string; name: string; tenant: string; owner: string; purpose: string }>(
      `update agent_key k set last_used_at = now() from member m
        where k.key_hash = $1 and k.revoked_at is null and m.id = k.created_by and m.disabled_at is null and m.is_admin and ($2 or m.tenant_key <> $3) returning k.id, k.name, k.purpose, m.tenant_key as tenant, m.id as owner`,
      [TOKEN_RE.test(token) ? sha256hex(token) : '', demo, DEMO_TENANT],
    );
    if (!rows[0]) throw new ApiError(401, '密钥无效或已停用');
    const key = rows[0];
    const forAi = url.pathname.startsWith('/api/v4/agent/ai/');
    if (forAi !== (key.purpose === 'ai')) throw new ApiError(403, forAi ? '这把密钥不是给 AI 助手用的' : '这把密钥只能给 AI 助手用');
    if (url.pathname === '/api/v4/agent/coach/turn') {
      allow(req,'POST');
      const data=await readJson(req,1024*1024);
      if(!data) throw bad('需要完整的问答数据');
      send(res,200,await saveCoach(pool,key,data));
    } else if (url.pathname === '/api/v4/agent/coach/standards') {
      allow(req,'GET');
      send(res,200,await coachingReferences(pool,key,url));
    } else if (url.pathname === '/api/v4/agent/search') {
      allow(req, 'GET');
      send(res, 200, await searchForAgent(pool, url, key.owner));
    } else if (url.pathname === '/api/v4/agent/qa') {
      allow(req, 'POST');
      const b = await bodyOf(req);
      if (text(b,'externalId','编号',200,true).startsWith('coach-v1-')) throw bad('编号由答疑程序保留');
      if ((await pool.query('select 1 from coach_binding where key_id=$1',[key.id])).rowCount)
        throw new ApiError(403,'请使用答疑专用接口');
      const values = [
        key.name, text(b, 'externalId', '编号', 200, true), key.id, text(b, 'model', '模型', 100), text(b, 'question', '提问', 5000, true), text(b, 'answer', '答案', 20000),
        jsonOf(sourcesOf(b.sources)), text(b, 'askerOpenId', '提问人', 100), feedbackOf(b.feedback), timeOf(b.askedAt),
      ];
      // 重写时没带反馈就保留原来的；处理结果是管理者写的，Agent 动不了
      const saved = await pool.query<{ id: string; created: boolean }>(
        `insert into qa_entry (agent_name, external_id, key_id, model, question, answer, sources, asker_open_id, feedback, asked_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         on conflict (agent_name, external_id) do update set key_id = excluded.key_id, model = excluded.model, question = excluded.question, answer = excluded.answer,
           sources = excluded.sources, asker_open_id = excluded.asker_open_id, feedback = coalesce(excluded.feedback, qa_entry.feedback),
           asked_at = excluded.asked_at, updated_at = now()
         where qa_entry.key_id = excluded.key_id
         returning id, (xmax = 0) as created`,
        values,
      );
      if (!saved.rowCount) throw new ApiError(409, '编号已被其他接入端使用');
      send(res, saved.rows[0].created ? 201 : 200, { id: saved.rows[0].id });
    } else if (url.pathname === '/api/v4/agent/qa/feedback') {
      allow(req, 'POST');
      const b = await bodyOf(req);
      const feedback = feedbackOf(b.feedback);
      const externalId = text(b, 'externalId', '编号', 200, true);
      const target = externalId.startsWith('coach-v1-') ? 'coach_entry' : 'qa_entry';
      const done = await pool.query(
        `update ${target} set feedback=$3, updated_at=now()
          where agent_name=$1 and external_id=$2 and key_id=$4
            and ($5 or exists (select 1 from coach_binding where key_id=$4 and owner_id=$6))`,
        [key.name, externalId, feedback, key.id, target==='qa_entry',key.owner]);
      if (!done.rowCount) throw new ApiError(404, '没有这条问答');
      send(res, 200, { ok: true });
    } else if (!(await agentCaptures(pool, req, res, url, key)) && !(await agentAi(pool, req, res, url, key))) throw new ApiError(404, '没有这个接口');
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    send(res, e.status, { error: e.message });
  }
  return true;
}

/* ---------- 成员看 ---------- */

type QaRow = {
  id: string; agent_name: string; model: string; question: string; answer: string; sources: { title: string; url: string }[];
  feedback: string | null; resolution: string; resolved_by: string | null; resolved_at: Date | null; asked_at: Date;
  channel: string | null; delivery: string|null; answered_at: Date|null; author_name: string; collected_by: string | null;
  asker_code: string | null; conversation: string | null;
};
const toQa = (r: QaRow) => ({
  ...(r.delivery ? { delivery:r.delivery, answeredAt:r.answered_at, channel:r.channel, askerName:r.author_name }:{}),
  // 打开追问时间线用的编号，查询里只给负责人本人（issue #198）
  ...(r.asker_code && r.conversation ? { askerId: r.asker_code, threadId: r.conversation } : {}),
  id: r.id, agent: r.agent_name, model: r.model, question: r.question, answer: r.answer, sources: r.sources, feedback: r.feedback, askedAt: r.asked_at,
  resolution: r.resolution ? { text: r.resolution, by: r.resolved_by, at: r.resolved_at } : null,
  // 从飞书收录的：原话是谁说的、谁确认的
  collected: r.collected_by ? { by: r.collected_by, author: r.author_name } : null,
});
/** reader：带教负责人本人，能多看到他自己的提问；faq：FAQ 列表，人名也能搜，本人的还连编号一起给，并按当前可见范围返回提问人名单 */
export async function listQa(pool: pg.Pool, f: { reader?: string; faq?: boolean; words?: string[]; asker?: string; id?: string; limit: number; offset?: number }) {
  const from = `from qa_audience e left join member m on m.id = e.resolved_by left join member cm on cm.id = e.collected_by
      left join coach_turn_all ct on ct.qa_id=e.id
      where (e.reader_id is null or e.reader_id=$3) and ${hasWords('$1', `concat_ws(' ', e.question, e.answer, e.resolution, case when $4 then ct.asker_name end)`)} and ($2::text is null or e.id = $2) and ($5::text is null or ct.asker_name = $5)`;
  const params = [f.words ?? [], f.id ?? null, f.reader ?? null, f.faq === true, f.asker ?? null];
  const [page, all, askers] = await Promise.all([
    pool.query<QaRow>(
      `select e.id, ct.delivery, ct.answered_at, ct.channel, e.agent_name, e.model, e.question, e.answer, e.sources, e.feedback, e.resolution, m.name as resolved_by, e.resolved_at, e.asked_at, coalesce(ct.asker_name,e.author_name) as author_name, cm.name as collected_by,
              case when $4 and ct.owner_id = $3 then ct.asker_code end as asker_code, case when $4 and ct.owner_id = $3 then ct.conversation end as conversation
         ${from} order by e.asked_at desc, e.id limit $6 offset $7`,
      [...params, f.limit, f.offset ?? 0],
    ),
    pool.query<{ n: number }>(`select count(*)::int as n ${from}`, params),
    f.faq
      ? pool.query<{ name: string }>(
        `select distinct ct.asker_name as name
           from qa_audience e join coach_turn_all ct on ct.qa_id = e.id
          where (e.reader_id is null or e.reader_id = $1) and ct.asker_name is not null and btrim(ct.asker_name) <> ''
          order by ct.asker_name`,
        [f.reader ?? null],
      )
      : Promise.resolve(null),
  ]);
  return { entries: page.rows.map(toQa), total: all.rows[0].n, ...(askers ? { askers: askers.rows.map(r => r.name) } : {}) };
}

/* ---------- 使用数据（第 7 节） ---------- */

export const recordOpen = (pool: pg.Pool, m: Member) =>
  pool.query(`insert into member_day (member_id, day) values ($1, (now() at time zone 'Asia/Shanghai')::date) on conflict do nothing`, [m.id]);

/** 最近 8 周，周一起算（北京时间）；没数据的周也给 0 */
export async function usage(pool: pg.Pool, reader?: string) {
  const week = (col: string) => `date_trunc('week', ${col} at time zone 'Asia/Shanghai')::date = w.week`;
  const { rows } = await pool.query(
    `with w as (select (date_trunc('week', now() at time zone 'Asia/Shanghai') - make_interval(weeks => n))::date as week from generate_series(0, 7) n)
     select to_char(w.week, 'YYYY-MM-DD') as week,
            (select count(distinct member_id)::int from member_day d where date_trunc('week', d.day::timestamp)::date = w.week) as opened,
            (select count(*)::int from resource_use u where ${week('u.created_at')}) as uses,
            (select count(*)::int from resource_help h where ${week('h.created_at')}) as helps,
            (select count(*)::int from resource r where ${week('r.published_at')}) as published,
            (select count(distinct owner_id)::int from resource r where ${week('r.published_at')}) as publishers,
            (select count(*)::int from qa_audience e where (e.reader_id is null or e.reader_id=$1) and ${week('e.asked_at')} and e.collected_by is null) as asked,
            (select count(*)::int from qa_audience e where (e.reader_id is null or e.reader_id=$1) and ${week('e.asked_at')} and e.feedback = 'useless') as useless
       from w order by w.week desc`, [reader ?? null],
  );
  const members = await pool.query<{ n: number }>('select count(*)::int as n from member where disabled_at is null');
  return { members: members.rows[0].n, weeks: rows };
}

/* ---------- 路由 ---------- */

const listKeys = async (pool: pg.Pool) =>
  (await pool.query(
    `select k.id, k.name, k.purpose, m.name as "createdBy", k.created_at as "createdAt", k.last_used_at as "lastUsedAt", k.revoked_at as "revokedAt",
            m.disabled_at is not null or not m.is_admin as "ownerGone"
       from agent_key k join member m on m.id = k.created_by order by k.revoked_at is not null, k.created_at desc limit 50`,
  )).rows;

/** 处理了返回 true；调用前已确认登录 */
export async function handleQa(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, member: Member): Promise<boolean> {
  const { pathname } = url;
  // 只把已验证的网页本人身份传给读取层，Agent 检索和其他管理员均无此权限。
  const reader = async () => await isCoachOwner(pool,member) ? member.id : undefined;
  const resolve = pathname.match(/^\/api\/v4\/qa\/([0-9a-f-]{36})\/resolution$/);
  const key = pathname.match(/^\/api\/v4\/admin\/agent-keys\/([0-9a-f-]{36})$/);
  try {
    if (pathname === '/api/v4/coach/records' || pathname === '/api/v4/coach/featured') {
      allow(req,'GET');
      send(res,200,await coachList(pool,member,url,pathname.endsWith('/featured')));
    } else if (pathname === '/api/v4/qa') {
      allow(req, 'GET');
      const viewer=await reader();
      const asker = url.searchParams.get('asker')?.trim() || undefined;
      send(res, 200, {...await listQa(pool, { reader:viewer, faq: true, words: wordsOf(url), asker, limit: LIMIT, offset: offsetOf(url) }),canReviewCoach:!!viewer});
    } else if (pathname === '/api/v4/search') {
      allow(req, 'GET');
      const words = wordsOf(url);
      if (!words.length) throw bad('搜索词不能为空');
      const [knowledge, tools, qa] = await Promise.all([
        listKnowledge(pool, { words, limit: 6 }), listPublished(pool, member, { words, limit: 6 }), listQa(pool, { reader:await reader(), words, limit: 6 }),
      ]);
      send(res, 200, { knowledge: knowledge.cards, knowledgeTotal: knowledge.total, tools: tools.resources, toolTotal: tools.total, qa: qa.entries, qaTotal: qa.total });
    } else if (resolve) {
      allow(req, 'PUT');
      needAdmin(member);
      const note = text(await bodyOf(req), 'text', '处理结果', 2000);
      const viewer=await reader();
      const target = (await pool.query('select 1 from coach_turn_all where qa_id=$1',[resolve[1]])).rowCount
        ? 'coach_entry' : 'qa_entry_all';
      const done = await pool.query(
        `update ${target} set resolution = $2, resolved_by = case when $2 = '' then null else $3 end, resolved_at = case when $2 = '' then null else now() end where id = $1 and exists (select 1 from qa_audience e where e.id=$1 and (e.reader_id is null or e.reader_id=$4))`,
        [resolve[1], note, member.id, viewer??null],
      );
      if (!done.rowCount) throw new ApiError(404, '没有这条问答');
      send(res, 200, { entry: (await listQa(pool, { reader:viewer, id: resolve[1], limit: 1 })).entries[0] });
    } else if (pathname === '/api/v4/admin/usage') {
      allow(req, 'GET');
      needAdmin(member);
      send(res, 200, await usage(pool,await reader()));
    } else if (pathname === '/api/v4/admin/agent-keys') {
      needAdmin(member);
      if (req.method === 'POST') {
        const body = await bodyOf(req);
        const purpose = body.purpose ?? 'feishu';
        if (purpose !== 'feishu' && purpose !== 'ai') throw bad('用途只能是 feishu 或 ai');
        const token = `th_agent_${randomBytes(32).toString('base64url')}`;
        await pool.query('insert into agent_key (name, key_hash, created_by, purpose) values ($1, $2, $3, $4)', [text(body, 'name', '名字', 50, true), sha256hex(token), member.id, purpose]);
        // 明文只在这一次返回
        send(res, 201, { token, keys: await listKeys(pool) });
      } else {
        allow(req, 'GET');
        send(res, 200, { keys: await listKeys(pool) });
      }
    } else if (key) {
      allow(req, 'DELETE');
      needAdmin(member);
      const done = await pool.query('update agent_key set revoked_at = coalesce(revoked_at, now()) where id = $1', [key[1]]);
      if (!done.rowCount) throw new ApiError(404, '没有这个密钥');
      send(res, 200, { keys: await listKeys(pool) });
    } else return false;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    send(res, e.status, { error: e.message });
  }
  return true;
}
