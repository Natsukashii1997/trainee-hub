// 机器人接口最小版（亚古兽，issue #17；PRD 第 2.2、4.2、4.3、14、15.2、15.5 节）集成测试。
// 连真测试库，持共享测试锁，覆盖：非演示门禁、密钥签发/轮换/吊销与并发串行化、越权与关联对象授权留痕、
// 拒绝日志故障保护、上下文成员范围裁剪（不含待办）、答疑时间线同项目隔离、来源链接与留痕校验、
// 需改稿版本绑定防晚到重试、C26 仅限机器人与回执强制去重/发送尝试绑定。
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type http from 'node:http';
import { after, before, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from './app.ts';
import { type Actor } from './authorize.ts';
import { authenticateBot, generateBotKey, hashBotKey, revokeBotKey } from './bot.ts';
import { CommandError, runCommand } from './commands/index.ts';
import { createPool } from './db.ts';
import { DEMO_COOKIE } from './demo.ts';
import { resetDemo } from './seed.ts';
import { checkConnectedTestDb, checkTestUrl } from './testdb.ts';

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
  await resetDemo(pool, { TRAINEE_HUB_DEMO: '1' }, url);
  // 给林夏写一个合成飞书 open_id，验证按 feishuOpenId 查询上下文与提问人
  await pool.query("update app_user set feishu_open_id = 'ou_demo_lin' where id = 'u-lin'");
});

after(async () => {
  await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
  lockClient.release();
  await pool.end();
});

async function callWithPool(
  dbPool: pg.Pool,
  path: string,
  init: { demo?: boolean; method?: string; cookie?: string; token?: string; body?: unknown } = {},
) {
  const server = createApp(dbPool, { demo: init.demo ?? true });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const headers: Record<string, string> = {};
    if (init.cookie) headers.cookie = init.cookie;
    if (init.token) headers.authorization = `Bearer ${init.token}`;
    if (init.body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(e => (e ? reject(e) : resolve())));
  }
}

const call = (
  path: string,
  init: { demo?: boolean; method?: string; cookie?: string; token?: string; body?: unknown } = {},
) => callWithPool(pool, path, init);

const ADMIN_COOKIE = `${DEMO_COOKIE}=u-zhou`;
const MENTOR_COOKIE = `${DEMO_COOKIE}=u-wu`;
const TRAINEE_COOKIE = `${DEMO_COOKIE}=u-lin`;
const XU_COOKIE = `${DEMO_COOKIE}=u-xu`;
const ZHOU: Actor = { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true };

