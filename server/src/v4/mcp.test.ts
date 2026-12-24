// 飞书机器人用的 MCP（issue #130）：接真后端和真测试库，写法同 resources.test.ts。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { flush, postTo } from '../coach/platform.ts';
import { openStore } from '../coach/store.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { ImError, type ImClient } from './feishuIm.ts';
import { createMcp } from './mcp.ts';
import { changeStatus, createResource } from './resources.ts';
import { createSession, type Member, SESSION_COOKIE, upsertMember } from './session.ts';

const url = process.env.TEST_DATABASE_URL;
const refused = checkTestUrl(url);
if (refused) throw new Error(`不清库，停止测试：${refused}`);

const TEST_LOCK = 5_320_002;
type Obj = Record<string, unknown>;
let pool: pg.Pool;
let lockClient: pg.PoolClient;
let server: http.Server;
let base: string;
let key: string;
let cookie: string;
let admin: Member;

before(async () => {
  pool = createPool(url);
  lockClient = await pool.connect();
  const wrong = await checkConnectedTestDb(lockClient);
  if (wrong) throw new Error(`不清库，停止测试：${wrong}`);
  await lockClient.query('select pg_advisory_lock($1)', [TEST_LOCK]);
  await lockClient.query('drop schema public cascade; create schema public');
  await migrate(pool);
  admin = (await upsertMember(pool, { openId: 'ou_admin', unionId: null, tenantKey: 't', name: '管理者', avatarUrl: null }, true))!;
  cookie = `${SESSION_COOKIE}=${encodeURIComponent(await createSession(pool, admin.id))}`;
  server = createApp(pool, { feishu: { config: null } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const made = await fetch(`${base}/api/v4/admin/agent-keys`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ name: '亚古兽' }) });
  key = ((await made.json()) as { token: string }).token;
});
after(async () => {
  server.close();
  await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
  lockClient.release();
  await pool.end();
});

const caller = (messageId: string, over: Obj = {}) => ({ unionId: 'on_xu', userId: 'u_xu', chatId: 'oc_1', messageId, model: 'gpt-x', ...over });
async function use(mcp: ReturnType<typeof createMcp>, name: string, args: Obj): Promise<{ error: boolean; text: string }> {
  const reply = (await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })) as { result: { isError?: boolean; content: { text: string }[] } };
  return { error: reply.result.isError ?? false, text: reply.result.content[0].text };
}
const people: Record<string, string> = { on_boss: '管理者', on_bob: '小白' };
/** om_x 引用的是谁发的；没写的就是没引用 */
const quotes: Record<string, string> = { om_c1: 'on_bob', om_c2: 'on_boss', om_c3: 'on_left', om_c4: 'on_bob', om_c5: 'on_bob' };
/** 处理时又来了新消息的 */
const stale = new Set(['om_stale']);
const im: ImClient = {
  assertLatest: async (id, _thread) => {
    if (stale.has(id)) throw new ImError('处理的时候这里又来了新消息');
  },
  quoted: async (id, thread) => {
    await im.assertLatest(id, thread);
    if (!quotes[id]) throw new ImError('没有引用消息');
    return { chatId: 'oc_team', senderId: quotes[id] };
  },
  memberName: async (_chat, id) => people[id] ?? '',
};
const rows = async () => (await pool.query('select external_id, question, answer, model, asker_open_id, feedback, agent_name from qa_entry order by external_id')).rows;

