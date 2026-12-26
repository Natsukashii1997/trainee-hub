// GitHub 项目的简介和归类走 AI 助手，停更提醒（issue #216）。
import assert from 'node:assert/strict';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { createStore } from '../projects/store.ts';
import type { FeishuConfig } from './feishu.ts';
import type { Board } from './projects.ts';
import { createProjectsWatch } from './projectsWatch.ts';
import { createSession, SESSION_COOKIE, upsertMember } from './session.ts';

const url = process.env.TEST_DATABASE_URL;
const refused = checkTestUrl(url);
if (refused) throw new Error(`不清库，停止测试：${refused}`);

const TEST_LOCK = 5_320_002;
type Obj = Record<string, any>;
let pool: pg.Pool;
let lockClient: pg.PoolClient;
let server: http.Server;
let base: string;
let key: string;
let cookie: string;

before(async () => {
  pool = createPool(url);
  lockClient = await pool.connect();
  const wrong = await checkConnectedTestDb(lockClient);
  if (wrong) throw new Error(`不清库，停止测试：${wrong}`);
  await lockClient.query('select pg_advisory_lock($1)', [TEST_LOCK]);
  await lockClient.query('drop schema public cascade; create schema public');
  await migrate(pool);
  const m = (await upsertMember(pool, { openId: 'ou_admin', unionId: null, tenantKey: 't', name: '管理员', avatarUrl: null }, true))!;
  cookie = `${SESSION_COOKIE}=${encodeURIComponent(await createSession(pool, m.id))}`;
  server = createApp(pool, { feishu: { config: null } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  key = (await call('/admin/agent-keys', { name: 'AI 助手', purpose: 'ai' }, true)).body.token;
});
after(async () => {
  server.close();
  await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
  lockClient.release();
  await pool.end();
});

async function call(path: string, body: unknown, admin = false): Promise<{ status: number; body: Obj }> {
  const res = await fetch(`${base}/api/v4${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(admin ? { cookie } : { authorization: `Bearer ${key}` }) }, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as Obj };
}
const health = () => ({ ok: true, detail: '', checkedAt: new Date().toISOString() });
const next = async () => (await call('/agent/ai/next', { executors: { codex: health(), claude: health() } })).body.task as Obj | null;
const done = (id: string, output: unknown) => call('/agent/ai/done', { id, model: 'm', output });
const row = async (id: number) => (await pool.query('select * from project_repo where id = $1', [id])).rows[0] as Obj;

describe('简介和归类', () => {
  beforeEach(async () => {
    await pool.query('truncate ai_task, ai_executor, project_repo cascade');
    await pool.query(`update ai_setting set executor = case when feature = 'default' then 'claude' else null end, backup = null`);
    await next(); // 让助手先上线
  });
  async function add(id: number, over = '') {
    await pool.query(`insert into project_repo (id, full_name, description, stars, listed, readme, readme_hash, readme_at) values ($1::int, 'a/r' || $1::int, '原描述', $1::int, true, repeat('README 正文', 10), 'h1', now())`, [id]);
    if (over) await pool.query(`update project_repo set ${over} where id = $1`, [id]);
  }

  test('看得到、没有简介的先写，星多的在前；写好直接用，记着是谁写的', async () => {
    await add(1);
    await add(2);
    await add(3, 'listed = false');
    await add(4, 'readme_at = null');
    await add(5, `readme = '', description = '短'`);
    const task = (await next())!;
    assert.match(task.prompt, /a\/r2[\s\S]*README 正文/);
    assert.equal((await done(task.id, { line: '把应用拆开看。', what: '一句完整的话', uses: ['甲', '', '乙', '丙', '丁'], type: '工具' })).status, 200);
    const { intro, intro_hash, intro_tries } = await row(2);
    assert.deepEqual({ ...intro, at: '' }, { line: '把应用拆开看', what: '一句完整的话', uses: ['甲', '乙', '丙'], type: '工具', by: 'Claude', at: '' });
    assert.deepEqual([intro_hash, intro_tries], ['h1', 0]);
    assert.match((await next())!.prompt, /a\/r1/);
    await pool.query(`update ai_task set status = 'failed', input = null, finished_at = now() where status = 'running'`);
    assert.equal(await next(), null);
  });

  test('一个项目写坏了只推迟它自己，别的接着写；到点再试，不限次数', async () => {
    await add(1);
    await add(2);
    const bad = (await next())!;
    await done(bad.id, { line: '长'.repeat(31), what: '话', uses: [], type: '工具' });
    const failed = await row(2);
    assert.equal(failed.intro, null);
    assert.match(failed.intro_note, /超过 30 个字/);
    const other = (await next())!;
    assert.match(other.prompt, /a\/r1/);
    await done(other.id, { line: '好的', what: '话', uses: [], type: '工具' });
    assert.equal(await next(), null);
    await pool.query('update project_repo set intro_tries = 500, intro_next_at = now() where id = 2');
    assert.match((await next())!.prompt, /a\/r2/);
    const { rows: [{ hours }] } = await pool.query(`select extract(epoch from intro_next_at - now()) / 3600 as hours from project_repo where id = 2`);
    assert.ok(Number(hours) > 23 && Number(hours) <= 24);
  });

  test('README 变了，简介写了不到 30 天的不重写', async () => {
    const intro = (days: number, hash = 'h0') => `intro_hash = '${hash}', intro = jsonb_build_object('line', '旧', 'at', now() - interval '${days} days')`;
    await add(1, intro(3));
    await add(2, intro(31));
    await add(3, intro(31, 'h1'));
    assert.match((await next())!.prompt, /a\/r2/);
    await pool.query(`update ai_task set status = 'failed', input = null, finished_at = now()`);
    assert.equal(await next(), null);
  });

  test('和别的后台活轮着来，谁都不会一直排不上', async () => {
    await add(1);
    await add(2);
    const { rows: [{ id: owner }] } = await pool.query('select id from member limit 1');
    for (const title of ['甲', '乙']) {
      const { rows: [r] } = await pool.query(`insert into resource (type, title, summary, author_name, owner_id, status, published_at) values ('prompt', $1, '虚构', 'x', $2, 'published', now()) returning id`, [title, owner]);
      const { rows: [v] } = await pool.query(`insert into resource_version (resource_id, no, content, created_by, demo_status, demo_next_at) values ($1, 1, '虚构正文', $2, 'pending', now()) returning id`, [r.id, owner]);
      await pool.query('update resource set current_version_id = $2 where id = $1', [r.id, v.id]);
    }
    const did: string[] = [];
    for (let i = 0; i < 4; i++) {
      const task = (await next())!;
      did.push((await pool.query('select feature from ai_task where id = $1', [task.id])).rows[0].feature);
      await pool.query(`update ai_task set status = 'failed', input = null, finished_at = now() where id = $1`, [task.id]);
    }
    await pool.query('truncate resource cascade');
    assert.ok(did.every((f, i) => !i || f !== did[i - 1]), did.join(' '));
    assert.deepEqual([...new Set(did)].sort(), ['demo', 'projects']);
  });

  test('一小时最多 60 个；有任务排着就不再加', async () => {
    await add(1);
    const { rows: [{ id: owner }] } = await pool.query('select id from member limit 1');
    const fill = (status: string, n: number) => pool.query(`insert into ai_task (member_id, feature, wanted, executor, handover, input, status, finished_at) select $1, 'projects', 'claude', 'claude', '', case when $2 = 'queued' then '{}'::jsonb end, $2, case when $2 = 'queued' then null else now() end from generate_series(1, $3)`, [owner, status, n]);
    await fill('failed', 60);
    assert.equal(await next(), null);
    await pool.query('truncate ai_task cascade');
    await fill('failed', 59);
    assert.match((await next())!.prompt, /a\/r1/);
  });

  test('精选归类：一批一起问，认不得的分类不要，漏掉的下次再归', async () => {
    for (const id of [1, 2, 3]) await add(id, 'listed = false, in_pool = true');
    const task = (await next())!;
    assert.match(task.prompt, /1 \| a\/r3 \| 原描述/);
    await done(task.id, { results: [{ no: 1, tags: ['实用工具', '没有这类', '编程技能', '创作与设计'] }, { no: 2, tags: [] }, { no: 9, tags: ['实用工具'] }] });
    assert.deepEqual([(await row(3)).tags, (await row(2)).tags, (await row(1)).tags], [['实用工具', '编程技能'], [], null]);
    assert.equal(await next(), null);
    await pool.query('update project_repo set tags_next_at = now()');
    assert.match((await next())!.prompt, /1 \| a\/r1/);
  });
});

describe('停更提醒', () => {
  const config: FeishuConfig = { appId: 'a', appSecret: 's', redirectUri: '', tenantKey: 't', adminOpenIds: new Set(['ou_admin']) };
  const board = (id: Board['id'], late: boolean): Board => ({ id, day: '2026-12-24', items: [], late });
  function watch(boards: Board[], now = new Date('2026-12-27T00:00:00Z'), admins = ['ou_admin']) {
    const sent: { to: string; text: string }[] = [];
    let down = false;
    const get = (async (input: string, init: RequestInit) => {
      if (input.includes('tenant_access_token')) return Response.json({ code: 0, tenant_access_token: 'x', expire: 7200 });
      if (down) return Response.json({ code: 230013 }, { status: 400 });
      const body = JSON.parse(String(init.body)) as Obj;
      if (body.receive_id === 'ou_left') return Response.json({ code: 230013 }, { status: 400 });
      sent.push({ to: body.receive_id, text: JSON.parse(body.content).text });
      return Response.json({ code: 0 });
    }) as typeof fetch;
    const w = createProjectsWatch(pool, { read: async () => ({ boards, failed: false }) }, { ...config, adminOpenIds: new Set(admins) }, get, () => now);
    return { check: w.check, sent, set: (v: boolean) => { down = v; } };
  }
  beforeEach(async () => { await pool.query('truncate project_doc'); });

  test('晚了只说一次，写明停在几号和卡在哪；又多一个榜晚了再说；全补上说一声', async () => {
    await createStore(pool).put('status', 'last', { at: '2026-12-26T23:50:00Z', failed: [{ step: '事件', reason: '断了' }] });
    const boards = [board('d7', true), board('skills', false)];
    const { check, sent } = watch(boards);
    await check();
    await check();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'ou_admin');
    assert.match(sent[0].text, /近 7 天涨星榜停在 2026-12-24[\s\S]*事件：断了/);
    assert.doesNotMatch(sent[0].text, /历史榜/);
    boards[1].late = true;
    await check();
    assert.equal(sent.length, 2);
    boards[0].late = false;
    await check();
    assert.equal(sent.length, 2);
    boards[1].late = false;
    await check();
    await check();
    assert.equal(sent.length, 3);
    assert.match(sent[2].text, /补上了/);
  });

  test('几个管理者里有一个收不到：别人只收一条', async () => {
    const { check, sent } = watch([board('d7', true)], undefined, ['ou_admin', 'ou_left']);
    await check();
    await check();
    assert.equal(sent.length, 1);
  });

  test('没发成的下次再发；取数程序自己没在跑也写出来；一份数据都没有不提醒', async () => {
    await createStore(pool).put('status', 'last', { at: '2026-12-26T20:00:00Z', failed: [] });
    const { check, sent, set } = watch([board('picks', true)]);
    set(true);
    await assert.rejects(check(), /飞书没收下提醒（230013）/);
    set(false);
    await check();
    assert.match(sent[0].text, /超过两小时没有运行/);
    const empty = watch([]);
    await empty.check();
    assert.equal(empty.sent.length, 0);
  });
});
