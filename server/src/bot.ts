// 带教机器人接口最小版（亚古兽，PRD 第 14、15.2、15.5 节；issue #17）：
// - 管理区密钥签发、吊销与状态查询（只存 SHA-256 哈希，不返回明文；签发时只返回一次）；
// - Bearer 密钥认证（吊销后立即失效），越权或认证失败写进 event_log（来源 bot，不记录密钥明文）；
// - GET /bot/v1/me/context：某位成员当前的工作上下文（站、培养节点、项目与里程碑）。
import { createHash, randomBytes } from 'node:crypto';
import type http from 'node:http';
import type pg from 'pg';
import { type Actor, authorize, BOT_SCOPES, type BotScope } from './authorize.ts';
import { CommandError, ids, text } from './commands/kit.ts';
import { projectMentor } from './mentor.ts';
import { blockedSql, currentMilestone, currentStation, menteeIds, q, userName } from './views/shared.ts';

export const DEFAULT_BOT_CLIENT_KEY = 'agumon';
export const DEFAULT_BOT_CLIENT_NAME = '亚古兽（常浩的企业分身）';

export interface BotClientStatus {
  clientKey: string;
  name: string;
  keyConfigured: boolean;
  activeClientId: string | null;
  scopes: BotScope[];
  memberIds: string[] | null;
  issuedAt: string | null;
  lastCalledAt: string | null;
}

export const hashBotKey = (token: string): string => createHash('sha256').update(token, 'utf8').digest('hex');

export const generateBotKey = (): string => `th_bot_${randomBytes(32).toString('hex')}`;

export function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return m ? m[1] : null;
}

function needAdmin(actor: Actor | null) {
  const gate = authorize(actor, { kind: 'admin' });
  if (!gate.ok) throw new CommandError(gate.status, gate.reason);
}

function parseScopes(raw: unknown): BotScope[] {
  if (raw === undefined || raw === null) return [...BOT_SCOPES];
  if (!Array.isArray(raw) || raw.some(x => typeof x !== 'string')) {
    throw new CommandError(400, '「权限范围」应为文字列表');
  }
  const unique = [...new Set(raw as string[])];
  if (!unique.length) throw new CommandError(400, '请至少勾选一项权限范围');
  const invalid = unique.filter(s => !(BOT_SCOPES as readonly string[]).includes(s));
  if (invalid.length) throw new CommandError(400, `不支持的权限范围：${invalid.join('、')}`);
  return unique as BotScope[];
}

async function parseMemberIds(tx: pg.PoolClient, raw: unknown): Promise<string[] | null> {
  if (raw === undefined || raw === null) return null;
  const list = ids({ memberIds: raw }, 'memberIds', '成员范围');
  if (!list.length) throw new CommandError(400, '「成员范围」传列表时至少包含一位成员，不限成员请省略或传 null');
  const { rows } = await tx.query<{ id: string }>('select id from app_user where id = any($1) and stopped_at is null', [list]);
  const found = new Set(rows.map(r => r.id));
  const missing = list.filter(id => !found.has(id));
  if (missing.length) throw new CommandError(400, `这些成员不存在或已停用：${missing.join('、')}`);
  return list;
}

async function statusOfClient(db: pg.Pool | pg.PoolClient, clientKey: string, fallbackName: string): Promise<BotClientStatus> {
  const { rows } = await db.query<{
    id: string;
    client_key: string;
    name: string;
    scopes: BotScope[];
    member_ids: string[] | null;
    issued_at: Date;
    last_called_at: Date | null;
  }>(
    `select id, client_key, name, scopes, member_ids, issued_at, last_called_at
     from bot_client where client_key = $1 and revoked_at is null limit 1`,
    [clientKey],
  );
  const active = rows[0];
  if (active) {
    return {
      clientKey: active.client_key,
      name: active.name,
      keyConfigured: true,
      activeClientId: active.id,
      scopes: active.scopes,
      memberIds: active.member_ids,
      issuedAt: active.issued_at.toISOString(),
      lastCalledAt: active.last_called_at ? active.last_called_at.toISOString() : null,
    };
  }
  const latest = (await db.query<{ name: string; last_called_at: Date | null }>(
    'select name, last_called_at from bot_client where client_key = $1 order by issued_at desc limit 1',
    [clientKey],
  )).rows[0];
  return {
    clientKey,
    name: latest?.name ?? fallbackName,
    keyConfigured: false,
    activeClientId: null,
    scopes: [],
    memberIds: null,
    issuedAt: null,
    lastCalledAt: latest?.last_called_at ? latest.last_called_at.toISOString() : null,
  };
}

