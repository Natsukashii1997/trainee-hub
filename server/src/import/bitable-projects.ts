// 从本地多维表格 JSON 规划并导入项目与里程碑。此模块不连接飞书。
// 这是一次性的受控特权写入通道，不走 runCommand；守卫以实际连接和本机 db.env 文件中的实例标识号为准，不认环境变量，只允许本项目本机开发库或测试库。独立初始化的其他 PostgreSQL 实例，即使经 SSH 本地端口转发连接，也会因实例标识号（system identifier）与本机 db.env 记录的不一致而被拒绝。本机制防的是连错库这类误操作，不防本机操作者主动复制整个数据库集群（如 pg_basebackup）及其身份凭据；本机数据目录（TRAINEE_HUB_HOME）及其中的 db.env 视为可信的本机配置。它复用/对齐 C01 主责必须是在岗管培生、C01/C03 名称必填、C03 已结束项目不能新增节点、事件只追加及 source=import。按映射约定放宽目标与验收条件的必填要求，源缺失时存空字符串。
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type pg from 'pg';
import { checkConnectedProjectDb } from '../testdb.ts';

export const DEFAULT_SOURCE = 'bitable:AI管培工作台';
export const PROJECT_TABLE = '工作项目';
export const TASK_TABLE = '任务事项';

export type BitableRecord = { record_id: string; fields: Record<string, unknown> };
export type BitableSource = { projects: BitableRecord[]; tasks: BitableRecord[] };
export type ExistingRef = {
  source: string;
  source_table: string;
  source_record_id: string;
  target_object_type: string;
  target_object_id: string;
};
export type ImportUser = { id: string; feishu_open_id: string | null; name?: string; role: string; stopped_at: Date | string | null };
export type ImportBlocker = { sourceTable: string; sourceRecordId: string; message: string };
export type HumanQuestion = { sourceTable: string; sourceRecordId: string; title: string; message: string };

export type PlannedProject = {
  sourceRecordId: string;
  targetId: string;
  name: string;
  goal: string;
  acceptanceCriteria: string;
  docUrl: string | null;
  status: 'draft';
  leadUserId: string | null;
  leadName: string | null;
  sourceStatus: string | null;
  missingFields: string[];
  unmappedFields: Record<string, unknown>;
  skipped: boolean;
};
export type PlannedMilestone = {
  sourceRecordId: string;
  targetId: string;
  sourceProjectRecordId: string;
  projectId: string | null;
  name: string;
  goal: string;
  acceptanceCriteria: string;
  dueAt: string | null;
  status: 'passed' | 'todo';
  sourceCompletion: unknown;
  missingFields: string[];
  unmappedFields: Record<string, unknown>;
  skipped: boolean;
};
export type ImportPlan = {
  source: string;
  projects: PlannedProject[];
  milestones: PlannedMilestone[];
  blockers: ImportBlocker[];
  questions: HumanQuestion[];
  reconciliation: {
    projects: { source: number; plannedNew: number; alreadyImported: number };
    tasks: { source: number; plannedNew: number; alreadyImported: number };
  };
};

const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const present = (value: unknown): boolean => value !== null && value !== undefined && !(typeof value === 'string' && value.trim() === '') && !(Array.isArray(value) && value.length === 0);
const hasText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const text = (value: unknown): string => typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
const stableId = (kind: 'project' | 'milestone', source: string, sourceTable: string, recordId: string): string => `bitable-${kind}-${createHash('sha256').update(JSON.stringify([source, sourceTable, recordId])).digest('hex').slice(0, 32)}`;
const refKey = (table: string, id: string) => `${table}\u0000${id}`;

function firstFieldLink(value: unknown): { id: string; name: string } | null {
  const entry = Array.isArray(value) ? value[0] : value;
  if (typeof entry === 'string') return { id: entry, name: '' };
  if (!entry || typeof entry !== 'object') return null;
  const item = entry as Record<string, unknown>;
  const id = text(item.id ?? item.record_id ?? item.recordId);
  return id ? { id, name: text(item.name ?? item.text) } : null;
}

function dateFromMillis(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < Date.parse('2000-01-01T00:00:00.000Z') || value >= Date.parse('2100-01-01T00:00:00.000Z')) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function isComplete(value: unknown): boolean | null {
  if (value === true || value === '已完成' || value === '是' || value === 'true') return true;
  if (value === false || value === '未完成' || value === '否' || value === 'false') return false;
  return null;
}