describe('密钥签发、轮换、吊销、非演示门禁与权限隔离（bot_client）', () => {
  test('只有管理者能查询、签发、吊销密钥；非演示模式 401', async () => {
    for (const cookie of [MENTOR_COOKIE, TRAINEE_COOKIE]) {
      assert.equal((await call('/api/admin/bot-clients', { cookie })).status, 403);
      assert.equal((await call('/api/admin/bot-clients/issue', { method: 'POST', cookie, body: {} })).status, 403);
      assert.equal((await call('/api/admin/bot-clients/revoke', { method: 'POST', cookie, body: {} })).status, 403);
    }
    assert.equal((await call('/api/admin/bot-clients', { demo: false, cookie: ADMIN_COOKIE })).status, 401);
    assert.equal((await call('/api/admin/bot-clients/issue', { demo: false, method: 'POST', cookie: ADMIN_COOKIE, body: {} })).status, 401);
  });

  test('签发只存哈希、查询只返回已配置/未配置、非演示模式拒绝 /bot/v1/*、轮换校验预期密钥并保留成员范围、吊销立即失效', async () => {
    const initList = await call('/api/admin/bot-clients', { cookie: ADMIN_COOKIE });
    assert.equal(initList.status, 200);
    const agumon0 = (initList.body.clients as Record<string, unknown>[]).find(c => c.clientKey === 'agumon')!;
    assert.equal(agumon0.keyConfigured, false);
    assert.equal('key' in agumon0, false);
    assert.equal('keyHash' in agumon0, false);

    // 首次签发（限定成员林夏，校验 expectedActiveClientId: null）
    const issued1 = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: {
        clientKey: 'agumon',
        scopes: ['context:read', 'qa:write', 'receipts:write'],
        memberIds: ['u-lin'],
        expectedActiveClientId: null,
      },
    });
    assert.equal(issued1.status, 200);
    const token1 = String(issued1.body.token);
    assert.match(token1, /^th_bot_[0-9a-f]{64}$/);
    const client1 = issued1.body.client as Record<string, unknown>;
    assert.equal(client1.keyConfigured, true);
    assert.deepEqual(client1.memberIds, ['u-lin']);
    assert.equal('key' in client1, false);
    assert.equal('keyHash' in client1, false);

    // 数据库里只存哈希，不存明文
    const dbRow = (await pool.query('select key_hash from bot_client where id = $1', [client1.activeClientId])).rows[0];
    assert.equal(dbRow.key_hash, hashBotKey(token1));
    assert.notEqual(dbRow.key_hash, token1);

    // 查询接口仍只返回状态，不泄露明文或哈希
    const list1 = await call('/api/admin/bot-clients', { cookie: ADMIN_COOKIE });
    const rawJson = JSON.stringify(list1.body);
    assert.equal(rawJson.includes(token1), false);
    assert.equal(rawJson.includes(dbRow.key_hash), false);

    // PRD 2.2：非演示模式在飞书登录与对象级权限就绪前一律拒绝 /bot/v1/*（401）
    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { demo: false, token: token1 })).status, 401);
    assert.equal((await call('/bot/v1/qa', { demo: false, method: 'POST', token: token1, body: {} })).status, 401);
    assert.equal((await call('/bot/v1/receipts', { demo: false, method: 'POST', token: token1, body: {} })).status, 401);

    // 演示模式下第一把密钥立即可用
    const ctxOk = await call('/bot/v1/me/context?userId=u-lin', { demo: true, token: token1 });
    assert.equal(ctxOk.status, 200);

    // 不能拿机器人密钥访问网页端 /api/* 接口
    assert.equal((await call('/api/me', { demo: true, token: token1 })).status, 401);

    // 乐观并发保护：已有生效密钥时以 expectedActiveClientId: null 尝试首次签发 -> 409，旧密钥未被吊销
    const staleFirst = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon', scopes: ['context:read'], expectedActiveClientId: null },
    });
    assert.equal(staleFirst.status, 409);
    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: token1 })).status, 200);

    // 轮换（传所见 activeClientId 且省略 memberIds）：自动保留原成员范围 ['u-lin']，旧密钥立即失效
    const issued2 = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: {
        clientKey: 'agumon',
        scopes: ['context:read', 'qa:write', 'receipts:write'],
        expectedActiveClientId: client1.activeClientId,
      },
    });
    assert.equal(issued2.status, 200);
    const token2 = String(issued2.body.token);
    const client2 = issued2.body.client as Record<string, unknown>;
    assert.notEqual(token2, token1);
    assert.deepEqual(client2.memberIds, ['u-lin']);
    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: token1 })).status, 401);
    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: token2 })).status, 200);
    assert.equal((await call('/bot/v1/me/context?userId=u-xu', { token: token2 })).status, 403);

    // 吊销：立即失效，状态变回「未配置」
    const revoked = await call('/api/admin/bot-clients/revoke', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon', clientId: client2.activeClientId },
    });
    assert.equal(revoked.status, 200);
    assert.equal((revoked.body.client as Record<string, unknown>).keyConfigured, false);
    assert.equal(revoked.body.revokedCount, 1);

    const afterRevoke = await call('/bot/v1/me/context?userId=u-lin', { token: token2 });
    assert.equal(afterRevoke.status, 401);
    assert.match(String(afterRevoke.body.error), /已吊销/);

    // 吊销后调用已记入事件日志且不含明文密钥
    const unauthEvents = await pool.query<{ type: string; source: string; payload: Record<string, unknown> }>(
      "select type, source, payload from event_log where type = 'bot.unauthorized' order by occurred_at desc limit 1",
    );
    assert.equal(unauthEvents.rows[0].source, 'bot');
    assert.equal(JSON.stringify(unauthEvents.rows[0].payload).includes(token2), false);
  });

  test('轮换密钥省略 scopes 时默认继承旧密钥权限范围，仅有读取权限的密钥轮换后仍不能写入', async () => {
    const issued = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: {
        clientKey: 'agumon-ro-rotate',
        name: '只读轮换测试',
        scopes: ['context:read'],
        memberIds: ['u-lin'],
        expectedActiveClientId: null,
      },
    });
    assert.equal(issued.status, 200);
    const oldToken = String(issued.body.token);
    const oldClient = issued.body.client as Record<string, unknown>;
    assert.deepEqual(oldClient.scopes, ['context:read']);

    // 轮换时省略 scopes 与 memberIds，不应升级为三项全权限
    const rotated = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: {
        clientKey: 'agumon-ro-rotate',
        expectedActiveClientId: oldClient.activeClientId,
      },
    });
    assert.equal(rotated.status, 200);
    const newToken = String(rotated.body.token);
    const newClient = rotated.body.client as Record<string, unknown>;
    assert.notEqual(newToken, oldToken);
    assert.deepEqual(newClient.scopes, ['context:read']);
    assert.deepEqual(newClient.memberIds, ['u-lin']);
    assert.equal(newClient.name, '只读轮换测试');

    // 旧密钥失效，新密钥仍可读授权成员上下文，但写答疑和写回执均被 403 拒绝
    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: oldToken })).status, 401);
    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: newToken })).status, 200);

    const qaCountBefore = Number((await pool.query('select count(*) from qa_record')).rows[0].count);
    const writeQa = await call('/bot/v1/qa', {
      method: 'POST',
      token: newToken,
      body: {
        askerId: 'u-lin',
        question: '轮换后试图越权写入答疑',
        sourceUrl: 'https://example.feishu.cn/docx/ro-rotate-1',
        sourceBlockId: 'blk-ro-rotate-1',
      },
    });
    assert.equal(writeQa.status, 403);
    assert.match(String(writeQa.body.error), /缺少权限/);

    const writeReceipt = await call('/bot/v1/receipts', {
      method: 'POST',
      token: newToken,
      body: {
        qaId: 'non-existent',
        status: 'sent_unverified',
        externalRef: 'feishu_ro_rotate',
        idempotencyKey: 'rcpt-ro-rotate-1',
      },
    });
    assert.equal(writeReceipt.status, 403);
    assert.match(String(writeReceipt.body.error), /缺少权限/);
    assert.equal(Number((await pool.query('select count(*) from qa_record')).rows[0].count), qaCountBefore);
  });

  test('事务内复核密钥并与吊销串行化：已通过初次认证的请求不能在吊销完成后继续写入', async () => {
    // 1. 认证通过后被吊销，后续 runCommand 在事务内复核即拒绝，不落库
    const issuedA = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon-race', name: '并发测试', scopes: ['qa:write'], memberIds: null },
    });
    const tokenA = String(issuedA.body.token);
    const clientIdA = String((issuedA.body.client as Record<string, unknown>).activeClientId);
    const authA = await authenticateBot(pool, { headers: { authorization: `Bearer ${tokenA}` } } as http.IncomingMessage);
    assert.equal(authA.ok, true);

    await revokeBotKey(pool, ZHOU, { clientId: clientIdA });
    const beforeA = Number((await pool.query('select count(*) from qa_record')).rows[0].count);
    await assert.rejects(
      runCommand(pool, authA.actor, 'C23', {
        askerId: 'u-lin',
        question: '吊销后试图写入',
        sourceUrl: 'https://example.feishu.cn/docx/race-a',
        sourceBlockId: 'blk-race-a',
      }, 'bot'),
      (e: unknown) => e instanceof CommandError && e.status === 401 && /已吊销/.test(e.message),
    );
    assert.equal(Number((await pool.query('select count(*) from qa_record')).rows[0].count), beforeA);

    // 2. 吊销事务持锁未提交时，并发业务写入在 FOR SHARE 阻塞；吊销提交后写入立即看到已吊销并回滚
    const issuedB = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon-race', name: '并发测试', scopes: ['qa:write'], memberIds: null },
    });
    const tokenB = String(issuedB.body.token);
    const clientIdB = String((issuedB.body.client as Record<string, unknown>).activeClientId);
    const authB = await authenticateBot(pool, { headers: { authorization: `Bearer ${tokenB}` } } as http.IncomingMessage);
    assert.equal(authB.ok, true);

    const revokeTx = await pool.connect();
    try {
      await revokeTx.query('begin');
      await revokeTx.query("update bot_client set revoked_by = 'u-zhou', revoked_at = now() where id = $1", [clientIdB]);

      let settled = false;
      const writePromise = runCommand(pool, authB.actor, 'C23', {
        askerId: 'u-lin',
        question: '并发吊销期间写入',
        sourceUrl: 'https://example.feishu.cn/docx/race-b',
        sourceBlockId: 'blk-race-b',
      }, 'bot').finally(() => { settled = true; });

      await new Promise(r => setTimeout(r, 80));
      assert.equal(settled, false, '写入事务应等待吊销事务释放行锁');

      await revokeTx.query('commit');
      await assert.rejects(
        writePromise,
        (e: unknown) => e instanceof CommandError && e.status === 401 && /已吊销/.test(e.message),
      );
      assert.equal(Number((await pool.query("select count(*) from qa_record where source_block_id = 'blk-race-b'")).rows[0].count), 0);
    } finally {
      revokeTx.release();
    }

    // 3. 反向串行化：业务事务持 FOR SHARE 期间，吊销等待业务事务结束后再返回，避免吊销返回后仍有在途写入提交
    const issuedC = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon-race', name: '并发测试', scopes: ['qa:write'], memberIds: null },
    });
    const clientIdC = String((issuedC.body.client as Record<string, unknown>).activeClientId);
    const shareTx = await pool.connect();
    try {
      await shareTx.query('begin');
      await shareTx.query('select id from bot_client where id = $1 for share', [clientIdC]);
      let revokeDone = false;
      const revokePromise = revokeBotKey(pool, ZHOU, { clientId: clientIdC }).finally(() => { revokeDone = true; });

      await new Promise(r => setTimeout(r, 80));
      assert.equal(revokeDone, false, '吊销应等待持有共享锁的业务事务完成');

      await shareTx.query('commit');
      const revokeRes = await revokePromise;
      assert.equal(revokeRes.revokedCount, 1);
    } finally {
      shareTx.release();
    }
  });

  test('按接入方吊销与同一接入方轮换并发时严格串行化，吊销返回 200 后不会留下可用的新密钥', async () => {
    const clientKey = 'agumon-revoke-rotate-race';
    // 1. 确定性锁屏障测试：模拟轮换事务已吊销旧密钥并插入新密钥但尚未提交，按 clientKey 吊销必须等待同一事务锁
    const issued1 = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey, name: '并发轮换吊销测试', scopes: ['context:read'], memberIds: ['u-lin'] },
    });
    assert.equal(issued1.status, 200);
    const token1 = String(issued1.body.token);
    const clientId1 = String((issued1.body.client as Record<string, unknown>).activeClientId);

    const token2 = generateBotKey();
    const rotateTx = await pool.connect();
    try {
      await rotateTx.query('begin');
      await rotateTx.query("select pg_advisory_xact_lock(hashtext('bot_client:' || $1))", [clientKey]);
      await rotateTx.query("update bot_client set revoked_by = 'u-zhou', revoked_at = now() where id = $1", [clientId1]);
      await rotateTx.query(
        `insert into bot_client (client_key, name, key_hash, scopes, member_ids, issued_by)
         values ($1, '并发轮换吊销测试', $2, $3, $4, 'u-zhou')`,
        [clientKey, hashBotKey(token2), ['context:read'], ['u-lin']],
      );

      let revokeDone = false;
      const revokePromise = call('/api/admin/bot-clients/revoke', {
        method: 'POST',
        cookie: ADMIN_COOKIE,
        body: { clientKey },
      }).finally(() => { revokeDone = true; });

      await new Promise(r => setTimeout(r, 80));
      assert.equal(revokeDone, false, '按接入方吊销应等待与轮换相同的事务锁');

      await rotateTx.query('commit');
      const revokeRes = await revokePromise;
      assert.equal(revokeRes.status, 200);
      assert.equal(revokeRes.body.revokedCount, 1);
      assert.equal((revokeRes.body.client as Record<string, unknown>).keyConfigured, false);
    } finally {
      rotateTx.release();
    }

    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: token1 })).status, 401);
    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: token2 })).status, 401);
    assert.equal(
      Number((await pool.query('select count(*) from bot_client where client_key = $1 and revoked_at is null', [clientKey])).rows[0].count),
      0,
    );

    // 2. 真实接口并发回归：并发触发轮换（带 expectedActiveClientId）与按 clientKey 吊销，无论谁先获得锁，结束后都不能残留生效密钥
    for (let i = 0; i < 5; i += 1) {
      const seed = await call('/api/admin/bot-clients/issue', {
        method: 'POST',
        cookie: ADMIN_COOKIE,
        body: { clientKey, name: '并发轮换吊销测试', scopes: ['context:read'], memberIds: ['u-lin'] },
      });
      assert.equal(seed.status, 200);
      const oldToken = String(seed.body.token);
      const oldId = String((seed.body.client as Record<string, unknown>).activeClientId);

      const [rotRes, revRes] = await Promise.all([
        call('/api/admin/bot-clients/issue', {
          method: 'POST',
          cookie: ADMIN_COOKIE,
          body: { clientKey, expectedActiveClientId: oldId },
        }),
        call('/api/admin/bot-clients/revoke', {
          method: 'POST',
          cookie: ADMIN_COOKIE,
          body: { clientKey },
        }),
      ]);

      assert.equal(revRes.status, 200);
      assert.equal(revRes.body.revokedCount, 1);
      assert.equal((revRes.body.client as Record<string, unknown>).keyConfigured, false);
      assert.ok(rotRes.status === 200 || rotRes.status === 409, `unexpected rotate status=${rotRes.status}`);
      assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: oldToken })).status, 401);
      if (rotRes.status === 200) {
        assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: String(rotRes.body.token) })).status, 401);
      }
      assert.equal(
        Number((await pool.query('select count(*) from bot_client where client_key = $1 and revoked_at is null', [clientKey])).rows[0].count),
        0,
      );
    }
  });
});

