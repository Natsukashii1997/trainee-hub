// 机器人接口最小版（亚古兽，issue #17；PRD 第 14、15.2、15.5 节）集成测试。
// 连真测试库，持共享测试锁，覆盖：密钥签发与吊销、越权记事件日志、上下文读取、C23 答疑幂等与留痕校验、C26 送达状态机与冲突。
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from './app.ts';
import { type Actor } from './authorize.ts';
import { hashBotKey } from './bot.ts';
import { runCommand } from './commands/index.ts';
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

async function call(
  path: string,
  init: { demo?: boolean; method?: string; cookie?: string; token?: string; body?: unknown } = {},
) {
  const server = createApp(pool, { demo: init.demo ?? true });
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

const ADMIN_COOKIE = `${DEMO_COOKIE}=u-zhou`;
const MENTOR_COOKIE = `${DEMO_COOKIE}=u-wu`;
const TRAINEE_COOKIE = `${DEMO_COOKIE}=u-lin`;

describe('密钥签发、吊销与权限隔离（bot_client）', () => {
  test('只有管理者能查询、签发、吊销密钥；非演示模式 401', async () => {
    for (const cookie of [MENTOR_COOKIE, TRAINEE_COOKIE]) {
      assert.equal((await call('/api/admin/bot-clients', { cookie })).status, 403);
      assert.equal((await call('/api/admin/bot-clients/issue', { method: 'POST', cookie, body: {} })).status, 403);
      assert.equal((await call('/api/admin/bot-clients/revoke', { method: 'POST', cookie, body: {} })).status, 403);
    }
    assert.equal((await call('/api/admin/bot-clients', { demo: false, cookie: ADMIN_COOKIE })).status, 401);
    assert.equal((await call('/api/admin/bot-clients/issue', { demo: false, method: 'POST', cookie: ADMIN_COOKIE, body: {} })).status, 401);
  });

  test('签发只存哈希、查询只返回已配置/未配置、吊销后立即失效、重新签发使旧密钥失效', async () => {
    const initList = await call('/api/admin/bot-clients', { cookie: ADMIN_COOKIE });
    assert.equal(initList.status, 200);
    const agumon0 = (initList.body.clients as Record<string, unknown>[]).find(c => c.clientKey === 'agumon')!;
    assert.equal(agumon0.keyConfigured, false);
    assert.equal('key' in agumon0, false);
    assert.equal('keyHash' in agumon0, false);

    // 签发第一把密钥
    const issued1 = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon', scopes: ['context:read', 'qa:write', 'receipts:write'] },
    });
    assert.equal(issued1.status, 200);
    const token1 = String(issued1.body.token);
    assert.match(token1, /^th_bot_[0-9a-f]{64}$/);
    const client1 = issued1.body.client as Record<string, unknown>;
    assert.equal(client1.keyConfigured, true);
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

    // 第一把密钥立即可用（即使在非演示模式下也走机器人密钥鉴权）
    const ctxOk = await call('/bot/v1/me/context?userId=u-lin', { demo: false, token: token1 });
    assert.equal(ctxOk.status, 200);

    // 不能拿机器人密钥访问网页端 /api/* 接口
    assert.equal((await call('/api/me', { demo: false, token: token1 })).status, 401);

    // 重新签发：旧密钥立即失效，新密钥可用
    const issued2 = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon', scopes: ['context:read', 'qa:write', 'receipts:write'] },
    });
    const token2 = String(issued2.body.token);
    assert.notEqual(token2, token1);
    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: token1 })).status, 401);
    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: token2 })).status, 200);

    // 吊销：立即失效，状态变回「未配置」
    const revoked = await call('/api/admin/bot-clients/revoke', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon' },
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
});