function unmappedFields(fields: Record<string, unknown>, mapped: Set<string>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([name]) => !mapped.has(name)));
}

const PROJECT_MAPPED = new Set(['项目名称', '项目定义', '项目文档', '总负责人', '状态']);
const TASK_MAPPED = new Set(['任务事项', '所属项目', '交付物', '截止时间', '是否完成']);

/** 纯规划函数：不读写数据库、不访问网络；相同输入总是生成相同计划和目标 ID。 */
export function planImport(source: BitableSource, existingRefs: ExistingRef[], users: ImportUser[], sourceName = DEFAULT_SOURCE): ImportPlan {
  const blockers: ImportBlocker[] = [];
  const questions: HumanQuestion[] = [];
  const refs = new Map(existingRefs.filter(ref => ref.source === sourceName).map(ref => [refKey(ref.source_table, ref.source_record_id), ref]));
  const addBlocker = (table: string, recordId: string, message: string) => blockers.push({ sourceTable: table, sourceRecordId: recordId, message });
  const leadByOpenId = new Map(users.filter(user => user.feishu_open_id).map(user => [user.feishu_open_id!, user]));
  const projectRecords = Array.isArray(source.projects) ? source.projects : [];
  const taskRecords = Array.isArray(source.tasks) ? source.tasks : [];
  const projectRecordIds = new Set(projectRecords.map(record => record.record_id));
  const projectTargetIds = new Map<string, string>();
  const projectIdCounts = new Map<string, number>();
  for (const record of projectRecords) projectIdCounts.set(record.record_id, (projectIdCounts.get(record.record_id) ?? 0) + 1);

  const projects = projectRecords.map(record => {
    const fields = object(record.fields);
    const recordId = text(record.record_id);
    const prior = refs.get(refKey(PROJECT_TABLE, recordId));
    const name = text(fields['项目名称']).trim();
    const sourceStatus = present(fields['状态']) ? text(fields['状态']) : null;
    const person = firstFieldLink(fields['总负责人']);
    const user = person ? leadByOpenId.get(person.id) : undefined;
    const missingFields = ['项目名称', '项目定义', '项目文档', '总负责人', '状态'].filter(key => key === '项目名称' ? !hasText(fields[key]) : !present(fields[key]));
    if (projectIdCounts.get(recordId)! > 1) addBlocker(PROJECT_TABLE, recordId, '源项目记录 ID 重复，无法建立唯一导入引用');
    if (!recordId) addBlocker(PROJECT_TABLE, '(缺少记录 ID)', '源项目缺少 record_id');
    if (!hasText(fields['项目名称'])) addBlocker(PROJECT_TABLE, recordId, '缺少项目名称；C01 要求项目名称');
    if (present(fields['项目定义']) && typeof fields['项目定义'] !== 'string') addBlocker(PROJECT_TABLE, recordId, '项目定义不是文字，不能按 C01 的文字字段规则导入');
    if (present(fields['项目文档']) && typeof fields['项目文档'] !== 'string') addBlocker(PROJECT_TABLE, recordId, '项目文档不是文字，不能按 C01 的文字字段规则导入');
    if (sourceStatus === '已完成') addBlocker(PROJECT_TABLE, recordId, '源表已完成，结项信息源表没有，等常浩定');
    if (sourceStatus && !['未启动', '推进中', '已完成'].includes(sourceStatus)) addBlocker(PROJECT_TABLE, recordId, `无法识别源项目状态「${sourceStatus}」`);
    if (!person || !user) addBlocker(PROJECT_TABLE, recordId, person ? `主责人「${person.name || person.id}」在 app_user.feishu_open_id 中找不到` : '缺少总负责人，不能建立项目主责');
    else if (user.role !== 'trainee' || user.stopped_at !== null) addBlocker(PROJECT_TABLE, recordId, `总负责人「${person.name || user.name || person.id}」不是在岗管培生，不能当项目主责`);
    if (!hasText(fields['项目名称'])) questions.push({ sourceTable: PROJECT_TABLE, sourceRecordId: recordId, title: name, message: '项目标题为空；保留记录，待人工判断' });
    const targetId = prior?.target_object_id ?? stableId('project', sourceName, PROJECT_TABLE, recordId);
    projectTargetIds.set(recordId, targetId);
    return {
      sourceRecordId: recordId, targetId, name, goal: hasText(fields['项目定义']) ? fields['项目定义'].trim() : '', acceptanceCriteria: '',
      docUrl: hasText(fields['项目文档']) ? fields['项目文档'].trim() : null, status: 'draft',
      leadUserId: user?.id ?? null, leadName: person?.name || user?.name || null, sourceStatus, missingFields,
      unmappedFields: unmappedFields(fields, PROJECT_MAPPED),
      skipped: Boolean(prior),
    } satisfies PlannedProject;
  });

  const projectTitleGroups = new Map<string, PlannedProject[]>();
  for (const project of projects) {
    const key = project.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
    if (!key) continue;
    projectTitleGroups.set(key, [...(projectTitleGroups.get(key) ?? []), project]);
  }
  for (const group of projectTitleGroups.values()) if (group.length > 1) {
    for (const project of group) questions.push({ sourceTable: PROJECT_TABLE, sourceRecordId: project.sourceRecordId, title: project.name, message: '发现重复项目标题；保留所有记录，待人工判断' });
  }

  const taskIdCounts = new Map<string, number>();
  for (const record of taskRecords) taskIdCounts.set(record.record_id, (taskIdCounts.get(record.record_id) ?? 0) + 1);
  const milestones = taskRecords.map(record => {
    const fields = object(record.fields);
    const recordId = text(record.record_id);
    const prior = refs.get(refKey(TASK_TABLE, recordId));
    const relation = firstFieldLink(fields['所属项目']);
    const sourceProjectRecordId = relation?.id ?? '';
    const sourceProject = projectRecords.find(project => project.record_id === sourceProjectRecordId);
    const projectRef = refs.get(refKey(PROJECT_TABLE, sourceProjectRecordId));
    const projectId = projectTargetIds.get(sourceProjectRecordId) ?? projectRef?.target_object_id ?? null;
    const deadlineValue = fields['截止时间'];
    const dueAt = dateFromMillis(deadlineValue);
    const completion = isComplete(fields['是否完成']);
    const name = text(fields['任务事项']).trim();
    const missingFields = ['任务事项', '所属项目', '交付物', '截止时间', '是否完成'].filter(key => key === '任务事项' ? !hasText(fields[key]) : !present(fields[key]));
    if (taskIdCounts.get(recordId)! > 1) addBlocker(TASK_TABLE, recordId, '源任务记录 ID 重复，无法建立唯一导入引用');
    if (!recordId) addBlocker(TASK_TABLE, '(缺少记录 ID)', '源任务缺少 record_id');
    if (!hasText(fields['任务事项'])) addBlocker(TASK_TABLE, recordId, '缺少任务名称；C03 要求节点名称');
    if (present(fields['交付物']) && typeof fields['交付物'] !== 'string') addBlocker(TASK_TABLE, recordId, '交付物不是文字，不能按 C03 的文字字段规则导入');
    if (!relation || !sourceProjectRecordId || !projectRecordIds.has(sourceProjectRecordId)) addBlocker(TASK_TABLE, recordId, '任务的所属项目不在本次源表中');
    if (!present(deadlineValue)) addBlocker(TASK_TABLE, recordId, '缺少截止时间；里程碑截止为必填，整批阻断');
    else if (!dueAt) addBlocker(TASK_TABLE, recordId, '截止时间不像有效的毫秒时间戳（可能误传了秒），须在2000-01-01至2100-01-01之间');
    if (present(fields['是否完成']) && completion === null) addBlocker(TASK_TABLE, recordId, `无法识别「是否完成」取值「${text(fields['是否完成'])}」`);
    if (!present(fields['是否完成'])) questions.push({ sourceTable: TASK_TABLE, sourceRecordId: recordId, title: name, message: '是否完成缺失，暂按未完成预览；待人工判断' });
    if (!hasText(fields['任务事项'])) questions.push({ sourceTable: TASK_TABLE, sourceRecordId: recordId, title: name, message: '任务标题为空；保留记录，待人工判断' });
    return {
      sourceRecordId: recordId, targetId: prior?.target_object_id ?? stableId('milestone', sourceName, TASK_TABLE, recordId),
      sourceProjectRecordId, projectId: sourceProject ? projectId : null, name,
      goal: hasText(fields['交付物']) ? fields['交付物'].trim() : '', acceptanceCriteria: '', dueAt,
      status: completion === true ? 'passed' : 'todo', sourceCompletion: fields['是否完成'] ?? null,
      missingFields, unmappedFields: unmappedFields(fields, TASK_MAPPED),
      skipped: Boolean(prior),
    } satisfies PlannedMilestone;
  });

  const taskTitleGroups = new Map<string, PlannedMilestone[]>();
  for (const milestone of milestones) {
    const key = `${milestone.sourceProjectRecordId}\u0000${milestone.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase()}`;
    if (!milestone.name.trim()) continue;
    taskTitleGroups.set(key, [...(taskTitleGroups.get(key) ?? []), milestone]);
  }
  for (const group of taskTitleGroups.values()) if (group.length > 1) {
    for (const milestone of group) questions.push({ sourceTable: TASK_TABLE, sourceRecordId: milestone.sourceRecordId, title: milestone.name, message: '同一项目下发现重复任务标题；保留所有记录，待人工判断' });
  }

  return {
    source: sourceName, projects, milestones, blockers, questions,
    reconciliation: {
      projects: { source: projectRecords.length, plannedNew: projects.filter(item => !item.skipped).length, alreadyImported: projects.filter(item => item.skipped).length },
      tasks: { source: taskRecords.length, plannedNew: milestones.filter(item => !item.skipped).length, alreadyImported: milestones.filter(item => item.skipped).length },
    },
  };
}