describe('工具', () => {
  test('记问答：提问人、编号、模型来自可信字段；同一条再记是更新；反馈记到他自己最近那条', async () => {
    const mcp = createMcp({ base, key, im });
    assert.deepEqual(await use(mcp, 'record_answer', { question: '退费多久到账？', answer: '七天', askerOpenId: 'ou_fake', externalId: 'fake', _caller: caller('om_1') }), { error: false, text: '{"ok":true}' });
    await use(mcp, 'record_answer', { question: '退费多久到账？', answer: '七个工作日', sources: [{ title: '手册', url: 'https://x.feishu.cn/wiki/a' }], _caller: caller('om_1') });
    await use(mcp, 'record_answer', { question: '年假几天？', _caller: caller('om_2', { unionId: 'on_lin' }) });
    assert.equal((await use(mcp, 'record_feedback', { useful: false, _caller: caller('om_3') })).error, false);
    assert.deepEqual(await rows(), [
      { external_id: 'om_1', question: '退费多久到账？', answer: '七个工作日', model: 'gpt-x', asker_open_id: 'on_xu', feedback: 'useless', agent_name: '亚古兽' },
      { external_id: 'om_2', question: '年假几天？', answer: '', model: 'gpt-x', asker_open_id: 'on_lin', feedback: null, agent_name: '亚古兽' },
    ]);
  });

  test('拿不到提问人、没有可反馈的、平台不接受：说明原因，不写', async () => {
    const mcp = createMcp({ base, key, im });
    const before = await rows();
    for (const _caller of [undefined, caller(''), { messageId: 'om_9' }]) {
      assert.deepEqual(await use(mcp, 'record_answer', { question: '问', _caller }), { error: true, text: '拿不到提问人或飞书消息编号，没有记录' });
    }
    assert.equal((await use(mcp, 'record_feedback', { useful: true, _caller: caller('om_9') })).text, '找不到他最近记录的问答，没有记');
    assert.deepEqual(await use(mcp, 'record_answer', { question: '问', _caller: caller('om_stale') }), { error: true, text: '处理的时候这里又来了新消息' });
    assert.equal((await use(mcp, 'record_answer', { question: ' ', _caller: caller('om_9') })).text, '管培生平台没接受（400）：提问不能为空');
    assert.match((await use(createMcp({ base, key: 'x', im }), 'search', { query: '退费' })).text, /401/);
    assert.equal((await use(createMcp({ base: 'http://127.0.0.1:1', key, im }), 'search', { query: '退费' })).text, '连不上管培生平台');
    assert.deepEqual(await rows(), before);
  });

  test('搜索：三组都有，工具给完整网址；没上架的搜不到，连生成密钥的人自己的草稿也搜不到', async () => {
    await pool.query(`insert into knowledge_card (node_token, space_id, space_name, title, url, summary, topic, kind) values ('n1', 's', '知识库', '补考护航指南', 'https://x.feishu.cn/wiki/n1', '面向补考学生', '产品', 'docx')`);
    const make = (title: string) => createResource(pool, admin, 'prompt', { title, summary: '写补考提醒', tags: [], original: false }, { content: '正文', exampleInput: '', exampleOutput: '样例', changelog: '', package: null });
    const shown = await make('补考提醒话术');
    await changeStatus(pool, admin, shown.id, 'publish');
    await make('补考草稿');
    const mcp = createMcp({ base, key, im });
    await use(mcp, 'record_answer', { question: '补考怎么报名？', answer: '找班主任', _caller: caller('om_5') });
    const found = JSON.parse((await use(mcp, 'search', { query: '补考' })).text);
    assert.deepEqual(found.knowledge, [{ title: '补考护航指南', summary: '面向补考学生', topic: '产品', url: 'https://x.feishu.cn/wiki/n1' }]);
    assert.deepEqual(found.tools, [{ type: 'prompt', title: '补考提醒话术', summary: '写补考提醒', author: '管理者', url: `${base}/v4/share/${shown.id}` }]);
    assert.deepEqual([found.qa.length, found.qa[0].answer, found.toolTotal], [1, '找班主任', 1]);
    assert.ok(!JSON.stringify(found).includes('on_xu'));
    assert.equal((await use(mcp, 'search', { query: ' ' })).error, true);
  });
});

test('新的一条没记上：随后的「没用」不能算到上一条头上', async () => {
  const mcp = createMcp({ base, key, im });
  const who = { unionId: 'on_twice' };
  await use(mcp, 'record_answer', { question: '第一问', answer: '答', _caller: caller('om_t1', who) });
  assert.equal((await use(mcp, 'record_answer', { question: '第二问', answer: '答', _caller: caller('om_stale', who) })).error, true);
  assert.equal((await use(mcp, 'record_feedback', { useful: false, _caller: caller('om_t3', who) })).text, '找不到他最近记录的问答，没有记');
  assert.equal((await pool.query(`select feedback from qa_entry where external_id = 'om_t1'`)).rows[0].feedback, null);
});

