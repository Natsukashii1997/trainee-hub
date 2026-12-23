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
    const cookies = res.headers.getSetCookie();
    const named = (name: string) => cookies.find(c => c.startsWith(`${name}=`) || c.startsWith(`__Host-${name}=`)) ?? null;
    return { status: res.status, location: res.headers.get('location'), setCookie: named('th_session'), loginCookie: named('th_login'), body: text ? (JSON.parse(text) as Record<string, unknown>) : {} };
  } finally {
    server.close();
  }
}

/** 走一遍 start，拿到明文 state、挑战值和这个浏览器的登录绑定 cookie（browser 传入已有的绑定 cookie 模拟同一浏览器） */
async function start(config: FeishuConfig = CONFIG, browser?: string) {
  const r = await call('/api/v4/auth/feishu/start', { config, cookie: browser });
  assert.equal(r.status, 302);
  assert.match(r.loginCookie!, /^(th_login=[A-Za-z0-9_-]{43}; Path=\/api\/v4\/auth\/feishu; HttpOnly; SameSite=Lax; Max-Age=600|__Host-th_login=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600; Secure)$/);
  const loc = new URL(r.location!);
  return { state: loc.searchParams.get('state')!, challenge: loc.searchParams.get('code_challenge')!, loc, browser: r.loginCookie!.split(';')[0] };
}

const cb = (code: string | null, state: string) => `/api/v4/auth/feishu/callback?${code ? `code=${code}&` : ''}state=${encodeURIComponent(state)}`;

async function login(code: string, users: Record<string, FeishuUser | 'fail'>, config: FeishuConfig = CONFIG) {
  const { state, browser } = await start(config);
  const fake = fakeFeishu(users);
  const r = await call(cb(code, state), { client: fake.client, config, cookie: browser });
  const cookie = r.setCookie?.split(';')[0];
  return { ...r, cookie, state, browser, seen: fake.seen };
}

const countMembers = async () => (await pool.query('select count(*)::int as n from member')).rows[0].n as number;

describe('飞书登录：未配置', () => {
  test('入口报未配置、回调跳回首页带原因、me 未登录', async () => {
    const s = await call('/api/v4/auth/feishu/start', { config: null });
    assert.equal(s.status, 503);
    assert.match(String(s.body.error), /飞书登录未配置/);
    const c = await call('/api/v4/auth/feishu/callback?code=x&state=y', { config: null });
    assert.equal(c.location, '/v4/login?login_error=not_configured');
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
    const { state, challenge, browser } = await start();
    const fake = fakeFeishu({ c1: user('ou_a') });
    const r = await call(cb('c1', state), { client: fake.client, cookie: browser });
    assert.equal(r.status, 302);
    assert.equal(r.location, '/v4/login');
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
    assert.equal(first.location, '/v4/login');
    const again = await call(cb('c2', first.state), { client: fakeFeishu({ c2: user('ou_b') }).client, cookie: first.browser });
    assert.equal(again.location, '/v4/login?login_error=bad_state');
    assert.equal((await call(cb('c2', 'nope'), { cookie: first.browser })).location, '/v4/login?login_error=bad_state');
    assert.equal((await call('/api/v4/auth/feishu/callback?code=c2', { cookie: first.browser })).location, '/v4/login?login_error=bad_state');
    const { state, browser } = await start();
    await pool.query(`update login_attempt set expires_at = now() - interval '1 second' where state_hash = $1`, [sha256hex(state)]);
    const expired = await call(cb('c2', state), { client: fakeFeishu({ c2: user('ou_b') }).client, cookie: browser });
    assert.equal(expired.location, '/v4/login?login_error=bad_state');
  });

  test('用户拒绝授权（没有 code）：报 denied，state 作废（这一行连同校验串一起删掉）', async () => {
    const { state, browser } = await start();
    assert.equal((await call(cb(null, state), { cookie: browser })).location, '/v4/login?login_error=denied');
    assert.equal((await pool.query('select count(*)::int as n from login_attempt where state_hash = $1', [sha256hex(state)])).rows[0].n, 0);
  });

  test('登录成功后这一笔中间态（含 PKCE 校验串）不留在库里', async () => {
    const r = await login('c13', { c13: user('ou_gone') });
    assert.equal(r.location, '/v4/login');
    assert.equal((await pool.query('select count(*)::int as n from login_attempt where state_hash = $1', [sha256hex(r.state)])).rows[0].n, 0);
  });

  test('飞书换令牌或读用户失败、企业不符：不建成员、不发会话', async () => {
    const before = await countMembers();
    const failed = await login('bad', { bad: 'fail' });
    assert.equal(failed.location, '/v4/login?login_error=feishu_failed');
    assert.equal(failed.setCookie, null);
    const other = await login('c3', { c3: user('ou_other', { tenantKey: 'tenant_x' }) });
    assert.equal(other.location, '/v4/login?login_error=wrong_tenant');
    assert.equal(other.setCookie, null);
    assert.equal(await countMembers(), before);
  });

  test('应用没对这个人开放（飞书报 20010）：单独一个原因，不混进「请稍后再试」；不建成员、不发会话（#154）', async () => {
    const before = await countMembers();
    const { state, browser } = await start();
    const { client } = fakeFeishu({});
    client.exchangeCode = async () => { throw new FeishuError('替身：没有应用使用权限', 20010); };
    const r = await call(cb('c20', state), { client, cookie: browser });
    assert.equal(r.location, '/v4/login?login_error=no_access');
    assert.equal(r.setCookie, null);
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
    assert.equal(again.location, '/v4/login?login_error=disabled');
    assert.equal(again.setCookie, null);
  });

  test('回调地址是 https 时 cookie 带 Secure', async () => {
    const https = { ...CONFIG, redirectUri: 'https://hub.example.com/api/v4/auth/feishu/callback' };
    const r = await login('c8', { c8: user('ou_s') }, https);
    assert.match(r.setCookie!, /; Secure$/);
  });
});

