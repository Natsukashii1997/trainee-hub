// 问答记录、三组搜索、Agent 密钥、使用数据（issue #119）。连真测试库，写法同 resources.test.ts。
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { usage } from './qa.ts';
import { createSession, DEMO_TENANT, SESSION_COOKIE, upsertMember } from './session.ts';

const url = process.env.TEST_DATABASE_URL;
const refused = checkTestUrl(url);
if (refused) throw new Error(`不清库，停止测试：${refused}`);

const TEST_LOCK = 5_320_002;
let pool: pg.Pool;
let lockClient: pg.PoolClient;
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};

async function addMember(key: string, isAdmin = false) {
  const m = (await upsertMember(pool, { openId: `ou_${key}`, unionId: null, tenantKey: 't', name: `成员${key}`, avatarUrl: null }, isAdmin))!;
  ids[key] = m.id;
  cookies[key] = `${SESSION_COOKIE}=${encodeURIComponent(await createSession(pool, m.id))}`;
}

before(async () => {
  pool = createPool(url);
  lockClient = await pool.connect();
  const wrong = await checkConnectedTestDb(lockClient);
  if (wrong) throw new Error(`不清库，停止测试：${wrong}`);
  await lockClient.query('select pg_advisory_lock($1)', [TEST_LOCK]);
  await lockClient.query('drop schema public cascade; create schema public');
  await migrate(pool);
  await addMember('alice');
  await addMember('bob');
  await addMember('admin', true);
});
after(async () => {
  await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
  lockClient.release();
  await pool.end();
});

type Body = Record<string, unknown>;
async function call(who: string | null, path: string, method = 'GET', body?: unknown, token?: string, demo = false): Promise<{ status: number; body: Body }> {
  const server = createApp(pool, { demo, feishu: { config: null } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (who) headers.cookie = cookies[who];
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as Body };
  } finally {
    server.close();
  }
}


const entry = (over: Body = {}): Body => ({
  externalId: 'om_1', question: '退费流程怎么走？', answer: '先提交审批单。', model: 'gpt', askerOpenId: 'ou_secret', askedAt: '2026-12-21T10:30:00+08:00',
  sources: [{ title: '退费手册', url: 'https://example.feishu.cn/wiki/a' }], ...over,
});
const newKey = async (name = '亚古兽', who = 'admin') => (await call(who, '/api/v4/admin/agent-keys', 'POST', { name })).body.token as string;
const write = (token: string, over: Body = {}) => call(null, '/api/v4/agent/qa', 'POST', entry(over), token);
const list = async (query = '') => (await call('bob', `/api/v4/qa${query}`)).body.entries as Body[];

describe('Agent 密钥', () => {
  test('只有管理者能管；明文只返回一次，库里和列表里都没有；停用后立即失效', async () => {
    for (const [method, path] of [['GET', ''], ['POST', '']] as const) assert.equal((await call('bob', `/api/v4/admin/agent-keys${path}`, method, method === 'POST' ? { name: 'x' } : undefined)).status, 403);
    const made = await call('admin', '/api/v4/admin/agent-keys', 'POST', { name: '临时' });
    assert.equal(made.status, 201);
    const token = made.body.token as string;
    assert.ok(!JSON.stringify(made.body.keys).includes(token));
    assert.ok(!JSON.stringify((await pool.query('select * from agent_key')).rows).includes(token));
    assert.equal((await write(token, { externalId: 'om_tmp' })).status, 201);
    const key = ((await call('admin', '/api/v4/admin/agent-keys')).body.keys as Body[]).find(k => k.name === '临时')!;
    assert.ok(key.lastUsedAt);
    assert.equal((await call('bob', `/api/v4/admin/agent-keys/${key.id}`, 'DELETE')).status, 403);
    assert.equal((await call('admin', `/api/v4/admin/agent-keys/${key.id}`, 'DELETE')).status, 200);
    assert.equal((await write(token, { externalId: 'om_tmp2' })).status, 401);
  });

  test('没有密钥、乱写密钥、拿网页登录当密钥都不行；密钥也进不了网页接口', async () => {
    assert.equal((await call(null, '/api/v4/agent/qa', 'POST', entry())).status, 401);
    assert.equal((await write('th_agent_x')).status, 401);
    assert.equal((await call('admin', '/api/v4/agent/qa', 'POST', entry())).status, 401);
    assert.equal((await call(null, '/api/v4/qa', 'GET', undefined, await newKey('只写'))).status, 401);
  });

  test('测试身份生成的密钥，非演示模式不认', async () => {
    const m = (await upsertMember(pool, { openId: 'demo_admin', unionId: null, tenantKey: DEMO_TENANT, name: '测试管理者', avatarUrl: null }, true))!;
    cookies.demo = `${SESSION_COOKIE}=${encodeURIComponent(await createSession(pool, m.id))}`;
    const token = (await call('demo', '/api/v4/admin/agent-keys', 'POST', { name: '测试' }, undefined, true)).body.token as string;
    assert.equal((await call(null, '/api/v4/agent/qa', 'POST', entry({ externalId: 'om_demo' }), token, true)).status, 201);
    assert.equal((await write(token)).status, 401);
  });
});