describe('越权调用返回错误并记事件日志', () => {
  test('缺少密钥或密钥无效：401 且写 bot.unauthorized 事件', async () => {
    const before = Number((await pool.query("select count(*) from event_log where type = 'bot.unauthorized'")).rows[0].count);
    assert.equal((await call('/bot/v1/me/context?userId=u-lin')).status, 401);
    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token: 'th_bot_invalid' })).status, 401);
    const afterCount = Number((await pool.query("select count(*) from event_log where type = 'bot.unauthorized'")).rows[0].count);
    assert.equal(afterCount, before + 2);
  });

  test('缺权限范围或超成员范围：403 且写 bot.forbidden 事件，不写业务表', async () => {
    // 签发一把只读上下文、且仅限林夏的密钥
    const issued = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon-limited', name: '受限测试', scopes: ['context:read'], memberIds: ['u-lin'] },
    });
    assert.equal(issued.status, 200);
    const token = String(issued.body.token);

    // 读林夏成功
    assert.equal((await call('/bot/v1/me/context?userId=u-lin', { token })).status, 200);

    // 读许诺越权 -> 403 并记事件
    const beforeForbid = Number((await pool.query("select count(*) from event_log where type = 'bot.forbidden'")).rows[0].count);
    const readXu = await call('/bot/v1/me/context?userId=u-xu', { token });
    assert.equal(readXu.status, 403);
    assert.match(String(readXu.body.error), /无权查看该成员/);

    // 写答疑缺少 qa:write 权限 -> 403 并记事件，qa_record 不写入
    const qaCountBefore = Number((await pool.query('select count(*) from qa_record')).rows[0].count);
    const writeQa = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        askerId: 'u-lin',
        question: '越权测试提问',
        sourceBlockId: 'blk-forbidden-1',
      },
    });
    assert.equal(writeQa.status, 403);
    assert.match(String(writeQa.body.error), /缺少权限/);
    assert.equal(Number((await pool.query('select count(*) from qa_record')).rows[0].count), qaCountBefore);

    // 写回执缺少 receipts:write 权限 -> 403 并记事件
    const writeReceipt = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId: 'non-existent', status: 'sent_unverified' },
    });
    assert.equal(writeReceipt.status, 403);

    const afterForbid = Number((await pool.query("select count(*) from event_log where type = 'bot.forbidden'")).rows[0].count);
    assert.equal(afterForbid, beforeForbid + 3);

    // 机器人角色不能通过 runCommand 执行非允许列表内的命令（例如 C02 确认立项）
    const botActor: Actor = {
      id: 'u-zhou',
      name: '周颖',
      role: 'mentor',
      isAdmin: true,
      bot: { clientId: 'bc-test', clientKey: 'agumon', scopes: ['context:read', 'qa:write', 'receipts:write'], memberIds: null },
    };
    await assert.rejects(
      runCommand(pool, botActor, 'C02', { projectId: 'pj-2' }, 'bot'),
      /机器人不能执行「确认立项」/,
    );
  });
});

describe('GET /bot/v1/me/context：成员当前工作上下文', () => {
  let token: string;

  before(async () => {
    const res = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon', scopes: ['context:read', 'qa:write', 'receipts:write'] },
    });
    token = String(res.body.token);
  });

  test('支持按 userId 与 feishuOpenId 查询管培生上下文：含站、培养节点、项目与里程碑，不泄露他人项目', async () => {
    const r1 = await call('/bot/v1/me/context?userId=u-lin', { token });
    assert.equal(r1.status, 200);
    const ctx = r1.body.result as {
      member: { id: string; name: string; role: string; feishuOpenId: string };
      trainingNodes: { id: string; name: string }[];
      projects: { id: string; name: string; milestones: { id: string; name: string }[] }[];
    };
    assert.equal(ctx.member.id, 'u-lin');
    assert.equal(ctx.member.name, '林夏');
    assert.equal(ctx.member.feishuOpenId, 'ou_demo_lin');
    assert.ok(ctx.trainingNodes.length >= 7);
    assert.deepEqual(ctx.projects.map(p => p.id), ['pj-1']);
    assert.deepEqual(ctx.projects[0].milestones.map(m => m.id), ['ms-1-1', 'ms-1-2']);

    // 按 feishuOpenId 查询得到同一人
    const r2 = await call('/bot/v1/me/context?feishuOpenId=ou_demo_lin', { token });
    assert.equal(r2.status, 200);
    assert.equal((r2.body.result as { member: { id: string } }).member.id, 'u-lin');

    // 带教视角可看到所带管培生和项目
    const r3 = await call('/bot/v1/me/context?userId=u-zhou', { token });
    assert.equal(r3.status, 200);
    const mCtx = r3.body.result as { mentees: { id: string }[]; projects: { id: string }[] };
    assert.deepEqual(mCtx.mentees.map(m => m.id).sort(), ['u-lin', 'u-xu']);
    assert.deepEqual(mCtx.projects.map(p => p.id).sort(), ['pj-1', 'pj-2']);

    // 缺参数 400、不存在成员 404
    assert.equal((await call('/bot/v1/me/context', { token })).status, 400);
    assert.equal((await call('/bot/v1/me/context?userId=u-nobody', { token })).status, 404);

    // 最近调用时间已刷新
    const list = await call('/api/admin/bot-clients', { cookie: ADMIN_COOKIE });
    const agumon = (list.body.clients as Record<string, unknown>[]).find(c => c.clientKey === 'agumon')!;
    assert.ok(typeof agumon.lastCalledAt === 'string');
  });
});

