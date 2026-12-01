// 工作日日历（issue #21）集成测试：表约束、示例数据、管理员按月查询与增删改、非管理员只读、
// 日历改动后新推算按新日历且已落成任务截止不自动改。连真测试库，与其他后端测试共用同一把测试锁。
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from './app.ts';
import { type Actor, authorize } from './authorize.ts';
import { createPool } from './db.ts';
import { DEMO_COOKIE } from './demo.ts';
import { resetDemo } from './seed.ts';
import { checkConnectedTestDb, checkTestUrl } from './testdb.ts';
import { addWorkdaysWithDb, atBj, SAMPLE_WORKDAY_CALENDAR, shiftWorkdaysWithDb, workdaysBetweenWithDb } from './workday.ts';

const url = process.env.TEST_DATABASE_URL;
const refused = checkTestUrl(url);
if (refused) throw new Error(`不清库，停止测试：${refused}`);

const TEST_LOCK = 5_320_002;
let pool: pg.Pool;
let lockClient: pg.PoolClient;

before(async () => {
  pool = createPool(url);
  lockClient = await pool.connect();
  const wrong = await checkConnectedTestDb(lockClient);
  if (wrong) throw new Error(`不清库，停止测试：${wrong}`);
  await lockClient.query('select pg_advisory_lock($1)', [TEST_LOCK]);
});

beforeEach(async () => {
  await resetDemo(pool, { TRAINEE_HUB_DEMO: '1' }, url);
});

after(async () => {
  await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
  lockClient.release();
  await pool.end();
});

async function call(demo: boolean, path: string, init: { method?: string; cookie?: string; body?: unknown; origin?: string } = {}) {
  const server = createApp(pool, { demo });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const headers: Record<string, string> = {};
    if (init.cookie) headers.cookie = init.cookie;
    if (init.origin) headers.origin = init.origin;
    if (init.body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : typeof init.body === 'string' ? init.body : JSON.stringify(init.body),
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  } finally {
    server.close();
  }
}

const cookieOf = (id: string) => `${DEMO_COOKIE}=${id}`;

describe('workday_calendar 表约束与示例数据', () => {
  test('表存在、同一天只能有一条、名称不能为空', async () => {
    const { rows } = await pool.query<{ ok: boolean }>("select to_regclass('workday_calendar') is not null as ok");
    assert.equal(rows[0].ok, true);
    await assert.rejects(
      pool.query("insert into workday_calendar (date, is_workday, name) values ('2026-10-01', false, '重复国庆')"),
      /workday_calendar_pkey/,
    );
    await assert.rejects(
      pool.query("insert into workday_calendar (date, is_workday, name) values ('2026-12-25', false, '   ')"),
      /workday_calendar_name_check/,
    );
  });

  test('初始化附带 2026 Q4–2027 年初示例数据（中秋、国庆、调休、元旦），且均标明为示例', async () => {
    const r = await call(true, '/api/workday-calendar', { cookie: cookieOf('u-zhou') });
    assert.equal(r.status, 200);
    const entries = r.body.entries as { date: string; workday: boolean; name: string; isSample: boolean }[];
    assert.equal(entries.length, SAMPLE_WORKDAY_CALENDAR.length);
    assert.equal(r.body.hasSample, true);
    assert.equal(entries.every(e => e.isSample), true);
    assert.ok(entries.some(e => e.date === '2026-09-25' && !e.workday && e.name === '中秋节'));
    assert.ok(entries.some(e => e.date === '2026-09-27' && e.workday && e.name === '国庆调休'));
    assert.ok(entries.some(e => e.date === '2026-10-01' && !e.workday && e.name === '国庆节'));
    assert.ok(entries.some(e => e.date === '2026-10-10' && e.workday && e.name === '国庆调休'));
    assert.ok(entries.some(e => e.date === '2027-01-01' && !e.workday && e.name === '元旦'));
  });
});

