// v4.0 飞书扫码登录与会话的测试（issue #106）。连真测试库，飞书用替身；和其他后端测试用同一把测试锁。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, afterEach, before, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { AUTHORIZE_URL, type FeishuClient, type FeishuConfig, FeishuError, httpFeishuClient, readFeishuConfig, type FeishuUser } from './feishu.ts';
import { sha256hex } from './session.ts';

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

const CONFIG: FeishuConfig = {
  appId: 'cli_test',
  appSecret: 'secret_test',
  redirectUri: 'http://127.0.0.1:5320/api/v4/auth/feishu/callback',
  tenantKey: 'tenant_ok',
  adminOpenIds: new Set(['ou_admin']),
};

/** 替身飞书：code 决定返回哪个用户；记下收到的校验串，用来核对 PKCE */
function fakeFeishu(users: Record<string, FeishuUser | 'fail'>) {
  const seen: { verifier: string; code: string }[] = [];
  const client: FeishuClient = {
    async exchangeCode(config, code, verifier) {
      assert.equal(config.appId, CONFIG.appId);
      seen.push({ verifier, code });
      if (users[code] === 'fail' || !users[code]) throw new FeishuError('替身：换令牌失败');
      return `token:${code}`;
    },
    async userInfo(token) {
      const user = users[token.slice('token:'.length)];
      if (!user || user === 'fail') throw new FeishuError('替身：读用户失败');
      return user;
    },
  };
  return { client, seen };
}

const user = (openId: string, over: Partial<FeishuUser> = {}): FeishuUser =>
  ({ openId, unionId: `on_${openId}`, tenantKey: 'tenant_ok', name: `成员${openId}`, avatarUrl: null, ...over });

async function call(path: string, opts: { method?: string; cookie?: string; client?: FeishuClient; config?: FeishuConfig | null; demo?: boolean } = {}) {
  const server = createApp(pool, { demo: opts.demo ?? false, feishu: { client: opts.client ?? fakeFeishu({}).client, config: opts.config === undefined ? CONFIG : opts.config } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const headers: Record<string, string> = {};
    if (opts.cookie) headers.cookie = opts.cookie;
    const method = opts.method ?? 'GET';
    if (method === 'POST') headers['content-type'] = 'application/json';
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, redirect: 'manual', body: method === 'POST' ? '{}' : undefined });
    const text = await res.text();
    return { status: res.status, location: res.headers.get('location'), setCookie: res.headers.get('set-cookie'), body: text ? (JSON.parse(text) as Record<string, unknown>) : {} };
  } finally {
    server.close();
  }
}

/** 走一遍 start，拿到明文 state 和挑战值 */
async function start(config: FeishuConfig = CONFIG) {
  const r = await call('/api/v4/auth/feishu/start', { config });
  assert.equal(r.status, 302);
  const loc = new URL(r.location!);
  return { state: loc.searchParams.get('state')!, challenge: loc.searchParams.get('code_challenge')!, loc };
}

async function login(code: string, users: Record<string, FeishuUser | 'fail'>, config: FeishuConfig = CONFIG) {
  const { state } = await start(config);
  const fake = fakeFeishu(users);
  const r = await call(`/api/v4/auth/feishu/callback?code=${code}&state=${encodeURIComponent(state)}`, { client: fake.client, config });
  const cookie = r.setCookie?.split(';')[0];
  return { ...r, cookie, state, seen: fake.seen };
}

const countMembers = async () => (await pool.query('select count(*)::int as n from member')).rows[0].n as number;

describe('飞书登录：未配置', () => {
  test('入口报未配置、回调跳回首页带原因、me 未登录', async () => {
    const s = await call('/api/v4/auth/feishu/start', { config: null });
    assert.equal(s.status, 503);
    assert.match(String(s.body.error), /飞书登录未配置/);
    const c = await call('/api/v4/auth/feishu/callback?code=x&state=y', { config: null });
    assert.equal(c.location, '/?login_error=not_configured');
    assert.equal((await call('/api/v4/me', { config: null })).status, 401);
  });

  test('环境变量缺任何一项都算没配置；管理者名单按逗号拆', () => {
    const env = { FEISHU_APP_ID: 'a', FEISHU_APP_SECRET: 'b', FEISHU_REDIRECT_URI: 'http://127.0.0.1/cb', FEISHU_TENANT_KEY: 't' };
    for (const k of Object.keys(env)) assert.equal(readFeishuConfig({ ...env, [k]: ' ' }), null, k);
    const c = readFeishuConfig({ ...env, FEISHU_ADMIN_OPEN_IDS: 'ou_1, ou_2,,' })!;
    assert.deepEqual([...c.adminOpenIds], ['ou_1', 'ou_2']);
  });
});

