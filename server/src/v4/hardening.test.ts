// 开公网前安全审查修掉的几处（issue #134）。连真测试库，写法同 resources.test.ts。
import assert from 'node:assert/strict';
import net, { type AddressInfo } from 'node:net';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { createLimiter, createQueue, createSlots, MAX_SENDS_EACH } from './limits.ts';
import { sendFile } from './resourceRoutes.ts';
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

test('事务做到一半数据库断开：这次回 500，后端不退出，后面的请求照常（#156）', { timeout: 20_000 }, async t => {
  t.mock.method(console, 'error', () => {});
  // 锁住表，让请求停在事务里，再从数据库那头掐断它的连接
  const holder = await pool.connect();
  t.after(() => holder.release(true)); // 放在收尾里：请求一直不回应、测试超时时，锁也要放掉
  const mine = (await holder.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0].pid;
  await holder.query('begin');
  await holder.query('lock table resource in access exclusive mode');
  const pending = call('alice', '/resources', 'POST', prompt());
  // 只找被这把锁挡住的：别的测试文件同时在排队等测试锁，不能误掐
  let pid: number | undefined;
  while (!pid && !t.signal.aborted) pid = (await lockClient.query<{ pid: number }>('select pid from pg_stat_activity where $1 = any(pg_blocking_pids(pid))', [mine])).rows[0]?.pid;
  await lockClient.query('select pg_terminate_backend($1)', [pid]);
  assert.equal((await pending).status, 500);
  await holder.query('rollback');
  assert.equal((await call('alice', '/resources', 'POST', prompt())).status, 201);
});

/** 只发请求、不收内容；收到响应头就算占住了名额 */
const hang = (method: string, path: string) => new Promise<net.Socket>(resolve => {
  const s = net.connect(port, '127.0.0.1', () => s.write(`${method} /api/v4${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nCookie: ${cookies.alice}\r\nContent-Type: application/json\r\nContent-Length: ${method === 'POST' ? 2 : 0}\r\n\r\n${method === 'POST' ? '{}' : ''}`));
  s.on('error', () => {});
  s.once('readable', () => resolve(s));
});

test('下载：一个人挂住几个不收，后面的先回 503；断开就归还名额', async () => {
  // 用最大的 10 MB：系统缓冲区装不下，对方不收就发不完
  const { rows } = await pool.query(`insert into resource (type, title, summary, author_name, owner_id) values ('skill', '大包', 'x', '成员alice', $1) returning id`, [ids.alice]);
  await pool.query(
    `with f as (select decode(repeat('00', 10485760), 'hex') as data),
          v as (insert into resource_version (resource_id, no, content, created_by, package, package_name, package_size, package_sha256)
                select $1, 1, '', $2, data, 'big.zip', 10485760, encode(sha256(data), 'hex') from f returning id)
     update resource set current_version_id = (select id from v) where id = $1`, [rows[0].id, ids.alice]);
  const path = `/resources/${rows[0].id}/download`;
  const stuck = await Promise.all(Array.from({ length: MAX_SENDS_EACH }, () => hang('POST', path)));
  assert.equal((await call('alice', path, 'POST', {})).status, 503);
  stuck.forEach(s => s.destroy());
  let status = 503;
  for (let i = 0; i < 100 && status === 503; i++) {
    await new Promise(resolve => setTimeout(resolve, 20));
    status = (await call('alice', path, 'POST', {})).status;
  }
  assert.equal(status, 200);
  for (let i = 0; i < MAX_SENDS_EACH * 2; i++) assert.equal((await call('alice', path, 'POST', {})).status, 200);
});

test('截图：一页几十张一起要，全部发出来，不因为名额变成坏图', async () => {
  const id = (await call('alice', '/resources', 'POST', prompt())).body.resource.id;
  await pool.query(`update resource_version set example_image = decode(repeat('00', 1024 * 1024), 'hex'), example_image_type = 'image/png' where resource_id = $1`, [id]);
  const got = await Promise.all(Array.from({ length: 50 }, () => call('alice', `/resources/${id}/versions/1/image`)));
  assert.deepEqual([...new Set(got.map(r => r.status))], [200]);
});

test('排队：空出来按先后给；一个人排太多、等太久、先走了都拿不到，也不占位置', async () => {
  const never = new AbortController().signal;
  const wait = createQueue(1, 1, 2, 60_000);
  const first = (await wait('a', never))!;
  const got: string[] = [];
  const walker = new AbortController();
  const gone = wait('a', walker.signal);
  const second = wait('b', never).then(r => { got.push('b'); return r!; });
  const third = wait('a', never).then(r => { got.push('a'); return r!; });
  assert.equal(await wait('a', never), null);
  walker.abort();
  assert.equal(await gone, null);
  assert.equal(await wait('c', walker.signal), null);
  first();
  first();
  (await second)();
  (await third)();
  assert.deepEqual(got, ['b', 'a']);
  assert.ok(await wait('c', never));
  const hurry = createQueue(1, 1, 2, 10);
  await hurry('a', never);
  assert.equal(await hurry('b', never), null);
});