describe('POST /bot/v1/qa（C23）：答疑记录、产出留痕、幂等与状态冲突', () => {
  let token: string;

  before(async () => {
    const res = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon', scopes: ['context:read', 'qa:write', 'receipts:write'] },
    });
    token = String(res.body.token);
  });

  test('缺执行方或留痕不完整的答案草稿一律拒收，不落库', async () => {
    const before = Number((await pool.query('select count(*) from qa_record')).rows[0].count);

    // 1. 完全缺少 trace
    const noTrace = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: { askerId: 'u-lin', question: '分类口径怎么定？', sourceBlockId: 'blk-no-trace', answerDraft: '先写分类原则。' },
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

    // 3. 缺模型 / 非法接入方式 / 缺生成时间
    const badMode = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        askerId: 'u-lin',
        question: '分类口径怎么定？',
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
        sourceBlockId: 'blk-no-model',
        answerDraft: '先写分类原则。',
        trace: { executor: '亚古兽', accessMode: 'Hermes 派单', generatedAt: '2026-12-01T10:00:00+08:00' },
      },
    });
    assert.equal(noModel.status, 400);

    assert.equal(Number((await pool.query('select count(*) from qa_record')).rows[0].count), before);
  });

  test('写入答疑与草稿走 C23、事件来源记 bot；重复写入幂等不生第二条；状态冲突返回 409 不覆盖；需改稿可追加新版本', async () => {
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

    // 验证事件日志：类型 C23、来源 bot、关联项目 pj-1
    const ev1 = await pool.query<{ type: string; source: string; project_id: string; payload: Record<string, unknown> }>(
      "select type, source, project_id, payload from event_log where subject_type = 'qa_record' and subject_id = $1",
      [qaId],
    );
    assert.equal(ev1.rows.length, 1);
    assert.equal(ev1.rows[0].type, 'C23');
    assert.equal(ev1.rows[0].source, 'bot');
    assert.equal(ev1.rows[0].project_id, 'pj-1');
    assert.equal(ev1.rows[0].payload.botClientKey, 'agumon');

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
    const v1Row = (await pool.query('select content from qa_answer where qa_id = $1 and version = 1', [qaId])).rows[0];
    assert.equal(v1Row.content, payload.answerDraft);

    // 模拟带教审核为「需改稿」：亚古兽可追加第 2 版草稿，不覆盖第 1 版
    await pool.query("update qa_record set answer_status = 'needs_revision', reviewed_by = 'u-zhou', reviewed_at = now() where id = $1", [qaId]);
    const r3 = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: { ...payload, answerDraft: '第二版草稿：补充三个班组的口径对比示例。' },
    });
    assert.equal(r3.status, 200);
    assert.equal((r3.body.result as Record<string, unknown>).answerVersion, 2);
    assert.equal((r3.body.result as Record<string, unknown>).answerStatus, 'pending_review');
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
      body: { askerFeishuOpenId: 'ou_demo_lin', question: '周报需要贴原始数据吗？', sourceBlockId: 'blk-qa-drafting' },
    });
    assert.equal(qOnly.status, 200);
    const res1 = qOnly.body.result as Record<string, unknown>;
    assert.equal(res1.answerStatus, 'drafting');
    assert.equal(res1.answerVersion, null);

    // 重复写问题：幂等
    const qDup = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: { askerFeishuOpenId: 'ou_demo_lin', question: '周报需要贴原始数据吗？', sourceBlockId: 'blk-qa-drafting' },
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