describe('飞书登录：流程', () => {
  test('start 跳飞书授权页，带 client_id、回调地址、state 和 S256 挑战值；库里只存 state 的哈希', async () => {
    const { state, challenge, loc } = await start();
    assert.equal(`${loc.origin}${loc.pathname}`, AUTHORIZE_URL);
    assert.equal(loc.searchParams.get('client_id'), 'cli_test');
    assert.equal(loc.searchParams.get('response_type'), 'code');
    assert.equal(loc.searchParams.get('redirect_uri'), CONFIG.redirectUri);
    assert.equal(loc.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(state.length >= 40 && challenge.length === 43);
    const { rows } = await pool.query('select state_hash from login_attempt where state_hash = $1', [sha256hex(state)]);
    assert.equal(rows.length, 1);
    assert.equal((await pool.query('select count(*)::int as n from login_attempt where state_hash = $1', [state])).rows[0].n, 0);
  });

  test('回调成功：换令牌时带上配对的校验串，建成员，发 HttpOnly、SameSite=Lax 的会话 cookie，跳回首页', async () => {
    const { state, challenge } = await start();
    const fake = fakeFeishu({ c1: user('ou_a') });
    const r = await call(`/api/v4/auth/feishu/callback?code=c1&state=${encodeURIComponent(state)}`, { client: fake.client });
    assert.equal(r.status, 302);
    assert.equal(r.location, '/');
    assert.equal(createHash('sha256').update(fake.seen[0].verifier).digest('base64url'), challenge);
    assert.match(r.setCookie!, /^th_session=[^;]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000$/);
    const cookie = r.setCookie!.split(';')[0];
    const me = await call('/api/v4/me', { cookie });
    assert.equal(me.status, 200);
    assert.deepEqual(me.body.me, { id: (me.body.me as { id: string }).id, name: '成员ou_a', avatarUrl: null, isAdmin: false });
    const token = decodeURIComponent(cookie.split('=')[1]);
    assert.equal((await pool.query('select count(*)::int as n from member_session where token_hash = $1', [sha256hex(token)])).rows[0].n, 1);
    assert.equal((await pool.query('select count(*)::int as n from member_session where token_hash = $1', [token])).rows[0].n, 0);
  });

  test('state 只能用一次；不认识的、过期的都拒绝', async () => {
    const first = await login('c2', { c2: user('ou_b') });
    assert.equal(first.location, '/');
    const again = await call(`/api/v4/auth/feishu/callback?code=c2&state=${encodeURIComponent(first.state)}`, { client: fakeFeishu({ c2: user('ou_b') }).client });
    assert.equal(again.location, '/?login_error=bad_state');
    assert.equal((await call('/api/v4/auth/feishu/callback?code=c2&state=nope')).location, '/?login_error=bad_state');
    assert.equal((await call('/api/v4/auth/feishu/callback?code=c2')).location, '/?login_error=bad_state');
    const { state } = await start();
    await pool.query(`update login_attempt set expires_at = now() - interval '1 second' where state_hash = $1`, [sha256hex(state)]);
    const expired = await call(`/api/v4/auth/feishu/callback?code=c2&state=${encodeURIComponent(state)}`, { client: fakeFeishu({ c2: user('ou_b') }).client });
    assert.equal(expired.location, '/?login_error=bad_state');
  });

  test('用户拒绝授权（没有 code）：报 denied，state 也作废', async () => {
    const { state } = await start();
    assert.equal((await call(`/api/v4/auth/feishu/callback?state=${encodeURIComponent(state)}`)).location, '/?login_error=denied');
    const used = await pool.query('select used_at from login_attempt where state_hash = $1', [sha256hex(state)]);
    assert.ok(used.rows[0].used_at);
  });

  test('飞书换令牌或读用户失败、企业不符：不建成员、不发会话', async () => {
    const before = await countMembers();
    const failed = await login('bad', { bad: 'fail' });
    assert.equal(failed.location, '/?login_error=feishu_failed');
    assert.equal(failed.setCookie, null);
    const other = await login('c3', { c3: user('ou_other', { tenantKey: 'tenant_x' }) });
    assert.equal(other.location, '/?login_error=wrong_tenant');
    assert.equal(other.setCookie, null);
    assert.equal(await countMembers(), before);
  });

  test('再次登录是同一个成员，更新姓名；管理者按名单每次重算', async () => {
    const a = await login('c4', { c4: user('ou_admin') });
    const me1 = (await call('/api/v4/me', { cookie: a.cookie })).body.me as { id: string; isAdmin: boolean };
    assert.equal(me1.isAdmin, true);
    const noAdmin = { ...CONFIG, adminOpenIds: new Set<string>() };
    const b = await login('c5', { c5: user('ou_admin', { name: '改了名' }) }, noAdmin);
    const me2 = (await call('/api/v4/me', { cookie: b.cookie, config: noAdmin })).body.me as { id: string; name: string; isAdmin: boolean };
    assert.equal(me2.id, me1.id);
    assert.equal(me2.name, '改了名');
    assert.equal(me2.isAdmin, false);
  });

  test('停用的成员不能登录，已有会话也不再认', async () => {
    const a = await login('c6', { c6: user('ou_off') });
    assert.equal((await call('/api/v4/me', { cookie: a.cookie })).status, 200);
    await pool.query(`update member set disabled_at = now() where open_id = 'ou_off'`);
    assert.equal((await call('/api/v4/me', { cookie: a.cookie })).status, 401);
    const again = await login('c7', { c7: user('ou_off') });
    assert.equal(again.location, '/?login_error=disabled');
    assert.equal(again.setCookie, null);
  });

  test('回调地址是 https 时 cookie 带 Secure', async () => {
    const https = { ...CONFIG, redirectUri: 'https://hub.example.com/api/v4/auth/feishu/callback' };
    const r = await login('c8', { c8: user('ou_s') }, https);
    assert.match(r.setCookie!, /; Secure$/);
  });
});

describe('会话', () => {
  test('登出后会话失效，cookie 清掉', async () => {
    const a = await login('c9', { c9: user('ou_out') });
    const out = await call('/api/v4/auth/logout', { method: 'POST', cookie: a.cookie });
    assert.equal(out.status, 200);
    assert.match(out.setCookie!, /Max-Age=0/);
    assert.equal((await call('/api/v4/me', { cookie: a.cookie })).status, 401);
  });

  test('过期的会话不认；乱填的 cookie 不认', async () => {
    const a = await login('c10', { c10: user('ou_exp') });
    const token = decodeURIComponent(a.cookie!.split('=')[1]);
    await pool.query(`update member_session set expires_at = now() - interval '1 second' where token_hash = $1`, [sha256hex(token)]);
    assert.equal((await call('/api/v4/me', { cookie: a.cookie })).status, 401);
    assert.equal((await call('/api/v4/me', { cookie: 'th_session=abc' })).status, 401);
  });

  test('飞书会话打不开 v3 的业务接口（非演示模式照旧 401）', async () => {
    const a = await login('c11', { c11: user('ou_v3') });
    assert.equal((await call('/api/v4/me', { cookie: a.cookie })).status, 200);
    assert.equal((await call('/api/me', { cookie: a.cookie })).status, 401);
    assert.equal((await call('/api/views/todo', { cookie: a.cookie })).status, 401);
    assert.equal((await call('/api/commands/C01', { method: 'POST', cookie: a.cookie })).status, 401);
    assert.equal((await call('/api/admin/bot-clients', { cookie: a.cookie })).status, 401);
  });

  test('方法不对的返回 405；没有的 v4 接口返回 404', async () => {
    assert.equal((await call('/api/v4/auth/feishu/start', { method: 'POST' })).status, 405);
    assert.equal((await call('/api/v4/auth/logout')).status, 405);
    const a = await login('c12', { c12: user('ou_404') });
    assert.equal((await call('/api/v4/nothing', { cookie: a.cookie })).status, 404);
  });
});

describe('真实飞书客户端：出错都变成 FeishuError，不泄露令牌', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });
  const reply = (body: unknown, status = 200) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as typeof fetch; };

  test('换令牌：成功取顶层 access_token；code 不为 0、缺令牌、连不上都报错', async () => {
    reply({ code: 0, access_token: 'u-token', expires_in: 7200, token_type: 'Bearer' });
    assert.equal(await httpFeishuClient.exchangeCode(CONFIG, 'c', 'v'.repeat(43)), 'u-token');
    reply({ code: 20003, error: 'invalid_grant' }, 400);
    await assert.rejects(httpFeishuClient.exchangeCode(CONFIG, 'c', 'v'.repeat(43)), (e: Error) => e instanceof FeishuError && /20003/.test(e.message));
    reply({ code: 0 });
    await assert.rejects(httpFeishuClient.exchangeCode(CONFIG, 'c', 'v'.repeat(43)), FeishuError);
    globalThis.fetch = (async () => { throw new TypeError('network'); }) as typeof fetch;
    await assert.rejects(httpFeishuClient.exchangeCode(CONFIG, 'c', 'v'.repeat(43)), FeishuError);
  });

  test('读用户：字段从 data 里取；缺 open_id、tenant_key 或姓名都报错', async () => {
    reply({ code: 0, msg: 'success', data: { open_id: 'ou_1', union_id: 'on_1', tenant_key: 't', name: '张三', avatar_url: 'https://a/b.png' } });
    assert.deepEqual(await httpFeishuClient.userInfo('u-token'), { openId: 'ou_1', unionId: 'on_1', tenantKey: 't', name: '张三', avatarUrl: 'https://a/b.png' });
    reply({ code: 0, data: { open_id: 'ou_1', name: '张三' } });
    await assert.rejects(httpFeishuClient.userInfo('u-token'), FeishuError);
    reply({ code: 20005, msg: 'invalid token' });
    await assert.rejects(httpFeishuClient.userInfo('u-token'), (e: Error) => e instanceof FeishuError && !e.message.includes('u-token'));
  });
});