describe('越权调用、关联对象授权与拒绝日志故障保护', () => {
  test('缺少密钥或密钥无效：401 且写 bot.unauthorized 事件', async () => {
    const before = Number((await pool.query("select count(*) from event_log where type = 'bot.unauthorized'")).rows[0].count);
    assert.equal((await call('/bot/v1/me/context?userId=u-lin')).status, 401);
    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: 'th_bot_invalid' })).status, 401);
    const afterCount = Number((await pool.query("select count(*) from event_log where type = 'bot.unauthorized'")).rows[0].count);
    assert.equal(afterCount, before + 2);
  });

  test('缺权限范围、超成员范围、无权访问关联对象（项目/里程碑/他人培养节点）：403 且写 bot.forbidden 事件，不写业务表', async () => {
    // 1. 只读上下文且仅限林夏的密钥
    const roIssued = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon-limited', name: '受限测试', scopes: ['context:read'], memberIds: ['u-lin'] },
    });
    assert.equal(roIssued.status, 200);
    const roToken = String(roIssued.body.token);

    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: roToken })).status, 200);

    const beforeForbid = Number((await pool.query("select count(*) from event_log where type = 'bot.forbidden'")).rows[0].count);
    const readXu = await call('/bot/v1/me/context?userId=u-xu', { token: roToken });
    assert.equal(readXu.status, 403);
    assert.match(String(readXu.body.error), /无权查看该成员/);

    const qaCountBefore = Number((await pool.query('select count(*) from qa_record')).rows[0].count);
    const writeQa = await call('/bot/v1/qa', {
      method: 'POST',
      token: roToken,
      body: {
        askerId: 'u-lin',
        question: '越权测试提问',
        sourceUrl: 'https://example.feishu.cn/docx/forbidden-1',
        sourceBlockId: 'blk-forbidden-1',
      },
    });
    assert.equal(writeQa.status, 403);
    assert.match(String(writeQa.body.error), /缺少权限/);

    const writeReceipt = await call('/bot/v1/receipts', {
      method: 'POST',
      token: roToken,
      body: { qaId: 'non-existent', status: 'sent_unverified', externalRef: 'ref-1', idempotencyKey: 'k-1' },
    });
    assert.equal(writeReceipt.status, 403);

    // 2. 具 qa:write 权限但仅限林夏的密钥：尝试把林夏的答疑挂到无权访问的 pj-2 / ms-2-1 / 许诺培养节点 k-xu-6 -> 均 403 并记 bot.forbidden
    const qaLimited = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon-lin-qa', name: '仅限林夏写答疑', scopes: ['qa:write'], memberIds: ['u-lin'] },
    });
    const linQaToken = String(qaLimited.body.token);
    const linQaClientId = String((qaLimited.body.client as Record<string, unknown>).activeClientId);

    for (const [relatedType, relatedId, blk] of [
      ['project', 'pj-2', 'blk-forbid-pj2'],
      ['milestone', 'ms-2-1', 'blk-forbid-ms21'],
      ['task', 'k-xu-6', 'blk-forbid-kxu6'],
    ] as const) {
      const denied = await call('/bot/v1/qa', {
        method: 'POST',
        token: linQaToken,
        body: {
          askerId: 'u-lin',
          question: '试图挂靠无权对象',
          sourceUrl: `https://example.feishu.cn/docx/${blk}`,
          sourceBlockId: blk,
          relatedType,
          relatedId,
        },
      });
      assert.equal(denied.status, 403, `${relatedType}:${relatedId}`);
      assert.match(String(denied.body.error), /机器人密钥无权操作该关联/);
    }

    assert.equal(Number((await pool.query('select count(*) from qa_record')).rows[0].count), qaCountBefore);
    const afterForbid = Number((await pool.query("select count(*) from event_log where type = 'bot.forbidden'")).rows[0].count);
    assert.equal(afterForbid, beforeForbid + 6);

    // 挂靠林夏本人参与的 pj-1 / 自己的培养节点 k-lin-3 应放行
    const okOwnTask = await call('/bot/v1/qa', {
      method: 'POST',
      token: linQaToken,
      body: {
        askerId: 'u-lin',
        question: '挂靠本人培养节点',
        sourceUrl: 'https://example.feishu.cn/docx/own-task',
        sourceBlockId: 'blk-own-task-1',
        relatedType: 'task',
        relatedId: 'k-lin-3',
      },
    });
    assert.equal(okOwnTask.status, 200);

    // 机器人角色不能通过 runCommand 执行非允许列表内的命令（例如 C02 确认立项）
    const botActor: Actor = {
      ...ZHOU,
      bot: { clientId: linQaClientId, clientKey: 'agumon-lin-qa', scopes: ['context:read', 'qa:write', 'receipts:write'], memberIds: null },
    };
    await assert.rejects(
      runCommand(pool, botActor, 'C02', { projectId: 'pj-2' }, 'bot'),
      /机器人不能执行「确认立项」/,
    );
  });

  test('拒绝日志写入失败被外层异常处理接住返回 500，不产生未处理的 Promise 拒绝', async () => {
    const issued = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon-logfail', name: '日志故障测试', scopes: ['context:read'], memberIds: ['u-lin'] },
    });
    const token = String(issued.body.token);

    const qaIssued = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon-logfail-qa', name: '日志故障测试2', scopes: ['qa:write'], memberIds: ['u-lin'] },
    });
    const qaToken = String(qaIssued.body.token);

    // 构造只在写 event_log 时抛错的连接池代理，验证 app.ts:123/158/170/177 全部在 try 内 await
    const failingLogPool = new Proxy(pool, {
      get(target, prop, receiver) {
        if (prop === 'query') {
          return (sql: unknown, ...rest: unknown[]) => {
            if (typeof sql === 'string' && sql.includes('insert into event_log')) {
              return Promise.reject(Object.assign(new Error('模拟日志写入故障'), { code: '53300' }));
            }
            return (target.query as (...a: unknown[]) => unknown)(sql, ...rest);
          };
        }
        const v = Reflect.get(target, prop, receiver);
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => { unhandled.push(reason); };
    process.on('unhandledRejection', onUnhandled);
    try {
      // 1. 401 recordBotDenied 失败
      const r401 = await callWithPool(failingLogPool, '/bot/v1/me/context?userId=u-lin', { token: 'th_bot_invalid' });
      assert.equal(r401.status, 500);
      assert.equal(r401.body.error, '服务内部出错');

      // 2. /bot/v1/me/context 403 denyBot 失败
      const rCtx = await callWithPool(failingLogPool, '/bot/v1/me/context?userId=u-xu', { token });
      assert.equal(rCtx.status, 500);
      assert.equal(rCtx.body.error, '服务内部出错');

      // 3. /bot/v1/qa 预授权 403 denyBot 失败
      const rPre = await callWithPool(failingLogPool, '/bot/v1/qa', { method: 'POST', token, body: {} });
      assert.equal(rPre.status, 500);
      assert.equal(rPre.body.error, '服务内部出错');

      // 4. /bot/v1/qa 命令内 403 denyBot 失败
      const rCmd = await callWithPool(failingLogPool, '/bot/v1/qa', {
        method: 'POST',
        token: qaToken,
        body: {
          askerId: 'u-xu',
          question: '超成员范围触发命令内 403',
          sourceUrl: 'https://example.feishu.cn/docx/logfail',
          sourceBlockId: 'blk-logfail-1',
        },
      });
      assert.equal(rCmd.status, 500);
      assert.equal(rCmd.body.error, '服务内部出错');

      await new Promise(r => setTimeout(r, 30));
      assert.equal(unhandled.length, 0, '不应产生未处理的 Promise 拒绝');
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});

describe('GET /bot/v1/me/context：成员当前工作上下文（不含待办行动，遵守成员范围）', () => {
  let fullToken: string;
  let limitedMentorToken: string;

  before(async () => {
    const res1 = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon', scopes: ['context:read', 'qa:write', 'receipts:write'], memberIds: null },
    });
    fullToken = String(res1.body.token);

    const res2 = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon-zhou-lin', name: '仅限周颖与林夏', scopes: ['context:read'], memberIds: ['u-zhou', 'u-lin'] },
    });
    limitedMentorToken = String(res2.body.token);
  });

  test('支持按 userId 与 feishuOpenId 查询上下文，不含 openActions；受限密钥读带教上下文不泄露未授权管培生与行动', async () => {
    const r1 = await call('/bot/v1/me/context?userId=u-lin', { token: fullToken });
    assert.equal(r1.status, 200);
    const ctx = r1.body.result as Record<string, unknown> & {
      member: { id: string; name: string; role: string; feishuOpenId: string };
      trainingNodes: { id: string; name: string }[];
      projects: { id: string; name: string; milestones: { id: string; name: string }[] }[];
    };
    assert.equal('openActions' in ctx, false, '最小版上下文不应返回待办行动');
    assert.equal(ctx.member.id, 'u-lin');
    assert.equal(ctx.member.name, '林夏');
    assert.equal(ctx.member.feishuOpenId, 'ou_demo_lin');
    assert.ok(ctx.trainingNodes.length >= 7);
    assert.deepEqual(ctx.projects.map(p => p.id), ['pj-1']);
    assert.deepEqual(ctx.projects[0].milestones.map(m => m.id), ['ms-1-1', 'ms-1-2']);

    // 按 feishuOpenId 查询得到同一人
    const r2 = await call('/bot/v1/me/context?feishuOpenId=ou_demo_lin', { token: fullToken });
    assert.equal(r2.status, 200);
    assert.equal((r2.body.result as { member: { id: string } }).member.id, 'u-lin');

    // 给周颖在许诺的 pj-2 下造一条未完成行动，验证上下文不会把待办或许诺信息泄露给仅限林夏的密钥
    await call('/api/commands/C02', { method: 'POST', cookie: ADMIN_COOKIE, body: { projectId: 'pj-2' } });
    const xuSub = await call('/api/commands/C06', {
      method: 'POST',
      cookie: XU_COOKIE,
      body: { milestoneId: 'ms-2-1', url: 'https://example.feishu.cn/docx/xu-v1' },
    });
    assert.equal(xuSub.status, 200);
    const xuSubId = String((xuSub.body.result as Record<string, unknown>).submissionId);
    const xuRev = await call('/api/commands/C08', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: {
        submissionId: xuSubId,
        grade: '需改进',
        comment: '仅限许诺项目的私密评审',
        actions: [
          { kind: 'revise', content: '许诺改一版', ownerId: 'u-xu' },
          { kind: 'advance', content: '周颖帮许诺约业务方（不应出现在上下文）', ownerId: 'u-zhou' },
        ],
      },
    });
    assert.equal(xuRev.status, 200);

    // 全量密钥读带教上下文：含林夏与许诺，但不含 openActions
    const r3 = await call('/bot/v1/me/context?userId=u-zhou', { token: fullToken });
    assert.equal(r3.status, 200);
    const mCtx = r3.body.result as Record<string, unknown> & { mentees: { id: string }[]; projects: { id: string }[] };
    assert.equal('openActions' in mCtx, false);
    assert.deepEqual(mCtx.mentees.map(m => m.id).sort(), ['u-lin', 'u-xu']);
    assert.deepEqual(mCtx.projects.map(p => p.id).sort(), ['pj-1', 'pj-2']);

    // 受限密钥（仅 u-zhou, u-lin）读带教上下文：只见林夏与 pj-1，不见 u-xu、pj-2 或许诺相关行动
    const rLimited = await call('/bot/v1/me/context?userId=u-zhou', { token: limitedMentorToken });
    assert.equal(rLimited.status, 200);
    const limCtx = rLimited.body.result as Record<string, unknown> & { mentees: { id: string }[]; projects: { id: string }[] };
    assert.equal('openActions' in limCtx, false);
    assert.deepEqual(limCtx.mentees.map(m => m.id), ['u-lin']);
    assert.deepEqual(limCtx.projects.map(p => p.id), ['pj-1']);
    assert.equal(JSON.stringify(limCtx).includes('u-xu'), false);
    assert.equal(JSON.stringify(limCtx).includes('pj-2'), false);
    assert.equal(JSON.stringify(limCtx).includes('帮许诺约业务方'), false);

    // 缺参数 400、不存在成员 404
    assert.equal((await call('/bot/v1/me/context', { token: fullToken })).status, 400);
    assert.equal((await call('/bot/v1/me/context?userId=u-nobody', { token: fullToken })).status, 404);

    // 最近调用时间已刷新
    const list = await call('/api/admin/bot-clients', { cookie: ADMIN_COOKIE });
    const agumon = (list.body.clients as Record<string, unknown>[]).find(c => c.clientKey === 'agumon')!;
    assert.ok(typeof agumon.lastCalledAt === 'string');
  });
});

