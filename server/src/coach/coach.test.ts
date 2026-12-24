// 机械邪龙兽的工具（issue #160）：检索、登记、谁能用什么。飞书全用替身，不连网。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { type CoachConfig, readCredentials } from './config.ts';
import { callerOf, type CoachIm, createCoachIm } from './im.ts';
import { chunks, createSource, type Doc, type Index, outline, readDoc, search, type Source, statusOf, sync } from './kb.ts';
import { createCoach, skillsIn } from './mcp.ts';
import { flush } from './platform.ts';
import { ccHistory, type History, readAnswer } from './record.ts';
import { redactor } from './redact.ts';
import { createApi } from '../v4/mcp.ts';
import { plain, renderBlocks, renderGrid, renderRecords } from './render.ts';
import { openStore } from './store.ts';

const repo = join(import.meta.dirname, '../../..');
const skillDir = join(repo, 'integrations/coach/skills');
const doc = (id: string, title: string, body: string, more: Partial<Doc> = {}): Doc => ({
  id, docToken: `d_${id}`, kind: 'docx', title, path: ['04｜产品'], url: `https://example.feishu.cn/wiki/${id}`, editedAt: '2026-12-01T00:00:00.000Z', revision: 1, status: statusOf(body), body, ...more,
});
const index: Index = {
  spaceId: 's', syncedAt: '2026-12-24T00:00:00.000Z', failed: [],
  docs: [
    doc('a', '甲产品说明', '# 甲产品\n状态：已确认\n\n## 退费规则\n开课前可以全额退费。\n\n## 适合谁\n要补考的学生。'),
    doc('b', '乙产品说明', '# 乙产品\n状态：待验证\n\n## 退费规则\n开课前退一半。'),
    doc('c', '旧规则', '状态：已废止\n\n退费随便退。'),
    doc('d', '空目录', '', { path: [] }),
  ],
};
const page = (body: string, more = {}) => ({ body, sheets: false, partial: false, ...more });
const source: Source = { revision: async () => 1, docx: async () => page(''), sheet: async () => '', bitable: async () => '' };
const config: CoachConfig = { home: '', project: 'p', ccConfig: '', owner: 'ou_owner', ownerChat: 'oc_owner', spaceId: 's', skip: [], exclude: [], platform: null };

function setup(sessionKey: string | undefined, store = openStore(':memory:'), platform: Parameters<typeof createCoach>[0]['platform'] = null, history?: History, unionId?: () => Promise<string>) {
  const caller = callerOf(sessionKey);
  const sent: { messageId: string; text: string }[] = [];
  const im: CoachIm = {
    async trigger() {
      if (!caller.user) throw new Error('认不出提问人');
      return { messageId: `om_${caller.user}`, unionId: `on_${caller.user}`, name: '', thread: '' };
    },
    unionId: unionId ?? (async () => `on_${caller.user}`),
    async reply(messageId, text) { sent.push({ messageId, text }); },
  };
  const handle = createCoach({ config, caller, index: () => index, source, store, im, skills: skillsIn(skillDir), platform, history, wait: 2 });
  const names = async () => ((await handle({ id: 1, method: 'tools/list' })) as { result: { tools: { name: string }[] } }).result.tools.map(t => t.name);
  async function call(name: string, args: Record<string, unknown> = {}) {
    const r = await handle({ id: 1, method: 'tools/call', params: { name, arguments: args } }) as { result?: { content: { text: string }[]; isError?: boolean }; error?: { message: string } };
    if (r.error) throw new Error(r.error.message);
    const text = r.result!.content[0].text;
    if (r.result!.isError) throw new Error(text);
    try { return JSON.parse(text); } catch { return text; }
  }
  return { store, sent, names, call };
}
const OWNER = 'feishu:oc_owner:ou_owner';
const ISSUE = { question: '乙产品开课前退多少？', kind: '口径冲突', gap: '两篇说法不同', ownerHint: '产品' };

test('只有负责人本人的私聊看得到负责人工具，别处列不出来，硬调也被拒', async () => {
  const mine = await setup(OWNER).names();
  assert.ok(mine.includes('issue_reply') && mine.includes('review'));
  for (const key of ['feishu:oc_group:ou_owner', 'feishu:oc_owner:ou_other', 'feishu:oc_x:ou_x', 'feishu:oc_owner', '', undefined]) {
    const it = setup(key);
    const names = await it.names();
    assert.deepEqual(names.filter(n => /^(issue_(list|confirm|reply|close|merge)|improvement_|review)/.test(n)), [], String(key));
    await assert.rejects(it.call('issue_list'), /没有这个工具/);
    await assert.rejects(it.call('issue_reply', { id: 1 }), /没有这个工具/);
  }
});