describe('飞书登录：回调必须回到发起登录的浏览器（登录 CSRF）', () => {
  test('A：浏览器 A 发起，浏览器 B 拿 A 的完整回调地址，拒绝且不发会话、不建成员；B：A 自己再用仍能成功', async () => {
    const a = await start();
    const b = await start();
    const before = await countMembers();
    const fake = fakeFeishu({ ca: user('ou_attacker') });
    const stolen = await call(cb('ca', a.state), { client: fake.client, cookie: b.browser });
    assert.equal(stolen.location, '/v4/login?login_error=bad_state');
    assert.equal(stolen.setCookie, null);
    assert.equal(fake.seen.length, 0, '绑定不符时不该去飞书换令牌');
    const noCookie = await call(cb('ca', a.state), { client: fake.client });
    assert.equal(noCookie.location, '/v4/login?login_error=bad_state');
    assert.equal(noCookie.setCookie, null);
    assert.equal(await countMembers(), before);
    const own = await call(cb('ca', a.state), { client: fake.client, cookie: a.browser });
    assert.equal(own.location, '/v4/login');
    assert.ok(own.setCookie);
  });

  test('C：A、B 各自发起，交叉使用回调都拒绝，各用各的都成功', async () => {
    const a = await start();
    const b = await start();
    const fake = fakeFeishu({ cx: user('ou_cross') });
    assert.equal((await call(cb('cx', b.state), { client: fake.client, cookie: a.browser })).location, '/v4/login?login_error=bad_state');
    assert.equal((await call(cb('cx', a.state), { client: fake.client, cookie: b.browser })).location, '/v4/login?login_error=bad_state');
    assert.equal((await call(cb('cx', a.state), { client: fake.client, cookie: a.browser })).location, '/v4/login');
    assert.equal((await call(cb('cx', b.state), { client: fake.client, cookie: b.browser })).location, '/v4/login');
  });

  test('D：同一回调连同正确的绑定再提交一次，仍拒绝', async () => {
    const r = await login('cd', { cd: user('ou_replay') });
    const again = await call(cb('cd', r.state), { client: fakeFeishu({ cd: user('ou_replay') }).client, cookie: r.browser });
    assert.equal(again.location, '/v4/login?login_error=bad_state');
    assert.equal(again.setCookie, null);
  });

  test('E：绑定 cookie 缺失、篡改、格式不对、对应的登录已过期，都拒绝', async () => {
    const fake = fakeFeishu({ ce: user('ou_e') });
    const a = await start();
    const tampered = `th_login=${a.browser.slice('th_login='.length, -1)}${a.browser.endsWith('A') ? 'B' : 'A'}`;
    for (const cookie of [undefined, tampered, 'th_login=short', 'th_login=']) {
      assert.equal((await call(cb('ce', a.state), { client: fake.client, cookie })).location, '/v4/login?login_error=bad_state', String(cookie));
    }
    await pool.query(`update login_attempt set expires_at = now() - interval '1 second' where state_hash = $1`, [sha256hex(a.state)]);
    assert.equal((await call(cb('ce', a.state), { client: fake.client, cookie: a.browser })).location, '/v4/login?login_error=bad_state');
    assert.equal(fake.seen.length, 0);
  });

  test('同一浏览器开两个标签页登录：共用一个绑定，两个回调都能成功；最后一笔用完才清掉绑定 cookie', async () => {
    const t1 = await start();
    const t2 = await start(CONFIG, t1.browser);
    assert.equal(t2.browser, t1.browser);
    const fake = fakeFeishu({ ct: user('ou_tabs') });
    const r1 = await call(cb('ct', t1.state), { client: fake.client, cookie: t1.browser });
    assert.equal(r1.location, '/v4/login');
    assert.equal(r1.loginCookie, null, '还有一笔没用完，不清绑定');
    const r2 = await call(cb('ct', t2.state), { client: fake.client, cookie: t1.browser });
    assert.equal(r2.location, '/v4/login');
    assert.match(r2.loginCookie!, /^th_login=; .*Max-Age=0/);
  });

  test('失败、拒绝授权时也清掉已经没有用处的绑定 cookie', async () => {
    const d = await start();
    assert.match((await call(cb(null, d.state), { cookie: d.browser })).loginCookie!, /Max-Age=0/);
    const f = await start();
    assert.match((await call(cb('bad', f.state), { client: fakeFeishu({ bad: 'fail' }).client, cookie: f.browser })).loginCookie!, /Max-Age=0/);
  });

  test('绑定值只认服务端发过的：浏览器自带一个没发过的值，start 换一个新的', async () => {
    const forged = `th_login=${'A'.repeat(43)}`;
    const s = await start(CONFIG, forged);
    assert.notEqual(s.browser, forged);
  });

  test('start 时顺手清掉已过期的登录中间态（每次最多 100 行）', async () => {
    await pool.query(
      `insert into login_attempt (state_hash, browser_hash, code_verifier, expires_at)
       select encode(sha256(('old' || g)::bytea), 'hex'), repeat('0', 64), repeat('v', 43), now() - interval '1 minute' from generate_series(1, 150) g`,
    );
    const expired = async () => (await pool.query('select count(*)::int as n from login_attempt where expires_at <= now()')).rows[0].n as number;
    assert.ok((await expired()) >= 150);
    const n = await expired();
    await start();
    assert.equal(await expired(), n - 100);
    await start();
    assert.equal(await expired(), Math.max(0, n - 200));
  });
});