export class ImportBlockedError extends Error {
  readonly blockers: ImportBlocker[];
  constructor(blockers: ImportBlocker[]) {
    super(`导入有 ${blockers.length} 个阻断问题，整批未写入：${blockers.map(item => `${item.sourceTable}/${item.sourceRecordId}：${item.message}`).join('；')}`);
    this.name = 'ImportBlockedError';
    this.blockers = blockers;
  }
}

export type ApplyImportGuard = { env: Record<string, string | undefined>; databaseUrl: string };
export type ReconciliationResult = { projects: { source: number; imported: number }; tasks: { source: number; imported: number } };

/** 在单个事务中写入项目、主责、里程碑、事件和幂等引用；任何错误整批回滚。 */
export async function applyImport(pool: pg.Pool, plan: ImportPlan, actorId: string, guard: ApplyImportGuard): Promise<{ projectsCreated: number; milestonesCreated: number; alreadyImported: number; reconciliation: ReconciliationResult }> {
  if (plan.blockers.length) throw new ImportBlockedError(plan.blockers);
  if (!actorId) throw new Error('缺少导入操作人 ID');
  const refusal = (await import('../seed.ts')).demoRefusal(guard.env, guard.databaseUrl);
  if (refusal) throw new Error(refusal);
  const localRefusal = localHostRefusal(guard.databaseUrl);
  if (localRefusal) throw new Error(localRefusal);
  const client = await pool.connect();
  let inTransaction = false;
  let projectsCreated = 0;
  let milestonesCreated = 0;
  let alreadyImported = 0;
  try {
    await client.query('begin');
    inTransaction = true;
    const wrongDatabase = await checkConnectedProjectDb(client);
    if (wrongDatabase) throw new Error(`拒绝导入：${wrongDatabase}`);
    await client.query('select pg_advisory_xact_lock(hashtext($1))', [plan.source]);
    const actor = await client.query<{ is_admin: boolean }>('select is_admin from app_user where id = $1 and stopped_at is null for share', [actorId]);
    if (!actor.rows[0]?.is_admin) throw new Error(`导入操作人「${actorId}」不存在、已停用或不是管理员`);
    const refsResult = await client.query<ExistingRef>('select source, source_table, source_record_id, target_object_type, target_object_id from import_ref where source = $1 for share', [plan.source]);
    const refs = new Map(refsResult.rows.map(ref => [refKey(ref.source_table, ref.source_record_id), ref]));

    const pendingProjects = plan.projects.filter(item => !refs.has(refKey(PROJECT_TABLE, item.sourceRecordId)));
    const leadIds = [...new Set(pendingProjects.flatMap(item => item.leadUserId ? [item.leadUserId] : []))];
    const lockedLeads = leadIds.length
      ? await client.query<{ id: string; name: string; role: string; stopped_at: Date | null }>('select id, name, role, stopped_at from app_user where id = any($1) for share', [leadIds])
      : { rows: [] as { id: string; name: string; role: string; stopped_at: Date | null }[] };
    const leadsById = new Map(lockedLeads.rows.map(user => [user.id, user]));
    for (const project of pendingProjects) {
      const lead = project.leadUserId ? leadsById.get(project.leadUserId) : undefined;
      if (!lead || lead.role !== 'trainee' || lead.stopped_at !== null) {
        throw new Error(`项目「${project.name || project.sourceRecordId}」的主责人「${project.leadName ?? project.leadUserId ?? '缺失'}」不存在或不是在岗管培生，整批已回滚`);
      }
    }

    for (const item of plan.projects) {
      const prior = refs.get(refKey(PROJECT_TABLE, item.sourceRecordId));
      if (prior) { alreadyImported++; continue; }
      await client.query(
        `insert into project (id, name, goal, acceptance_criteria, doc_url, status, created_by)
         values ($1, $2, $3, $4, $5, 'draft', $6)`,
        [item.targetId, item.name, item.goal, item.acceptanceCriteria, item.docUrl, actorId],
      );
      if (!item.leadUserId) throw new Error(`项目「${item.name}」没有可写入的主责人`);
      await client.query('insert into project_member (project_id, trainee_id, role) values ($1, $2, \'lead\')', [item.targetId, item.leadUserId]);
      await client.query(
        `insert into event_log (type, subject_type, subject_id, actor_id, source, project_id, payload)
         values ('IMPORT', 'project', $1, $2, 'import', $1, $3::jsonb)`,
        [item.targetId, actorId, JSON.stringify({ source: plan.source, sourceTable: PROJECT_TABLE, sourceRecordId: item.sourceRecordId, sourceStatus: item.sourceStatus, unmappedFields: item.unmappedFields })],
      );
      await client.query('insert into import_ref (source, source_table, source_record_id, target_object_type, target_object_id) values ($1, $2, $3, \'project\', $4)', [plan.source, PROJECT_TABLE, item.sourceRecordId, item.targetId]);
      refs.set(refKey(PROJECT_TABLE, item.sourceRecordId), { source: plan.source, source_table: PROJECT_TABLE, source_record_id: item.sourceRecordId, target_object_type: 'project', target_object_id: item.targetId });
      projectsCreated++;
    }

    for (const item of plan.milestones) {
      const prior = refs.get(refKey(TASK_TABLE, item.sourceRecordId));
      if (prior) { alreadyImported++; continue; }
      const sourceProject = refs.get(refKey(PROJECT_TABLE, item.sourceProjectRecordId));
      const projectId = sourceProject?.target_object_id ?? item.projectId;
      if (!projectId || !item.dueAt) throw new Error(`任务「${item.name}」缺少项目或截止时间`);
      const project = await client.query<{ id: string; status: string }>('select id, status from project where id = $1 for update', [projectId]);
      if (!project.rows[0]) throw new Error('没有这个项目');
      if (project.rows[0].status === 'ended') throw new Error('项目已结束，不能再新建节点');
      await client.query(
        `insert into milestone (id, project_id, name, goal, acceptance_criteria, original_due_at, due_at, status, created_by)
         values ($1, $2, $3, $4, $5, $6, $6, $7, $8)`,
        [item.targetId, projectId, item.name, item.goal, item.acceptanceCriteria, item.dueAt, item.status, actorId],
      );
      await client.query(
        `insert into event_log (type, subject_type, subject_id, actor_id, source, project_id, payload)
         values ('IMPORT', 'milestone', $1, $2, 'import', $3, $4::jsonb)`,
        [item.targetId, actorId, projectId, JSON.stringify({ source: plan.source, sourceTable: TASK_TABLE, sourceRecordId: item.sourceRecordId, sourceCompletion: item.sourceCompletion, actualCompletedAt: item.unmappedFields['实际完成时间'] ?? null, unmappedFields: item.unmappedFields })],
      );
      await client.query('insert into import_ref (source, source_table, source_record_id, target_object_type, target_object_id) values ($1, $2, $3, \'milestone\', $4)', [plan.source, TASK_TABLE, item.sourceRecordId, item.targetId]);
      milestonesCreated++;
    }
    const reconciliation = await reconcileImport(client, {
      projects: plan.projects.map(item => ({ record_id: item.sourceRecordId, fields: {} })),
      tasks: plan.milestones.map(item => ({ record_id: item.sourceRecordId, fields: {} })),
    }, plan.source);
    await client.query('commit');
    inTransaction = false;
    return { projectsCreated, milestonesCreated, alreadyImported, reconciliation };
  } catch (error) {
    if (inTransaction) await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

/** 按来源引用核对源记录 ID 集合，并检查每条引用指向的目标对象存在且类型正确。 */
export async function reconcileImport(pool: pg.Pool | pg.PoolClient, source: BitableSource, sourceName = DEFAULT_SOURCE): Promise<ReconciliationResult> {
  const rows = await pool.query<ExistingRef & { target_exists: boolean }>(
    `select r.source_table, r.source_record_id, r.target_object_type, r.target_object_id,
            case when r.target_object_type = 'project' then p.id is not null
                 when r.target_object_type = 'milestone' then m.id is not null else false end as target_exists
       from import_ref r
       left join project p on r.target_object_type = 'project' and p.id = r.target_object_id
       left join milestone m on r.target_object_type = 'milestone' and m.id = r.target_object_id
      where r.source = $1`,
    [sourceName],
  );
  const projectRows = rows.rows.filter(row => row.source_table === PROJECT_TABLE);
  const taskRows = rows.rows.filter(row => row.source_table === TASK_TABLE);
  const result = {
    projects: { source: new Set(source.projects.map(item => item.record_id)).size, imported: projectRows.length },
    tasks: { source: new Set(source.tasks.map(item => item.record_id)).size, imported: taskRows.length },
  };
  const differences: string[] = [
    result.projects.source === result.projects.imported ? null : `项目：源表 ${result.projects.source} 条，已导入引用 ${result.projects.imported} 条`,
    result.tasks.source === result.tasks.imported ? null : `里程碑：源表 ${result.tasks.source} 条，已导入引用 ${result.tasks.imported} 条`,
  ].filter((value): value is string => Boolean(value));
  const unknownTables = rows.rows.filter(row => row.source_table !== PROJECT_TABLE && row.source_table !== TASK_TABLE);
  if (unknownTables.length) differences.push(`存在未纳入本次源表的引用：${unknownTables.map(row => `${row.source_table}/${row.source_record_id}`).join('、')}`);
  for (const [label, tableRows, expected, targetType] of [
    ['项目', projectRows, new Set(source.projects.map(item => item.record_id)), 'project'],
    ['任务事项', taskRows, new Set(source.tasks.map(item => item.record_id)), 'milestone'],
  ] as const) {
    const actual = new Set(tableRows.map(row => row.source_record_id));
    const missing = [...expected].filter(id => !actual.has(id));
    const unexpected = [...actual].filter(id => !expected.has(id));
    if (missing.length || unexpected.length) differences.push(`${label}源记录 ID 不一致：缺少 ${missing.join('、') || '无'}；多出 ${unexpected.join('、') || '无'}`);
    const invalid = tableRows.filter(row => row.target_object_type !== targetType || !row.target_exists);
    if (invalid.length) differences.push(`${label}引用的目标不存在或类型错误：${invalid.map(row => `${row.source_record_id}→${row.target_object_type}:${row.target_object_id}`).join('、')}`);
  }
  if (differences.length) throw new Error(`导入后对账不一致：${differences.join('；')}`);
  return result;
}

async function localDatabaseData(url: string): Promise<{ pool: pg.Pool; refs: ExistingRef[]; users: ImportUser[] }> {
  const { createPool } = await import('../db.ts');
  const pool = createPool(url);
  try {
    const [refs, users] = await Promise.all([
      pool.query<ExistingRef>('select source, source_table, source_record_id, target_object_type, target_object_id from import_ref where source = $1', [DEFAULT_SOURCE]),
      pool.query<ImportUser>('select id, feishu_open_id, name, role, stopped_at from app_user'),
    ]);
    return { pool, refs: refs.rows, users: users.rows };
  } catch (error) {
    await pool.end();
    throw error;
  }
}

function printPlan(plan: ImportPlan): void {
  console.log('多维表格项目导入预览');
  console.log(`来源：${plan.source}`);
  console.log(`项目：源表 ${plan.reconciliation.projects.source} 条；计划新建 ${plan.reconciliation.projects.plannedNew} 条；已导入跳过 ${plan.reconciliation.projects.alreadyImported} 条`);
  console.log(`任务事项：源表 ${plan.reconciliation.tasks.source} 条；计划新建 ${plan.reconciliation.tasks.plannedNew} 条；已导入跳过 ${plan.reconciliation.tasks.alreadyImported} 条`);
  for (const item of plan.projects) console.log(`项目 ${item.sourceRecordId}｜${item.name || '（空标题）'}｜导入状态：待确认立项｜源状态：${item.sourceStatus ?? '缺失'}｜主责 ${item.leadUserId ? '已匹配' : '待匹配'}｜${item.skipped ? '跳过' : '新建'}｜缺失：${item.missingFields.join('、') || '无'}`);
  for (const item of plan.milestones) console.log(`里程碑 ${item.sourceRecordId}｜${item.name || '（空标题）'}｜导入状态：${item.status === 'passed' ? '源表标记已完成' : '未开始'}｜截止 ${item.dueAt ?? '缺失'}｜${item.skipped ? '跳过' : '新建'}｜缺失：${item.missingFields.join('、') || '无'}`);
  if (plan.blockers.length) {
    console.log('阻断问题：');
    for (const item of plan.blockers) console.log(`- ${item.sourceTable}/${item.sourceRecordId}：${item.message}`);
  }
  if (plan.questions.length) {
    console.log('待人工判断（只列出，不自动删除）：');
    for (const item of plan.questions) if (item.message) console.log(`- ${item.sourceTable}/${item.sourceRecordId}「${item.title || '空标题'}」：${item.message}`);
  }
}

export async function runCli(args = process.argv.slice(2), env = process.env): Promise<void> {
  const fileIndex = args.indexOf('--file');
  if (fileIndex < 0 || !args[fileIndex + 1]) throw new Error('用法：node server/src/import/bitable-projects.ts --file <json> [--apply --actor <管理者用户ID>]');
  const apply = args.includes('--apply');
  const actorIndex = args.indexOf('--actor');
  const actorId = actorIndex >= 0 ? args[actorIndex + 1] : undefined;
  if (apply && !actorId) throw new Error('--apply 必须同时提供 --actor <管理者用户ID>');
  const file = path.resolve(args[fileIndex + 1]);
  const source = JSON.parse(await fs.readFile(file, 'utf8')) as BitableSource;
  if (!Array.isArray(source.projects) || !Array.isArray(source.tasks)) throw new Error('JSON 须包含 projects 与 tasks 两个数组');

  const url = env.DATABASE_URL;
  let pool: pg.Pool | null = null;
  let refs: ExistingRef[] = [];
  let users: ImportUser[] = [];
  if (url) {
    const refusal = apply ? (await import('../seed.ts')).demoRefusal(env, url) : localHostRefusal(url);
    if (refusal) throw new Error(refusal);
    const data = await localDatabaseData(url);
    ({ pool, refs, users } = data);
  } else if (apply) {
    throw new Error('没有设置 DATABASE_URL；先启动本机演示库');
  }
  try {
    const plan = planImport(source, refs, users);
    printPlan(plan);
    if (!apply) return;
    if (plan.blockers.length) throw new ImportBlockedError(plan.blockers);
    const applied = await applyImport(pool!, plan, actorId!, { env, databaseUrl: url! });
    console.log(`导入完成：新建项目 ${applied.projectsCreated} 个，里程碑 ${applied.milestonesCreated} 个，重复跳过 ${applied.alreadyImported} 条。`);
    console.log(`事务内对账一致：项目 ${applied.reconciliation.projects.imported}/${applied.reconciliation.projects.source}，里程碑 ${applied.reconciliation.tasks.imported}/${applied.reconciliation.tasks.source}。`);
  } finally {
    if (pool) await pool.end();
  }
}

function localHostRefusal(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) return 'DATABASE_URL 必须是 PostgreSQL 连接串';
    if (parsed.search) return '本机数据库连接串不能带参数';
    if (!['127.0.0.1', 'localhost'].includes(parsed.hostname)) return `只允许连接本机数据库，不连接 ${parsed.hostname}`;
    return null;
  } catch {
    return 'DATABASE_URL 格式不对';
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runCli().catch(error => {
    console.error(`导入失败：${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
