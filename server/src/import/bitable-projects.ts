// 从本地多维表格 JSON 规划并导入项目与里程碑。此模块不连接飞书。
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type pg from 'pg';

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
const stableId = (kind: 'project' | 'milestone', recordId: string): string => `bitable-${kind}-${createHash('sha256').update(recordId).digest('hex').slice(0, 32)}`;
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
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function isComplete(value: unknown): boolean | null {
  if (value === true || value === '已完成' || value === '是' || value === 'true') return true;
  if (value === false || value === '未完成' || value === '否' || value === 'false') return false;
  return null;
}

function selectedUnmapped(fields: Record<string, unknown>, names: string[]): Record<string, unknown> {
  return Object.fromEntries(names.filter(name => Object.hasOwn(fields, name)).map(name => [name, fields[name]]));
}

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
    const targetId = prior?.target_object_id ?? stableId('project', recordId);
    projectTargetIds.set(recordId, targetId);
    return {
      sourceRecordId: recordId, targetId, name, goal: hasText(fields['项目定义']) ? fields['项目定义'].trim() : '', acceptanceCriteria: '',
      docUrl: hasText(fields['项目文档']) ? fields['项目文档'].trim() : null, status: 'draft',
      leadUserId: user?.id ?? null, sourceStatus, missingFields,
      unmappedFields: selectedUnmapped(fields, ['项目创建时间', '项目截止时间', '项目类型']),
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
    else if (!dueAt) addBlocker(TASK_TABLE, recordId, '截止时间不是有效的毫秒时间戳，整批阻断');
    if (present(fields['是否完成']) && completion === null) addBlocker(TASK_TABLE, recordId, `无法识别「是否完成」取值「${text(fields['是否完成'])}」`);
    if (!present(fields['是否完成'])) questions.push({ sourceTable: TASK_TABLE, sourceRecordId: recordId, title: name, message: '是否完成缺失，暂按未完成预览；待人工判断' });
    if (!hasText(fields['任务事项'])) questions.push({ sourceTable: TASK_TABLE, sourceRecordId: recordId, title: name, message: '任务标题为空；保留记录，待人工判断' });
    return {
      sourceRecordId: recordId, targetId: prior?.target_object_id ?? stableId('milestone', recordId),
      sourceProjectRecordId, projectId: sourceProject ? projectId : null, name,
      goal: hasText(fields['交付物']) ? fields['交付物'].trim() : '', acceptanceCriteria: '', dueAt,
      status: completion === true ? 'passed' : 'todo', sourceCompletion: fields['是否完成'] ?? null,
      missingFields, unmappedFields: selectedUnmapped(fields, ['父记录', '环节阶段', '节点类型', '主责任人', '开始时间', '实际完成时间', '逾期状态']),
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

/** 在单个事务中写入项目、主责、里程碑、事件和幂等引用；任何错误整批回滚。 */
export async function applyImport(pool: pg.Pool, plan: ImportPlan, actorId: string): Promise<{ projectsCreated: number; milestonesCreated: number; alreadyImported: number }> {
  if (plan.blockers.length) throw new ImportBlockedError(plan.blockers);
  if (!actorId) throw new Error('缺少导入操作人 ID');
  const client = await pool.connect();
  let inTransaction = false;
  let projectsCreated = 0;
  let milestonesCreated = 0;
  let alreadyImported = 0;
  try {
    await client.query('begin');
    inTransaction = true;
    const actor = await client.query<{ is_admin: boolean }>('select is_admin from app_user where id = $1 for share', [actorId]);
    if (!actor.rows[0]?.is_admin) throw new Error(`导入操作人「${actorId}」不存在或不是管理员`);
    const refsResult = await client.query<ExistingRef>('select source, source_table, source_record_id, target_object_type, target_object_id from import_ref where source = $1 for share', [plan.source]);
    const refs = new Map(refsResult.rows.map(ref => [refKey(ref.source_table, ref.source_record_id), ref]));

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
    await client.query('commit');
    inTransaction = false;
    return { projectsCreated, milestonesCreated, alreadyImported };
  } catch (error) {
    if (inTransaction) await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

/** 按来源引用核对当前 JSON 的源记录数；不一致时抛出逐表差异。 */
export async function reconcileImport(pool: pg.Pool, source: BitableSource, sourceName = DEFAULT_SOURCE): Promise<{ projects: { source: number; imported: number }; tasks: { source: number; imported: number } }> {
  const rows = await pool.query<{ source_table: string; count: number }>(
    `select source_table, count(*)::int as count from import_ref where source = $1 and source_table = any($2) group by source_table`,
    [sourceName, [PROJECT_TABLE, TASK_TABLE]],
  );
  const counts = new Map(rows.rows.map(row => [row.source_table, row.count]));
  const result = {
    projects: { source: source.projects.length, imported: counts.get(PROJECT_TABLE) ?? 0 },
    tasks: { source: source.tasks.length, imported: counts.get(TASK_TABLE) ?? 0 },
  };
  const differences = [
    result.projects.source === result.projects.imported ? null : `项目：源表 ${result.projects.source} 条，已导入引用 ${result.projects.imported} 条`,
    result.tasks.source === result.tasks.imported ? null : `里程碑：源表 ${result.tasks.source} 条，已导入引用 ${result.tasks.imported} 条`,
  ].filter((value): value is string => Boolean(value));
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
    const applied = await applyImport(pool!, plan, actorId!);
    const counts = await reconcileImport(pool!, source);
    console.log(`导入完成：新建项目 ${applied.projectsCreated} 个，里程碑 ${applied.milestonesCreated} 个，重复跳过 ${applied.alreadyImported} 条。`);
    console.log(`对账一致：项目 ${counts.projects.imported}/${counts.projects.source}，里程碑 ${counts.tasks.imported}/${counts.tasks.source}。`);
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