const HTTPS: FeishuConfig = { ...CONFIG, redirectUri: 'https://hub.example.com/api/v4/auth/feishu/callback' };

describe('同名 cookie 注入（兄弟子域写 Domain cookie）', () => {
  test('本机 http：请求里同名 th_login 出现两次（不论先后），一律拒绝，不去飞书换令牌', async () => {
    const attacker = await start();
    const victim = await start();
    const fake = fakeFeishu({ ck: user('ou_toss') });
    for (const cookie of [`${attacker.browser}; ${victim.browser}`, `${victim.browser}; ${attacker.browser}`]) {
      const r = await call(cb('ck', attacker.state), { client: fake.client, cookie });
      assert.equal(r.location, '/v4/login?login_error=bad_state', cookie);
      assert.equal(r.setCookie, null);
    }
    assert.equal(fake.seen.length, 0);
    assert.equal((await call(cb('ck', attacker.state), { client: fake.client, cookie: attacker.browser })).location, '/v4/login', '攻击者那一笔没被烧掉，说明是因为重复才拒');
  });

  test('https：绑定和会话 cookie 用 __Host- 前缀（Secure、Path=/、不带 Domain），正常登录、多标签页照常', async () => {
    const t1 = await start(HTTPS);
    assert.match(t1.browser, /^__Host-th_login=/);
    const t2 = await start(HTTPS, t1.browser);
    assert.equal(t2.browser, t1.browser);
    const fake = fakeFeishu({ ch: user('ou_https') });
    const r1 = await call(cb('ch', t1.state), { client: fake.client, cookie: t1.browser, config: HTTPS });
    assert.equal(r1.location, '/v4/login');
    assert.match(r1.setCookie!, /^__Host-th_session=[^;]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000; Secure$/);
    assert.ok(!/Domain=/i.test(r1.setCookie!));
    const r2 = await call(cb('ch', t2.state), { client: fake.client, cookie: t1.browser, config: HTTPS });
    assert.equal(r2.location, '/v4/login');
    assert.match(r2.loginCookie!, /^__Host-th_login=; Path=\/; .*Max-Age=0; Secure$/);
    const session = r1.setCookie!.split(';')[0];
    assert.equal((await call('/api/v4/me', { cookie: session, config: HTTPS })).status, 200);
  });

  test('https：不带前缀的 th_login / th_session（别的子域能写的那种）一概不认；重复的 __Host- 也拒绝', async () => {
    const a = await start(HTTPS);
    const value = a.browser.slice('__Host-th_login='.length);
    const fake = fakeFeishu({ cp: user('ou_plain') });
    assert.equal((await call(cb('cp', a.state), { client: fake.client, cookie: `th_login=${value}`, config: HTTPS })).location, '/v4/login?login_error=bad_state');
    const other = await start(HTTPS);
    assert.equal((await call(cb('cp', a.state), { client: fake.client, cookie: `${a.browser}; ${other.browser}`, config: HTTPS })).location, '/v4/login?login_error=bad_state');
    assert.equal(fake.seen.length, 0);
    const ok = await call(cb('cp', a.state), { client: fake.client, cookie: a.browser, config: HTTPS });
    assert.equal(ok.location, '/v4/login');
    const token = ok.setCookie!.split(';')[0].slice('__Host-th_session='.length);
    assert.equal((await call('/api/v4/me', { cookie: `th_session=${token}`, config: HTTPS })).status, 401);
    assert.equal((await call('/api/v4/me', { cookie: `__Host-th_session=${token}`, config: HTTPS })).status, 200);
  });

  test('会话 cookie 同名出现两次，当作没登录', async () => {
    const a = await login('cs1', { cs1: user('ou_s1') });
    const b = await login('cs2', { cs2: user('ou_s2') });
    assert.equal((await call('/api/v4/me', { cookie: a.cookie })).status, 200);
    assert.equal((await call('/api/v4/me', { cookie: `${b.cookie}; ${a.cookie}` })).status, 401);
    assert.equal((await call('/api/v4/me', { cookie: `${a.cookie}; ${a.cookie}` })).status, 401);
  });

  test('回调地址是 http 且不是本机：算没配置（正式环境必须 https）', () => {
    const env = { FEISHU_APP_ID: 'a', FEISHU_APP_SECRET: 'b', FEISHU_TENANT_KEY: 't' };
    assert.equal(readFeishuConfig({ ...env, FEISHU_REDIRECT_URI: 'http://hub.example.com/api/v4/auth/feishu/callback' }), null);
    assert.equal(readFeishuConfig({ ...env, FEISHU_REDIRECT_URI: 'ftp://127.0.0.1/cb' }), null);
    assert.equal(readFeishuConfig({ ...env, FEISHU_REDIRECT_URI: 'not a url' }), null);
    for (const ok of ['http://127.0.0.1:5320/cb', 'http://localhost:5320/cb', 'https://hub.example.com/cb']) {
      assert.ok(readFeishuConfig({ ...env, FEISHU_REDIRECT_URI: ok }), ok);
    }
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

  test('飞书配置丢了也能登出：https 下发的 __Host- 会话照样吊销，两种名字的 cookie 都清', async () => {
    const r = await login('clo', { clo: user('ou_logout') }, HTTPS);
    const session = r.setCookie!.split(';')[0];
    assert.match(session, /^__Host-th_session=/);
    const out = await call('/api/v4/auth/logout', { method: 'POST', cookie: session, config: null });
    assert.equal(out.status, 200);
    const token = decodeURIComponent(session.slice('__Host-th_session='.length));
    const { rows } = await pool.query('select revoked_at from member_session where token_hash = $1', [sha256hex(token)]);
    assert.ok(rows[0].revoked_at);
    assert.equal((await call('/api/v4/me', { cookie: session, config: HTTPS })).status, 401);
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

  test('换令牌失败时带着飞书的错误码；响应里没有就空着（#154）', async () => {
    const codeOf = () => httpFeishuClient.exchangeCode(CONFIG, 'c', 'v'.repeat(43)).then(() => '没报错', (e: FeishuError) => e.code);
    reply({ code: 20010, error: 'access_denied' }, 400);
    assert.equal(await codeOf(), 20010);
    reply({ code: 20003 });
    assert.equal(await codeOf(), 20003);
    reply({ code: '20010' }, 400);
    assert.equal(await codeOf(), undefined);
  });

  test('HTTP 非 2xx 一律失败，哪怕响应体看着像成功；非 JSON 也失败', async () => {
    for (const status of [500, 429, 401]) {
      reply({ code: 0, access_token: 'u-token' }, status);
      await assert.rejects(httpFeishuClient.exchangeCode(CONFIG, 'c', 'v'.repeat(43)), (e: Error) => e instanceof FeishuError && e.message.includes(String(status)) && !e.message.includes('u-token'));
      reply({ code: 0, data: { open_id: 'ou_1', tenant_key: 't', name: '张三' } }, status);
      await assert.rejects(httpFeishuClient.userInfo('u-token'), FeishuError);
    }
    globalThis.fetch = (async () => new Response('<html>bad gateway</html>', { status: 200 })) as typeof fetch;
    await assert.rejects(httpFeishuClient.exchangeCode(CONFIG, 'c', 'v'.repeat(43)), FeishuError);
    await assert.rejects(httpFeishuClient.userInfo('u-token'), FeishuError);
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
