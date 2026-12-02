// 答疑记录与送达回执的业务命令（PRD 4.2、4.3、4.5、14、15.5；issue #17）：
// C23 写入答疑记录（可同时带答案草稿与产出留痕，幂等键 = 来源段落 ID，改稿绑定前置版本）、
// C26 记录送达（写回送达结果与核对结果，强制幂等键去重，核对/失败绑定当前发送尝试）。
import type pg from 'pg';
import type { CommandId, ObjectScope } from '../authorize.ts';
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

function parseSourceUrl(input: Record<string, unknown>): string {
  const raw = text(input, 'sourceUrl', '来源链接', true) as string;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new CommandError(400, '「来源链接」应为有效的 http:// 或 https:// 链接');
  }
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !parsed.hostname) {
    throw new CommandError(400, '「来源链接」应为有效的 http:// 或 https:// 链接');
  }
  return raw;
}

function parseBasedOnVersion(input: Record<string, unknown>): number | null {
  const v = input.basedOnVersion;
  if (v === undefined || v === null) return null;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
    throw new CommandError(400, '「基于答案版本（basedOnVersion）」应为正整数');
  }
  return v;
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

interface RelatedInfo {
  projectId: string | null;
  taskOwnerId: string | null;
  relatedScopes: ObjectScope[];
}

async function resolveRelated(
  tx: pg.PoolClient,
  relatedType: string | null,
  relatedId: string | null,
  requireExists = true,
): Promise<RelatedInfo> {
  if (!relatedType && !relatedId) return { projectId: null, taskOwnerId: null, relatedScopes: [] };
  if (!relatedType || !relatedId) throw new CommandError(400, '关联对象类型和编号必须同时提供');
  if (!(RELATED_TYPES as readonly string[]).includes(relatedType)) {
    throw new CommandError(400, '关联对象类型只能是 project、milestone 或 task');
  }
  if (relatedType === 'project') {
    const { rows } = await tx.query('select 1 from project where id = $1', [relatedId]);
    if (!rows[0]) {
      if (requireExists) throw new CommandError(404, '没有这个关联项目');
      return { projectId: null, taskOwnerId: null, relatedScopes: [] };
    }
    const members = (await tx.query<{ trainee_id: string }>('select trainee_id from project_member where project_id = $1', [relatedId])).rows.map(r => r.trainee_id);
    return { projectId: relatedId, taskOwnerId: null, relatedScopes: [{ traineeIds: members, mode: 'any', label: '关联项目' }] };
  }
  if (relatedType === 'milestone') {
    const { rows } = await tx.query<{ project_id: string }>('select project_id from milestone where id = $1', [relatedId]);
    if (!rows[0]) {
      if (requireExists) throw new CommandError(404, '没有这个关联里程碑');
      return { projectId: null, taskOwnerId: null, relatedScopes: [] };
    }
    const projectId = rows[0].project_id;
    const members = (await tx.query<{ trainee_id: string }>('select trainee_id from project_member where project_id = $1', [projectId])).rows.map(r => r.trainee_id);
    return { projectId, taskOwnerId: null, relatedScopes: [{ traineeIds: members, mode: 'any', label: '关联里程碑' }] };
  }
  const { rows } = await tx.query<{ project_id: string | null; owner_id: string }>(
    'select t.project_id, p.user_id as owner_id from task_instance t join personal_path p on p.id = t.path_id where t.id = $1',
    [relatedId],
  );
  if (!rows[0]) {
    if (requireExists) throw new CommandError(404, '没有这个关联培养节点');
    return { projectId: null, taskOwnerId: null, relatedScopes: [] };
  }
  return {
    projectId: rows[0].project_id,
    taskOwnerId: rows[0].owner_id,
    relatedScopes: [{ traineeIds: [rows[0].owner_id], mode: 'all', label: '关联培养节点' }],
  };
}

// ---- C23 写入答疑记录 ----