describe('POST /bot/v1/receipts（C26）：送达与核对回执', () => {
  let token: string;
  let qaId: string;

  before(async () => {
    const res = await call('/api/admin/bot-clients/issue', {
      method: 'POST',
      cookie: ADMIN_COOKIE,
      body: { clientKey: 'agumon', scopes: ['context:read', 'qa:write', 'receipts:write'] },
    });
    token = String(res.body.token);
    const created = await call('/bot/v1/qa', {
      method: 'POST',
      token,
      body: {
        askerId: 'u-lin',
        question: '回执测试提问',
        sourceBlockId: 'blk-receipt-001',
        answerDraft: '回执测试答案',
        trace: { executor: '亚古兽', accessMode: 'Hermes 派单', model: 'claude-sonnet', generatedAt: '2026-12-01T12:00:00+08:00' },
      },
    });
    qaId = String((created.body.result as Record<string, unknown>).qaId);
  });

  test('答案未通过时拒收；通过后按状态机流转、支持失败重试、幂等重放与已核对防覆盖', async () => {
    // 答案待审核时不能写回送达（PRD 4.5）
    const beforeApprove = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'sent_unverified', idempotencyKey: 'rcpt-0' },
    });
    assert.equal(beforeApprove.status, 409);
    assert.match(String(beforeApprove.body.error), /只有已通过的答案/);

    // 审核通过
    await pool.query("update qa_record set answer_status = 'approved', reviewed_by = 'u-zhou', reviewed_at = now() where id = $1", [qaId]);

    // 未发送不能直接写已核对
    const jumpVerified = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'verified', idempotencyKey: 'rcpt-jump' },
    });
    assert.equal(jumpVerified.status, 409);

    // 失败缺少原因 -> 400
    const failNoReason = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'failed', idempotencyKey: 'rcpt-fail-bad' },
    });
    assert.equal(failNoReason.status, 400);

    // 首次发送失败 -> 记录失败，随后可重试发送
    const fail1 = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'failed', failureReason: '飞书评论接口超时', idempotencyKey: 'rcpt-fail-1' },
    });
    assert.equal(fail1.status, 200);
    assert.equal((fail1.body.result as Record<string, unknown>).deliveryStatus, 'failed');

    // 重试发送成功 -> 已发送待核对
    const sent = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'sent_unverified', externalRef: 'feishu_cmt_101', idempotencyKey: 'rcpt-sent-1' },
    });
    assert.equal(sent.status, 200);
    assert.equal((sent.body.result as Record<string, unknown>).deliveryStatus, 'sent_unverified');

    // 同幂等键重放 -> 幂等 200，不生第二条回执
    const sentDup = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'sent_unverified', externalRef: 'feishu_cmt_101', idempotencyKey: 'rcpt-sent-1' },
    });
    assert.equal(sentDup.status, 200);
    assert.equal((sentDup.body.result as Record<string, unknown>).idempotent, true);

    // 同幂等键传不同状态 -> 409 冲突
    const keyConflict = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'verified', externalRef: 'feishu_cmt_101', idempotencyKey: 'rcpt-sent-1' },
    });
    assert.equal(keyConflict.status, 409);

    // 核对通过 -> 已核对
    const verified = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'verified', externalRef: 'feishu_cmt_101', detail: '已回读飞书原话评论确认存在', idempotencyKey: 'rcpt-verify-1' },
    });
    assert.equal(verified.status, 200);
    assert.equal((verified.body.result as Record<string, unknown>).deliveryStatus, 'verified');

    // 已核对后再尝试改回失败 -> 409 冲突，不覆盖
    const overwrite = await call('/bot/v1/receipts', {
      method: 'POST',
      token,
      body: { qaId, status: 'failed', failureReason: '迟到的超时告警', idempotencyKey: 'rcpt-late-fail' },
    });
    assert.equal(overwrite.status, 409);
    const dbQa = (await pool.query<{ delivery_status: string; delivery_external_ref: string }>('select delivery_status, delivery_external_ref from qa_record where id = $1', [qaId])).rows[0];
    assert.equal(dbQa.delivery_status, 'verified');
    assert.equal(dbQa.delivery_external_ref, 'feishu_cmt_101');

    // 验证 C26 事件日志来源为 bot
    const ev = await pool.query<{ type: string; source: string }>(
      "select type, source from event_log where type = 'C26' and subject_id = $1",
      [qaId],
    );
    assert.equal(ev.rows.length, 3); // fail + sent_unverified + verified（幂等重放不重复写）
    assert.ok(ev.rows.every(r => r.source === 'bot'));
  });
});