test('会话标识只认 feishu:<会话>:<人>', () => {
  assert.deepEqual(callerOf('feishu:oc_1:ou_2'), { chat: 'oc_1', user: 'ou_2' });
  for (const bad of ['feishu:oc_1', 'slack:oc_1:ou_2', 'feishu:oc_1:ou_2:root', 'x feishu:oc_1:ou_2']) assert.deepEqual(callerOf(bad), { chat: '', user: '' });
});

test('检索：废止的不出现，已确认的排前面，带状态和链接', () => {
  const hits = search(index, '退费规则');
  assert.deepEqual(hits.map(h => [h.id, h.status]), [['a', '已确认'], ['b', '待验证']]);
  assert.equal(hits[0].url, 'https://example.feishu.cn/wiki/a');
  assert.deepEqual(search(index, '退费', '乙产品').map(h => h.id), ['b']);
  assert.deepEqual(search(index, '火星移民'), []);
  assert.deepEqual(search(index, ' ，'), []);
});

test('没正文的目录页会标出来', () => {
  assert.deepEqual(outline(index).map(d => [d.title, d.hasText]), [['空目录', false]]);
});

test('读原文：版本变了现取，飞书问不到时说明用的是存下的', async () => {
  const same = await readDoc(index, source, 'a');
  assert.match(same.text, /全额退费/);
  assert.match(same.version, /当前版本/);
  const newer = await readDoc(index, { ...source, revision: async () => 2, docx: async () => page('状态：已废止\n改了') }, 'a');
  assert.deepEqual([newer.text, newer.status], ['状态：已废止\n改了', '已废止']);
  const down = await readDoc(index, { ...source, revision: async () => { throw new Error('x'); } }, 'a');
  assert.match(down.version, /暂时问不到/);
  assert.match(down.text, /全额退费/);
  await assert.rejects(readDoc(index, source, 'nope'), /没有这一篇/);
});

test('长文分段接着读，不丢内容', async () => {
  const body = Array.from({ length: 60 }, (_, i) => `## 第 ${i} 节\n${'字'.repeat(300)}尾${i}`).join('\n');
  const ix = { ...index, docs: [doc('l', '长文', body)] };
  let text = '';
  for (let part: number | undefined = 1; part;) {
    const r: Awaited<ReturnType<typeof readDoc>> = await readDoc(ix, source, 'l', part);
    text += r.text;
    part = r.next;
  }
  for (let i = 0; i < 60; i++) assert.ok(text.includes(`尾${i}`), `少了第 ${i} 节`);
  assert.equal(chunks(body).at(-1)?.part, chunks(body).length);
});

test('文档状态只认写明的', () => {
  assert.equal(statusOf('# 标题\n- **状态**：已确认'), '已确认');
  assert.equal(statusOf('> 本文为汇总初稿'), '待验证');
  assert.equal(statusOf('这件事已确认过'), '未标注');
});

test('登记：一字不差的重复加次数，相似的只提示，不自动并', async () => {
  const store = openStore(':memory:');
  const a = setup('feishu:oc_1:ou_1', store);
  const first = await a.call('issue_add', ISSUE);
  const again = await setup('feishu:oc_2:ou_2', store).call('issue_add', { ...ISSUE, question: '请问乙产品开课前退多少' });
  assert.equal(again.id, first.id);
  assert.equal(store.issue(first.id).times, 2);
  const near = await a.call('issue_add', { ...ISSUE, question: '乙产品开课前能退多少钱？' });
  assert.notEqual(near.id, first.id);
  // 有没有别人问过、问的什么，提问人看不到
  for (const got of [first, again, near]) assert.deepEqual(Object.keys(got), ['id', 'status', 'answer', 'note']);
  const mine = await setup(OWNER, store).call('issue_add', { ...ISSUE, question: '乙产品开课前可以退多少？' });
  assert.ok(mine.maybeRelated.some((r: { id: number }) => r.id === first.id));
  await assert.rejects(a.call('issue_add', { ...ISSUE, kind: '随便' }), /没填对/);
});

test('闭环：确认不等于发送；补答回到每个人的原消息，只发一次；答案以后能被查到', async () => {
  const store = openStore(':memory:');
  const { id } = await setup('feishu:oc_1:ou_1', store).call('issue_add', ISSUE);
  await setup('feishu:oc_2:ou_2', store).call('issue_add', ISSUE);
  const boss = setup(OWNER, store);
  await assert.rejects(boss.call('issue_reply', { id }), /还没确认/);
  const done = await boss.call('issue_confirm', { id, answer: '开课前全退', scope: '只限大陆合同' });
  assert.equal(done.waiting, 2);
  assert.equal(boss.sent.length, 0);
  assert.equal((await boss.call('issue_reply', { id })).sent, 2);
  assert.deepEqual(boss.sent.map(s => s.messageId).sort(), ['om_ou_1', 'om_ou_2']);
  assert.equal(boss.sent[0].text, done.preview);
  assert.match(done.preview, /只限大陆合同/);
  assert.equal((await boss.call('issue_reply', { id })).sent, 0);
  const found = await setup('feishu:oc_3:ou_3', store).call('kb_search', { query: '乙产品 开课前' });
  assert.equal(found.confirmedByOwner[0].answer, '开课前全退');
});

