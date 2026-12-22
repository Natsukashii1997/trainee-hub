// 开公网前安全审查修掉的几处（issue #134）。连真测试库，写法同 resources.test.ts。
import assert from 'node:assert/strict';
import net, { type AddressInfo } from 'node:net';
import type http from 'node:http';
import { after, before, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { createLimiter, createSlots, MAX_SENDS_EACH } from './limits.ts';
import { MAX_STORED } from './resources.ts';
import { createSession, listMembers, SESSION_COOKIE, setDisabled, syncAdmins, upsertMember } from './session.ts';

const url = process.env.TEST_DATABASE_URL;
const refused = checkTestUrl(url);
if (refused) throw new Error(`不清库，停止测试：${refused}`);

const TEST_LOCK = 5_320_002;
let pool: pg.Pool;
let lockClient: pg.PoolClient;
let server: http.Server;
let port: number;
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};

const login = async (who: string) => `${SESSION_COOKIE}=${encodeURIComponent(await createSession(pool, ids[who]))}`;

before(async () => {
  pool = createPool(url);
  lockClient = await pool.connect();
  const wrong = await checkConnectedTestDb(lockClient);
  if (wrong) throw new Error(`不清库，停止测试：${wrong}`);
  await lockClient.query('select pg_advisory_lock($1)', [TEST_LOCK]);
  await lockClient.query('drop schema public cascade; create schema public');
  await migrate(pool);
  for (const [who, isAdmin] of [['alice', false], ['bob', false], ['admin', true], ['boss', true]] as const) {
    ids[who] = (await upsertMember(pool, { openId: `ou_${who}`, unionId: null, tenantKey: 't', name: `成员${who}`, avatarUrl: null }, isAdmin))!.id;
    cookies[who] = await login(who);
  }
  server = createApp(pool, { feishu: { config: null } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});
after(async () => {
  server.closeAllConnections();
  server.close();
  await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
  lockClient.release();
  await pool.end();
});

async function call(who: string | null, path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`http://127.0.0.1:${port}/api/v4${path}`, {
    method, redirect: 'manual', headers: { ...(who ? { cookie: cookies[who] } : {}), 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (res.headers.get('content-type') ?? '').startsWith('application/json') ? JSON.parse(text) : {} };
}
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const prompt = (more = {}) => ({ type: 'prompt', title: '周报', summary: '写周报', content: '写一份周报', exampleOutput: '周报', ...more });
const newKey = async (who: string, purpose?: string) => (await call(who, '/admin/agent-keys', 'POST', { name: '密钥', purpose })).body.token as string;

test('十几 MB 的空对象不解析，直接 400；满是逗号的长正文照收', async () => {
  const before = process.memoryUsage().heapUsed;
  const r = await call('alice', '/resources', 'POST', `{"x":[${'{},'.repeat(6_000_000)}{}]}`);
  assert.equal(r.status, 400);
  assert.ok(process.memoryUsage().heapUsed - before < 100 * 1024 * 1024);
  assert.equal((await call('alice', '/resources', 'POST', prompt({ content: ','.repeat(50_000), exampleOutput: '{'.repeat(20_000) }))).status, 201);
});

test('详情的历史版本只带编号、说明和时间，当前版带全文', async () => {
  const id = (await call('alice', '/resources', 'POST', prompt())).body.resource.id;
  await call('alice', `/resources/${id}/versions`, 'POST', { content: '第二版', exampleOutput: '周报', changelog: '改了' });
  const { resource } = (await call('alice', `/resources/${id}`)).body;
  assert.equal(resource.version.content, '第二版');
  assert.deepEqual(resource.versions.map((v: object) => Object.keys(v).sort()), [['changelog', 'createdAt', 'no'], ['changelog', 'createdAt', 'no']]);
  assert.deepEqual(resource.versions.map((v: { no: number }) => v.no), [2, 1]);
});

test('文件加起来超过上限不收，没有文件的不受影响', async () => {
  const id = (await call('bob', '/resources', 'POST', prompt())).body.resource.id;
  // 库里核对过大小和内容一致，只能真凑满
  await pool.query(`update resource_version set example_image = decode(repeat('00', 3 * 1024 * 1024), 'hex'), example_image_type = 'image/png' where resource_id = $1`, [id]);
  for (let i = 0; 3 * (i + 1) * 1024 * 1024 + 2 * 1024 * 1024 < MAX_STORED; i++)
    await pool.query(
      `insert into resource_version (resource_id, no, content, created_by, example_image, example_image_type)
       select $1, $2, 'x', $3, example_image, example_image_type from resource_version where resource_id = $1 and no = 1`, [id, i + 2, ids.bob]);
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(2 * 1024 * 1024)]).toString('base64');
  assert.equal((await call('bob', '/resources', 'POST', prompt({ exampleImage: png }))).status, 413);
  assert.equal((await call('bob', '/resources', 'POST', prompt())).status, 201);
});

test('下载：一个人挂住几个不收，后面的先回 503；断开就归还名额', async () => {
  const id = (await call('alice', '/resources', 'POST', prompt())).body.resource.id;
  // 大到系统缓冲区装不下，对方不收就发不完
  await pool.query(`update resource_version set example_image = decode(repeat('00', 3 * 1024 * 1024), 'hex'), example_image_type = 'image/png' where resource_id = $1`, [id]);
  const path = `/api/v4/resources/${id}/versions/1/image`;
  const stuck = await Promise.all(Array.from({ length: MAX_SENDS_EACH }, () => new Promise<net.Socket>(resolve => {
    const s = net.connect(port, '127.0.0.1', () => s.write(`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nCookie: ${cookies.alice}\r\n\r\n`));
    s.once('readable', () => resolve(s));
  })));
  assert.equal((await call('alice', path.slice(7))).status, 503);
  stuck.forEach(s => s.destroy());
  let status = 503;
  for (let i = 0; i < 50 && status === 503; i++) {
    await new Promise(resolve => setTimeout(resolve, 20));
    status = (await call('alice', path.slice(7))).status;
  }
  assert.equal(status, 200);
  for (let i = 0; i < MAX_SENDS_EACH * 2; i++) assert.equal((await call('alice', path.slice(7))).status, 200);
});

test('名额按人算也按总数算，重复归还只算一次；限流到点清零，来源太多也拒绝', () => {
  const take = createSlots(3, 2);
  const a = take('a')!;
  assert.ok(take('a'));
  assert.equal(take('a'), null);
  assert.ok(take('b'));
  assert.equal(take('c'), null);
  a();
  a();
  assert.ok(take('c'));
  assert.equal(take('d'), null);
  let now = 0;
  const ok = createLimiter(2, 1000, () => now, 2);
  assert.deepEqual([ok('a'), ok('a'), ok('a'), ok('b'), ok('c')], [true, true, false, true, false]);
  now = 1000;
  assert.ok(ok('a'));
});

test('登录接口按来源限流：经代理来的才算，只认代理写的最后一个地址', async () => {
  const start = (ip?: string) => call(null, '/auth/feishu/start', 'GET', undefined, ip ? { 'x-forwarded-for': ip } : {});
  for (let i = 0; i < 60; i++) assert.equal((await start(`1.1.1.${i}, 9.9.9.9`)).status, 503); // 没配飞书，放行后是 503
  assert.equal((await start('9.9.9.9')).status, 429);
  assert.equal((await start('8.8.8.8')).status, 503);
  assert.equal((await start()).status, 503);
});

test('两种密钥不通用；用途乱写 400', async () => {
  const feishu = await newKey('admin');
  const ai = await newKey('admin', 'ai');
  assert.equal((await call(null, '/agent/ai/next', 'POST', {}, bearer(feishu))).status, 403);
  assert.equal((await call(null, '/agent/search?q=a', 'GET', undefined, bearer(ai))).status, 403);
  assert.equal((await call(null, '/agent/notices', 'GET', undefined, bearer(ai))).status, 403);
  assert.equal((await call(null, '/agent/search?q=a', 'GET', undefined, bearer(feishu))).status, 200);
  assert.equal((await call('admin', '/admin/agent-keys', 'POST', { name: 'x', purpose: 'all' })).status, 400);
});

test('从名单里去掉的管理者：重启对齐后马上没权限，他生成的密钥也失效；名单里的不变', async () => {
  const token = await newKey('boss');
  assert.equal((await call(null, '/agent/search?q=a', 'GET', undefined, bearer(token))).status, 200);
  await syncAdmins(pool, new Set(['ou_admin']));
  assert.equal((await call('boss', '/admin/agent-keys')).status, 403);
  assert.equal((await call(null, '/agent/search?q=a', 'GET', undefined, bearer(token))).status, 401);
  assert.equal((await call('admin', '/admin/agent-keys')).status, 200);
});

test('停用成员：马上退出、密钥失效；恢复后旧会话也不能用，要重新登录', async () => {
  await syncAdmins(pool, new Set(['ou_admin', 'ou_boss']));
  const token = await newKey('boss');
  assert.equal(await setDisabled(pool, ids.boss, true), '成员boss');
  assert.equal((await call('boss', '/me')).status, 401);
  assert.equal((await call(null, '/agent/search?q=a', 'GET', undefined, bearer(token))).status, 401);
  assert.equal((await listMembers(pool)).at(-1)?.disabled, true);
  await setDisabled(pool, ids.boss, false);
  assert.equal((await call('boss', '/me')).status, 401);
  cookies.boss = await login('boss');
  assert.equal((await call('boss', '/me')).status, 200);
  assert.equal(await setDisabled(pool, '没有这个人', true), null);
});