/** 管理区「AI 与接入」：列出接入方密钥状态（只给已配置/未配置，不给密钥明文或哈希） */
export async function listBotClients(pool: pg.Pool, actor: Actor | null): Promise<BotClientStatus[]> {
  needAdmin(actor);
  const { rows } = await pool.query<{ client_key: string }>('select distinct client_key from bot_client order by client_key');
  const keys = [DEFAULT_BOT_CLIENT_KEY, ...rows.map(r => r.client_key).filter(k => k !== DEFAULT_BOT_CLIENT_KEY)];
  return Promise.all(keys.map(k => statusOfClient(pool, k, k === DEFAULT_BOT_CLIENT_KEY ? DEFAULT_BOT_CLIENT_NAME : k)));
}

async function lockBotClientKey(tx: pg.PoolClient, clientKey: string): Promise<void> {
  await tx.query("select pg_advisory_xact_lock(hashtext('bot_client:' || $1))", [clientKey]);
}

/** 管理区「AI 与接入」：签发新密钥（若已有生效密钥则同事务吊销旧密钥）；明文只返回这一次 */
export async function issueBotKey(
  pool: pg.Pool,
  actor: Actor | null,
  input: Record<string, unknown>,
): Promise<{ client: BotClientStatus; token: string }> {
  needAdmin(actor);
  const clientKey = text(input, 'clientKey', '接入方标识', false) ?? DEFAULT_BOT_CLIENT_KEY;
  const explicitName = text(input, 'name', '接入方名称', false);
  const explicitScopes = input.scopes === undefined || input.scopes === null ? null : parseScopes(input.scopes);

  const hasExpected = Object.hasOwn(input, 'expectedActiveClientId');
  let expectedActiveClientId: string | null | undefined;
  if (hasExpected) {
    const rawExpected = input.expectedActiveClientId;
    if (rawExpected === null) {
      expectedActiveClientId = null;
    } else if (typeof rawExpected === 'string' && rawExpected.trim() !== '') {
      expectedActiveClientId = rawExpected.trim();
    } else {
      throw new CommandError(400, '「预期生效密钥编号」应为 null 或非空文字');
    }
  }

  const tx = await pool.connect();
  try {
    await tx.query('begin');
    await lockBotClientKey(tx, clientKey);
    const activeRows = (await tx.query<{ id: string; name: string; scopes: BotScope[]; member_ids: string[] | null }>(
      'select id, name, scopes, member_ids from bot_client where client_key = $1 and revoked_at is null for update',
      [clientKey],
    )).rows;
    const currentActive = activeRows[0] ?? null;

    if (hasExpected) {
      if (expectedActiveClientId === null && currentActive !== null) {
        throw new CommandError(409, '该接入方已有生效密钥，请刷新状态后确认轮换');
      }
      if (typeof expectedActiveClientId === 'string' && currentActive?.id !== expectedActiveClientId) {
        throw new CommandError(409, '生效密钥状态已变化，请刷新后再操作');
      }
    }

    const name = explicitName ?? currentActive?.name ?? (clientKey === DEFAULT_BOT_CLIENT_KEY ? DEFAULT_BOT_CLIENT_NAME : clientKey);
    const scopes: BotScope[] = explicitScopes ?? (currentActive ? [...currentActive.scopes] : [...BOT_SCOPES]);
    const hasMemberIds = Object.hasOwn(input, 'memberIds') && input.memberIds !== undefined;
    const memberIds = hasMemberIds
      ? await parseMemberIds(tx, input.memberIds)
      : (currentActive?.member_ids ?? null);

    const prev = await tx.query<{ id: string }>(
      'update bot_client set revoked_by = $2, revoked_at = now() where client_key = $1 and revoked_at is null returning id',
      [clientKey, actor!.id],
    );
    const token = generateBotKey();
    const keyHash = hashBotKey(token);
    const { rows } = await tx.query<{ id: string; issued_at: Date }>(
      `insert into bot_client (client_key, name, key_hash, scopes, member_ids, issued_by)
       values ($1, $2, $3, $4, $5, $6) returning id, issued_at`,
      [clientKey, name, keyHash, scopes, memberIds, actor!.id],
    );
    const created = rows[0];
    await tx.query(
      `insert into event_log (type, subject_type, subject_id, actor_id, source, payload)
       values ('bot.key_issued', 'bot_client', $1, $2, 'web', $3)`,
      [created.id, actor!.id, JSON.stringify({ clientKey, name, scopes, memberIds, revokedPreviousIds: prev.rows.map(r => r.id) })],
    );
    const client = await statusOfClient(tx, clientKey, name);
    await tx.query('commit');
    return { client, token };
  } catch (e) {
    await tx.query('rollback');
    throw e;
  } finally {
    tx.release();
  }
}