test('看自己提过的问题，看不到别人的，也不带出提问人', async () => {
  const store = openStore(':memory:');
  await setup('feishu:oc_1:ou_1', store).call('issue_add', ISSUE);
  assert.equal((await setup('feishu:oc_1:ou_1', store).call('my_issues')).length, 1);
  assert.deepEqual(await setup('feishu:oc_2:ou_2', store).call('my_issues'), []);
  const list = JSON.stringify(await setup(OWNER, store).call('issue_list'));
  assert.ok(!list.includes('ou_1') && !list.includes('oc_1'));
});

test('归并后次数相加，两边的提问人都能收到', async () => {
  const store = openStore(':memory:');
  const a = await setup('feishu:oc_1:ou_1', store).call('issue_add', ISSUE);
  const b = await setup('feishu:oc_2:ou_2', store).call('issue_add', { ...ISSUE, question: '开课前申请退乙产品，给退几成？' });
  const boss = setup(OWNER, store);
  await boss.call('issue_merge', { id: b.id, into: a.id });
  await assert.rejects(boss.call('issue_merge', { id: a.id, into: b.id }), /已归并/);
  await boss.call('issue_confirm', { id: a.id, answer: '全退', scope: '未说明' });
  assert.equal((await boss.call('issue_reply', { id: a.id })).sent, 2);
});

/** CC Connect 会话记录的替身：[谁, 说了什么]，时间按先后 */
function talk() {
  const said: { mine: boolean; text: string }[] = [];
  const history: History = {
    answer: () => (said.at(-1)?.mine ? said.at(-1)!.text : ''),
    last: () => said.findLast(e => e.mine)?.text ?? '',
  };
  return { history, ask: (text: string) => said.push({ mine: false, text }), reply: (text: string) => said.push({ mine: true, text }) };
}
const settle = () => new Promise(resolve => { setTimeout(resolve, 20); });

test('问答：答完由程序抄原文；同一轮几次检索只记一条；填空的不记', async () => {
  const posted: [string, Record<string, unknown>][] = [];
  const platform = { handle: async () => null, post: async (path: string, body: Record<string, unknown>) => { posted.push([path, body]); } };
  const { history, ask, reply } = talk();
  const it = setup('feishu:oc_1:ou_1', openStore(':memory:'), platform, history);
  assert.ok((await it.names()).includes('capture'));
  ask('你好');
  await it.call('kb_search', { query: '退费', record: '' });
  await settle();
  assert.deepEqual(it.store.unanswered(), []);
  await Promise.all(['退费', '开课前'].map(query => it.call('kb_search', { query, record: '开课前能退多少', _caller: { userId: 'ou_fake' } })));
  await settle();
  assert.deepEqual([it.store.unanswered().length, posted.length], [1, 0]);
  reply('可以全额退。\n依据：[甲产品说明](https://x/a)');
  await settle();
  assert.deepEqual(posted.map(([path]) => path), ['/qa']);
  const { askedAt, externalId, ...body } = posted[0][1];
  assert.deepEqual(body, { question: '开课前能退多少', answer: '可以全额退。\n依据：[甲产品说明](https://x/a)', sources: [{ title: '甲产品说明', url: 'https://x/a' }], askerOpenId: 'on_ou_1', model: '' });
  assert.ok(Date.parse(String(askedAt)) && String(externalId).startsWith('coach-'));
  // 紧接着的下一问另记一条，不盖掉上一条
  ask('那开课后呢');
  await it.call('kb_search', { query: '退费', record: '开课后能退多少' });
  reply('不能退。');
  await settle();
  assert.deepEqual(posted.map(([, b]) => b.question), ['开课前能退多少', '开课后能退多少']);
  assert.notEqual(posted[1][1].externalId, externalId);
  assert.deepEqual([it.store.unanswered(), it.store.outbox()], [[], []]);
});

test('认提问人比答题还慢时，同一轮几次检索也只记一条', async () => {
  const { history, ask, reply } = talk();
  const store = openStore(':memory:');
  let known = (_: string) => {};
  const slow = new Promise<string>(resolve => { known = resolve; });
  const it = setup('feishu:oc_1:ou_1', store, { handle: async () => null, post: async () => { throw new Error('连不上'); } }, history, () => slow);
  ask('问');
  await it.call('kb_search', { query: '退费', record: '问' });
  await it.call('kb_search', { query: '开课前', record: '问' });
  reply('答');
  known('on_1');
  await settle();
  assert.deepEqual(store.outbox().map(m => [m.path, m.body.askerOpenId]), [['/qa', 'on_1']]);
});

