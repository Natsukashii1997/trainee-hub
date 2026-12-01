import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';
import type pg from 'pg';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import {
  applyImport, DEFAULT_SOURCE, ImportBlockedError, planImport, reconcileImport,
  type BitableSource, type ImportUser,
} from './bitable-projects.ts';

const readFixture = (file: string) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${file}`, import.meta.url), 'utf8')) as BitableSource;
const sourceFixture = () => readFixture('bitable-sample.json');
const users: ImportUser[] = [
  { id: 'user-demo-01', feishu_open_id: 'ou_demo_trainee_01', name: '虚构甲', role: 'trainee', stopped_at: null },
  { id: 'user-demo-02', feishu_open_id: 'ou_demo_trainee_02', name: '虚构乙', role: 'trainee', stopped_at: null },
];

describe('planImport：纯函数预览', () => {
  test('生成项目和里程碑预览，保留缺失字段并显示源表对账数', () => {
    const source = sourceFixture();
    const plan = planImport(source, [], users);
    assert.equal(plan.projects.length, 2);
    assert.equal(plan.milestones.length, 7);
    assert.deepEqual(plan.reconciliation, {
      projects: { source: 2, plannedNew: 2, alreadyImported: 0 },
      tasks: { source: 7, plannedNew: 7, alreadyImported: 0 },
    });
    assert.deepEqual(plan.blockers, []);
    assert.equal(plan.projects[0].status, 'draft');
    assert.equal(plan.projects[0].goal, '整理虚构的项目资料并形成目录。');
    assert.equal(plan.projects[1].goal, '');
    assert.equal(plan.projects[0].acceptanceCriteria, '');
    assert.equal(plan.projects[0].leadUserId, 'user-demo-01');
    assert.equal(plan.milestones[1].status, 'passed');
    assert.equal(plan.milestones[1].goal, '');
    assert.equal(plan.milestones[1].acceptanceCriteria, '');
    assert.equal(plan.milestones[1].unmappedFields['实际完成时间'], 1793836800000);
    assert.equal(plan.projects[0].sourceStatus, '未启动');
  });

  test('重复标题只进入待判断清单，不删除计划记录；空标题也保留', () => {
    const source = sourceFixture();
    source.tasks[4].fields['任务事项'] = '';
    const plan = planImport(source, [], users);
    assert.equal(plan.milestones.length, 7);
    assert.equal(plan.milestones[2].name, '整理虚构目录');
    assert.equal(plan.milestones[3].name, '整理虚构目录');
    assert.ok(plan.blockers.some(item => item.sourceRecordId === source.tasks[4].record_id && item.message.includes('缺少任务名称')));
    assert.ok(plan.questions.some(item => item.message.includes('重复任务标题')));
    assert.ok(plan.questions.some(item => item.sourceRecordId === source.tasks[4].record_id && item.message.includes('标题为空')));
  });

  test('缺少截止时间、主责人无法匹配、任务关联项目不在源表时列阻断', () => {
    const source = readFixture('bitable-blocked-sample.json');
    source.projects[0].fields['总负责人'] = [{ id: 'ou_not_mapped', name: '虚构未匹配人员' }];
    source.tasks[0].fields['所属项目'] = [{ id: 'rec_missing_project', name: '不存在的虚构项目' }];
    const plan = planImport(source, [], users);
    assert.ok(plan.blockers.some(item => item.message.includes('缺少截止时间')));
    assert.ok(plan.blockers.some(item => item.message.includes('所属项目不在本次源表中')));
    assert.ok(plan.blockers.some(item => item.sourceTable === '工作项目' && item.message.includes('找不到')));
  });

  test('源项目已完成时整批阻断；项目仍预览为 draft', () => {
    const source = sourceFixture();
    source.projects[0].fields['状态'] = '已完成';
    const plan = planImport(source, [], users);
    assert.ok(plan.blockers.some(item => item.message === '源表已完成，结项信息源表没有，等常浩定'));
    assert.ok(plan.projects.every(item => item.status === 'draft'));
  });

  test('已有来源引用在预览中跳过并计入已存在数', () => {
    const source = sourceFixture();
    const refs = [
      { source: DEFAULT_SOURCE, source_table: '工作项目', source_record_id: source.projects[0].record_id, target_object_type: 'project', target_object_id: 'project-existing-01' },
      { source: DEFAULT_SOURCE, source_table: '任务事项', source_record_id: source.tasks[0].record_id, target_object_type: 'milestone', target_object_id: 'milestone-existing-01' },
    ];
    const plan = planImport(source, refs, users);
    assert.equal(plan.projects[0].skipped, true);
    assert.equal(plan.projects[0].targetId, 'project-existing-01');
    assert.equal(plan.milestones[0].skipped, true);
    assert.deepEqual(plan.reconciliation, {
      projects: { source: 2, plannedNew: 1, alreadyImported: 1 },
      tasks: { source: 7, plannedNew: 6, alreadyImported: 1 },
    });
  });

  test('open_id 匹配到带教或已停用用户时阻断项目主责', () => {
    const source = sourceFixture();
    const mentor = { ...users[0], name: '虚构带教', role: 'mentor' };
    const plan = planImport(source, [], [mentor, users[1]]);
    assert.ok(plan.blockers.some(item => item.message === '总负责人「虚构甲」不是在岗管培生，不能当项目主责'));

    const stopped = { ...users[0], stopped_at: '2026-11-01T00:00:00.000Z' };
    const stoppedPlan = planImport(source, [], [stopped, users[1]]);
    assert.ok(stoppedPlan.blockers.some(item => item.message === '总负责人「虚构甲」不是在岗管培生，不能当项目主责'));
  });

  test('缺截止样本的阻断信息可读', () => {
    const plan = planImport(readFixture('bitable-blocked-sample.json'), [], users);
    assert.ok(plan.blockers.some(item => item.message === '缺少截止时间；里程碑截止为必填，整批阻断'));
  });
});

const testUrl = process.env.TEST_DATABASE_URL;
const testUrlRefusal = checkTestUrl(testUrl);
if (testUrl && testUrlRefusal) throw new Error(`不连接数据库：${testUrlRefusal}`);
const databaseSkip = testUrl ? false : '未设置 TEST_DATABASE_URL；连库用例跳过';

describe('applyImport：本机测试库事务', { skip: databaseSkip }, () => {
  const testLock = 5_320_002;
  let pool: pg.Pool;
  let lockClient: pg.PoolClient;
  let adminId: string;
  let localUsers: ImportUser[];
  let resetTestDemo: typeof import('../seed.ts')['resetDemo'];

  before(async () => {
    const [{ createPool }, { resetDemo }] = await Promise.all([import('../db.ts'), import('../seed.ts')]);
    resetTestDemo = resetDemo;
    pool = createPool(testUrl);
    lockClient = await pool.connect();
    const wrong = await checkConnectedTestDb(lockClient);
    if (wrong) throw new Error(`不清库，停止测试：${wrong}`);
    await lockClient.query('select pg_advisory_lock($1)', [testLock]);
  });
  after(async () => {
    if (!pool) return;
    await lockClient.query('select pg_advisory_unlock($1)', [testLock]);
    lockClient.release();
    await pool.end();
  });
  beforeEach(async () => {
    await resetTestDemo(pool, { TRAINEE_HUB_DEMO: '1' }, testUrl);
    const admin = await pool.query<{ id: string }>('select id from app_user where is_admin limit 1');
    const trainees = await pool.query<{ id: string; feishu_open_id: string | null; name: string; role: string; stopped_at: Date | null }>("select id, feishu_open_id, name, role, stopped_at from app_user where role = 'trainee' order by id limit 2");
    adminId = admin.rows[0].id;
    localUsers = trainees.rows.map((user, index) => ({ ...user, feishu_open_id: `ou_demo_trainee_0${index + 1}` }));
    for (const user of localUsers) await pool.query('update app_user set feishu_open_id = $2 where id = $1', [user.id, user.feishu_open_id]);
  });

  const makePlan = () => planImport(sourceFixture(), [], localUsers);
  const count = async (sql: string) => Number((await pool.query<{ n: string }>(sql)).rows[0].n);

  test('写入项目、里程碑和事件，待确认项目为 draft，按引用对账一致', async () => {
    const source = sourceFixture();
    const plan = planImport(source, [], localUsers);
    const result = await applyImport(pool, plan, adminId);
    assert.deepEqual(result, { projectsCreated: 2, milestonesCreated: 7, alreadyImported: 0 });
    assert.equal(await count('select count(*) as n from project where id like \'bitable-project-%\''), 2);
    assert.equal(await count('select count(*) as n from milestone where id like \'bitable-milestone-%\''), 7);
    assert.equal(await count("select count(*) as n from event_log where source = 'import' and type = 'IMPORT'"), 9);
    assert.equal(await count("select count(*) as n from milestone where status = 'passed'"), 2);
    assert.equal(await count("select count(*) as n from project where id like 'bitable-project-%' and status = 'draft' and confirmed_by is null and confirmed_at is null"), 2);
    const event = await pool.query<{ payload: { sourceStatus: string } }>("select payload from event_log where subject_type = 'project' and source = 'import' order by subject_id limit 1");
    assert.ok(['未启动', '推进中'].includes(event.rows[0].payload.sourceStatus));
    const tally = await reconcileImport(pool, source);
    assert.deepEqual(tally, { projects: { source: 2, imported: 2 }, tasks: { source: 7, imported: 7 } });
  });

  test('相同计划重复执行跳过已导入记录，不产生第二份项目、事件或引用', async () => {
    const plan = makePlan();
    await applyImport(pool, plan, adminId);
    const result = await applyImport(pool, plan, adminId);
    assert.deepEqual(result, { projectsCreated: 0, milestonesCreated: 0, alreadyImported: 9 });
    assert.equal(await count("select count(*) as n from import_ref where source = 'bitable:AI管培工作台'"), 9);
    assert.equal(await count("select count(*) as n from event_log where source = 'import'"), 9);
  });

  test('有阻断问题时拒绝写入', async () => {
    const source = readFixture('bitable-blocked-sample.json');
    source.projects[0].fields['总负责人'] = [{ id: localUsers[0].feishu_open_id, name: localUsers[0].name }];
    const plan = planImport(source, [], localUsers);
    const beforeEvents = await count('select count(*) as n from event_log');
    await assert.rejects(applyImport(pool, plan, adminId), ImportBlockedError);
    assert.equal(await count('select count(*) as n from project where id like \'bitable-project-%\''), 0);
    assert.equal(await count('select count(*) as n from event_log'), beforeEvents);
    assert.equal(await count('select count(*) as n from import_ref'), 0);
  });

  test('中途写入失败时整个事务回滚，不留项目、事件或引用', async () => {
    const plan = makePlan();
    plan.milestones[0].name = null as unknown as string;
    await assert.rejects(applyImport(pool, plan, adminId));
    assert.equal(await count('select count(*) as n from project where id like \'bitable-project-%\''), 0);
    assert.equal(await count('select count(*) as n from milestone where id like \'bitable-milestone-%\''), 0);
    assert.equal(await count("select count(*) as n from event_log where source = 'import'"), 0);
    assert.equal(await count("select count(*) as n from import_ref where source = 'bitable:AI管培工作台'"), 0);
  });

  test('引用项目后来已结束时，拒绝按 C03 新建里程碑', async () => {
    const source = sourceFixture();
    const firstPlan = planImport(source, [], localUsers);
    await applyImport(pool, firstPlan, adminId);
    await pool.query("update project set status = 'ended', end_type = 'done', closed_at = now() where id = $1", [firstPlan.projects[0].targetId]);
    source.tasks.push({ record_id: 'rec_demo_task_after_close', fields: {
      '任务事项': '结束后新增的虚构任务',
      '所属项目': [{ id: source.projects[0].record_id, name: '虚构项目甲：资料整理' }],
      '截止时间': 1795392000000,
      '是否完成': false,
    } });
    const refs = (await pool.query('select source, source_table, source_record_id, target_object_type, target_object_id from import_ref where source = $1', [DEFAULT_SOURCE])).rows;
    const plan = planImport(source, refs, localUsers);
    await assert.rejects(applyImport(pool, plan, adminId), /项目已结束，不能再新建节点/);
    assert.equal(await count('select count(*) as n from milestone where id like \'bitable-milestone-%\''), 7);
    assert.equal(await count("select count(*) as n from import_ref where source = 'bitable:AI管培工作台' and source_record_id = 'rec_demo_task_after_close'"), 0);
  });
});
