// 测试身份登录（issue #114）与第 1 批页面要用的接口：登录办法、演示开关、已下架列表、卡片样例。
// 连真测试库，和其他后端测试用同一把测试锁。
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { readFeishuConfig } from './feishu.ts';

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
  await lockClient.query('drop schema public cascade; create schema public');
  await migrate(pool);
});
after(async () => {
  await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
  lockClient.release();
  await pool.end();
});

type Body = Record<string, unknown>;
async function call(path: string, opts: { method?: string; cookie?: string; body?: Body; demo?: boolean } = {}) {
  const server = createApp(pool, { demo: opts.demo ?? true, feishu: { config: null } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const headers: Record<string, string> = {};
    if (opts.cookie) headers.cookie = opts.cookie;
    if (opts.body) headers['content-type'] = 'application/json';
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method: opts.method ?? 'GET', headers, body: opts.body && JSON.stringify(opts.body) });
    return { status: res.status, body: (await res.json()) as Body, cookie: res.headers.getSetCookie()[0]?.split(';')[0] };
  } finally {
    server.close();
  }
}
const loginAs = async (key: string) => (await call('/api/v4/auth/demo', { method: 'POST', body: { key } })).cookie!;
const list = (b: Body) => b.resources as Body[];

describe('测试身份登录', () => {
  test('登录办法：演示模式列出测试身份，非演示模式一个都不给', async () => {
    const on = await call('/api/v4/auth/options');
    assert.equal(on.body.feishu, false);
    assert.deepEqual((on.body.demo as Body[]).map(d => d.key), ['lin', 'xu', 'zhou']);
    assert.deepEqual((await call('/api/v4/auth/options', { demo: false })).body, { feishu: false, demo: [] });
  });

  test('演示模式能登录、同一身份再登录还是同一个成员；没有的身份 400', async () => {
    const me = async (cookie: string) => (await call('/api/v4/me', { cookie })).body.me as Body;
    const a = await me(await loginAs('lin'));
    assert.equal(a.name, '林夏');
    assert.equal(a.isAdmin, false);
    assert.equal((await me(await loginAs('lin'))).id, a.id);
    assert.equal((await me(await loginAs('zhou'))).isAdmin, true);
    for (const body of [{ key: 'nobody' }, {}, { key: 1 }]) assert.equal((await call('/api/v4/auth/demo', { method: 'POST', body })).status, 400);
    assert.equal((await call('/api/v4/auth/demo')).status, 405);
  });

  test('非演示模式：不能登录，演示时发的会话也不认', async () => {
    assert.equal((await call('/api/v4/auth/demo', { method: 'POST', body: { key: 'zhou' }, demo: false })).status, 404);
    const cookie = await loginAs('zhou');
    assert.equal((await call('/api/v4/me', { cookie })).status, 200);
    assert.equal((await call('/api/v4/me', { cookie, demo: false })).status, 401);
    assert.equal((await call('/api/v4/resources', { cookie, demo: false })).status, 401);
  });

  test('飞书企业标识写成 demo 当作没配置，真实登录进不了测试身份那一组', () => {
    const env = { FEISHU_APP_ID: 'a', FEISHU_APP_SECRET: 's', FEISHU_REDIRECT_URI: 'http://127.0.0.1:5320/api/v4/auth/feishu/callback' };
    assert.equal(readFeishuConfig({ ...env, FEISHU_TENANT_KEY: 'demo' }), null);
    assert.notEqual(readFeishuConfig({ ...env, FEISHU_TENANT_KEY: 'real' }), null);
  });
});

describe('页面要用的列表', () => {
  test('卡片带当前版本的样例开头；下架后管理者在已下架列表里看到，详情写明谁下架、为什么', async () => {
    const lin = await loginAs('lin');
    const xu = await loginAs('xu');
    const zhou = await loginAs('zhou');
    const input = { type: 'prompt', title: '周报助手', summary: '一句话', tags: [], content: '写周报', exampleOutput: '样'.repeat(300) };
    const made = await call('/api/v4/resources', { method: 'POST', cookie: lin, body: input });
    const id = (made.body.resource as Body).id as string;
    assert.equal((made.body.resource as Body).unpublished, null);
    await call(`/api/v4/resources/${id}/publish`, { method: 'POST', cookie: lin, body: {} });
    assert.equal(list((await call('/api/v4/resources', { cookie: xu })).body)[0].example, '样'.repeat(200));
    assert.equal(list((await call('/api/v4/resources/mine', { cookie: lin })).body)[0].example, '样'.repeat(200));
    await call(`/api/v4/favorites/${id}`, { method: 'PUT', cookie: xu, body: {} });
    assert.equal(list((await call('/api/v4/me/common', { cookie: xu })).body)[0].example, '样'.repeat(200));

    assert.deepEqual(list((await call('/api/v4/admin/unpublished', { cookie: zhou })).body), []);
    await call(`/api/v4/resources/${id}/unpublish`, { method: 'POST', cookie: zhou, body: { reason: '内容过期' } });
    assert.deepEqual(list((await call('/api/v4/admin/unpublished', { cookie: zhou })).body).map(r => r.id), [id]);
    for (const cookie of [lin, xu]) assert.equal((await call('/api/v4/admin/unpublished', { cookie })).status, 403);
    const why = ((await call(`/api/v4/resources/${id}`, { cookie: lin })).body.resource as Body).unpublished as Body;
    assert.equal(why.by, '周颖');
    assert.equal(why.reason, '内容过期');
    assert.equal((await call(`/api/v4/resources/${id}`, { cookie: xu })).status, 404);
  });
});