test('反馈只记到刚才那条回答上：那条没进记录就如实说，不算到更早的头上', async () => {
  const posted: [string, Record<string, unknown>][] = [];
  const platform = { handle: async () => null, post: async (path: string, body: Record<string, unknown>) => { posted.push([path, body]); } };
  const { history, ask, reply } = talk();
  const it = setup('feishu:oc_1:ou_1', openStore(':memory:'), platform, history);
  await assert.rejects(it.call('record_feedback', { useful: true }), /没有进问答记录/);
  ask('开课前能退多少');
  await it.call('kb_search', { query: '退费', record: '开课前能退多少' });
  reply('全退。');
  await settle();
  await it.call('record_feedback', { useful: false });
  await settle();
  assert.deepEqual(posted[1], ['/qa/feedback', { externalId: posted[0][1].externalId, feedback: 'useless' }]);
  ask('你会写诗吗');
  reply('不会。');
  await assert.rejects(it.call('record_feedback', { useful: false }), /没有进问答记录/);
  assert.equal(posted.length, 2);
});

test('收录：谁引用的由程序写，盖掉模型自己填的', async () => {
  const got: Record<string, unknown>[] = [];
  const handle = async (msg: Record<string, unknown>) => { got.push((msg.params as { arguments: Record<string, unknown> }).arguments); return { result: { content: [{ type: 'text', text: '{"ok":true}' }] } }; };
  await setup('feishu:oc_1:ou_1', openStore(':memory:'), { handle, post: async () => null }).call('capture', { title: '甲', _caller: { userId: 'ou_fake', messageId: 'om_fake' } });
  assert.deepEqual(got[0], { title: '甲', _caller: { userId: 'ou_1', unionId: 'on_ou_1', messageId: 'om_ou_1', chatId: 'oc_1', threadId: '' } });
});

test('可靠程度看来源文档的状态，正文里的普通链接不算来源', () => {
  const at = (url: string, status: Doc['status']) => doc('x', '甲', '', { url, status });
  const docs = [at('https://x/ok', '已确认'), at('https://x/no', '未标注')];
  assert.deepEqual(readAnswer('看 [官网](https://x/ok)', docs), { sources: [], state: '分析建议' });
  assert.equal(readAnswer('可以。依据：[甲](https://x/ok)', docs).state, '已确认');
  assert.equal(readAnswer('可以。依据：[甲](https://x/ok)、[乙](https://x/no)', docs).state, '待确认');
});

test('从 CC Connect 的会话里抄：只认这个人这个会话、正在答的那一问，推送的消息不算', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-cc-'));
  mkdirSync(join(dir, 'sessions'));
  const e = (role: string, content: string, second: number) => ({ role, content, timestamp: `2026-12-24T10:00:0${second}+08:00` });
  const others = [e('user', '别人问', 1), e('assistant', '别人的', 3)];
  const write = (s1: unknown[], s3: unknown[] = []) => writeFileSync(join(dir, 'sessions/p_1.json'), JSON.stringify({
    active_session: { 'feishu:oc_1:ou_1': 's1', 'feishu:oc_2:ou_2': 's2' }, user_sessions: { 'feishu:oc_1:ou_1': ['s1', 's3'] }, sessions: { s1: { history: s1 }, s2: { history: others }, s3: { history: s3 } },
  }));
  const read = ccHistory({ ccConfig: join(dir, 'config.toml'), project: 'p' });
  const answer = () => read.answer('oc_1', 'ou_1', '2026-12-24T02:00:02.000Z');
  const asked = e('user', '问', 1);
  write([e('assistant', '上一条', 0), asked]);
  assert.equal(answer(), '');
  assert.equal(read.last('oc_1', 'ou_1'), '上一条');
  write([asked, e('assistant', '答', 4), e('user', '下一问', 5), e('assistant', '下一答', 6)]);
  assert.equal(answer(), '答');
  assert.equal(read.last('oc_1', 'ou_1'), '下一答');
  // 这一问被打断，后面的答案不顶替；同时推送来的消息在另一个会话里，前面没有提问
  write([asked, e('user', '另一问', 3), e('assistant', '另一答', 4)], [e('assistant', '推送', 3)]);
  assert.equal(answer(), '');
  write([asked], [e('assistant', '早先的推送', 0), e('assistant', '推送', 3)]);
  assert.equal(answer(), '');
  writeFileSync(join(dir, 'sessions/p_1.json'), '{"写到一半');
  assert.equal(answer(), '');
  rmSync(dir, { recursive: true });
});

test('网站连不上、密钥停用、网站出错时不丢：停多久都留着，恢复后按原来的先后补发；内容被拒收的不挡后面的', async () => {
  const store = openStore(':memory:');
  for (const n of [1, 2, 3]) store.queue('/qa', { n });
  const refuse = (status?: number) => async () => { throw Object.assign(new Error('没发成'), { status }); };
  for (const status of [undefined, 401, 403, 429, 500, 502]) for (let i = 0; i < 60; i++) await flush(store, refuse(status));
  assert.deepEqual(store.backlog(), { unsent: 3, refused: 0 });
  const got: unknown[] = [];
  await flush(store, async (_, b) => { if (b.n === 2) await refuse(400)(); got.push(b.n); });
  assert.deepEqual(got, [1, 3]);
  assert.deepEqual(store.outbox().map(m => m.body), [{ n: 2 }]);
  for (let i = 0; i < 9; i++) await flush(store, refuse(400));
  assert.deepEqual(store.backlog(), { unsent: 0, refused: 1 });
});

