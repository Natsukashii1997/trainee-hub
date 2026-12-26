// 分享详情「使用示范」后台空闲调度、原子写回与所有者管理接口（issue #202）。
// 沿用 wikiAuto.ts 的「空闲拉取」设计：发布时不往 ai_task 批量塞任务，避免批量发布排队超时或挤占成员实时归类；
// AI 助手空闲时在 Wiki 与 Demo 之间轮换，一次只领一条，领到才开始计时，写回同时核对版本与请求代次。
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { type Body, jsonOf } from './input.ts';
import type { DemoSpec } from './demoSpec.ts';
import { ApiError, tx } from './resources.ts';
import type { Member } from './session.ts';

type Db = pg.Pool | pg.PoolClient;
type Plan = { wanted: string; executor: string; backup: string | null; handover: string; problem: string };

const DEMO_LOCK = 9_482_721;
export const DEMO_PER_HOUR = 40;
export const DEMO_MAX_ATTEMPTS = 3;
/** 单次 demo CLI 执行上限（毫秒）：远短于通用 170s，避免长时间占住助手影响实时归类 */
export const DEMO_TIMEOUT_MS = 45_000;
const BACKOFF_MINUTES = [2, 10, 30] as const;

/** 清理超时的 demo 占用：ai_task 已被 sweep 标失败但 resource_version.demo_req_id 还没释放时回收 */
export async function settleDemos(c: Db): Promise<void> {
  const { rows } = await c.query<{ id: string; demo_attempts: number; has_spec: boolean; demo_status: string }>(
    `select v.id, v.demo_attempts, (v.demo_spec is not null) as has_spec, v.demo_status
       from resource_version v
      where v.demo_req_id is not null
        and not exists (
          select 1 from ai_task t
           where t.feature = 'demo'
             and t.status in ('queued', 'running')
             and t.input ->> 'reqId' = v.demo_req_id
        )
      for update of v skip locked`,
  );
  for (const row of rows) {
    const mins = BACKOFF_MINUTES[Math.min(Math.max(row.demo_attempts - 1, 0), BACKOFF_MINUTES.length - 1)];
    if (row.demo_status === 'hidden') {
      await c.query('update resource_version set demo_req_id = null where id = $1', [row.id]);
    } else if (row.has_spec) {
      await c.query(`update resource_version set demo_status = 'ready', demo_req_id = null where id = $1`, [row.id]);
    } else if (row.demo_attempts >= DEMO_MAX_ATTEMPTS) {
      await c.query(`update resource_version set demo_status = 'failed', demo_req_id = null where id = $1`, [row.id]);
    } else {
      await c.query(
        `update resource_version set demo_status = 'pending', demo_req_id = null, demo_next_at = now() + $2 * interval '1 minute' where id = $1`,
        [row.id, mins],
      );
    }
  }
}

