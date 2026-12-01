// 答疑记录与送达回执的业务命令（PRD 4.2、4.3、4.5、14、15.5；issue #17）：
// C23 写入答疑记录（可同时带答案草稿与产出留痕，幂等键 = 来源段落 ID）、
// C26 记录送达（写回送达结果与核对结果，按状态机和幂等键防覆盖）。
import type pg from 'pg';
import type { CommandId } from '../authorize.ts';
import { CommandError, type Handler, text, time } from './kit.ts';

export const ANSWER_STATUS_CN: Record<string, string> = {
  drafting: '待起草',
  pending_review: '待审核',
  approved: '已通过',
  needs_revision: '需改稿',
  rejected: '已否决',
};

export const DELIVERY_STATUS_CN: Record<string, string> = {
  unsent: '未发送',
  sent_unverified: '已发送待核对',
  verified: '已核对',
  failed: '失败',
};

/** PRD 第 15 节（P-13）规定的五种 AI 接入方式 */
export const AI_ACCESS_MODES = ['本机 CLI', '官方 API', '网页桥', 'Hermes 派单', 'MCP 开放'] as const;
const RELATED_TYPES = ['project', 'milestone', 'task'] as const;
const RECEIPT_STATUSES = ['sent_unverified', 'verified', 'failed'] as const;

interface TraceInput {
  executor: string;
  accessMode: string;
  model: string | null;
  generatedAt: string;
}

function parseTrace(input: Record<string, unknown>, isBot: boolean): TraceInput {
  const raw = input.trace;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new CommandError(400, '写入答案草稿必须提供产出留痕（执行方、接入方式、模型、生成时间）');
  }
  const obj = raw as Record<string, unknown>;
  const executor = text(obj, 'executor', '执行方', false);
  if (!executor) throw new CommandError(400, '答案草稿缺少「执行方」，接口拒收');
  const accessMode = text(obj, 'accessMode', '接入方式') as string;
  const allowed: readonly string[] = isBot ? AI_ACCESS_MODES : [...AI_ACCESS_MODES, '人工'];
  if (!allowed.includes(accessMode)) {
    throw new CommandError(400, `「接入方式」只能是${allowed.join('、')}`);
  }
  const needModel = isBot || accessMode !== '人工';
  const model = text(obj, 'model', '模型', needModel);
  const generatedAt = time(obj, 'generatedAt', '生成时间');
  return { executor, accessMode, model, generatedAt };
}

async function resolveAsker(tx: pg.PoolClient, input: Record<string, unknown>): Promise<string> {
  const askerId = text(input, 'askerId', '提问人', false);
  const openId = text(input, 'askerFeishuOpenId', '提问人飞书 open_id', false);
  if (!askerId && !openId) throw new CommandError(400, '缺少「提问人」（askerId 或 askerFeishuOpenId）');
  const { rows } = askerId
    ? await tx.query<{ id: string; feishu_open_id: string | null }>('select id, feishu_open_id from app_user where id = $1 and stopped_at is null', [askerId])
    : await tx.query<{ id: string; feishu_open_id: string | null }>('select id, feishu_open_id from app_user where feishu_open_id = $1 and stopped_at is null', [openId]);
  if (!rows[0]) throw new CommandError(400, '提问人不存在或已停用');
  if (askerId && openId && rows[0].feishu_open_id !== openId) throw new CommandError(400, '提问人编号与飞书 open_id 不一致');
  return rows[0].id;
}

async function resolveRelated(
  tx: pg.PoolClient,
  relatedType: string | null,
  relatedId: string | null,
): Promise<string | null> {
  if (!relatedType && !relatedId) return null;
  if (!relatedType || !relatedId) throw new CommandError(400, '关联对象类型和编号必须同时提供');
  if (!(RELATED_TYPES as readonly string[]).includes(relatedType)) {
    throw new CommandError(400, '关联对象类型只能是 project、milestone 或 task');
  }
  if (relatedType === 'project') {
    const { rows } = await tx.query('select 1 from project where id = $1', [relatedId]);
    if (!rows[0]) throw new CommandError(404, '没有这个关联项目');
    return relatedId;
  }
  if (relatedType === 'milestone') {
    const { rows } = await tx.query<{ project_id: string }>('select project_id from milestone where id = $1', [relatedId]);
    if (!rows[0]) throw new CommandError(404, '没有这个关联里程碑');
    return rows[0].project_id;
  }
  const { rows } = await tx.query<{ project_id: string | null }>('select project_id from task_instance where id = $1', [relatedId]);
  if (!rows[0]) throw new CommandError(404, '没有这个关联培养节点');
  return rows[0].project_id;
}