describe('POST /bot/v1/qa（C23）：来源链接校验、产出留痕、幂等、改稿版本绑定与时间线隔离', () => {
  let token: string;

  before(async () => {
    const res = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon', scopes: ['context:read', 'qa:write', 'receipts:write'], memberIds: null },
    });
    token = String(res.body.token);
  });

  test('缺少或非法的来源链接一律拒收，不落库', async () => {
    const before = Number((await pool.query('select count(*) from qa_record')).rows[0].count);
    for (const badUrl of [undefined, '', '   ', 'not-a-url', 'javascript:alert(1)', 'file:///etc/passwd']) {
      const res = await call('/bot/v1/qa', {
        method: 'POST',
        token,
        body: {
          askerId: 'u-lin',
          question: '来源链接校验测试',
          ...(badUrl !== undefined ? { sourceUrl: badUrl } : {}),
          sourceBlockId: `blk-bad-url-${String(badUrl)}`,
        },
      });
      assert.equal(res.status, 400, `badUrl=${String(badUrl)}`);
      assert.match(String(res.body.error), /来源链接/);
    }
    assert.equal(Number((await pool.query('select count(*) from qa_record')).rows[0].count), before);
  });

  test('缺执行方或留痕不完整的答案草稿一律拒收，不落库；不允许把答疑挂到他人培养节点', async () => {
    const before = Number((await pool.query('select count(*) from qa_record')).rows[0].count);

    // 1. 完全缺少 trace
    const noTrace = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        askerId: 'u-lin',
        question: '分类口径怎么定？',
        sourceUrl: 'https://example.feishu.cn/docx/no-trace',
        sourceBlockId: 'blk-no-trace',
        answerDraft: '先写分类原则。',
      },
    });
    assert.equal(noTrace.status, 400);
    assert.match(String(noTrace.body.error), /产出留痕/);

    // 2. 缺执行方（executor 缺失 / 空白）
    for (const badExecutor of [undefined, '', '   ']) {
      const noExec = await call('/bot/v1/qa', {
        method: 'POST',
        token,
        body: {
          askerId: 'u-lin',
          question: '分类口径怎么定？',
          sourceUrl: 'https://example.feishu.cn/docx/no-exec',
          sourceBlockId: 'blk-no-exec',
          answerDraft: '先写分类原则。',
          trace: {
            ...(badExecutor !== undefined ? { executor: badExecutor } : {}),
            accessMode: 'Hermes 派单',
            model: 'gpt-5',
            generatedAt: '2026-12-01T10:00:00+08:00',
          },
        },
      });
      assert.equal(noExec.status, 400);
      assert.match(String(noExec.body.error), /执行方/);
    }

    // 3. 缺模型 / 非法接入方式
    const badMode = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        askerId: 'u-lin',
        question: '分类口径怎么定？',
        sourceUrl: 'https://example.feishu.cn/docx/bad-mode',
        sourceBlockId: 'blk-bad-mode',
        answerDraft: '先写分类原则。',
        trace: { executor: '亚古兽', accessMode: '随便接', model: 'gpt-5', generatedAt: '2026-12-01T10:00:00+08:00' },
      },
    });
    assert.equal(badMode.status, 400);

    const noModel = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        askerId: 'u-lin',
        question: '分类口径怎么定？',
        sourceUrl: 'https://example.feishu.cn/docx/no-model',
        sourceBlockId: 'blk-no-model',
        answerDraft: '先写分类原则。',
        trace: { executor: '亚古兽', accessMode: 'Hermes 派单', generatedAt: '2026-12-01T10:00:00+08:00' },
      },
    });
    assert.equal(noModel.status, 400);

    // 4. 全量密钥也不能把林夏的答疑挂到许诺的个人培养节点 k-xu-6
    const otherTask = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        askerId: 'u-lin',
        question: '误挂他人节点',
        sourceUrl: 'https://example.feishu.cn/docx/other-task',
        sourceBlockId: 'blk-other-task',
        relatedType: 'task',
        relatedId: 'k-xu-6',
      },
    });
    assert.equal(otherTask.status, 409);
    assert.match(String(otherTask.body.error), /其他成员的培养节点/);

    assert.equal(Number((await pool.query('select count(*) from qa_record')).rows[0].count), before);
  });

  test('C23 幂等、状态冲突、需改稿绑定前置版本（拦截旧请求晚到重试）与同项目时间线隐私隔离', async () => {
    const payload = {
      askerId: 'u-lin',
      question: '来电分类应该按工单标签还是按根因？',
      sourceUrl: 'https://example.feishu.cn/docx/lin-log-1',
      sourceBlockId: 'blk-qa-001',
      relatedType: 'milestone',
      relatedId: 'ms-1-1',
      answerDraft: '建议先定义分类口径，按根因合并工单标签，并抽样核对录音。',
      trace: {
        executor: '亚古兽',
        accessMode: 'Hermes 派单',
        model: 'claude-sonnet',
        generatedAt: '2026-12-01T10:30:00+08:00',
      },
    };

    // 首次写入
    const r1 = await call('/bot/v1/qa', { method: 'POST', token, body: payload });
    assert.equal(r1.status, 200);
    const res1 = r1.body.result as Record<string, unknown>;
    assert.equal(res1.created, true);
    assert.equal(res1.idempotent, false);
    assert.equal(res1.answerStatus, 'pending_review');
    assert.equal(res1.deliveryStatus, 'unsent');
    assert.equal(res1.answerVersion, 1);
    const qaId = String(res1.qaId);

    // 验证事件日志：类型 C23、来源 bot、可见性 owner、关联项目 pj-1
    const ev1 = await pool.query<{ type: string; source: string; project_id: string; visibility: string; payload: Record<string, unknown> }>(
      "select type, source, project_id, visibility, payload from event_log where subject_type = 'qa_record' and subject_id = $1",
      [qaId],
    );
    assert.equal(ev1.rows.length, 1);
    assert.equal(ev1.rows[0].type, 'C23');
    assert.equal(ev1.rows[0].source, 'bot');
    assert.equal(ev1.rows[0].project_id, 'pj-1');
    assert.equal(ev1.rows[0].visibility, 'owner');
    assert.equal(ev1.rows[0].payload.botClientKey, 'agumon');

    // 同项目隔离：pj-1 另一成员许诺的成长时间线不能看到林夏的答疑事件；林夏自己可以看到
    const xuTimeline = await call('/api/views/people/u-xu/timeline', { cookie: XU_COOKIE });
    assert.equal(xuTimeline.status, 200);
    const xuEvents = xuTimeline.body.result as { subjectType: string; subjectId: string; type: string }[];
    assert.equal(xuEvents.some(e => e.subjectType === 'qa_record' || e.subjectId === qaId), false, '同项目其他管培生不能看到私人答疑事件');

    const linTimeline = await call('/api/views/people/u-lin/timeline', { cookie: TRAINEE_COOKIE });
    assert.equal(linTimeline.status, 200);
    const linEvents = linTimeline.body.result as { subjectType: string; subjectId: string; type: string }[];
    assert.equal(linEvents.some(e => e.subjectType === 'qa_record' && e.subjectId === qaId && e.type === 'C23'), true);

    // 幂等重放同一段落 + 相同草稿：不产生第二条记录、不重复写事件
    const r2 = await call('/bot/v1/qa', { method: 'POST', token, body: payload });
    assert.equal(r2.status, 200);
    const res2 = r2.body.result as Record<string, unknown>;
    assert.equal(res2.qaId, qaId);
    assert.equal(res2.created, false);
    assert.equal(res2.idempotent, true);
    assert.equal(Number((await pool.query("select count(*) from qa_record where source_block_id = 'blk-qa-001'")).rows[0].count), 1);
    assert.equal(Number((await pool.query('select count(*) from qa_answer where qa_id = $1', [qaId])).rows[0].count), 1);
    assert.equal(Number((await pool.query("select count(*) from event_log where subject_type = 'qa_record' and subject_id = $1", [qaId])).rows[0].count), 1);

    // 状态冲突：待审核时传不同草稿 -> 409，不覆盖原草稿
    const conflictDraft = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: { ...payload, answerDraft: '另一份不同的草稿，试图覆盖' },
    });
    assert.equal(conflictDraft.status, 409);
    assert.match(String(conflictDraft.body.error), /不能覆盖/);

    // 模拟带教审核为「需改稿」
    const rev1At = '2026-12-01T11:00:00.000Z';
    await pool.query("update qa_record set answer_status = 'needs_revision', reviewed_by = 'u-zhou', reviewed_at = $2 where id = $1", [qaId, rev1At]);

    // 旧 v1 请求晚到重试（没有 basedOnVersion）-> 409 拒绝，状态保持 needs_revision，不产生第 2 版
    const lateV1Retry = await call('/bot/v1/qa', { method: 'POST', token, body: payload });
    assert.equal(lateV1Retry.status, 409);
    assert.match(String(lateV1Retry.body.error), /basedOnVersion/);
    assert.equal((await pool.query('select answer_status from qa_record where id = $1', [qaId])).rows[0].answer_status, 'needs_revision');
    assert.equal(Number((await pool.query('select count(*) from qa_answer where qa_id = $1', [qaId])).rows[0].count), 1);

    // 传错误的 basedOnReviewedAt -> 409 拒绝
    const wrongRevTime = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        ...payload,
        basedOnVersion: 1,
        basedOnReviewedAt: '2026-12-01T09:00:00Z',
        answerDraft: '第二版草稿',
      },
    });
    assert.equal(wrongRevTime.status, 409);
    assert.match(String(wrongRevTime.body.error), /basedOnReviewedAt/);

    // 带正确 basedOnVersion: 1（及匹配的 basedOnReviewedAt）提交第 2 版 -> 200，原第 1 版保留
    const v2Body = {
      ...payload,
      basedOnVersion: 1,
      basedOnReviewedAt: rev1At,
      answerDraft: '第二版草稿：补充三个班组的口径对比示例。',
    };
    const r3 = await call('/bot/v1/qa', { method: 'POST', token, body: v2Body });
    assert.equal(r3.status, 200);
    assert.equal((r3.body.result as Record<string, unknown>).answerVersion, 2);
    assert.equal((r3.body.result as Record<string, unknown>).answerStatus, 'pending_review');

    // 第 2 版请求幂等重放 -> 200 idempotent: true
    const r3Dup = await call('/bot/v1/qa', { method: 'POST', token, body: v2Body });
    assert.equal(r3Dup.status, 200);
    assert.equal((r3Dup.body.result as Record<string, unknown>).idempotent, true);

    // 再次审核为「需改稿」后，旧第 2 版请求（basedOnVersion: 1）晚到重试 -> 409 拒绝
    await pool.query("update qa_record set answer_status = 'needs_revision', reviewed_by = 'u-zhou', reviewed_at = '2026-12-01T12:00:00Z' where id = $1", [qaId]);
    const lateV2Retry = await call('/bot/v1/qa', { method: 'POST', token, body: v2Body });
    assert.equal(lateV2Retry.status, 409);
    assert.match(String(lateV2Retry.body.error), /不一致/);

    const versions = (await pool.query<{ version: number; content: string }>('select version, content from qa_answer where qa_id = $1 order by version', [qaId])).rows;
    assert.equal(versions.length, 2);
    assert.equal(versions[0].content, payload.answerDraft);

    // 模拟带教审核为「已通过」后再次写入同一段落 -> 409 状态冲突，不覆盖
    await pool.query("update qa_record set answer_status = 'approved', reviewed_by = 'u-zhou', reviewed_at = now() where id = $1", [qaId]);
    const afterApprove = await call('/bot/v1/qa', { method: 'POST', token, body: payload });
    assert.equal(afterApprove.status, 409);
    assert.match(String(afterApprove.body.error), /已通过/);
  });

  test('先仅写问题（待起草），再补写首版答案草稿：共用同一条答疑记录', async () => {
    const qOnly = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        askerFeishuOpenId: 'ou_demo_lin',
        question: '周报需要贴原始数据吗？',
        sourceUrl: 'https://example.feishu.cn/docx/lin-log-2',
        sourceBlockId: 'blk-qa-drafting',
      },
    });
    assert.equal(qOnly.status, 200);
    const res1 = qOnly.body.result as Record<string, unknown>;
    assert.equal(res1.answerStatus, 'drafting');
    assert.equal(res1.answerVersion, null);

    // 重复写问题：幂等
    const qDup = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        askerFeishuOpenId: 'ou_demo_lin',
        question: '周报需要贴原始数据吗？',
        sourceUrl: 'https://example.feishu.cn/docx/lin-log-2',
        sourceBlockId: 'blk-qa-drafting',
      },
    });
    assert.equal(qDup.status, 200);
    assert.equal((qDup.body.result as Record<string, unknown>).idempotent, true);

    // 补写首版草稿
    const qDraft = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        askerId: 'u-lin',
        question: '周报需要贴原始数据吗？',
        sourceUrl: 'https://example.feishu.cn/docx/lin-log-2',
        sourceBlockId: 'blk-qa-drafting',
        answerDraft: '只贴汇总口径和结论，原始表放文档链接即可。',
        trace: { executor: '亚古兽', accessMode: 'Hermes 派单', model: 'claude-sonnet', generatedAt: '2026-12-01T11:00:00+08:00' },
      },
    });
    assert.equal(qDraft.status, 200);
    assert.equal((qDraft.body.result as Record<string, unknown>).qaId, res1.qaId);
    assert.equal((qDraft.body.result as Record<string, unknown>).answerStatus, 'pending_review');
    assert.equal((qDraft.body.result as Record<string, unknown>).answerVersion, 1);
  });
});