/** 助手空闲时为本租户挑 1 条符合条件的已上架最新版本入队；返回 true 表示本次排进了任务 */
export async function queueDemo(pool: pg.Pool, tenant: string, plan: Plan): Promise<boolean> {
  return tx(pool, async c => {
    if (!(await c.query<{ ok: boolean }>('select pg_try_advisory_xact_lock($1) as ok', [DEMO_LOCK])).rows[0].ok) return false;
    await settleDemos(c);
    if (plan.problem) return false;
    // 已有排队任务或已有正在跑的 demo 任务时不再多排
    if ((await c.query(`select 1 from ai_task where status = 'queued' or (feature = 'demo' and status = 'running') limit 1`)).rowCount) return false;
    const { rows: [rate] } = await c.query<{ hour: number }>(
      `select count(*)::int as hour from ai_task where feature = 'demo' and created_at > now() - interval '1 hour'`,
    );
    if (rate.hour >= DEMO_PER_HOUR) return false;

    const { rows } = await c.query<{
      resource_id: string; type: string; title: string; summary: string; owner_id: string;
      version_id: string; content: string; demo_context: string | null; package_files: string[] | null;
    }>(
      `select r.id as resource_id, r.type, r.title, r.summary, r.owner_id,
              v.id as version_id, v.content, v.demo_context, v.package_files
         from resource r
         join resource_version v on v.id = r.current_version_id
         join member m on m.id = r.owner_id
        where r.status = 'published'
          and m.tenant_key = $1
          and v.demo_status = 'pending'
          and v.demo_req_id is null
          and v.demo_attempts < $2
          and v.demo_next_at <= now()
          and trim(v.example_input) = ''
          and trim(v.example_output) = ''
          and v.example_image is null
          and v.image_from is null
          and (trim(v.content) <> '' or trim(r.summary) <> '' or coalesce(trim(v.demo_context), '') <> '')
        order by r.published_at desc nulls last, v.created_at desc
        limit 1
        for update of v skip locked`,
      [tenant, DEMO_MAX_ATTEMPTS],
    );
    const pick = rows[0];
    if (!pick) return false;

    const reqId = randomUUID();
    const input: Body = {
      resourceId: pick.resource_id,
      versionId: pick.version_id,
      reqId,
      type: pick.type,
      title: pick.title,
      ...(pick.summary.trim() ? { summary: pick.summary.trim() } : {}),
      content: pick.content,
      ...(pick.demo_context ? { demoContext: pick.demo_context } : {}),
      ...(pick.package_files?.length ? { files: pick.package_files.slice(0, 20) } : {}),
    };
    await c.query(
      `insert into ai_task (member_id, feature, wanted, executor, backup, handover, input)
       values ($1, 'demo', $2, $3, $4, $5, $6)`,
      [pick.owner_id, plan.wanted, plan.executor, plan.backup, plan.handover, jsonOf(input)],
    );
    await c.query(
      `update resource_version set demo_req_id = $2, demo_attempts = demo_attempts + 1 where id = $1`,
      [pick.version_id, reqId],
    );
    return true;
  });
}

/** 完成写回：在 finish() 事务内调用，锁资源与版本并核对状态、版本、请求代次与人工样例 */
export async function applyDemo(c: pg.PoolClient, taskId: string, input: Body, result: Body): Promise<void> {
  const resourceId = typeof input.resourceId === 'string' ? input.resourceId : '';
  const versionId = typeof input.versionId === 'string' ? input.versionId : '';
  const reqId = typeof input.reqId === 'string' ? input.reqId : '';
  if (!resourceId || !versionId || !reqId) return;

  const { rows } = await c.query<{
    status: string; current_version_id: string | null;
    demo_status: string; demo_req_id: string | null;
    has_manual: boolean;
  }>(
    `select r.status, r.current_version_id, v.demo_status, v.demo_req_id,
            (trim(v.example_input) <> '' or trim(v.example_output) <> '' or v.example_image is not null or v.image_from is not null) as has_manual
       from resource r
       join resource_version v on v.id = $2 and v.resource_id = r.id
      where r.id = $1
      for update of r, v`,
    [resourceId, versionId],
  );
  const cur = rows[0];
  if (!cur) return;
  // 任一前置条件已变（下架、发新版、已隐藏、已有手工样例、旧任务迟到）一律丢弃，不覆盖
  if (
    cur.status !== 'published' ||
    cur.current_version_id !== versionId ||
    cur.demo_req_id !== reqId ||
    cur.demo_status === 'hidden' ||
    cur.has_manual
  ) {
    if (cur.demo_req_id === reqId) {
      await c.query('update resource_version set demo_req_id = null where id = $1', [versionId]);
    }
    return;
  }

  if (result.skip === true) {
    await c.query(
      `update resource_version set demo_status = 'skipped', demo_req_id = null, demo_context = null where id = $1`,
      [versionId],
    );
    return;
  }

  const spec = result.spec as DemoSpec | undefined;
  if (!spec) return;
  await c.query(
    `update resource_version
        set demo_spec = $2,
            demo_status = 'ready',
            demo_ai_task_id = $3,
            demo_req_id = null,
            demo_context = null
      where id = $1`,
    [versionId, jsonOf(spec as unknown as Body), taskId],
  );
}