describe('问答记录', () => {
  test('写入、重复写只更新、不带反馈时保留原反馈；提问人不外露', async () => {
    await pool.query('delete from qa_entry');
    const token = await newKey();
    assert.equal((await write(token)).status, 201);
    assert.equal((await call(null, '/api/v4/agent/qa/feedback', 'POST', { externalId: 'om_1', feedback: 'useless' }, token)).status, 200);
    assert.equal((await write(token, { answer: '新答案' })).status, 200);
    const rows = await list();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].answer, '新答案');
    assert.equal(rows[0].feedback, 'useless');
    assert.equal(rows[0].askedAt, '2026-12-21T02:30:00.000Z');
    assert.ok(!JSON.stringify(rows).includes('ou_secret'));
    assert.equal((await call(null, '/api/v4/agent/qa/feedback', 'POST', { externalId: '没有', feedback: 'useful' }, token)).status, 404);
    // 另一个 Agent 用同样的编号是另一条，改不到别人的
    await write(await newKey('别的 Agent'), { answer: '另一条' });
    assert.equal((await list()).length, 2);
  });

  test('格式不对 400：没提问、时间没时区、来源不是网址、反馈乱写', async () => {
    const token = await newKey();
    for (const over of [{ question: ' ' }, { askedAt: '2026-12-21 10:30' }, { sources: [{ title: 'x', url: 'javascript:alert(1)' }] }, { feedback: 'ok' }, { externalId: '' }])
      assert.equal((await write(token, over)).status, 400, JSON.stringify(over));
  });

  test('搜索和筛选；管理者写处理结果、清空，别人不能写；Agent 重写不影响处理结果', async () => {
    await pool.query('delete from qa_entry');
    const token = await newKey();
    await write(token, { externalId: 'a', question: '报销多久到账', answer: '', feedback: null });
    await write(token, { externalId: 'b', question: '年假怎么算', answer: '按工龄', feedback: 'useless' });
    assert.deepEqual((await list('?filter=unanswered')).map(r => r.question), ['报销多久到账']);
    assert.deepEqual((await list('?filter=useless')).map(r => r.question), ['年假怎么算']);
    assert.deepEqual((await list('?q=' + encodeURIComponent('工龄'))).map(r => r.question), ['年假怎么算']);
    assert.equal((await call('bob', '/api/v4/qa?filter=toString')).status, 400);
    const id = (await list('?filter=useless'))[0].id;
    assert.equal((await call('bob', `/api/v4/qa/${id}/resolution`, 'PUT', { text: 'x' })).status, 403);
    const done = await call('admin', `/api/v4/qa/${id}/resolution`, 'PUT', { text: '已补进手册' });
    assert.equal(((done.body.entry as Body).resolution as Body).by, '成员admin');
    await write(token, { externalId: 'b', question: '年假怎么算', answer: '按工龄算' });
    assert.equal(((await list('?filter=useless'))[0].resolution as Body).text, '已补进手册');
    await call('admin', `/api/v4/qa/${id}/resolution`, 'PUT', { text: '' });
    assert.equal((await list('?filter=useless'))[0].resolution, null);
  });

  test('搜索不分大小写、符号按原样匹配、处理结果也能搜到；按提问时间新的在前', async () => {
    await pool.query('delete from qa_entry');
    const token = await newKey();
    await write(token, { externalId: 'a', question: 'CRM 怎么登录', answer: '折扣 100% 才行', askedAt: '2026-12-20T10:00:00+08:00' });
    await write(token, { externalId: 'b', question: 'crm 忘了密码', answer: '折扣 100 元', askedAt: '2026-12-21T10:00:00+08:00' });
    const find = async (q: string) => (await list(`?q=${encodeURIComponent(q)}`)).map(r => r.question);
    assert.deepEqual(await find('Crm'), ['crm 忘了密码', 'CRM 怎么登录']);
    assert.deepEqual(await find('100%'), ['CRM 怎么登录']);
    assert.deepEqual(await find('_'), []);
    await call('admin', `/api/v4/qa/${(await list())[0].id}/resolution`, 'PUT', { text: '找管理员重置' });
    assert.deepEqual(await find('重置'), ['crm 忘了密码']);
    await pool.query('delete from qa_entry');
    await write(token, { externalId: 'c', question: '年假怎么算' });
  });

  test('搜索同时给团队工具和问答；草稿搜不到；空词 400', async () => {
    const make = async (title: string) => ((await call('alice', '/api/v4/resources', 'POST', { type: 'prompt', title, summary: '算年假', tags: [], original: false, content: 'x', exampleOutput: 'y' })).body.resource as Body).id;
    const shown = await make('年假计算器');
    await make('年假草稿');
    await call('alice', `/api/v4/resources/${shown}/publish`, 'POST', {});
    const r = (await call('bob', `/api/v4/search?q=${encodeURIComponent('年假')}`)).body;
    assert.deepEqual((r.tools as Body[]).map(x => x.title), ['年假计算器']);
    assert.deepEqual((r.qa as Body[]).map(x => x.question), ['年假怎么算']);
    assert.equal((await call('bob', '/api/v4/search?q=')).status, 400);
  });
});