describe('权限校验：管理员可增删改，非管理员只能读', () => {
  test('authorize({ kind: "admin" }) 只放行管理员', () => {
    const lin: Actor = { id: 'u-lin', name: '林夏', role: 'trainee', isAdmin: false };
    const wu: Actor = { id: 'u-wu', name: '吴桐', role: 'mentor', isAdmin: false };
    const zhou: Actor = { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true };
    assert.equal(authorize(null, { kind: 'admin' }).ok, false);
    assert.deepEqual(authorize(lin, { kind: 'admin', action: '维护工作日日历' }), { ok: false, status: 403, reason: '只有管理员可以维护工作日日历' });
    assert.deepEqual(authorize(wu, { kind: 'admin', action: '维护工作日日历' }), { ok: false, status: 403, reason: '只有管理员可以维护工作日日历' });
    assert.equal(authorize(zhou, { kind: 'admin', action: '维护工作日日历' }).ok, true);
  });

  test('非演示模式或未登录一律 401；跨来源 403', async () => {
    for (const [method, path, body] of [
      ['GET', '/api/workday-calendar', undefined],
      ['POST', '/api/workday-calendar', { date: '2026-11-11', workday: false, name: '团建' }],
      ['PUT', '/api/workday-calendar/2026-11-11', { workday: false, name: '团建' }],
      ['DELETE', '/api/workday-calendar/2026-10-01', undefined],
    ] as const) {
      assert.equal((await call(false, path, { method, cookie: cookieOf('u-zhou'), body })).status, 401, `non-demo ${method} ${path}`);
      assert.equal((await call(true, path, { method, body })).status, 401, `anon ${method} ${path}`);
    }
    assert.equal((await call(true, '/api/workday-calendar', { cookie: cookieOf('u-zhou'), origin: 'https://evil.example' })).status, 403);
  });

  test('管培生与普通带教只能读，不能增删改（403 且不写库不写事件）', async () => {
    for (const userId of ['u-lin', 'u-wu']) {
      const cookie = cookieOf(userId);
      const readAll = await call(true, '/api/workday-calendar', { cookie });
      assert.equal(readAll.status, 200, `${userId} read all`);
      const readOct = await call(true, '/api/workday-calendar?month=2026-10', { cookie });
      assert.equal(readOct.status, 200, `${userId} read month`);
      assert.equal((readOct.body.entries as unknown[]).length, 8);

      const eventsBefore = (await pool.query<{ n: number }>('select count(*)::int as n from event_log')).rows[0].n;
      const rowsBefore = (await pool.query<{ n: number }>('select count(*)::int as n from workday_calendar')).rows[0].n;

      const post = await call(true, '/api/workday-calendar', { method: 'POST', cookie, body: { date: '2026-11-11', workday: false, name: '私自放假' } });
      assert.equal(post.status, 403, `${userId} POST`);
      assert.match(String(post.body.error), /管理员/);

      const put = await call(true, '/api/workday-calendar/2026-10-01', { method: 'PUT', cookie, body: { workday: true, name: '改掉国庆' } });
      assert.equal(put.status, 403, `${userId} PUT`);

      const del = await call(true, '/api/workday-calendar/2026-10-01', { method: 'DELETE', cookie });
      assert.equal(del.status, 403, `${userId} DELETE`);

      assert.equal((await pool.query<{ n: number }>('select count(*)::int as n from event_log')).rows[0].n, eventsBefore);
      assert.equal((await pool.query<{ n: number }>('select count(*)::int as n from workday_calendar')).rows[0].n, rowsBefore);
    }
  });
});