/** 终态失败回滚：仅释放匹配的 demo_req_id；若已有旧示范则保留原示范不清空 */
export async function failDemo(c: pg.PoolClient, input: Body): Promise<void> {
  const versionId = typeof input.versionId === 'string' ? input.versionId : '';
  const reqId = typeof input.reqId === 'string' ? input.reqId : '';
  if (!versionId || !reqId) return;

  const { rows } = await c.query<{ demo_status: string; demo_req_id: string | null; demo_attempts: number; has_spec: boolean }>(
    `select demo_status, demo_req_id, demo_attempts, (demo_spec is not null) as has_spec
       from resource_version where id = $1 for update`,
    [versionId],
  );
  const cur = rows[0];
  if (!cur || cur.demo_req_id !== reqId) return;

  if (cur.demo_status === 'hidden') {
    await c.query('update resource_version set demo_req_id = null where id = $1', [versionId]);
  } else if (cur.has_spec) {
    await c.query(`update resource_version set demo_status = 'ready', demo_req_id = null where id = $1`, [versionId]);
  } else if (cur.demo_attempts >= DEMO_MAX_ATTEMPTS) {
    await c.query(`update resource_version set demo_status = 'failed', demo_req_id = null where id = $1`, [versionId]);
  } else {
    const mins = BACKOFF_MINUTES[Math.min(Math.max(cur.demo_attempts - 1, 0), BACKOFF_MINUTES.length - 1)];
    await c.query(
      `update resource_version set demo_status = 'pending', demo_req_id = null, demo_next_at = now() + $2 * interval '1 minute' where id = $1`,
      [versionId, mins],
    );
  }
}

/** 所有者或管理员触发当前版本重新生成示范（保留旧示范直到新结果写回；连点自动合并） */
export async function requestDemoRegenerate(pool: pg.Pool, m: Member, resourceId: string): Promise<void> {
  await tx(pool, async c => {
    const { rows } = await c.query<{
      owner_id: string; status: string; summary: string; current_version_id: string | null;
      content: string; demo_context: string | null; demo_req_id: string | null; demo_status: string;
      has_manual: boolean;
    }>(
      `select r.owner_id, r.status, r.summary, r.current_version_id,
              v.content, v.demo_context, v.demo_req_id, v.demo_status,
              (trim(v.example_input) <> '' or trim(v.example_output) <> '' or v.example_image is not null or v.image_from is not null) as has_manual
         from resource r
         join resource_version v on v.id = r.current_version_id
        where r.id = $1
        for update of r, v`,
      [resourceId],
    );
    const cur = rows[0];
    if (!cur) throw new ApiError(404, '没有这个资源，或你没有权限查看');
    if (cur.owner_id !== m.id && !m.isAdmin) throw new ApiError(403, '只有所有者或管理者能操作使用示范');
    if (cur.status !== 'published') throw new ApiError(409, '只有已上架的资源才能生成使用示范');
    if (cur.has_manual) throw new ApiError(409, '这一版已有手工效果样例，不覆盖作者样例');
    if (!cur.content.trim() && !cur.summary.trim() && !(cur.demo_context ?? '').trim()) {
      throw new ApiError(409, '这一版缺少可供参考的正文或使用说明，补写说明后再生成');
    }

    // 已经在排队或正在生成中：合并本次请求，不重复派发
    if (cur.demo_req_id) {
      const alive = await c.query(
        `select 1 from ai_task where feature = 'demo' and status in ('queued', 'running') and input ->> 'reqId' = $1 limit 1`,
        [cur.demo_req_id],
      );
      if (alive.rowCount) return;
    }

    await c.query(
      `update resource_version
          set demo_status = 'pending',
              demo_req_id = null,
              demo_attempts = 0,
              demo_next_at = now()
        where id = $1`,
      [cur.current_version_id],
    );
  });
}

/** 所有者或管理员隐藏当前版本的模拟示范（同时使在途旧任务失效，不会迟到恢复） */
export async function hideDemo(pool: pg.Pool, m: Member, resourceId: string): Promise<void> {
  await tx(pool, async c => {
    const { rows } = await c.query<{ owner_id: string; status: string; current_version_id: string | null }>(
      `select owner_id, status, current_version_id from resource where id = $1 for update`,
      [resourceId],
    );
    const cur = rows[0];
    if (!cur) throw new ApiError(404, '没有这个资源，或你没有权限查看');
    if (cur.owner_id !== m.id && !m.isAdmin) throw new ApiError(403, '只有所有者或管理者能操作使用示范');
    if (!cur.current_version_id) throw new ApiError(404, '没有这个版本');
    await c.query(
      `update resource_version set demo_status = 'hidden', demo_req_id = null where id = $1`,
      [cur.current_version_id],
    );
  });
}