/** 管理区「AI 与接入」：吊销密钥，吊销后立即失效 */
export async function revokeBotKey(
  pool: pg.Pool,
  actor: Actor | null,
  input: Record<string, unknown>,
): Promise<{ client: BotClientStatus; revokedCount: number }> {
  needAdmin(actor);
  const clientId = text(input, 'clientId', '密钥编号', false);
  const clientKey = text(input, 'clientKey', '接入方标识', false) ?? DEFAULT_BOT_CLIENT_KEY;

  const tx = await pool.connect();
  try {
    await tx.query('begin');
    let targetKey = clientKey;
    if (clientId) {
      const lookup = (await tx.query<{ client_key: string }>('select client_key from bot_client where id = $1', [clientId])).rows[0];
      if (lookup) targetKey = lookup.client_key;
    }
    // 与签发/轮换获取同一把接入方事务锁，确保并发轮换与按接入方吊销严格串行化，不会漏掉刚签发的新密钥
    await lockBotClientKey(tx, targetKey);
    const res = clientId
      ? await tx.query<{ id: string; client_key: string; name: string }>(
          'update bot_client set revoked_by = $2, revoked_at = now() where id = $1 and revoked_at is null returning id, client_key, name',
          [clientId, actor!.id],
        )
      : await tx.query<{ id: string; client_key: string; name: string }>(
          'update bot_client set revoked_by = $2, revoked_at = now() where client_key = $1 and revoked_at is null returning id, client_key, name',
          [clientKey, actor!.id],
        );
    for (const row of res.rows) {
      await tx.query(
        `insert into event_log (type, subject_type, subject_id, actor_id, source, payload)
         values ('bot.key_revoked', 'bot_client', $1, $2, 'web', $3)`,
        [row.id, actor!.id, JSON.stringify({ clientKey: row.client_key, name: row.name })],
      );
    }
    if (res.rows[0]?.client_key) targetKey = res.rows[0].client_key;
    const client = await statusOfClient(tx, targetKey, targetKey === DEFAULT_BOT_CLIENT_KEY ? DEFAULT_BOT_CLIENT_NAME : targetKey);
    await tx.query('commit');
    return { client, revokedCount: res.rows.length };
  } catch (e) {
    await tx.query('rollback');
    throw e;
  } finally {
    tx.release();
  }
}

/** 在业务事务内复核机器人密钥仍处于生效态，并加 FOR SHARE 锁与吊销/轮换串行化 */
export async function verifyBotInTx(tx: pg.PoolClient, actor: Actor): Promise<void> {
  if (!actor.bot) return;
  const { rows } = await tx.query<{
    revoked_at: Date | null;
    issuer_stopped_at: Date | null;
  }>(
    `select b.revoked_at, u.stopped_at as issuer_stopped_at
     from bot_client b join app_user u on u.id = b.issued_by
     where b.id = $1
     for share of b`,
    [actor.bot.clientId],
  );
  const row = rows[0];
  if (!row) throw new CommandError(401, '机器人接口密钥无效');
  if (row.revoked_at !== null) throw new CommandError(401, '机器人接口密钥已吊销');
  if (row.issuer_stopped_at !== null) throw new CommandError(401, '签发该密钥的账号已停用');
}

export type BotAuthResult =
  | { ok: true; actor: Actor }
  | { ok: false; status: 401; reason: string; clientId: string | null; clientKey: string | null; actorId: string | null };