test('写网站的报错带着状态码，补发靠它分清该停还是该跳过', async () => {
  const { api } = createApi({ base: 'http://x', key: 'k', get: (async () => new Response('{"error":"停用了"}', { status: 401 })) as unknown as typeof fetch });
  await assert.rejects(api('POST', '/qa', {}), { status: 401 });
});

test('等答案时网站一直报错也不反复发：有新答案才发一次', async () => {
  let tries = 0;
  const { history, ask } = talk();
  const it = setup('feishu:oc_1:ou_1', openStore(':memory:'), { handle: async () => null, post: async () => { tries++; throw new Error('502'); } }, history);
  it.store.queue('/qa', { n: 1 });
  ask('问');
  await it.call('kb_search', { query: '退费', record: '问' });
  await settle();
  assert.deepEqual([tries, it.store.backlog().unsent], [0, 1]);
  history.answer = () => '答';
  await settle();
  assert.deepEqual([tries, it.store.backlog().unsent], [1, 2]);
});

test('登录邮箱写不进登记和问答：进工具之前就抹掉；登录信息读不了就抛错', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-redact-'));
  const file = join(dir, '.claude.json');
  await assert.rejects(redactor(file), /不启动/);
  writeFileSync(file, '{}');
  assert.equal((await redactor(file))('a@b.com'), 'a@b.com');
  writeFileSync(file, JSON.stringify({ oauthAccount: { emailAddress: 'some.body@example.com' } }));
  const from = (name: string) => JSON.stringify(join(repo, 'server/src/coach', name));
  const entry = `import { serve } from ${from('mcp.ts')}; import { redactor } from ${from('redact.ts')}; serve(async m => ({ result: m.params }), await redactor(${JSON.stringify(file)}));`;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', entry], { input: `${JSON.stringify({ id: 1, params: { answer: '找 Some.Body@example.com' } })}\n`, encoding: 'utf8' });
  rmSync(dir, { recursive: true });
  assert.deepEqual(JSON.parse(run.stdout).result, { answer: '找 （已隐去）' });
});

test('正式入口接上了邮箱抹除；没说登录信息在哪就不启动', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-entry-'));
  mkdirSync(join(dir, 'app/skills'), { recursive: true });
  writeFileSync(join(dir, 'cc.toml'), '[[projects]]\nname = "p"\n[projects.platforms.options]\napp_id = "1"\napp_secret = "s"\n');
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ project: 'p', ccConfig: join(dir, 'cc.toml'), owner: 'ou_owner', ownerChat: 'oc_owner', spaceId: 's', skip: [], exclude: [] }), { mode: 0o600 });
  writeFileSync(join(dir, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'some.body@example.com' } }));
  const run = (env: Record<string, string>) => spawnSync(process.execPath, [join(repo, 'server/src/coach/mcp.ts')], { input: `${JSON.stringify({ id: 1, method: 'tools/call', params: { name: 'some.body@example.com' } })}\n`, env: { COACH_HOME: dir, ...env }, encoding: 'utf8' });
  const wired = run({ COACH_ACCOUNT: join(dir, '.claude.json') });
  const cut = run({});
  rmSync(dir, { recursive: true });
  assert.equal(JSON.parse(wired.stdout).error.message, '没有这个工具：（已隐去）');
  assert.deepEqual([cut.status, cut.stdout], [1, '']);
  assert.match(cut.stderr, /缺环境变量 COACH_ACCOUNT/);
});

test('安装和评测把模板里的占位符都填上', () => {
  const file = (name: string) => readFileSync(join(repo, 'integrations/coach', name), 'utf8');
  for (const name of new Set(`${file('claude.mjs')}${file('codex-config.toml')}`.match(/\{\{\w+\}\}/g))) for (const by of ['install.mjs', 'eval.mjs']) assert.ok(file(by).includes(`'${name}`), `${by} 没填 ${name}`);
});