describe('POST /bot/v1/receipts（C26）：仅限机器人、强制去重与发送尝试绑定', () => {
  let token: string;
  let qaId: string;

  before(async () => {
    const res = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon', scopes: ['context:read', 'qa:write', 'receipts:write'], memberIds: null },
    });
    token = String(res.body.token);
    const created = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        askerId: 'u-lin',
        question: '回执测试提问',
        sourceUrl: 'https://example.feishu.cn/docx/lin-log-receipt',
        sourceBlockId: 'blk-receipt-001',
        relatedType: 'project',
        relatedId: 'pj-1',
        answerDraft: '回执测试答案',
        trace: { executor: '亚古兽', accessMode: 'Hermes 派单', model: 'claude-sonnet', generatedAt: '2026-12-01T12:00:00+08:00' },
      },
    });
    qaId = String((created.body.result as Record<string, unknown>).qaId);
  });

  test('网页登录者不能通过 /api/commands/C26 绕过机器人来源鉴权，不存在的记录也返回 403（不可靠 403/404 探测）', async () => {
    await pool.query("update qa_record set answer_status = 'approved', reviewed_by = 'u-zhou', reviewed_at = now() where id = $1", [qaId]);
    const beforeReceipts = Number((await pool.query('select count(*) from qa_receipt where qa_id = $1', [qaId])).rows[0].count);
    const probeBodies = [
      { qaId, status: 'sent_unverified', externalRef: 'feishu_web_bypass', idempotencyKey: 'web-bypass-1' },
      { qaId: 'qa-does-not-exist', status: 'sent_unverified', externalRef: 'feishu_web_probe', idempotencyKey: 'web-probe-1' },
      { qaId: '00000000-0000-0000-0000-000000000000', status: 'verified', externalRef: 'feishu_web_probe_uuid', idempotencyKey: 'web-probe-2' },
      {},
    ];
    for (const cookie of [ADMIN_COOKIE, MENTOR_COOKIE, TRAINEE_COOKIE]) {
      for (const body of probeBodies) {
        const denied = await call('/api/commands/C26', {
          method: 'POST',
          cookie,
          body,
        });
        assert.equal(denied.status, 403, `cookie=${cookie} qaId=${String(body.qaId)}`);
        assert.match(String(denied.body.error), /只能由已授权的机器人接口调用/);
      }
    }
    assert.equal(Number((await pool.query('select count(*) from qa_receipt where qa_id = $1', [qaId])).rows[0].count), beforeReceipts);

    // 同类验证：经 runCommand 直接调用时，缺权限的机器人查不存在的记录也先返回 403 而不是 404
    const roIssued = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon-c26-preauth', name: 'C26 预授权测试', scopes: ['context:read'], memberIds: null },
    });
    const roClientId = String((roIssued.body.client as Record<string, unknown>).activeClientId);
    const roBotActor: Actor = {
      ...ZHOU,
      bot: { clientId: roClientId, clientKey: 'agumon-c26-preauth', scopes: ['context:read'], memberIds: null },
    };
    await assert.rejects(
      runCommand(pool, roBotActor, 'C26', {
        qaId: 'qa-does-not-exist',
        status: 'sent_unverified',
        externalRef: 'feishu_bot_probe',
        idempotencyKey: 'bot-probe-1',
      }, 'bot'),
      (e: unknown) => e instanceof CommandError && e.status === 403 && /缺少权限/.test(e.message),
    );
    await assert.rejects(
      runCommand(pool, roBotActor, 'C02', { projectId: 'pj-does-not-exist' }, 'bot'),
      (e: unknown) => e instanceof CommandError && e.status === 403 && /机器人不能执行/.test(e.message),
    );

    // 复位为 pending_review 给下一条测试走完整状态机
    await pool.query("update qa_record set answer_status = 'pending_review', reviewed_by = null, reviewed_at = null where id = $1", [qaId]);
  });

  test('强制幂等键与发送尝试绑定：拒绝缺幂等键、拒绝旧发送尝试的核对/失败、支持重发与核对并保持同项目时间线隔离', async () => {
    // 答案待审核时不能写回送达（PRD 4.5）
    const beforeApprove = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'sent_unverified', externalRef: 'feishu_cmt_0', idempotencyKey: 'rcpt-0' },
    });
    assert.equal(beforeApprove.status, 409);
    assert.match(String(beforeApprove.body.error), /只有已通过的答案/);

    // 审核通过
    await pool.query("update qa_record set answer_status = 'approved', reviewed_by = 'u-zhou', reviewed_at = now() where id = $1", [qaId]);

    // 缺少 idempotencyKey -> 400
    const noKey = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'failed', failureReason: '网络超时' },
    });
    assert.equal(noKey.status, 400);
    assert.match(String(noKey.body.error), /幂等键/);

    // sent_unverified 缺少 externalRef -> 400
    const noRef = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'sent_unverified', idempotencyKey: 'rcpt-no-ref' },
    });
    assert.equal(noRef.status, 400);
    assert.match(String(noRef.body.error), /外部回执编号/);

    // 未发送不能直接写已核对
    const jumpVerified = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'verified', externalRef: 'feishu_cmt_0', idempotencyKey: 'rcpt-jump' },
    });
    assert.equal(jumpVerified.status, 409);

    // 失败缺少原因 -> 400
    const failNoReason = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'failed', idempotencyKey: 'rcpt-fail-bad' },
    });
    assert.equal(failNoReason.status, 400);

    // 首次发送前失败 -> 记录一次，同幂等键重复上报幂等不生第二条
    const fail1 = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'failed', failureReason: '飞书评论接口超时', idempotencyKey: 'rcpt-fail-1' },
    });
    assert.equal(fail1.status, 200);
    assert.equal((fail1.body.result as Record<string, unknown>).deliveryStatus, 'failed');

    const fail1Dup = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'failed', failureReason: '飞书评论接口超时', idempotencyKey: 'rcpt-fail-1' },
    });
    assert.equal(fail1Dup.status, 200);
    assert.equal((fail1Dup.body.result as Record<string, unknown>).idempotent, true);

    // 发送尝试 1 -> 已发送待核对（feishu_cmt_101）
    const sent1 = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'sent_unverified', externalRef: 'feishu_cmt_101', idempotencyKey: 'rcpt-sent-1' },
    });
    assert.equal(sent1.status, 200);
    const attempt1Id = String((sent1.body.result as Record<string, unknown>).attemptReceiptId);

    // 同幂等键重放 -> 幂等 200
    const sent1Dup = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'sent_unverified', externalRef: 'feishu_cmt_101', idempotencyKey: 'rcpt-sent-1' },
    });
    assert.equal(sent1Dup.status, 200);
    assert.equal((sent1Dup.body.result as Record<string, unknown>).idempotent, true);

    // 同幂等键传不同状态 -> 409 冲突
    const keyConflict = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'verified', externalRef: 'feishu_cmt_101', idempotencyKey: 'rcpt-sent-1' },
    });
    assert.equal(keyConflict.status, 409);

    // 尝试 1 核对失败（未提供对应尝试标识时 409；提供匹配 externalRef 后转回 failed）
    const failNoTarget = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'failed', failureReason: '回读未找到评论', idempotencyKey: 'rcpt-verify-fail-bad' },
    });
    assert.equal(failNoTarget.status, 409);

    const failAttempt1 = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: {
        qaId,
        status: 'failed',
        externalRef: 'feishu_cmt_101',
        attemptReceiptId: attempt1Id,
        failureReason: '回读未找到评论',
        idempotencyKey: 'rcpt-verify-fail-1',
      },
    });
    assert.equal(failAttempt1.status, 200);
    assert.equal((failAttempt1.body.result as Record<string, unknown>).deliveryStatus, 'failed');

    // 发送尝试 2（重发成功，新外部回执 feishu_cmt_202）
    const sent2 = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'sent_unverified', externalRef: 'feishu_cmt_202', idempotencyKey: 'rcpt-sent-2' },
    });
    assert.equal(sent2.status, 200);
    const attempt2Id = String((sent2.body.result as Record<string, unknown>).attemptReceiptId);
    assert.notEqual(attempt2Id, attempt1Id);

    // 旧尝试 1 的核对或失败晚到 -> 必须 409 拒绝，不能把尝试 2 误标为已核对或失败！
    const staleVerifyByRef = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'verified', externalRef: 'feishu_cmt_101', idempotencyKey: 'rcpt-stale-verify-1' },
    });
    assert.equal(staleVerifyByRef.status, 409);
    assert.match(String(staleVerifyByRef.body.error), /不匹配/);

    const staleVerifyByAttempt = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: {
        qaId,
        status: 'verified',
        externalRef: 'feishu_cmt_202',
        attemptReceiptId: attempt1Id,
        idempotencyKey: 'rcpt-stale-verify-2',
      },
    });
    assert.equal(staleVerifyByAttempt.status, 409);
    assert.match(String(staleVerifyByAttempt.body.error), /不匹配/);

    const staleFailByRef = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: {
        qaId,
        status: 'failed',
        externalRef: 'feishu_cmt_101',
        failureReason: '旧尝试迟到的超时',
        idempotencyKey: 'rcpt-stale-fail-1',
      },
    });
    assert.equal(staleFailByRef.status, 409);

    // 匹配尝试 2 核对通过 -> 已核对
    const verified = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: {
        qaId,
        status: 'verified',
        externalRef: 'feishu_cmt_202',
        attemptReceiptId: attempt2Id,
        detail: '已回读飞书原话评论确认存在',
        idempotencyKey: 'rcpt-verify-2',
      },
    });
    assert.equal(verified.status, 200);
    assert.equal((verified.body.result as Record<string, unknown>).deliveryStatus, 'verified');

    // 已核对后再尝试改回失败 -> 409 冲突，不覆盖
    const overwrite = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'failed', externalRef: 'feishu_cmt_202', failureReason: '迟到的超时告警', idempotencyKey: 'rcpt-late-fail' },
    });
    assert.equal(overwrite.status, 409);
    const dbQa = (await pool.query<{ delivery_status: string; delivery_external_ref: string }>('select delivery_status, delivery_external_ref from qa_record where id = $1', [qaId])).rows[0];
    assert.equal(dbQa.delivery_status, 'verified');
    assert.equal(dbQa.delivery_external_ref, 'feishu_cmt_202');

    // 验证 C26 事件日志来源为 bot、可见性为 owner，且不泄露给同项目另一成员许诺
    const ev = await pool.query<{ type: string; source: string; visibility: string }>(
      "select type, source, visibility from event_log where type = 'C26' and subject_id = $1",
      [qaId],
    );
    assert.equal(ev.rows.length, 5); // fail1 + sent1 + failAttempt1 + sent2 + verified（幂等重放不重复写）
    assert.ok(ev.rows.every(r => r.source === 'bot' && r.visibility === 'owner'));

    const xuTimeline = await call('/api/views/people/u-xu/timeline', { cookie: XU_COOKIE });
    const xuEvents = xuTimeline.body.result as { subjectType: string; subjectId: string }[];
    assert.equal(xuEvents.some(e => e.subjectType === 'qa_record' || e.subjectId === qaId), false);
  });

  test('两次发送尝试复用同一 externalRef 时，缺少 attemptReceiptId 或携带旧 attemptReceiptId 的迟到回执一律 409 拒绝', async () => {
    const created = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        askerId: 'u-lin',
        question: '同外部编号重试回执测试',
        sourceUrl: 'https://example.feishu.cn/docx/lin-log-same-ref',
        sourceBlockId: 'blk-receipt-same-ref',
        answerDraft: '同外部编号重试答案',
        trace: { executor: '亚古兽', accessMode: 'Hermes 派单', model: 'claude-sonnet', generatedAt: '2026-12-01T12:30:00+08:00' },
      },
    });
    assert.equal(created.status, 200);
    const sameRefQaId = String((created.body.result as Record<string, unknown>).qaId);
    await pool.query("update qa_record set answer_status = 'approved', reviewed_by = 'u-zhou', reviewed_at = now() where id = $1", [sameRefQaId]);

    // 尝试 1：发送使用 feishu_cmt_reused，随后核对失败
    const sent1 = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId: sameRefQaId, status: 'sent_unverified', externalRef: 'feishu_cmt_reused', idempotencyKey: 'same-ref-sent-1' },
    });
    assert.equal(sent1.status, 200);
    const attempt1Id = String((sent1.body.result as Record<string, unknown>).attemptReceiptId);

    const fail1 = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: {
        qaId: sameRefQaId,
        status: 'failed',
        externalRef: 'feishu_cmt_reused',
        attemptReceiptId: attempt1Id,
        failureReason: '首次核对超时',
        idempotencyKey: 'same-ref-fail-1',
      },
    });
    assert.equal(fail1.status, 200);
    assert.equal((fail1.body.result as Record<string, unknown>).deliveryStatus, 'failed');

    // 尝试 2：重发并复用同一外部回执编号 feishu_cmt_reused
    const sent2 = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId: sameRefQaId, status: 'sent_unverified', externalRef: 'feishu_cmt_reused', idempotencyKey: 'same-ref-sent-2' },
    });
    assert.equal(sent2.status, 200);
    const attempt2Id = String((sent2.body.result as Record<string, unknown>).attemptReceiptId);
    assert.notEqual(attempt2Id, attempt1Id);

    // 迟到的旧核对回执（缺少 attemptReceiptId，仅带相同的 externalRef）-> 必须 409 拒绝
    const lateVerifyNoAttempt = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId: sameRefQaId, status: 'verified', externalRef: 'feishu_cmt_reused', idempotencyKey: 'same-ref-late-verify-no-id' },
    });
    assert.equal(lateVerifyNoAttempt.status, 409);
    assert.match(String(lateVerifyNoAttempt.body.error), /attemptReceiptId/);

    // 迟到的旧核对回执（带旧 attempt1Id）-> 必须 409 拒绝
    const lateVerifyOldAttempt = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: {
        qaId: sameRefQaId,
        status: 'verified',
        externalRef: 'feishu_cmt_reused',
        attemptReceiptId: attempt1Id,
        idempotencyKey: 'same-ref-late-verify-old-id',
      },
    });
    assert.equal(lateVerifyOldAttempt.status, 409);
    assert.match(String(lateVerifyOldAttempt.body.error), /attemptReceiptId/);

    // 迟到的旧失败回执（缺少 attemptReceiptId，仅带相同的 externalRef）-> 必须 409 拒绝
    const lateFailNoAttempt = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: {
        qaId: sameRefQaId,
        status: 'failed',
        externalRef: 'feishu_cmt_reused',
        failureReason: '旧尝试迟到的超时',
        idempotencyKey: 'same-ref-late-fail-no-id',
      },
    });
    assert.equal(lateFailNoAttempt.status, 409);
    assert.match(String(lateFailNoAttempt.body.error), /attemptReceiptId/);

    // 迟到的旧失败回执（带旧 attempt1Id）-> 必须 409 拒绝
    const lateFailOldAttempt = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: {
        qaId: sameRefQaId,
        status: 'failed',
        externalRef: 'feishu_cmt_reused',
        attemptReceiptId: attempt1Id,
        failureReason: '旧尝试迟到的超时',
        idempotencyKey: 'same-ref-late-fail-old-id',
      },
    });
    assert.equal(lateFailOldAttempt.status, 409);
    assert.match(String(lateFailOldAttempt.body.error), /attemptReceiptId/);

    // 期间状态未被误改，仍保持尝试 2 的 sent_unverified
    const midRow = (await pool.query<{ delivery_status: string; current_delivery_receipt_id: string }>(
      'select delivery_status, current_delivery_receipt_id from qa_record where id = $1',
      [sameRefQaId],
    )).rows[0];
    assert.equal(midRow.delivery_status, 'sent_unverified');
    assert.equal(midRow.current_delivery_receipt_id, attempt2Id);

    // 携带当前尝试 attempt2Id 的核对回执 -> 200 通过
    const verified2 = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: {
        qaId: sameRefQaId,
        status: 'verified',
        externalRef: 'feishu_cmt_reused',
        attemptReceiptId: attempt2Id,
        detail: '二次发送回读确认存在',
        idempotencyKey: 'same-ref-verify-2',
      },
    });
    assert.equal(verified2.status, 200);
    assert.equal((verified2.body.result as Record<string, unknown>).deliveryStatus, 'verified');

    // 相同幂等键重放时省略 attemptReceiptId -> 409；携带相同 attempt2Id -> 200 幂等
    const replayMissingAttempt = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: {
        qaId: sameRefQaId,
        status: 'verified',
        externalRef: 'feishu_cmt_reused',
        detail: '二次发送回读确认存在',
        idempotencyKey: 'same-ref-verify-2',
      },
    });
    assert.equal(replayMissingAttempt.status, 409);

    const replayExact = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: {
        qaId: sameRefQaId,
        status: 'verified',
        externalRef: 'feishu_cmt_reused',
        attemptReceiptId: attempt2Id,
        detail: '二次发送回读确认存在',
        idempotencyKey: 'same-ref-verify-2',
      },
    });
    assert.equal(replayExact.status, 200);
    assert.equal((replayExact.body.result as Record<string, unknown>).idempotent, true);
  });
});