/** 校验 Authorization: Bearer <token>，通过时刷新最近调用时间并构造带 bot 上下文的 Actor */
export async function authenticateBot(pool: pg.Pool, req: http.IncomingMessage): Promise<BotAuthResult> {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    return { ok: false, status: 401, reason: '缺少机器人接口密钥', clientId: null, clientKey: null, actorId: null };
  }
  const keyHash = hashBotKey(token);
  const { rows } = await pool.query<{
    id: string;
    client_key: string;
    scopes: BotScope[];
    member_ids: string[] | null;
    issued_by: string;
    revoked_at: Date | null;
    issuer_name: string;
    issuer_role: Actor['role'];
    issuer_is_admin: boolean;
    issuer_stopped_at: Date | null;
  }>(
    `select b.id, b.client_key, b.scopes, b.member_ids, b.issued_by, b.revoked_at,
            u.name as issuer_name, u.role as issuer_role, u.is_admin as issuer_is_admin, u.stopped_at as issuer_stopped_at
     from bot_client b join app_user u on u.id = b.issued_by
     where b.key_hash = $1`,
    [keyHash],
  );
  const row = rows[0];
  if (!row) {
    return { ok: false, status: 401, reason: '机器人接口密钥无效', clientId: null, clientKey: null, actorId: null };
  }
  if (row.revoked_at !== null) {
    return { ok: false, status: 401, reason: '机器人接口密钥已吊销', clientId: row.id, clientKey: row.client_key, actorId: row.issued_by };
  }
  if (row.issuer_stopped_at !== null) {
    return { ok: false, status: 401, reason: '签发该密钥的账号已停用', clientId: row.id, clientKey: row.client_key, actorId: row.issued_by };
  }
  const touched = await pool.query('update bot_client set last_called_at = now() where id = $1 and revoked_at is null returning id', [row.id]);
  if (!touched.rowCount) {
    return { ok: false, status: 401, reason: '机器人接口密钥已吊销', clientId: row.id, clientKey: row.client_key, actorId: row.issued_by };
  }
  return {
    ok: true,
    actor: {
      id: row.issued_by,
      name: row.issuer_name,
      role: row.issuer_role,
      isAdmin: row.issuer_is_admin,
      bot: {
        clientId: row.id,
        clientKey: row.client_key,
        scopes: row.scopes,
        memberIds: row.member_ids,
      },
    },
  };
}

/** 越权或认证失败调用写入事件日志（PRD 15.5；独立于业务事务，确保回滚后仍留痕；绝不记录密钥明文） */
export async function recordBotDenied(
  pool: pg.Pool,
  info: {
    status: 401 | 403;
    method: string;
    path: string;
    reason: string;
    clientId: string | null;
    clientKey: string | null;
    actorId: string | null;
    personId?: string | null;
    requiredScope?: string;
    scopes?: string[];
  },
): Promise<void> {
  await pool.query(
    `insert into event_log (type, subject_type, subject_id, person_id, actor_id, source, payload)
     values ($1, 'bot_client', $2, $3, $4, 'bot', $5)`,
    [
      info.status === 401 ? 'bot.unauthorized' : 'bot.forbidden',
      info.clientId ?? 'unknown',
      info.personId ?? null,
      info.actorId,
      JSON.stringify({
        method: info.method,
        path: info.path,
        status: info.status,
        reason: info.reason,
        clientKey: info.clientKey,
        requiredScope: info.requiredScope ?? null,
        scopes: info.scopes ?? null,
      }),
    ],
  );
}

/**
 * GET /bot/v1/me/context：某位成员当前的工作上下文（站、培养节点、项目与里程碑）。
 * 查询参数：userId 或 feishuOpenId；经过统一授权入口（context:read 权限 + 成员范围）。
 */