// ---- C23 写入答疑记录 ----

const C23: Handler = async (tx, actor, input) => {
  const askerId = await resolveAsker(tx, input);
  const question = text(input, 'question', '提问原文') as string;
  const sourceBlockId = text(input, 'sourceBlockId', '来源段落 ID') as string;
  const sourceUrl = text(input, 'sourceUrl', '来源链接', false);
  const relatedType = text(input, 'relatedType', '关联对象类型', false);
  const relatedId = text(input, 'relatedId', '关联对象编号', false);
  const answerDraft = text(input, 'answerDraft', '答案草稿', false);

  let trace: TraceInput | null = null;
  if (answerDraft !== null) {
    trace = parseTrace(input, Boolean(actor.bot));
  } else if (input.trace !== undefined && input.trace !== null) {
    throw new CommandError(400, '提供了产出留痕但缺少「答案草稿」');
  }

  const projectId = await resolveRelated(tx, relatedType, relatedId);

  // 按来源段落 ID 加事务级咨询锁，避免并发重复写入产生竞态
  await tx.query("select pg_advisory_xact_lock(hashtext('qa:' || $1))", [sourceBlockId]);

  const { rows: existingRows } = await tx.query<{
    id: string;
    asker_id: string;
    question: string;
    source_url: string | null;
    related_type: string | null;
    related_id: string | null;
    answer_status: string;
    archive_status: string;
    delivery_status: string;
  }>(
    `select id, asker_id, question, source_url, related_type, related_id, answer_status, archive_status, delivery_status
     from qa_record where source_block_id = $1 for update`,
    [sourceBlockId],
  );
  const existing = existingRows[0] ?? null;

  const latestAnswer = existing
    ? (await tx.query<{
        id: string;
        version: number;
        content: string;
        executor: string;
        access_mode: string;
        model: string | null;
      }>(
        'select id, version, content, executor, access_mode, model from qa_answer where qa_id = $1 order by version desc limit 1',
        [existing.id],
      )).rows[0] ?? null
    : null;

  const sameQuestion = existing
    ? existing.asker_id === askerId
      && existing.question === question
      && (existing.source_url ?? null) === sourceUrl
      && (existing.related_type ?? null) === relatedType
      && (existing.related_id ?? null) === relatedId
    : true;

  const sameDraft = Boolean(
    answerDraft !== null
    && trace !== null
    && latestAnswer !== null
    && latestAnswer.content === answerDraft
    && latestAnswer.executor === trace.executor
    && latestAnswer.access_mode === trace.accessMode
    && (latestAnswer.model ?? null) === trace.model,
  );

  const traineeIds = existing && existing.asker_id !== askerId ? [existing.asker_id, askerId] : [askerId];

  return {
    traineeIds,
    precondition: () => {
      if (!existing) return null;
      if (!sameQuestion) return '该来源段落已存在不同的提问记录，不能覆盖原记录';
      if (existing.answer_status === 'approved' || existing.answer_status === 'rejected') {
        return `该来源段落的答疑记录已审核为「${ANSWER_STATUS_CN[existing.answer_status]}」，状态已变化，不能重复写入或覆盖`;
      }
      if (existing.answer_status === 'pending_review') {
        if (sameDraft) return null; // 幂等重放
        if (answerDraft === null) return '该来源段落已有待审核的答案草稿，状态已变化，不能覆盖';
        return '该来源段落已存在待审核的答案草稿，不能覆盖原内容';
      }
      if (existing.answer_status === 'needs_revision') {
        if (answerDraft === null) return '该答疑记录处于「需改稿」状态，需要提交新的答案草稿';
        return null; // 需改稿时可写新一版草稿（PRD 4.2 C24）
      }
      return null; // drafting：无草稿为幂等重放；有草稿则补写第一版草稿
    },
    apply: async () => {
      // 1. 新建答疑记录
      if (!existing) {
        const answerStatus = answerDraft !== null ? 'pending_review' : 'drafting';
        const { rows } = await tx.query<{ id: string }>(
          `insert into qa_record (asker_id, question, source_url, source_block_id, related_type, related_id, answer_status, created_by)
           values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
          [askerId, question, sourceUrl, sourceBlockId, relatedType, relatedId, answerStatus, actor.id],
        );
        const qaId = rows[0].id;
        let answerVersion: number | null = null;
        if (answerDraft !== null && trace !== null) {
          await tx.query(
            `insert into qa_answer (qa_id, version, content, executor, access_mode, model, generated_at, bot_client_id, created_by)
             values ($1, 1, $2, $3, $4, $5, $6, $7, $8)`,
            [qaId, answerDraft, trace.executor, trace.accessMode, trace.model, trace.generatedAt, actor.bot?.clientId ?? null, actor.id],
          );
          answerVersion = 1;
        }
        return {
          result: {
            qaId,
            sourceBlockId,
            created: true,
            idempotent: false,
            answerStatus,
            archiveStatus: 'unproposed',
            deliveryStatus: 'unsent',
            answerVersion,
          },
          events: [{
            subjectType: 'qa_record',
            subjectId: qaId,
            personId: askerId,
            projectId,
            payload: {
              sourceBlockId,
              answerStatus,
              answerVersion,
              ...(trace ? { executor: trace.executor, accessMode: trace.accessMode, model: trace.model } : {}),
            },
          }],
        };
      }

      // 2. 幂等重放：不新建记录、不覆盖、不重复写事件
      if (
        (existing.answer_status === 'drafting' && answerDraft === null)
        || (existing.answer_status === 'pending_review' && sameDraft)
      ) {
        return {
          result: {
            qaId: existing.id,
            sourceBlockId,
            created: false,
            idempotent: true,
            answerStatus: existing.answer_status,
            archiveStatus: existing.archive_status,
            deliveryStatus: existing.delivery_status,
            answerVersion: latestAnswer?.version ?? null,
          },
          events: [],
        };
      }

      // 3. 待起草补写首版草稿，或需改稿追加新一版草稿（原答案不覆盖）
      const nextVersion = (latestAnswer?.version ?? 0) + 1;
      await tx.query(
        `insert into qa_answer (qa_id, version, content, executor, access_mode, model, generated_at, bot_client_id, created_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [existing.id, nextVersion, answerDraft, trace!.executor, trace!.accessMode, trace!.model, trace!.generatedAt, actor.bot?.clientId ?? null, actor.id],
      );
      await tx.query("update qa_record set answer_status = 'pending_review', updated_at = now() where id = $1", [existing.id]);
      return {
        result: {
          qaId: existing.id,
          sourceBlockId,
          created: false,
          idempotent: false,
          answerStatus: 'pending_review',
          archiveStatus: existing.archive_status,
          deliveryStatus: existing.delivery_status,
          answerVersion: nextVersion,
        },
        events: [{
          subjectType: 'qa_record',
          subjectId: existing.id,
          personId: askerId,
          projectId,
          payload: {
            sourceBlockId,
            answerStatus: 'pending_review',
            answerVersion: nextVersion,
            executor: trace!.executor,
            accessMode: trace!.accessMode,
            model: trace!.model,
          },
        }],
      };
    },
  };
};

// ---- C26 记录送达 ----

const C26: Handler = async (tx, actor, input) => {
  const qaId = text(input, 'qaId', '答疑记录') as string;
  const status = text(input, 'status', '送达状态') as string;
  if (!(RECEIPT_STATUSES as readonly string[]).includes(status)) {
    throw new CommandError(400, '送达状态只能是 sent_unverified、verified 或 failed');
  }
  const idempotencyKey = text(input, 'idempotencyKey', '幂等键', false);
  const externalRef = text(input, 'externalRef', '外部回执编号', false);
  const failureReason = text(input, 'failureReason', '失败原因', status === 'failed');
  const detail = text(input, 'detail', '核对说明', false);
  const reportedAt = input.reportedAt !== undefined && input.reportedAt !== null
    ? time(input, 'reportedAt', '回执时间')
    : null;

  const { rows: qaRows } = await tx.query<{
    id: string;
    asker_id: string;
    related_type: string | null;
    related_id: string | null;
    answer_status: string;
    delivery_status: string;
    delivered_at: Date | null;
    delivery_verified_at: Date | null;
    delivery_external_ref: string | null;
  }>(
    `select id, asker_id, related_type, related_id, answer_status, delivery_status, delivered_at, delivery_verified_at, delivery_external_ref
     from qa_record where id = $1 for update`,
    [qaId],
  );
  const qa = qaRows[0];
  if (!qa) throw new CommandError(404, '没有这条答疑记录');

  const existingReceipt = idempotencyKey
    ? (await tx.query<{
        id: string;
        status: string;
        external_ref: string | null;
        failure_reason: string | null;
        detail: string | null;
      }>(
        'select id, status, external_ref, failure_reason, detail from qa_receipt where qa_id = $1 and idempotency_key = $2',
        [qaId, idempotencyKey],
      )).rows[0] ?? null
    : null;

  const sameReceipt = Boolean(
    existingReceipt
    && existingReceipt.status === status
    && (existingReceipt.external_ref ?? null) === externalRef
    && (existingReceipt.failure_reason ?? null) === (status === 'failed' ? failureReason : null)
    && (existingReceipt.detail ?? null) === detail,
  );

  let projectId: string | null = null;
  if (qa.related_type === 'project') projectId = qa.related_id;
  else if (qa.related_type === 'milestone' && qa.related_id) {
    projectId = (await tx.query<{ project_id: string }>('select project_id from milestone where id = $1', [qa.related_id])).rows[0]?.project_id ?? null;
  } else if (qa.related_type === 'task' && qa.related_id) {
    projectId = (await tx.query<{ project_id: string | null }>('select project_id from task_instance where id = $1', [qa.related_id])).rows[0]?.project_id ?? null;
  }

  return {
    traineeIds: [qa.asker_id],
    precondition: () => {
      if (existingReceipt) {
        return sameReceipt ? null : '该幂等键已记录过不同的送达结果，不能覆盖';
      }
      if (qa.answer_status !== 'approved') {
        return `答案状态为「${ANSWER_STATUS_CN[qa.answer_status]}」，只有已通过的答案才能写回送达结果`;
      }
      if (qa.delivery_status === 'verified') {
        return '该答疑记录已核对送达，不能再修改或覆盖送达状态';
      }
      if (qa.delivery_status === 'unsent' && status === 'verified') {
        return '答疑记录尚未发送，请先写回「已发送待核对」再写回「已核对」';
      }
      if (qa.delivery_status === 'sent_unverified' && status === 'sent_unverified') {
        return '该答疑记录已是「已发送待核对」，不能重复标记为已发送';
      }
      if (qa.delivery_status === 'failed' && status === 'verified') {
        return '上次送达失败，需重新发送并写回「已发送待核对」后再核对';
      }
      return null;
    },
    apply: async () => {
      if (existingReceipt && sameReceipt) {
        return {
          result: {
            qaId: qa.id,
            receiptId: existingReceipt.id,
            deliveryStatus: qa.delivery_status,
            idempotent: true,
          },
          events: [],
        };
      }
      const effectiveFailure = status === 'failed' ? failureReason : null;
      const { rows } = await tx.query<{ id: string; reported_at: Date }>(
        `insert into qa_receipt (qa_id, idempotency_key, status, external_ref, failure_reason, detail, reported_at, bot_client_id, created_by)
         values ($1, $2, $3, $4, $5, $6, coalesce($7::timestamptz, now()), $8, $9)
         returning id, reported_at`,
        [qa.id, idempotencyKey, status, externalRef, effectiveFailure, detail, reportedAt, actor.bot?.clientId ?? null, actor.id],
      );
      const receipt = rows[0];
      await tx.query(
        `update qa_record
         set delivery_status = $2,
             delivered_at = case when $2 = 'sent_unverified' then $3 else delivered_at end,
             delivery_verified_at = case when $2 = 'verified' then $3 else delivery_verified_at end,
             delivery_failure_reason = $4,
             delivery_external_ref = coalesce($5, delivery_external_ref),
             updated_at = now()
         where id = $1`,
        [qa.id, status, receipt.reported_at, effectiveFailure, externalRef],
      );
      return {
        result: {
          qaId: qa.id,
          receiptId: receipt.id,
          deliveryStatus: status,
          idempotent: false,
        },
        events: [{
          subjectType: 'qa_record',
          subjectId: qa.id,
          personId: qa.asker_id,
          projectId,
          payload: {
            receiptId: receipt.id,
            status,
            externalRef,
            failureReason: effectiveFailure,
            detail,
            idempotencyKey,
          },
        }],
      };
    },
  };
};

export const qaHandlers: Partial<Record<CommandId, Handler>> = { C23, C26 };