test('发文件：对方一直不收就断开', { timeout: 20_000 }, async t => {
  let done = () => {};
  const closed = new Promise<void>(resolve => { done = resolve; });
  const s = http.createServer((_, res) => void sendFile(res, {}, Buffer.alloc(30 * 1024 * 1024), 200).then(done));
  await new Promise<void>(resolve => s.listen(0, '127.0.0.1', resolve));
  const lazy = net.connect((s.address() as AddressInfo).port, '127.0.0.1', () => lazy.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n'));
  lazy.on('error', () => {});
  // 放在收尾里：没断开时测试超时报错，进程也要能退出
  t.after(() => {
    lazy.destroy();
    s.closeAllConnections();
    s.close();
  });
  await closed;
});

test('同一个人同时传两张大图，加起来超过上限的那张不收', async () => {
  // bob 在上面已经存到离上限不到 3 MB
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(600 * 1024)]).toString('base64');
  const { rows } = await pool.query<{ used: string }>('select sum(octet_length(example_image)) as used from resource_version where created_by = $1', [ids.bob]);
  assert.ok(MAX_STORED - Number(rows[0].used) < 2 * 600 * 1024 + 16 && MAX_STORED - Number(rows[0].used) > 600 * 1024 + 8);
  const both = await Promise.all([1, 2].map(() => call('bob', '/resources', 'POST', prompt({ exampleImage: png }))));
  assert.deepEqual(both.map(r => r.status).sort(), [201, 413]);
});

test('后端启动时先按名单对齐管理者', async () => {
  await pool.query('update member set is_admin = true where id = $1', [ids.bob]);
  const env = {
    PATH: process.env.PATH, DATABASE_URL: url, PORT: '0', FEISHU_APP_ID: 'cli_test', FEISHU_APP_SECRET: 'x', FEISHU_TENANT_KEY: 't',
    FEISHU_REDIRECT_URI: 'http://127.0.0.1:5325/api/v4/auth/feishu/callback', FEISHU_ADMIN_OPEN_IDS: 'ou_admin,ou_boss',
  };
  const child = spawn(process.execPath, [fileURLToPath(new URL('../index.ts', import.meta.url))], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise<void>((resolve, reject) => {
      let err = '';
      child.stderr.on('data', d => { err += d; });
      child.stdout.on('data', d => { if (String(d).includes('后端已启动')) resolve(); });
      child.on('exit', code => reject(new Error(`没启动，退出码 ${code}：${err}`)));
    });
    const { rows } = await pool.query<{ open_id: string }>('select open_id as open_id from member where is_admin order by 1');
    assert.deepEqual(rows.map(r => r.open_id), ['ou_admin', 'ou_boss']);
  } finally {
    child.kill();
  }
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
  assert.equal((await call(null, '/agent/captures', 'POST', {}, bearer(ai))).status, 403);
  assert.equal((await call(null, '/agent/search?q=a', 'GET', undefined, bearer(feishu))).status, 200);
  assert.equal((await call('admin', '/admin/agent-keys', 'POST', { name: 'x', purpose: 'all' })).status, 400);
});

test('从名单里去掉的管理者：重启对齐后马上没权限，他生成的密钥也失效；名单里的不变', async () => {
  const token = await newKey('boss');
  assert.equal((await call(null, '/agent/search?q=a', 'GET', undefined, bearer(token))).status, 200);
  await syncAdmins(pool, new Set(['ou_admin']));
  assert.deepEqual((await call('admin', '/admin/agent-keys')).body.keys.filter((k: { ownerGone: boolean }) => k.ownerGone).map((k: { createdBy: string }) => k.createdBy), ['成员boss']);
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

test('地址不成形、文字里带 NUL 字符：400 并说明原因，不报 500（#152）', async () => {
  // fetch 会先把地址改规整，这里用 node:http 原样发
  const raw = (path: string) => new Promise<number>((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path }, res => { res.resume(); resolve(res.statusCode!); }).on('error', reject);
  });
  for (const path of ['//[', '//', '/\\']) assert.equal(await raw(path), 400, path);

  const nul = 'a\u0000b';
  const key = bearer(await newKey('admin'));
  const asked = { externalId: 'nul', question: '问', askedAt: '2026-12-21T10:30:00+08:00' };
  for (const [what, r] of Object.entries({
    搜索词: await call('alice', '/resources?q=%00'),
    正文: await call('alice', '/resources', 'POST', prompt({ content: nul })),
    答案: await call(null, '/agent/qa', 'POST', { ...asked, answer: nul }, key),
    来源标题: await call(null, '/agent/qa', 'POST', { ...asked, sources: [{ title: nul, url: 'https://a.example' }] }, key),
  })) {
    assert.equal(r.status, 400, what);
    assert.match(r.body.error, /存不了的字符/, what);
  }
});

test('Agent 按字数截断，把表情切成两半：问答照样收下，半个表情换成 �（#152）', async () => {
  const key = bearer(await newKey('admin'));
  const cut = '说明😀'.slice(0, 3);
  const r = await call(null, '/agent/qa', 'POST', { externalId: 'half', question: `半个表情 ${cut}`, askedAt: '2026-12-21T10:30:00+08:00', sources: [{ title: cut, url: 'https://a.example' }] }, key);
  assert.equal(r.status, 201);
  const { rows: [saved] } = await pool.query(`select question, sources from qa_entry where external_id = 'half'`);
  assert.deepEqual([saved.question, saved.sources[0].title], ['半个表情 说明\ufffd', '说明\ufffd']);
});