describe('收录', () => {
  const from = (messageId: string, over: Obj = {}) => caller(messageId, { unionId: 'on_boss', userName: '管理者', ...over });
  const saved = async () => (await pool.query('select external_id, collector_id, author_name, author_feishu_id, message_url, model, destination, title, content from capture order by external_id')).rows;
  before(async () => {
    await pool.query(`update member set union_id = 'on_boss' where id = $1`, [admin.id]);
  });

  test('收录人、原作者、原消息由程序查，盖掉模型填的；返回确认的网址', async () => {
    const mcp = createMcp({ base, key, im });
    const args = { destination: 'share', title: '周报提示词', summary: '写周报', content: '正文', authorId: 'on_fake', authorName: '假的', collectorId: 'on_fake', messageUrl: 'https://evil', externalId: 'x' };
    const { error, text } = await use(mcp, 'capture', { ...args, _caller: from('om_c1') });
    assert.deepEqual([error, JSON.parse(text)], [false, { ok: true, url: `${base}/v4/me?tab=captures`, author: '小白' }]);
    await use(mcp, 'capture', { destination: 'favorite', title: '自己写的', summary: '', content: '我的', _caller: from('om_c2', { userName: '小管' }) });
    const link = 'https://applink.feishu.cn/client/chat/open?openChatId=oc_team';
    assert.deepEqual(await saved(), [
      { external_id: 'om_c1', collector_id: admin.id, author_name: '小白', author_feishu_id: 'on_bob', message_url: link, model: 'gpt-x', destination: 'share', title: '周报提示词', content: '正文' },
      { external_id: 'om_c2', collector_id: admin.id, author_name: '小管', author_feishu_id: 'on_boss', message_url: link, model: 'gpt-x', destination: 'favorite', title: '自己写的', content: '我的' },
    ]);
  });

  test('没引用、查不到原作者、没登录过平台、拿不到收录人：说明原因，不写', async () => {
    const mcp = createMcp({ base, key, im });
    const before = await saved();
    const args = { destination: 'share', title: '标题', content: '正文' };
    const why = async (_caller?: Obj) => {
      const { error, text } = await use(mcp, 'capture', { ...args, _caller });
      assert.equal(error, true);
      return text;
    };
    assert.match(await why(from('om_none')), /没有引用/);
    assert.match(await why(from('om_stale')), /又来了新消息/);
    assert.match(await why(from('om_c3')), /查不到原作者/);
    assert.match(await why(from('om_c4', { unionId: 'on_nobody' })), /还没登录过平台/);
    assert.match(await why(from('om_c5', { unionId: '' })), /拿不到收录人/);
    assert.match(await why(), /拿不到提问人/);
    assert.deepEqual(await saved(), before);
  });
});

test('协议：真起一个进程走 stdio；通知不回、坏 JSON 和没有的方法说清楚；不列出内部字段', async () => {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./mcp.ts', import.meta.url))], { env: { PATH: process.env.PATH, TRAINEE_HUB_URL: base, TRAINEE_HUB_AGENT_KEY: key, FEISHU_APP_ID: 'cli_test', FEISHU_APP_SECRET: 'x' }, stdio: ['pipe', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', d => { out += String(d); });
  const lines = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, { method: 'notifications/initialized' }, { id: 2, method: 'tools/list' }, { id: 3, method: 'nope' },
  ].map(m => JSON.stringify({ jsonrpc: '2.0', ...m }));
  child.stdin.end([...lines, '{坏的'].join('\n') + '\n');
  await new Promise(resolve => child.on('close', resolve));
  const got = out.trim().split('\n').map(l => JSON.parse(l));
  const by = (id: number | null) => got.find(m => m.id === id);
  assert.equal(got.length, 4);
  assert.equal(by(1).result.protocolVersion, '2025-03-26');
  assert.deepEqual(by(2).result.tools.map((t: Obj) => t.name), ['search', 'record_answer', 'record_feedback', 'capture']);
  assert.ok(!JSON.stringify(by(2)).includes('_caller'));
  assert.deepEqual([by(3).error.code, by(null).error.code], [-32601, -32700]);
});

test('机械邪龙兽攒下的问答和反馈，真后端都收，重复发还是一条', async () => {
  const store = openStore(':memory:');
  const qa = { externalId: 'om_coach', question: '测试用的问题', answer: '测试用的答案', sources: [{ title: '文档', url: 'https://example.com/a' }], askerOpenId: 'on_xu', model: 'claude-opus-5-6', askedAt: new Date().toISOString() };
  store.queue('/qa', { ...qa, sources: [], model: '' });
  store.queue('/qa', qa);
  store.queue('/qa/feedback', { externalId: 'om_coach', feedback: 'useless' });
  await flush(store, postTo({ url: base, key }));
  assert.deepEqual(store.backlog(), { unsent: 0, refused: 0 });
  const { rows } = await pool.query("select question, answer, model, sources, asker_open_id, feedback from qa_entry where external_id = 'om_coach'");
  assert.deepEqual(rows, [{ question: qa.question, answer: qa.answer, model: qa.model, sources: qa.sources, asker_open_id: 'on_xu', feedback: 'useless' }]);
  store.queue('/qa', qa);
  // 密钥不对时留着不算拒收，换回对的还能发
  for (let i = 0; i < 9; i++) await flush(store, postTo({ url: base, key: 'th_agent_wrong' }));
  assert.deepEqual(store.backlog(), { unsent: 1, refused: 0 });
  await flush(store, postTo({ url: base, key }));
  assert.deepEqual(store.backlog(), { unsent: 0, refused: 0 });
});
