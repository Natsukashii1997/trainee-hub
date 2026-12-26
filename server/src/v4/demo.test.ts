// 「使用示范」预置组件库契约校验、空闲拉取调度、防覆盖状态机与权限测试（issue #202）。
import assert from 'node:assert/strict';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { DEMO_TIMEOUT_MS } from './demoAuto.ts';
import { checkDemoOutput, sanitizeDemoContext } from './demoSpec.ts';
import { createSession, SESSION_COOKIE, upsertMember } from './session.ts';

describe('demoSpec 语义与敏感信息校验', () => {
  test('六种合法版式与 skip 均通过校验', () => {
    const valid = [
      { kind: 'compare', input: '两人共编周报，周五交 PDF', items: [{ label: '在线文档', text: '适合并行编辑' }, { label: '本地文件', text: '排版可控但需合并' }], result: '先在线合写再导出' },
      { kind: 'before_after', input: '把这句通知改得更直白', items: [{ label: '', text: '烦请各位配合完成填报工作' }, { label: '', text: '请今天 18:00 前填完这张表' }], result: '去掉客套，补齐截止时间' },
      { kind: 'steps', input: '复购掉了 12%，要不要发满减券？', items: [{ label: '先判题型', text: '区分经营诊断与查事实' }, { label: '拆解阻力', text: '先看老客回访再定动作' }], result: '给出 2 个必查数据切口与追问' },
      { kind: 'clarify', input: '帮我做一场新人培训', items: [{ label: '现状', text: '新人目前能独立完成什么？' }, { label: '目标', text: '结束时希望交出哪件作品？' }], result: '' },
      { kind: 'insights', input: '大家收藏很多但很少回看', items: [{ label: '场景割裂', text: '收藏在刷信息时，检索在干活时' }, { label: '被动触发', text: '挂到高频入口旁比建目录有效' }], result: '' },
      { kind: 'dialogue', input: '写一句排查超时的 curl 命令', items: [{ label: '', text: 'curl -w "%{time_total}\\n" -o /dev/null -s https://example.com' }], result: '只看总耗时不刷屏' },
    ];
    for (const sample of valid) {
      const got = checkDemoOutput(sample);
      assert.ok(got && 'spec' in got, `应通过: ${sample.kind}`);
      assert.equal(got.spec.schemaVersion, 1);
      assert.equal(got.spec.kind, sample.kind);
    }
    assert.deepEqual(checkDemoOutput({ kind: 'skip', input: '', items: [], result: '' }), { skip: true });
  });

  test('非法组合、越界字数与敏感泄露一律拒收', () => {
    const invalid = [
      // clarify 抢跑给方案（result 非空）
      { kind: 'clarify', input: '做新人培训', items: [{ label: '', text: '受众是谁？' }], result: '方案 A：三天训练营' },
      // before_after 带 label 或条数不对
      { kind: 'before_after', input: '优化代码', items: [{ label: '改前', text: '逐条查询' }, { label: '改后', text: '批量查询' }], result: '' },
      { kind: 'before_after', input: '优化代码', items: [{ label: '', text: '只有一条' }], result: '' },
      // compare 缺结论或仅 1 项
      { kind: 'compare', input: '选框架', items: [{ label: 'A', text: '轻' }, { label: 'B', text: '全' }], result: '' },
      { kind: 'compare', input: '选框架', items: [{ label: 'A', text: '轻' }], result: '选 A' },
      // steps 缺交付示意
      { kind: 'steps', input: '拆需求', items: [{ label: '步骤一', text: '列边界' }, { label: '步骤二', text: '写验收' }], result: '' },
      // dialogue 非单条或带 label
      { kind: 'dialogue', input: '翻译', items: [{ label: '译文', text: 'Hello' }], result: '' },
      // skip 带非空字段
      { kind: 'skip', input: '不够', items: [], result: '' },
      // 超长越界（input > 42 字）
      { kind: 'dialogue', input: '字'.repeat(45), items: [{ label: '', text: 'ok' }], result: '' },
      // 敏感信息泄露（密钥 / 邮箱 / 手机号）
      { kind: 'dialogue', input: '配置密钥', items: [{ label: '', text: '使用 sk-1234567890abcdef123456 即可' }], result: '' },
      { kind: 'dialogue', input: '联系负责人', items: [{ label: '', text: '发邮件给 user@company.com 或打 13812345678' }], result: '' },
    ];
    for (const bad of invalid) {
      assert.equal(checkDemoOutput(bad), null, `应拒收: ${JSON.stringify(bad)}`);
    }
  });

  test('sanitizeDemoContext 脱敏密钥/手机号/邮箱并限长', () => {
    const raw = `SKILL 说明\nBearer secret_token_1234567890\n联系 test@example.com / 13900001111\n${'正'.repeat(4000)}`;
    const clean = sanitizeDemoContext(raw);
    assert.ok(clean.length <= 3000);
    assert.ok(!clean.includes('secret_token_1234567890'));
    assert.ok(!clean.includes('test@example.com'));
    assert.ok(!clean.includes('13900001111'));
    assert.ok(clean.includes('[已隐藏]'));
  });
});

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
const cookies: Record<string, string> = {};