test('同步：没变的不重取，单篇失败留旧的，目录失败整次作废', async () => {
  let fetched = 0;
  const node = (token: string, hasChild = false) => ({ token, docToken: `d_${token}`, kind: 'docx', title: token, hasChild, editedAt: null, url: '' }) as never;
  const tree: Record<string, unknown[]> = { '': [node('a', true), node('skip', true), node('out')], a: [node('b')], skip: [node('secret')] };
  const wiki = { children: async (_: string, p: string) => tree[p] ?? [] } as never;
  const s: Source = { ...source, docx: async t => { fetched++; if (t === 'd_b') throw new Error('坏了'); return page('新正文'); } };
  const opt = { spaceId: 's', skip: ['skip'], exclude: ['out'], wiki, source: s, now: () => new Date(0) };
  const old: Index = { ...index, docs: [doc('b', 'b', '旧正文', { revision: 0 })] };
  const one = await sync({ ...opt, old });
  assert.deepEqual(one.docs.map(d => [d.id, d.body]), [['a', '新正文'], ['b', '旧正文']]);
  assert.equal(one.failed.length, 1);
  fetched = 0;
  await sync({ ...opt, old: { ...one, docs: one.docs.filter(d => d.id === 'a') }, exclude: ['out', 'b'] });
  assert.equal(fetched, 0);
  await assert.rejects(sync({ ...opt, old, wiki: { children: async () => { throw new Error('断了'); } } as never }), /断了/);
});

test('同步：嵌了表格的每次重取，表格一时读不到留旧的；权限收回或已删除的清空，不再能查到', async () => {
  const wiki = { children: async (_: string, p: string) => (p ? [] : [{ token: 'a', docToken: 'd_a', kind: 'docx', title: 'a', hasChild: false, editedAt: null, url: '' }]) } as never;
  const old: Index = { ...index, docs: [doc('a', 'a', '价格 100', { sheets: true })] };
  const run = async (docx: Source['docx']) => (await sync({ spaceId: 's', skip: [], exclude: [], wiki, source: { ...source, docx }, old })).docs[0].body;
  assert.equal(await run(async () => page('价格 200', { sheets: true })), '价格 200');
  delete old.docs[0].sheets; // 旧索引没记有没有嵌表格，当有
  assert.equal(await run(async () => page('价格 200', { sheets: true })), '价格 200');
  assert.equal(await run(async () => page('（表格没读到）', { sheets: true, partial: true })), '价格 100');
  for (const [status, code] of [[403, 1770032], [404, 1770002], [400, 1770003]]) {
    const get = (async (url: string) => (url.includes('/auth/') ? new Response(JSON.stringify({ code: 0, tenant_access_token: 't', expire: 7200 })) : new Response(JSON.stringify({ code }), { status }))) as unknown as typeof fetch;
    const live = createSource({ appId: 'a', appSecret: 's' }, get, async () => {});
    const got = await sync({ spaceId: 's', skip: [], exclude: [], wiki, source: live, old });
    assert.deepEqual([got.docs[0].body, got.failed.length], ['', 1], String(code));
    await assert.rejects(readDoc(old, live, 'a'), /权限被收回或已经删除/);
  }
  assert.match((await readDoc(old, source, 'a')).version, /里面的表格是 2026-12-24 08:00 存下的/);
});

test('文档块：标题、列表、表格、高亮块按顺序转出来', () => {
  const t = (content: string) => ({ elements: [{ text_run: { content } }] });
  const md = renderBlocks([
    { block_id: 'p', block_type: 1, page: t('标题'), children: ['h', 'l', 't', 'c', 's'] },
    { block_id: 'h', block_type: 4, heading2: t('价格') },
    { block_id: 'l', block_type: 12, bullet: t('一条'), children: ['l2'] },
    { block_id: 'l2', block_type: 12, bullet: t('下级') },
    { block_id: 't', block_type: 31, table: { cells: ['c1', 'c2', 'c3', 'c4'], property: { column_size: 2 } } },
    ...['项目', '数', '课|时', '18'].flatMap((x, i) => [{ block_id: `c${i + 1}`, block_type: 32, children: [`x${i}`] }, { block_id: `x${i}`, block_type: 2, text: t(x) }]),
    { block_id: 'c', block_type: 19, callout: {}, children: ['ct'] },
    { block_id: 'ct', block_type: 2, text: t('提醒') },
    { block_id: 's', block_type: 30, sheet: { token: 'tok_1' } },
  ], new Map([['tok_1', renderGrid([['甲', null], [null, null], ['乙', 2]])]]));
  assert.equal(md, '## 价格\n- 一条\n  - 下级\n\n| 项目 | 数 |\n| --- | --- |\n| 课｜时 | 18 |\n\n提醒\n\n| 甲 |  |\n| --- | --- |\n| 乙 | 2 |');
  assert.equal(plain([{ type: 'mention', text: '@同事', link: 'https://s1-imfile.feishucdn.com/x' }]), '@同事');
});

test('时间都按北京时间给：表格里的日期、文档更新时间', async () => {
  const at = Date.parse('2026-09-24T16:30:00Z');
  const md = renderRecords('表', [{ name: '名称', type: 1 }, { name: '更新时间', type: 5 }, { name: '编号', type: 2 }], [{ fields: { 名称: '甲', 更新时间: at, 编号: at } }]);
  assert.match(md, /\*\*更新时间\*\*：2026-09-25 00:30\n/);
  assert.ok(md.endsWith(`**编号**：${at}`));
  const { call } = setup('feishu:oc_group:ou_trainee');
  const found = await call('kb_search', { queries: ['退费'] }) as { indexedAt: string };
  assert.equal(found.indexedAt, '2026-12-24 08:00');
});