export async function readMemberContext(pool: pg.Pool, actor: Actor, params: URLSearchParams) {
  const coarse = authorize(actor, { kind: 'read', botScope: 'context:read' });
  if (!coarse.ok) throw new CommandError(coarse.status, coarse.reason);

  const userId = params.get('userId')?.trim() || null;
  const openId = params.get('feishuOpenId')?.trim() || null;
  if (!userId && !openId) throw new CommandError(400, '请提供 userId 或 feishuOpenId 查询参数');

  const tx = await pool.connect();
  try {
    await tx.query('begin');
    if (actor.bot) await verifyBotInTx(tx, actor);

    const [member] = await q<{
      id: string;
      name: string;
      role: 'trainee' | 'mentor';
      isAdmin: boolean;
      feishuOpenId: string | null;
      cohortId: string | null;
      cohortName: string | null;
      joinedOn: string | null;
    }>(
      tx,
      `select u.id, u.name, u.role, u.is_admin as "isAdmin", u.feishu_open_id as "feishuOpenId",
              u.cohort_id as "cohortId", c.name as "cohortName", to_char(u.joined_on, 'YYYY-MM-DD') as "joinedOn"
       from app_user u left join cohort c on c.id = u.cohort_id
       where u.stopped_at is null and ${userId ? 'u.id = $1' : 'u.feishu_open_id = $1'}`,
      [userId ?? openId],
    );
    if (!member) throw new CommandError(404, '没有这个成员');
    if (userId && openId && member.feishuOpenId !== openId) {
      throw new CommandError(400, 'userId 与 feishuOpenId 指向的不是同一位成员');
    }

    const fine = authorize(actor, { kind: 'read', traineeIds: [member.id], botScope: 'context:read' });
    if (!fine.ok) throw new CommandError(fine.status, fine.reason);

    let result: Record<string, unknown>;
    if (member.role === 'trainee') {
      const station = await currentStation(tx, member.id);
      const [p] = await q<{ id: string }>(
        tx,
        'select p.id from personal_path p join cohort c on c.id = p.cohort_id where p.user_id = $1 order by c.start_date desc limit 1',
        [member.id],
      );
      const trainingNodes = p
        ? (await q<Record<string, unknown> & { stationId: string | null }>(
            tx,
            `select t.id, t.name, t.status, t.output, t.station_id as "stationId", s.no as "stationNo",
                    md.name as "stationModule", st.no as "stageNo", st.name as stage,
                    t.open_at as "openAt", t.due_at as "dueAt", t.in_project as "inProject",
                    t.project_id as "projectId", pj.name as "projectName"
             from task_instance t
             left join personal_module s on s.id = t.station_id
             left join module md on md.id = s.module_id
             left join stage st on st.id = md.stage_id
             left join project pj on pj.id = t.project_id
             where t.path_id = $1 order by t.due_at, t.id`,
            [p.id],
          )).map(n => ({ ...n, inCurrentStation: Boolean(station && n.stationId === station.id) }))
        : [];

      const projRows = await q<{ id: string; name: string; goal: string; status: string; memberRole: string }>(
        tx,
        `select p.id, p.name, p.goal, p.status, pm.role as "memberRole"
         from project p join project_member pm on pm.project_id = p.id
         where pm.trainee_id = $1
         order by case p.status when 'active' then 0 when 'draft' then 1 else 2 end, (pm.role = 'lead') desc, p.created_at, p.id`,
        [member.id],
      );
      const projects = await Promise.all(projRows.map(async pr => {
        const milestones = await q(
          tx,
          `select m.id, m.name, m.goal, m.status, m.due_at as "dueAt", m.original_due_at as "originalDueAt", ${blockedSql('m.id')} as blocked
           from milestone m where m.project_id = $1 order by m.due_at, m.id`,
          [pr.id],
        );
        return {
          ...pr,
          mentor: await userName(tx, await projectMentor(tx, pr.id)),
          currentMilestone: await currentMilestone(tx, pr.id),
          milestones,
        };
      }));

      result = {
        member,
        currentStation: station,
        trainingNodes,
        projects,
      };
    } else {
      // 带教视角：返回所带管培生及其项目上下文（如密钥限成员，按成员范围裁剪；不含待办行动）
      const allMentees = await menteeIds(tx, member.id);
      const allowedMentees = actor.bot?.memberIds ? allMentees.filter(id => actor.bot!.memberIds!.includes(id)) : allMentees;
      const mentees = await Promise.all(allowedMentees.map(async id => {
        const [u] = await q<{ id: string; name: string }>(tx, 'select id, name from app_user where id = $1', [id]);
        return { ...u, currentStation: await currentStation(tx, id) };
      }));
      const projRows = allowedMentees.length
        ? await q<{ id: string; name: string; goal: string; status: string; leadId: string; leadName: string }>(
            tx,
            `select p.id, p.name, p.goal, p.status, lm.trainee_id as "leadId", lu.name as "leadName"
             from project p join project_member lm on lm.project_id = p.id and lm.role = 'lead' join app_user lu on lu.id = lm.trainee_id
             where p.status <> 'ended' and exists (select 1 from project_member pm where pm.project_id = p.id and pm.trainee_id = any($1))
             order by case p.status when 'active' then 0 else 1 end, p.created_at, p.id`,
            [allowedMentees],
          )
        : [];
      const projects = await Promise.all(projRows.map(async pr => {
        const milestones = await q(
          tx,
          `select m.id, m.name, m.goal, m.status, m.due_at as "dueAt", m.original_due_at as "originalDueAt", ${blockedSql('m.id')} as blocked
           from milestone m where m.project_id = $1 order by m.due_at, m.id`,
          [pr.id],
        );
        const leadVisible = !actor.bot?.memberIds || actor.bot.memberIds.includes(pr.leadId);
        return {
          ...pr,
          leadId: leadVisible ? pr.leadId : null,
          leadName: leadVisible ? pr.leadName : null,
          currentMilestone: await currentMilestone(tx, pr.id),
          milestones,
        };
      }));
      result = {
        member,
        currentStation: null,
        trainingNodes: [],
        mentees,
        projects,
      };
    }

    await tx.query('commit');
    return result;
  } catch (e) {
    await tx.query('rollback');
    throw e;
  } finally {
    tx.release();
  }
}