describe('管理员按月查看与增删改', () => {
  test('按月查询、新增、重复拒绝、编辑覆盖（去掉示例标记）、删除并记入事件日志', async () => {
    const cookie = cookieOf('u-zhou');

    // 按月查询
    const sep = await call(true, '/api/workday-calendar?month=2026-09', { cookie });
    assert.equal(sep.status, 200);
    assert.equal(sep.body.month, '2026-09');
    assert.deepEqual((sep.body.entries as { date: string }[]).map(e => e.date), ['2026-09-25', '2026-09-27']);

    const nov = await call(true, '/api/workday-calendar?month=2026-11', { cookie });
    assert.equal(nov.status, 200);
    assert.deepEqual(nov.body.entries, []);
    assert.equal(nov.body.hasSample, false);

    // 新增
    const created = await call(true, '/api/workday-calendar', {
      method: 'POST', cookie, body: { date: '2026-11-18', workday: false, name: '公司年会' },
    });
    assert.equal(created.status, 201);
    const ce = created.body.entry as { date: string; workday: boolean; name: string; isSample: boolean; updatedBy: string };
    assert.equal(ce.date, '2026-11-18');
    assert.equal(ce.workday, false);
    assert.equal(ce.name, '公司年会');
    assert.equal(ce.isSample, false);
    assert.equal(ce.updatedBy, 'u-zhou');

    // 同一天重复新增 -> 409
    const dup = await call(true, '/api/workday-calendar', {
      method: 'POST', cookie, body: { date: '2026-11-18', workday: true, name: '重复' },
    });
    assert.equal(dup.status, 409);

    // 编辑已有记录（含示例记录 -> 编辑后 isSample 变为 false）
    const edited = await call(true, '/api/workday-calendar/2027-01-01', {
      method: 'PUT', cookie, body: { workday: false, name: '元旦法定假' },
    });
    assert.equal(edited.status, 200);
    assert.equal((edited.body.entry as { name: string; isSample: boolean }).name, '元旦法定假');
    assert.equal((edited.body.entry as { isSample: boolean }).isSample, false);

    // 删除
    const del = await call(true, '/api/workday-calendar/2026-11-18', { method: 'DELETE', cookie });
    assert.equal(del.status, 200);
    assert.deepEqual(del.body, { deleted: true, date: '2026-11-18' });

    // 删除不存在 -> 404
    const delAgain = await call(true, '/api/workday-calendar/2026-11-18', { method: 'DELETE', cookie });
    assert.equal(delAgain.status, 404);

    // 事件日志记录完整
    const logs = await pool.query<{ type: string; subject_id: string; actor_id: string }>(
      "select type, subject_id, actor_id from event_log where subject_type = 'workday_calendar' order by occurred_at, id",
    );
    assert.deepEqual(logs.rows, [
      { type: 'workday_calendar_create', subject_id: '2026-11-18', actor_id: 'u-zhou' },
      { type: 'workday_calendar_update', subject_id: '2027-01-01', actor_id: 'u-zhou' },
      { type: 'workday_calendar_delete', subject_id: '2026-11-18', actor_id: 'u-zhou' },
    ]);
  });

  test('非法参数校验返回 400 / 405', async () => {
    const cookie = cookieOf('u-zhou');
    assert.equal((await call(true, '/api/workday-calendar?month=2026-13', { cookie })).status, 400);
    assert.equal((await call(true, '/api/workday-calendar?month=2026-10&from=2026-10-01', { cookie })).status, 400);
    assert.equal((await call(true, '/api/workday-calendar?from=2026-10-10&to=2026-10-01', { cookie })).status, 400);
    assert.equal((await call(true, '/api/workday-calendar', { method: 'POST', cookie, body: { date: '2026-02-30', workday: false, name: '无效日期' } })).status, 400);
    assert.equal((await call(true, '/api/workday-calendar', { method: 'POST', cookie, body: { date: '2026-11-11', workday: false, name: '   ' } })).status, 400);
    assert.equal((await call(true, '/api/workday-calendar', { method: 'POST', cookie, body: { date: '2026-11-11', workday: false, name: 'bad\0name' } })).status, 400);
    assert.equal((await call(true, '/api/workday-calendar', { method: 'POST', cookie, body: { date: '2026-11-11', workday: 'yes', name: '类型错' } })).status, 400);
    assert.equal((await call(true, '/api/workday-calendar/%E0%A4%A', { method: 'DELETE', cookie })).status, 400);
    assert.equal((await call(true, '/api/workday-calendar', { method: 'DELETE', cookie })).status, 405);
    assert.equal((await call(true, '/api/workday-calendar/2026-10-01', { method: 'POST', cookie, body: {} })).status, 405);
  });
});

describe('日历改动后的生效边界', () => {
  test('日历改动后新算出的期限按新日历，已经落成的任务与里程碑截止不自动改', async () => {
    const cookie = cookieOf('u-zhou');
    const tasksBefore = (await pool.query('select id, open_at, due_at from task_instance order by id')).rows;
    const milestonesBefore = (await pool.query('select id, original_due_at, due_at from milestone order by id')).rows;

    // 改前：2026-11-12（周四）18:00 + 2 个工作日 = 2026-11-16（周一）18:00（中间 11-13 是周五，11-14/15 是周末）
    assert.equal(await addWorkdaysWithDb(pool, atBj('2026-11-12', '18:00'), 2), atBj('2026-11-16', '18:00'));
    assert.equal(await workdaysBetweenWithDb(pool, atBj('2026-11-12'), atBj('2026-11-16')), 2);

    // 管理员把 2026-11-13（周五）设为放假、把 2026-11-14（周六）设为调休上班，再把 2026-11-16（周一）设为放假
    assert.equal((await call(true, '/api/workday-calendar', { method: 'POST', cookie, body: { date: '2026-11-13', workday: false, name: '公司休假' } })).status, 201);
    assert.equal((await call(true, '/api/workday-calendar', { method: 'POST', cookie, body: { date: '2026-11-16', workday: false, name: '活动放假' } })).status, 201);

    // 改后：新算出的期限立即按新日历推算（跳过 11-13、11-14、11-15、11-16，第 1 个工作日是 11-17，第 2 个是 11-18）
    assert.equal(await shiftWorkdaysWithDb(pool, '2026-11-12', 2), '2026-11-18');
    assert.equal(await addWorkdaysWithDb(pool, atBj('2026-11-12', '18:00'), 2), atBj('2026-11-18', '18:00'));
    assert.equal(await workdaysBetweenWithDb(pool, atBj('2026-11-12'), atBj('2026-11-16')), 0);

    // 已经落成的任务与里程碑截止完全不变
    const tasksAfter = (await pool.query('select id, open_at, due_at from task_instance order by id')).rows;
    const milestonesAfter = (await pool.query('select id, original_due_at, due_at from milestone order by id')).rows;
    assert.deepEqual(tasksAfter, tasksBefore);
    assert.deepEqual(milestonesAfter, milestonesBefore);
  });
});