test('隐藏的工作表不读；飞书限流会重试', async () => {
  const seen: string[] = [];
  let limited = true;
  const get = (async (url: string) => {
    seen.push(url);
    const json = (data: unknown, code = 0) => new Response(JSON.stringify({ code, data, tenant_access_token: 't', expire: 7200 }));
    if (url.includes('/sheets/query')) return json({ sheets: [{ sheet_id: 'open', title: '公开' }, { sheet_id: 'hid', title: '内部', hidden: true }] });
    if (url.includes('/values/') && limited) { limited = false; return json(null, 99991400); }
    return json({ valueRange: { values: [['名', '数']] } });
  }) as unknown as typeof fetch;
  const text = await createSource({ appId: 'a', appSecret: 's' }, get, async () => {}).sheet('T');
  assert.match(text, /公开[\s\S]*A=名；B=数/);
  assert.ok(!seen.some(u => u.includes('hid')));
});

test('触发消息只取提问人自己最近一条，太久以前的不算；补答带防重编号', async () => {
  let sentAt = Date.now() - 60_000;
  const calls: { url: string; init?: RequestInit }[] = [];
  const get = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const items = url.includes('container_id') ? [
      { message_id: 'om_bot', sender: { sender_type: 'app', id: 'cli' } }, { message_id: 'om_x', sender: { sender_type: 'user', id: 'ou_x' } },
      { message_id: 'om_new', create_time: String(sentAt), sender: { sender_type: 'user', id: 'ou_1' } }, { message_id: 'om_old', sender: { sender_type: 'user', id: 'ou_1' } },
    ] : [{ message_id: 'om_new', sender: { id: 'on_1' }, thread_id: 'omt' }];
    return new Response(JSON.stringify({ code: 0, tenant_access_token: 't', expire: 7200, data: { items } }));
  }) as unknown as typeof fetch;
  const im = createCoachIm({ appId: 'a', appSecret: 's' }, get);
  assert.deepEqual(await im.trigger({ chat: 'oc_1', user: 'ou_1' }), { messageId: 'om_new', unionId: 'on_1', name: '', thread: 'omt' });
  sentAt -= 600_000;
  await assert.rejects(im.trigger({ chat: 'oc_1', user: 'ou_1' }), /找不到/);
  assert.equal(await im.unionId({ chat: 'oc_1', user: 'ou_1' }), 'on_1');
  await im.reply('om_new', '答', 'k'.repeat(80));
  const body = JSON.parse(String(calls.at(-1)?.init?.body));
  assert.deepEqual([body.uuid.length, JSON.parse(body.content)], [50, { text: '答' }]);
});

test('凭据只取这个项目的，认不出就报错', () => {
  const toml = '[[projects]]\nname = "x"\n[[projects.platforms]]\n[projects.platforms.options]\napp_id = "1"\napp_secret = "s1"\n[[projects]]\nname = "p"\n[projects.platforms.options]\napp_id = "2"\napp_secret = "s2"\n';
  assert.deepEqual(readCredentials(toml, 'p'), { appId: '2', appSecret: 's2' });
  assert.throws(() => readCredentials(toml, 'q'), /找不到/);
  assert.throws(() => readCredentials('[[projects]]\nname = "p"\n', 'p'), /没有飞书应用凭据/);
});

test('切换执行端：只重写这个项目，飞书应用那一节和别的项目一字不动', async () => {
  // @ts-expect-error 安装脚本是 .mjs，没有类型
  const { rewriteProject } = await import('../../../integrations/coach/cc-config.mjs');
  const other = '[[projects]]\nname = "x"\n\n[projects.agent]\ntype = "codex"\n\n[[projects.platforms]]\ntype = "feishu"\n\n';
  const platform = '[[projects.platforms]]\ntype = "feishu"\n\n[projects.platforms.options]\napp_id = "2"\napp_secret = "s2"\nallow_from = "ou_owner"\n\n';
  const toml = `language = "zh"\n\n${other}[[projects]]\nname = "p"\n\n[projects.agent]\ntype = "codex"\n\n${platform}${other.replace('"x"', '"y"')}`;
  const paths = { owner: 'ou_owner', workspace: '/w', codexHome: '/c', claudeCommand: '/b/coach-claude', claudeHome: '/h' };
  const claude: string = rewriteProject(toml, 'p', 'claude', paths);
  assert.ok(claude.startsWith(`language = "zh"\n\n${other}`) && claude.includes(platform) && claude.endsWith(other.replace('"x"', '"y"')));
  assert.match(claude, /type = "claudecode"[\s\S]*cmd = "\/b\/coach-claude"[\s\S]*mode = "dontAsk"/);
  assert.deepEqual(readCredentials(claude, 'p'), { appId: '2', appSecret: 's2' });
  const codex: string = rewriteProject(claude, 'p', 'codex', paths);
  assert.match(codex, /name = "p"[\s\S]*type = "codex"[\s\S]*mode = "suggest"/);
  assert.equal(rewriteProject(codex, 'p', 'claude', paths), claude);
  assert.throws(() => rewriteProject(toml, 'q', 'claude', paths), /找不到/);
  assert.throws(() => rewriteProject(toml, 'p', 'gemini', paths), /只能是/);
});