const C23: Handler = async (tx, actor, input) => {
  const askerId = await resolveAsker(tx, input);
  const question = text(input, 'question', '提问原文') as string;
  const sourceBlockId = text(input, 'sourceBlockId', '来源段落 ID') as string;
  const sourceUrl = parseSourceUrl(input);
  const relatedType = text(input, 'relatedType', '关联对象类型', false);
  const relatedId = text(input, 'relatedId', '关联对象编号', false);
  const answerDraft = text(input, 'answerDraft', '答案草稿', false);
  const basedOnVersion = parseBasedOnVersion(input);
  const basedOnReviewedAt = input.basedOnReviewedAt !== undefined && input.basedOnReviewedAt !== null
    ? time(input, 'basedOnReviewedAt', '基于审核时间')
    : null;

  let trace: TraceInput | null = null;
  if (answerDraft !== null) {
    trace = parseTrace(input, Boolean(actor.bot));
  } else if (input.trace !== undefined && input.trace !== null) {
    throw new CommandError(400, '提供了产出留痕但缺少「答案草稿」');
  }

  const related = await resolveRelated(tx, relatedType, relatedId);

  // 按来源段落 ID 加事务级咨询锁，避免并发重复写入产生竞态
  await tx.query("select pg_advisory_xact_lock(hashtext('qa:' || $1))", [sourceBlockId]);

  const { rows: existingRows } = await tx.query<{
    id: string;
    asker_id: string;
    question: string;
    source_url: string;
    related_type: string | null;
    related_id: string | null;
    answer_status: string;
    reviewed_at: Date | null;
    archive_status: string;
    delivery_status: string;
  }>(
    `select id, asker_id, question, source_url, related_type, related_id, answer_status, reviewed_at, archive_status, delivery_status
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
      && existing.source_url === sourceUrl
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

  // 重放待审核草稿时，basedOnVersion 必须与当前最新草稿的前置版本一致（第 1 版为 null，第 N 版为 N-1）
  const replayVersionMatches = latestAnswer !== null
    && (latestAnswer.version === 1 ? basedOnVersion === null : basedOnVersion === latestAnswer.version - 1)
    && (basedOnReviewedAt === null || (existing?.reviewed_at !== null && existing?.reviewed_at !== undefined && new Date(basedOnReviewedAt).getTime() === existing.reviewed_at.getTime()));

  const traineeIds = existing && existing.asker_id !== askerId ? [existing.asker_id, askerId] : [askerId];

  return {
    traineeIds,
    relatedScopes: related.relatedScopes,
    precondition: () => {
      if (related.taskOwnerId !== null && related.taskOwnerId !== askerId) {
        return '不能把答疑记录挂到其他成员的培养节点';
      }
      if (!existing) {
        if (basedOnVersion !== null || basedOnReviewedAt !== null) {
          return '新建答疑记录尚未有前置答案版本，不能指定 basedOnVersion 或 basedOnReviewedAt';
        }
        return null;
      }
      if (!sameQuestion) return '该来源段落已存在不同的提问记录，不能覆盖原记录';
      if (existing.answer_status === 'approved' || existing.answer_status === 'rejected') {
        return `该来源段落的答疑记录已审核为「${ANSWER_STATUS_CN[existing.answer_status]}」，状态已变化，不能重复写入或覆盖`;
      }
      if (existing.answer_status === 'pending_review') {
        if (sameDraft && replayVersionMatches) return null; // 幂等重放
        if (answerDraft === null) return '该来源段落已有待审核的答案草稿，状态已变化，不能覆盖';
        return '该来源段落已存在待审核的答案草稿，不能覆盖原内容';
      }
      if (existing.answer_status === 'needs_revision') {
        if (answerDraft === null) return '该答疑记录处于「需改稿」状态，需要提交新的答案草稿';
        if (!latestAnswer) return '该答疑记录缺少前置答案版本，不能追加改稿';
        if (basedOnVersion === null) {
          return `该答疑记录处于「需改稿」状态，提交改稿必须提供 basedOnVersion（当前最新为第 ${latestAnswer.version} 版），避免旧请求重试覆盖状态`;
        }
        if (basedOnVersion !== latestAnswer.version) {
          return `basedOnVersion（第 ${basedOnVersion} 版）与当前最新答案版本（第 ${latestAnswer.version} 版）不一致，请基于最新审核版本提交`;
        }
        if (basedOnReviewedAt !== null) {
          if (!existing.reviewed_at || new Date(basedOnReviewedAt).getTime() !== existing.reviewed_at.getTime()) {
            return 'basedOnReviewedAt 与当前审核时间不一致，请读取最新审核结论后再提交改稿';
          }
        }
        return null; // 需改稿且前置版本匹配，可写新一版草稿（PRD 4.2 C24）
      }
      // drafting：无草稿为幂等重放；有草稿则补写第一版草稿
      if (basedOnVersion !== null || basedOnReviewedAt !== null) {
        return '答疑记录处于「待起草」，尚未有前置答案版本，不能指定 basedOnVersion 或 basedOnReviewedAt';
      }
      return null;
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
            projectId: related.projectId,
            visibility: 'owner' as const,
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
        || (existing.answer_status === 'pending_review' && sameDraft && replayVersionMatches)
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
          projectId: related.projectId,
          visibility: 'owner' as const,
          payload: {
            sourceBlockId,
            answerStatus: 'pending_review',
            answerVersion: nextVersion,
            basedOnVersion,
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
  const idempotencyKey = text(input, 'idempotencyKey', '幂等键', true) as string;
  const externalRef = text(input, 'externalRef', '外部回执编号', status === 'sent_unverified' || status === 'verified');
  const attemptReceiptId = text(input, 'attemptReceiptId', '发送尝试回执编号', false);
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
    current_delivery_receipt_id: string | null;
  }>(
    `select id, asker_id, related_type, related_id, answer_status, delivery_status,
            delivered_at, delivery_verified_at, delivery_external_ref, current_delivery_receipt_id
     from qa_record where id = $1 for update`,
    [qaId],
  );
  const qa = qaRows[0];
  if (!qa) throw new CommandError(404, '没有这条答疑记录');

  const existingReceipt = (await tx.query<{
    id: string;
    status: string;
    target_receipt_id: string | null;
    external_ref: string | null;
    failure_reason: string | null;
    detail: string | null;
  }>(
    'select id, status, target_receipt_id, external_ref, failure_reason, detail from qa_receipt where qa_id = $1 and idempotency_key = $2',
    [qaId, idempotencyKey],
  )).rows[0] ?? null;

  const sameReceipt = Boolean(
    existingReceipt
    && existingReceipt.status === status
    && (existingReceipt.external_ref ?? null) === externalRef
    && (existingReceipt.failure_reason ?? null) === (status === 'failed' ? failureReason : null)
    && (existingReceipt.detail ?? null) === detail
    && (existingReceipt.target_receipt_id ?? null) === attemptReceiptId,
  );

  const related = await resolveRelated(tx, qa.related_type, qa.related_id, false);

  return {
    traineeIds: [qa.asker_id],
    relatedScopes: related.relatedScopes,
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
      if (status === 'sent_unverified') {
        if (attemptReceiptId !== null) {
          return '写回「已发送待核对」时不需要指定 attemptReceiptId';
        }
        if (qa.delivery_status === 'sent_unverified') {
          return '该答疑记录已是「已发送待核对」，不能重复标记为已发送';
        }
        return null;
      }
      if (status === 'verified') {
        if (qa.delivery_status === 'unsent') {
          return '答疑记录尚未发送，请先写回「已发送待核对」再写回「已核对」';
        }
        if (qa.delivery_status === 'failed') {
          return '上次送达失败，需重新发送并写回「已发送待核对」后再核对';
        }
        if (!qa.current_delivery_receipt_id || !qa.delivery_external_ref) {
          return '缺少当前发送尝试记录，不能标记为已核对';
        }
        if (externalRef !== qa.delivery_external_ref) {
          return '核对回执的 externalRef 与当前发送尝试不匹配，不能标记为已核对';
        }
        if (attemptReceiptId === null) {
          return '核对回执必须提供与当前发送尝试匹配的 attemptReceiptId，不能标记为已核对';
        }
        if (attemptReceiptId !== qa.current_delivery_receipt_id) {
          return '核对回执的 attemptReceiptId 与当前发送尝试不匹配，不能标记为已核对';
        }
        return null;
      }
      // status === 'failed'
      if (qa.delivery_status === 'sent_unverified') {
        if (!qa.current_delivery_receipt_id) {
          return '缺少当前发送尝试记录，不能覆盖当前发送状态';
        }
        if (attemptReceiptId === null) {
          return '当前处于「已发送待核对」，写回失败必须提供与当前发送尝试匹配的 attemptReceiptId';
        }
        if (attemptReceiptId !== qa.current_delivery_receipt_id) {
          return '失败回执的 attemptReceiptId 与当前发送尝试不匹配，不能覆盖当前发送状态';
        }
        if (externalRef !== null && externalRef !== qa.delivery_external_ref) {
          return '失败回执的 externalRef 与当前发送尝试不匹配，不能覆盖当前发送状态';
        }
        return null;
      }
      if (attemptReceiptId !== null) {
        return '当前没有进行中的发送尝试，不能回写旧发送尝试的失败结果';
      }
      return null;
    },
    apply: async () => {
      if (existingReceipt && sameReceipt) {
        return {
          result: {
            qaId: qa.id,
            receiptId: existingReceipt.id,
            attemptReceiptId: existingReceipt.status === 'sent_unverified' ? existingReceipt.id : existingReceipt.target_receipt_id,
            deliveryStatus: qa.delivery_status,
            idempotent: true,
          },
          events: [],
        };
      }
      const effectiveFailure = status === 'failed' ? failureReason : null;
      const targetReceiptId = status === 'verified'
        ? qa.current_delivery_receipt_id
        : (status === 'failed' && qa.delivery_status === 'sent_unverified' ? qa.current_delivery_receipt_id : null);
      const { rows } = await tx.query<{ id: string; reported_at: Date }>(
        `insert into qa_receipt (qa_id, idempotency_key, status, target_receipt_id, external_ref, failure_reason, detail, reported_at, bot_client_id, created_by)
         values ($1, $2, $3, $4, $5, $6, $7, coalesce($8::timestamptz, now()), $9, $10)
         returning id, reported_at`,
        [qa.id, idempotencyKey, status, targetReceiptId, externalRef, effectiveFailure, detail, reportedAt, actor.bot?.clientId ?? null, actor.id],
      );
      const receipt = rows[0];
      await tx.query(
        `update qa_record
         set delivery_status = $2,
             delivered_at = case when $2 = 'sent_unverified' then $3 else delivered_at end,
             delivery_verified_at = case when $2 = 'verified' then $3 else delivery_verified_at end,
             delivery_failure_reason = $4,
             delivery_external_ref = case when $2 = 'sent_unverified' then $5 when $2 = 'failed' then null else delivery_external_ref end,
             current_delivery_receipt_id = case when $2 = 'sent_unverified' then $6 when $2 = 'failed' then null else current_delivery_receipt_id end,
             updated_at = now()
         where id = $1`,
        [qa.id, status, receipt.reported_at, effectiveFailure, externalRef, receipt.id],
      );
      return {
        result: {
          qaId: qa.id,
          receiptId: receipt.id,
          attemptReceiptId: status === 'sent_unverified' ? receipt.id : targetReceiptId,
          deliveryStatus: status,
          idempotent: false,
        },
        events: [{
          subjectType: 'qa_record',
          subjectId: qa.id,
          personId: qa.asker_id,
          projectId: related.projectId,
          visibility: 'owner' as const,
          payload: {
            receiptId: receipt.id,
            targetReceiptId,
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