test('使用数据：只给管理者；本周的打开按人去重，上周的归上周', async () => {
  assert.equal((await call('bob', '/api/v4/admin/usage')).status, 403);
  await pool.query('delete from member_day; delete from resource_use');
  await call('bob', '/api/v4/me');
  await call('bob', '/api/v4/me');
  await call('alice', '/api/v4/me');
  const id = (await pool.query(`select id, current_version_id as v from resource where status = 'published' limit 1`)).rows[0];
  await call('bob', `/api/v4/resources/${id.id}/use`, 'POST', { method: 'copy' });
  await pool.query(
    `insert into resource_use (member_id, resource_id, version_id, method, created_at)
     values ($1, $2, $3, 'copy', (date_trunc('week', now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai') - interval '1 second')`,
    [ids.bob, id.id, id.v],
  );
  const weeks = (await call('admin', '/api/v4/admin/usage')).body.weeks as Record<string, number>[];
  assert.equal(weeks.length, 8);
  assert.equal(weeks[0].opened, 2);
  assert.deepEqual(weeks.map(w => w.uses).slice(0, 3), [1, 1, 0]);
  assert.equal(weeks[0].publishers, 1);
});

test('使用数据：停用的成员不算进总人数，没数据的周给 0', async () => {
  const before = await usage(pool);
  await addMember('left');
  assert.equal((await usage(pool)).members, before.members + 1);
  await pool.query('update member set disabled_at = now() where id = $1', [ids.left]);
  const after = await usage(pool);
  assert.equal(after.members, before.members);
  assert.deepEqual(Object.values(after.weeks[7]).slice(1), [0, 0, 0, 0, 0, 0, 0]);
});