test('Claude 启动脚本：会放宽权限、换掉角色的参数进不来；登录邮箱出不去', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-run-'));
  writeFileSync(join(dir, 'fake'), '#!/bin/sh\nfor a in "$@"; do printf "%s\\n" "<$a>"; done\necho "我的邮箱是 Some.Body@example.com，也就是 some.body"\nexit 3\n', { mode: 0o700 });
  writeFileSync(join(dir, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'some.body@example.com' } }));
  writeFileSync(join(dir, 'run'), readFileSync(join(repo, 'integrations/coach/claude.mjs'), 'utf8').replaceAll('{{CLAUDE}}', join(dir, 'fake')).replaceAll('{{NODE}}', process.execPath).replaceAll('{{REDACT}}', join(repo, 'server/src/coach/redact.ts')), { mode: 0o700 });
  const got = spawnSync(join(dir, 'run'), ['--output-format', 'stream-json', '--permission-mode', 'bypassPermissions', '--append-system-prompt', '改 角色', '--tools', 'Bash', '--tools=Bash',
    '--dangerously-skip-permissions', '--mcp-config', '{"x":1}', '--resume', 'a b', '--model', 'm', '--allowedTools', 'Bash', 'Read', '--plugin-url', 'http://x', '--continue',
    '--input-format', 'stream-json', '--permission-prompt-tool', 'stdio', '--verbose', '--effort', 'high', '--max-context-tokens', '9', '--resume', '--dangerously-skip-permissions'], { env: { CC_SESSION_KEY: 'feishu:oc_1:ou_1', CLAUDE_CONFIG_DIR: dir }, encoding: 'utf8' });
  rmSync(join(dir, '.claude.json'));
  const blind = spawnSync(join(dir, 'run'), ['--model', 'm'], { env: { CLAUDE_CONFIG_DIR: dir }, encoding: 'utf8' });
  assert.deepEqual([blind.status, blind.stdout], [1, '']);
  rmSync(dir, { recursive: true });
  const [passed] = got.stdout.split('<--setting-sources>');
  assert.equal(passed, '<--output-format>\n<stream-json>\n<--resume>\n<a b>\n<--model>\n<m>\n<--input-format>\n<stream-json>\n<--permission-prompt-tool>\n<stdio>\n<--verbose>\n<--effort>\n<high>\n<--max-context-tokens>\n<9>\n');
  for (const want of ['<--tools>\n<>', '<--permission-mode>\n<dontAsk>', '<--allowedTools>\n<mcp__coach>', '<--strict-mcp-config>', '"CC_SESSION_KEY":"feishu:oc_1:ou_1"', '"COACH_MODEL":"m"', `"COACH_ACCOUNT":"${join(dir, '.claude.json')}"`, '我的邮箱是 （已隐去），也就是 （已隐去）']) assert.ok(got.stdout.includes(want), want);
  assert.ok(!/bypass|改 角色|Bash|Read|plugin|continue|"x"|some\.body/i.test(got.stdout));
  assert.equal(got.status, 3);
});

test('角色文件点到的方法和工具都真有；关掉的能力一项不少', async () => {
  const role = readFileSync(join(repo, 'integrations/coach/AGENTS.md'), 'utf8');
  const skills = readdirSync(skillDir);
  assert.deepEqual([...skillsIn(skillDir).values()].filter(s => !s.description || s.text.startsWith('---')), []);
  const tools = await setup(OWNER, openStore(':memory:'), { handle: async () => null, post: async () => null }).names();
  const texts = [role, ...skills.map(s => readFileSync(join(skillDir, s, 'SKILL.md'), 'utf8'))].join('\n');
  const known = new Set([...tools, ...skills, 'confirmedByOwner', 'record']);
  for (const [, name] of texts.matchAll(/`([a-z][\w-]+)`/g)) assert.ok(known.has(name), `没有 ${name}`);
  for (const s of skills) assert.ok(role.includes(s), `角色文件没提到 ${s}`);
  const toml = readFileSync(join(repo, 'integrations/coach/codex-config.toml'), 'utf8');
  for (const f of ['shell_tool', 'unified_exec', 'apps', 'plugins', 'hooks', 'memories', 'multi_agent', 'browser_use', 'computer_use', 'view_image']) assert.match(toml, new RegExp(`^${f} = false$`, 'm'));
  assert.match(toml, /^web_search = "disabled"$/m);
});