before(async () => {
  pool = createPool(url);
  lockClient = await pool.connect();
  const wrong = await checkConnectedTestDb(lockClient);
  if (wrong) throw new Error(`不清库，停止测试：${wrong}`);
  await lockClient.query('select pg_advisory_lock($1)', [TEST_LOCK]);
  await lockClient.query('drop schema public cascade; create schema public');
  await migrate(pool);
  for (const [who, isAdmin] of [['alice', false], ['bob', false], ['admin', true]] as const) {
    const m = (await upsertMember(pool, { openId: `ou_${who}`, unionId: null, tenantKey: 't', name: `成员${who}`, avatarUrl: null }, isAdmin))!;
    cookies[who] = `${SESSION_COOKIE}=${encodeURIComponent(await createSession(pool, m.id))}`;
  }
  server = createApp(pool, { feishu: { config: null } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  key = (await call('admin', '/admin/agent-keys', 'POST', { name: 'AI 助手', purpose: 'ai' })).body.token;
});

after(async () => {
  server.close();
  await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
  lockClient.release();
  await pool.end();
});

async function call(who: string | null, path: string, method = 'GET', body?: unknown): Promise<{ status: number; body: Obj }> {
  const headers: Record<string, string> = who ? { cookie: cookies[who] } : { authorization: `Bearer ${key}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${base}/api/v4${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as Obj };
}

const at = () => new Date().toISOString();
const nextTask = (codex = true, claude = true) =>
  call(null, '/agent/ai/next', 'POST', { executors: { codex: { ok: codex, detail: '', checkedAt: at() }, claude: { ok: claude, detail: '', checkedAt: at() } } });

async function publishPrompt(who: string, title: string, content: string, extra: Obj = {}): Promise<string> {
  const created = await call(who, '/resources', 'POST', { type: 'prompt', title, summary: '简介', tags: [], original: true, content, ...extra });
  assert.equal(created.status, 201);
  const id = created.body.resource.id as string;
  const pub = await call(who, `/resources/${id}/publish`, 'POST', {});
  assert.equal(pub.status, 200);
  return id;
}

describe('demo 空闲调度、写回防覆盖与权限', () => {
  beforeEach(async () => {
    await pool.query('truncate resource, ai_task, ai_executor cascade');
    await pool.query(`update ai_setting set executor = case when feature = 'default' then 'codex' else null end, backup = null`);
  });

  test('成员实时入口拒绝 demo；交互任务优先于空闲 demo；空闲时领取一条并写回 demoSpec', async () => {
    const direct = await call('alice', '/ai/tasks', 'POST', { feature: 'demo', content: '测试' });
    assert.equal(direct.status, 400);

    const id = await publishPrompt('alice', '先问清需求', '先问几个不清晰的问题，对齐偏好再继续。');
    // 批量或单条发布都不会立刻塞 ai_task
    const queuedBefore = await pool.query(`select count(*)::int as n from ai_task where feature = 'demo'`);
    assert.equal(queuedBefore.rows[0].n, 0);

    // 报告在线并先入一条成员实时 classify：next 必须先领 classify
    await nextTask(); // 先让助手上线（此时会顺便领掉第一条 demo，我们先测有 classify 排队时）
    await pool.query('delete from ai_task');
    await pool.query(`update resource_version set demo_req_id = null, demo_attempts = 0`);

    const classify = await call('alice', '/ai/tasks', 'POST', { feature: 'classify', type: 'prompt', content: '周报改写' });
    assert.equal(classify.status, 201);
    const first = (await nextTask()).body.task;
    assert.equal(first.id, classify.body.id);
    assert.equal(first.timeoutMs, undefined);
    await call(null, '/agent/ai/done', 'POST', { id: first.id, model: 'gpt', output: { title: '周报改写', summary: '提炼重点', tags: [], blanks: [] } });

    // 交互空了之后，空闲拉取才领 demo，带短超时
    const second = (await nextTask()).body.task;
    assert.ok(second);
    assert.equal(second.timeoutMs, DEMO_TIMEOUT_MS);

    const done = await call(null, '/agent/ai/done', 'POST', {
      id: second.id,
      model: 'gpt-6',
      output: { kind: 'clarify', input: '帮我准备一场新人培训', items: [{ label: '现状', text: '新人目前已掌握哪些内容？' }], result: '' },
    });
    assert.equal(done.status, 200);

    const detail = (await call('bob', `/resources/${id}`)).body.resource;
    assert.equal(detail.version.demoStatus, 'ready');
    assert.equal(detail.version.demoSpec.kind, 'clarify');
    assert.equal(detail.version.demoAi.model, 'gpt-6');
    assert.equal(detail.canEditDemo, false);
  });

  test('skip 标记跳过不转备用；手工样例不入选；隐藏与下架会拦截迟到的旧任务写回', async () => {
    const manualId = await publishPrompt('alice', '手工样例', '正文内容', { exampleInput: '输入', exampleOutput: '作者手写输出' });
    const skipId = await publishPrompt('alice', '太短的提示', '好的');
    await pool.query(`update ai_setting set backup = 'claude' where feature = 'demo'`);

    const t1 = (await nextTask()).body.task;
    assert.ok(t1);
    // 手工样例没被领，领到的是 skipId
    await call(null, '/agent/ai/done', 'POST', { id: t1.id, model: 'gpt-6', output: { kind: 'skip', input: '', items: [], result: '' } });
    // 不转备用、不再排第二次
    assert.equal((await nextTask()).body.task, null);
    assert.equal((await call('alice', `/resources/${skipId}`)).body.resource.version.demoStatus, 'skipped');
    assert.equal((await call('alice', `/resources/${manualId}`)).body.resource.version.demoSpec, null);

    // 迟到任务拦截：领取后所有者点了「隐藏示范」，晚到的结果不得恢复展示
    const raceId = await publishPrompt('alice', '竞态测试', '分析两个方案的优缺点并给建议。');
    const t2 = (await nextTask()).body.task;
    assert.ok(t2);
    // 非所有者/管理员无权隐藏或重生成
    assert.equal((await call('bob', `/resources/${raceId}/demo`, 'DELETE')).status, 403);
    assert.equal((await call('bob', `/resources/${raceId}/demo`, 'POST')).status, 403);
    // 所有者隐藏
    const hidden = await call('alice', `/resources/${raceId}/demo`, 'DELETE');
    assert.equal(hidden.status, 200);
    assert.equal(hidden.body.resource.version.demoStatus, 'hidden');

    // 迟到的任务交回：应被丢弃，仍保持 hidden 且 demoSpec=null
    await call(null, '/agent/ai/done', 'POST', {
      id: t2.id,
      model: 'gpt-6',
      output: { kind: 'compare', input: '选方案', items: [{ label: '方案一', text: '快' }, { label: '方案二', text: '稳' }], result: '先选方案二' },
    });
    const afterHide = (await call('alice', `/resources/${raceId}`)).body.resource;
    assert.equal(afterHide.version.demoStatus, 'hidden');
    assert.equal(afterHide.version.demoSpec, null);
  });

  test('同版重新生成失败时保留旧示范不清空；管理员也可触发重生成', async () => {
    const id = await publishPrompt('alice', '带教框架', '按先诊断再追问的顺序带教。');
    const t1 = (await nextTask()).body.task;
    await call(null, '/agent/ai/done', 'POST', {
      id: t1.id,
      model: 'gpt-6',
      output: { kind: 'steps', input: '复购下滑怎么办', items: [{ label: '先判题', text: '区分事实与判断' }, { label: '找根因', text: '看老客回访' }], result: '给 2 个核验问题' },
    });
    assert.equal((await call('alice', `/resources/${id}`)).body.resource.version.demoSpec.kind, 'steps');

    // 管理员点击重生成，但本轮模型返回非法结果失败：原有 steps 示范必须完好保留
    const regen = await call('admin', `/resources/${id}/demo`, 'POST', {});
    assert.equal(regen.status, 200);
    const t2 = (await nextTask()).body.task;
    assert.ok(t2);
    await call(null, '/agent/ai/done', 'POST', { id: t2.id, model: 'gpt-6', output: { kind: 'clarify', input: '错', items: [], result: '非法' } });

    const afterFail = (await call('alice', `/resources/${id}`)).body.resource;
    assert.equal(afterFail.version.demoStatus, 'ready');
    assert.equal(afterFail.version.demoSpec.kind, 'steps');
  });

  test('存量 Skill 仅填写 summary 且正文为空时也能被空闲拉取并支持重生成', async () => {
    const created = await call('alice', '/resources', 'POST', {
      type: 'skill',
      title: 'coaching',
      summary: '诊断经营变化、定义项目价值与分析推进阻力时启用，单纯查事实直接回答。',
      tags: [],
      original: true,
      content: '',
      githubUrl: 'https://github.com/example/coaching',
    });
    assert.equal(created.status, 201);
    const id = created.body.resource.id as string;
    assert.equal((await call('alice', `/resources/${id}/publish`, 'POST', {})).status, 200);

    const beforeDetail = (await call('alice', `/resources/${id}`)).body.resource;
    assert.equal(beforeDetail.version.canGenerateDemo, true);

    const t = (await nextTask()).body.task;
    assert.ok(t);
    assert.ok(String(t.prompt).includes('诊断经营变化'));
    await call(null, '/agent/ai/done', 'POST', {
      id: t.id,
      model: 'gpt-6',
      output: { kind: 'steps', input: '复购掉 12% 要不要发券', items: [{ label: '先判题型', text: '区分查事实与经营诊断' }, { label: '拆解阻力', text: '按客群复盘下滑原因' }], result: '输出 2 个核验切口与追问' },
    });
    assert.equal((await call('alice', `/resources/${id}`)).body.resource.version.demoSpec.kind, 'steps');
    assert.equal((await call('alice', `/resources/${id}/demo`, 'POST', {})).status, 200);
  });
});
