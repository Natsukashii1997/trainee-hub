// 机械邪龙兽的工具（issue #160）：检索、登记、谁能用什么。飞书全用替身，不连网。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { type CoachConfig, readCredentials } from './config.ts';
import { callerOf, type CoachIm, createCoachIm, type Reaction, type Trigger } from './im.ts';
import { chunks, createSource, type Doc, type Index, outline, readDoc, search, type Source, statusOf, sync } from './kb.ts';
import { createCoach, skillsIn } from './mcp.ts';
import { catchUp, flush } from './platform.ts';
import { readReactions, verdictOf } from './reactions.ts';
import { ccHistory, collect, type History, readAnswer } from './record.ts';
import { redactor } from './redact.ts';
import { createApi } from '../v4/mcp.ts';
import { plain, renderBlocks, renderGrid, renderRecords } from './render.ts';
import { openStore } from './store.ts';
import { ccTurn } from './turn.ts';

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

function setup(sessionKey: string | undefined, store = openStore(':memory:'), platform: Parameters<typeof createCoach>[0]['platform'] = null, history?: History, unionId?: () => Promise<string>, more: Partial<Trigger> & { theirs?: string[] } = {}) {
  const caller = callerOf(sessionKey);
  const sent: { messageId: string; text: string }[] = [];
  const im: CoachIm = {
    async trigger() {
      if (!caller.user) throw new Error('认不出提问人');
      return { messageId: `om_${caller.user}`, unionId: await unionId?.() ?? `on_${caller.user}`, name: '', thread: '', text: history?.recent(caller.chat, caller.user).findLast(e => !e.mine)?.text ?? '', ...more };
    },
    theirs: async () => more.theirs ?? [],
    repliesTo: async () => [],
    reactions: async () => [],
    async reply(messageId, text) { sent.push({ messageId, text }); },
    async send() { throw new Error('工具不该主动发消息'); },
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
  const said: { mine: boolean; text: string; at: number }[] = [];
  const history: History = {
    answer(_chat, _asker, at) {
      const next = said[said.findLastIndex(e => e.at <= Date.parse(at)) + 1];
      return next?.mine ? next.text : '';
    },
    asking: () => { const e = said.at(-1); return e && !e.mine ? e : undefined; },
    last: () => said.findLast(e => e.mine)?.text ?? '',
    replies: () => said.filter(e => e.mine).map(e => e.text),
    recent: () => said,
  };
  return { history, ask: (text: string) => said.push({ mine: false, text, at: Date.now() }), reply: (text: string) => said.push({ mine: true, text, at: Date.now() + 1 }) };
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

test('没查知识库的正经回答也记：取方法时记，两样都没用到的单独记', async () => {
  const { history, ask, reply } = talk();
  const it = setup('feishu:oc_1:ou_1', openStore(':memory:'), null, history);
  const questions = () => it.store.review(1).answers;
  ask('怎么写好 Prompt');
  assert.match(await it.call('skill', { name: 'ai-coaching', record: '怎么写好 Prompt' }), /\S/);
  reply('先写清目标。');
  await settle();
  ask('再短一点');
  await it.call('record', { record: '怎么写好 Prompt（精简版）' });
  reply('写清目标。');
  await settle();
  ask('你好');
  await it.call('record', { record: '' });
  reply('在。');
  await settle();
  assert.deepEqual(questions().map(a => ({ ...a })), [{ state: '分析建议', n: 2 }]);
});

test('认提问人慢到下一问才回来，不会盖掉下一问', async () => {
  const { history, ask, reply } = talk();
  const posted: unknown[] = [];
  let known = (_: string) => {};
  const slow = new Promise<string>(resolve => { known = resolve; });
  const it = setup('feishu:oc_1:ou_1', openStore(':memory:'), { handle: async () => null, post: async (_, b) => { posted.push(b.question); } }, history, () => slow);
  ask('一');
  await it.call('kb_search', { query: '退费', record: '一' });
  await settle();
  reply('答一');
  await settle();
  ask('二');
  await it.call('kb_search', { query: '退费', record: '二' });
  known('on_1');
  await settle();
  reply('答二');
  await settle();
  assert.deepEqual(posted, ['一', '二']);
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
  assert.deepEqual(readAnswer(`依据：[甲](https://x/${'长'.repeat(2000)})`, docs).sources, [], '网站不收的超长链接不带');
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
  assert.equal(read.asking('oc_1', 'ou_1')?.text, '问');
  write([asked, e('assistant', '答', 4), e('user', '下一问', 5), e('assistant', '下一答', 6)]);
  assert.equal(answer(), '答');
  assert.equal(read.last('oc_1', 'ou_1'), '下一答');
  assert.deepEqual(read.recent('oc_1', 'ou_1').map(e => [e.mine, e.text]), [[false, '问'], [true, '答'], [false, '下一问'], [true, '下一答']]);
  assert.deepEqual(read.recent('oc_1', 'ou_9'), []);
  assert.equal(read.asking('oc_1', 'ou_1'), undefined);
  // 这一问被打断，后面的答案不顶替；同时推送来的消息在另一个会话里，前面没有提问
  write([asked, e('user', '另一问', 3), e('assistant', '另一答', 4)], [e('assistant', '推送', 3)]);
  assert.equal(answer(), '');
  write([asked], [e('assistant', '早先的推送', 0), e('assistant', '推送', 3)]);
  assert.equal(answer(), '');
  writeFileSync(join(dir, 'sessions/p_1.json'), '{"写到一半');
  assert.equal(answer(), '');
  rmSync(dir, { recursive: true });
});

const failWith = (status?: number) => { throw Object.assign(new Error('没发成'), { status }); };

test('每一条都要写进网站：不管因为什么没发成、试过多少次，都留着，恢复后按原来的先后补上', async () => {
  const store = openStore(':memory:');
  for (const n of [1, 2, 3]) store.queue('/qa', { externalId: `e${n}` });
  for (const status of [undefined, 400, 401, 403, 404, 429, 500, 502]) for (let i = 0; i < 60; i++) assert.equal(await flush(store, async () => failWith(status)), '没发成');
  assert.equal(store.backlog().unsent, 3);
  const got: unknown[] = [];
  assert.equal(await flush(store, async (_, b) => { got.push(b.externalId); }), '');
  assert.deepEqual(got, ['e1', 'e2', 'e3']);
  assert.equal(store.backlog().unsent, 0);
});

test('只有某一条没发成时不挡后面的，再多也不挡；它自己的反馈跟着它等', async () => {
  const store = openStore(':memory:');
  const got: string[] = [];
  for (let i = 0; i < 60; i++) store.queue('/qa', { externalId: `bad${i}` });
  store.queue('/qa/feedback', { externalId: 'bad0' });
  store.queue('/qa', { externalId: 'good' });
  let broken = true;
  const post = async (path: string, b: Record<string, unknown>) => { if (broken && path === '/qa' && String(b.externalId).startsWith('bad')) failWith(500); got.push(`${path} ${b.externalId}`); };
  await flush(store, post);
  assert.deepEqual(got, ['/qa good']);
  broken = false;
  await flush(store, post);
  assert.equal(store.backlog().unsent, 0);
  assert.deepEqual([got[1], got.at(-1)], ['/qa bad0', '/qa/feedback bad0']);
});

test('连不上时不一条条去撞', async () => {
  const store = openStore(':memory:');
  for (const n of [1, 2, 3]) store.queue('/qa', { externalId: `e${n}` });
  for (const status of [undefined, 401, 403, 429]) {
    let tries = 0;
    await flush(store, async () => { tries++; failWith(status); });
    assert.equal(tries, 1, String(status));
  }
});

test('定时补发：拖过一天的每天提醒一次并写明原因，没发成功的下次再提醒；哪一步出错都不耽误后面', async () => {
  let time = new Date('2026-12-24T02:00:00Z');
  const store = openStore(':memory:', () => time);
  const told: string[] = [];
  let up = false;
  const run = (hours: number, more: Partial<Parameters<typeof catchUp>[0]> = {}) => {
    time = new Date(time.getTime() + hours * 3_600_000);
    return catchUp({ store, collect: () => {}, react: async () => 0, post: async () => { if (!up) throw new Error('连不上管培生平台'); }, tell: async text => { told.push(text); }, now: time, ...more });
  };
  assert.deepEqual(await run(0), { unsent: 0 });
  store.record({ externalId: 'a', question: '问', answer: '答', state: '已确认', sources: [], chat: 'oc_1', asker: 'ou_1' });
  store.queue('/qa', { externalId: 'a' });
  assert.deepEqual(await run(23), { unsent: 1, why: '连不上管培生平台' });
  assert.deepEqual(told, []);
  assert.deepEqual(await run(2, { tell: async () => { throw new Error('飞书没发出去'); } }), { unsent: 1, why: '连不上管培生平台', tell: '飞书没发出去' });
  await run(0);
  await run(2);
  assert.equal(told.length, 1);
  assert.match(told[0], /有 1 条问答还没写进网站[\s\S]*原因：连不上管培生平台/);
  await run(24);
  assert.equal(told.length, 2);
  up = true;
  assert.deepEqual(await run(24, { collect: () => { throw new Error('会话目录读不到'); } }), { collect: '会话目录读不到', unsent: 0 });
  assert.equal(told.length, 2);
  assert.deepEqual(await run(0, { post: null }), {});
  assert.deepEqual(await run(0, { react: async () => 2 }), { reacted: 2, unsent: 0 });
  assert.deepEqual(await run(0, { react: async () => { throw new Error('飞书没答'); } }), { react: '飞书没答', unsent: 0 });
});

test('写网站的报错带着状态码，补发靠它分清该停还是该跳过', async () => {
  const { api } = createApi({ base: 'http://x', key: 'k', get: (async () => new Response('{"error":"停用了"}', { status: 401 })) as unknown as typeof fetch });
  await assert.rejects(api('POST', '/qa', {}), { status: 401 });
});

test('等答案时网站一直报错也不反复发：有新答案才发一次', async () => {
  let tries = 0;
  const { history, ask } = talk();
  const it = setup('feishu:oc_1:ou_1', openStore(':memory:'), { handle: async () => null, post: async () => { tries++; throw new Error('502'); } }, history);
  it.store.queue('/qa', { externalId: 'e1' });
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

test('可能是哪几条消息：这一问开始之前十分钟内、这个人在这个会话里发的，新的在前', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-turn-'));
  mkdirSync(join(dir, 'logs'));
  mkdirSync(join(dir, 'sessions'));
  const line = (time: string, id: string, key = 'feishu:oc_1:ou_1') => `time=2026-12-24T${time}+08:00 level=INFO msg="message received" platform=feishu msg_id=${id} session=${key} user="甲 msg_id=om_fake session=feishu:oc_1:ou_1 " content_len=9`;
  const write = (...lines: string[]) => writeFileSync(join(dir, 'logs/cc-connect.log'), `${'x'.repeat(1_200_000)}\n${lines.join('\n')}\n`);
  const at = { ccConfig: join(dir, 'config.toml'), project: 'p' };
  const history = (...h: [string, string, string][]) => writeFileSync(join(dir, 'sessions/p_1.json'), JSON.stringify({ active_session: { 'feishu:oc_1:ou_1': 's1' }, sessions: { s1: { history: h.map(([role, content, time]) => ({ role, content, timestamp: `2026-12-24T${time}+08:00` })) } } }));
  const turn = () => ccTurn(at, ccHistory(at))({ chat: 'oc_1', user: 'ou_1' });
  write(line('09:40:00.000', 'om_early'), line('10:00:01.000', 'om_1'), line('10:00:02.000', 'om_other', 'feishu:oc_1:ou_2'), line('10:00:02.000', 'om_else', 'feishu:oc_2:ou_1'), line('10:00:03.000', 'om_2'), line('10:00:20.000', 'om_later'));
  history(['user', '问', '10:00:03.100']);
  assert.deepEqual(turn(), { ids: ['om_2', 'om_1'], text: '问' });
  history(['user', '问', '10:00:03.100'], ['assistant', '答', '10:00:09']);
  assert.deepEqual(turn(), { ids: [], text: '' });
  rmSync(dir, { recursive: true });
});

test('触发消息要和这一问的原文对得上：排队、命令、撤回、话题、引用、@ 都认得准，对不上就抛错', async () => {
  const text = (t: string) => JSON.stringify({ text: t });
  const from = (content: string, more = {}) => ({ chat_id: 'oc_1', sender: { sender_type: 'user', id: 'on_1' }, body: { content }, ...more });
  const messages: Record<string, unknown> = {
    om_1: from(text('稳Pass 能退吗？'), { thread_id: 'omt' }),
    om_2: from(text('那 开课后呢')),
    om_status: from(text('/status')),
    om_at: from(text('@_user_1 @_user_2 说的对吗'), { mentions: [{ key: '@_user_1', name: '机械邪龙兽' }, { key: '@_user_2', name: '张三' }] }),
    om_post: from(JSON.stringify({ title: '求助', content: [[{ tag: 'at', user_name: '机械邪龙兽' }, { tag: 'text', text: '这段怎么改' }], [{ tag: 'img' }, { tag: 'text', text: '第二行' }]] })),
    om_image: from(JSON.stringify({ image_key: 'k' })),
    om_quote: from(text('那开课后呢'), { parent_id: 'om_1' }),
    om_wrong_chat: from(text('稳Pass 能退吗？'), { chat_id: 'oc_2' }),
    om_bot: from(text('稳Pass 能退吗？'), { sender: { sender_type: 'app', id: 'cli' } }),
  };
  const get = (async (url: string) => {
    const id = /messages\/(\w+)\?/.exec(url)?.[1];
    return new Response(JSON.stringify(id && !messages[id] ? { code: 230110, msg: '已撤回' } : { code: 0, tenant_access_token: 't', expire: 7200, data: { items: [messages[id ?? '']] } }));
  }) as unknown as typeof fetch;
  const who = (asked: string, ...ids: string[]) => createCoachIm({ appId: 'a', appSecret: 's' }, () => ({ ids, text: asked }), get).trigger({ chat: 'oc_1', user: 'ou_1' });
  assert.deepEqual(await who('稳Pass 能退吗？', 'om_1'), { messageId: 'om_1', unionId: 'on_1', name: '', thread: 'omt', text: '稳Pass 能退吗？' });
  // 答题时又发了一条、发了命令、发了图片、撤回了一条
  assert.equal((await who('稳Pass 能退吗？', 'om_gone', 'om_image', 'om_status', 'om_2', 'om_1')).messageId, 'om_1');
  assert.equal((await who('那 开课后呢', 'om_2', 'om_1')).messageId, 'om_2');
  assert.equal((await who('@张三 说的对吗', 'om_at')).messageId, 'om_at');
  assert.equal((await who('求助\n这段怎么改\n第二行', 'om_post')).messageId, 'om_post');
  assert.equal((await who('[Quoted message from 甲]:\n稳Pass 能退吗？\n\n那开课后呢', 'om_2', 'om_quote', 'om_1')).messageId, 'om_quote');
  for (const [asked, ...ids] of [['定时任务问的', 'om_1', 'om_2'], ['稳Pass 能退吗？', 'om_wrong_chat', 'om_bot', 'om_gone'], ['稳Pass 能退吗？'], ['', 'om_image']]) await assert.rejects(who(asked, ...ids), /认不出/, asked);
  await assert.rejects(createCoachIm({ appId: 'a', appSecret: 's' }, () => ({ ids: ['om_1'], text: '稳Pass 能退吗？' }), get).trigger({ chat: 'oc_1', user: '' }), /认不出/);
});

test('连着引用几条都回一样的话，认被引用的那条；分不清、或者飞书没答上来，就抛错不猜', async () => {
  const from = (t: string, more = {}) => ({ chat_id: 'oc_1', sender: { sender_type: 'user', id: 'on_1' }, body: { content: JSON.stringify({ text: t }) }, ...more });
  const messages: Record<string, unknown> = {
    om_a: from('甲写的 @_user_1 提示词', { mentions: [{ name: '张三' }] }), om_b: from('乙写的提示词'),
    om_ra: from('收录', { parent_id: 'om_a' }), om_rb: from('收录', { parent_id: 'om_b' }), om_ra2: from('收录', { parent_id: 'om_a' }),
    om_card: from('', { body: { content: JSON.stringify({ elements: [] }) } }), om_rcard: from('为什么', { parent_id: 'om_card' }), om_rcard2: from('为什么', { parent_id: 'om_gone' }), om_rcard3: from('收录', { parent_id: 'om_card' }),
    om_cpp: from('C++ 怎么学'), om_c: from('C 怎么学'), om_twice: from('C 怎么学'),
    om_deleted: from('C 怎么学', { deleted: true }), om_this: from('这个'), om_link: { ...from(''), body: { content: JSON.stringify({ content: [[{ tag: 'text', text: '看看' }, { tag: 'a', text: '这篇', href: 'https://x/a' }]] }) } },
  };
  const get = (async (url: string) => {
    const id = /messages\/(\w+)\?/.exec(url)?.[1];
    if (id === 'om_down') throw new Error('连不上飞书');
    return new Response(JSON.stringify(id && !messages[id] ? { code: id === 'om_denied' ? 99991672 : 230110 } : { code: 0, tenant_access_token: 't', expire: 7200, data: { items: [messages[id ?? '']] } }));
  }) as unknown as typeof fetch;
  const who = async (asked: string, ...ids: string[]) => (await createCoachIm({ appId: 'a', appSecret: 's' }, () => ({ ids, text: asked }), get).trigger({ chat: 'oc_1', user: 'ou_1' })).messageId;
  const quote = (body: string, said: string) => `[Quoted message from 某人]:\n${body}\n\n${said}`;
  assert.equal(await who(quote('甲写的 @张三 提示词', '收录'), 'om_rb', 'om_ra'), 'om_ra');
  assert.equal(await who(quote('乙写的提示词', '收录'), 'om_rb', 'om_ra'), 'om_rb');
  assert.equal(await who(quote('甲写的 @张三 提示词', '收录'), 'om_ra2', 'om_rb', 'om_ra'), 'om_ra2', '引用同一条、说同一句，取最新的');
  assert.equal(await who(quote('（卡片）', '为什么'), 'om_rcard', 'om_this'), 'om_rcard');
  assert.equal(await who(quote('甲写的 @张三 提示词', '收录'), 'om_rcard3', 'om_ra'), 'om_ra', '有对得上的就不认没法比的');
  assert.equal(await who('看看[这篇](https://x/a)', 'om_link'), 'om_link');
  assert.equal(await who('C 怎么学', 'om_twice', 'om_c'), 'om_twice');
  assert.equal(await who('C 怎么学', 'om_deleted', 'om_c'), 'om_c');
  for (const [asked, ...ids] of [
    [quote('丙写的提示词', '收录'), 'om_ra'], [quote('甲写的 @张三 提示词', '收录一下'), 'om_ra'], [quote('（卡片）', '为什么'), 'om_rcard', 'om_rcard2'], ['C++ 怎么学', 'om_cpp', 'om_c'],
    [quote('稳Pass', '怎么理解这个'), 'om_this'], [quote('稳Pass 这个', ''), 'om_this'],
  ]) await assert.rejects(who(asked, ...ids), /认不出/, asked);
  await assert.rejects(who('C 怎么学', 'om_down', 'om_c'), /连不上飞书|飞书/);
  await assert.rejects(who('C 怎么学', 'om_denied', 'om_c'), /99991672/);
});

test('没填 record 就报错让模型补，不会无声漏掉；先填了又说不该记的撤掉；复盘看得到没记的条数', async () => {
  const { history, ask, reply } = talk();
  const it = setup(OWNER, openStore(':memory:'), null, history);
  ask('怎么写好 Prompt');
  for (const [name, args] of [['kb_search', { query: '退费' }], ['skill', { name: 'ai-coaching' }], ['record', {}]] as const) await assert.rejects(it.call(name, args), /record 没填/, name);
  await it.call('kb_search', { query: '退费', record: '上一问' });
  reply('答一');
  await settle();
  ask('某人表现怎么样');
  await it.call('kb_search', { query: '退费', record: '某人表现' });
  await it.call('record', { record: '' });
  assert.deepEqual(it.store.unanswered(), []);
  reply('答二');
  await settle();
  const got = await it.call('review');
  assert.deepEqual([got.answers, got.notRecorded], [[{ state: '分析建议', n: 1 }], 1]);
});

test('反馈对应的问答不在网站上：先补那一问再发反馈，不会一直卡着', async () => {
  const store = openStore(':memory:', () => new Date('2026-12-24T02:00:00Z'));
  store.record({ externalId: 'old', question: '问', answer: '答', state: '已确认', sources: [{ title: '甲', url: 'https://x/a' }], chat: 'oc_1', asker: 'ou_1' });
  store.queue('/qa/feedback', { externalId: 'old', feedback: 'useful' });
  const site = new Map<unknown, unknown>();
  const got: [string, unknown][] = [];
  const post = async (path: string, b: Record<string, unknown>) => {
    if (path === '/qa/feedback' && !site.has(b.externalId)) failWith(404);
    if (path === '/qa') site.set(b.externalId, b);
    got.push([path, b]);
  };
  assert.equal(await flush(store, post), '');
  assert.deepEqual(got, [['/qa', { externalId: 'old', question: '问', answer: '答', sources: [{ title: '甲', url: 'https://x/a' }], askerOpenId: 'ou_1', askedAt: '2026-12-24T02:00:00.000Z' }], ['/qa/feedback', { externalId: 'old', feedback: 'useful' }]]);
  assert.equal(store.backlog().unsent, 0);
  // 问答自己遇到 404 是接口的问题，不多发一遍
  let tries = 0;
  store.queue('/qa', { externalId: 'old' });
  await flush(store, async () => { tries++; failWith(404); });
  assert.equal(tries, 1);
});

test('停机超过一天再启动：已经答完的先收下，等不到答案的才清掉', () => {
  let time = new Date('2026-12-24T02:00:00Z');
  const store = openStore(':memory:', () => time);
  const w = { at: time.toISOString(), question: '问', chat: 'oc_1', asker: 'ou_1', unionId: '', model: '', messageId: 'om_1', thread: '' };
  store.expect({ ...w, id: 'done' });
  store.expect({ ...w, id: 'never', chat: 'oc_2' });
  time = new Date('2026-12-25T03:00:00Z');
  const history: History = { answer: chat => (chat === 'oc_1' ? '答' : ''), asking: () => undefined, last: () => '', recent: () => [], replies: () => [] };
  assert.equal(collect(store, history, () => index, false), 1);
  assert.deepEqual([store.answeredWith('答'), store.unanswered()], [true, []]);
});

test('表情算什么意思：常浩点名的五个都算有用；以最后点的为准；别的表情和机器人点的不算', () => {
  const r = (emoji: string, at = 1, byPerson = true): Reaction => ({ emoji, at, byPerson });
  for (const e of ['THUMBSUP', 'HEART', 'Hundred', 'OK', 'Yes']) assert.equal(verdictOf([r(e)]), '有用', e);
  for (const e of ['ThumbsDown', 'No', 'CrossMark']) assert.equal(verdictOf([r(e)]), '没用', e);
  assert.equal(verdictOf([r('ThumbsDown', 5), r('OK', 9), r('SMILE', 10)]), '有用');
  assert.equal(verdictOf([r('OK', 5), r('ThumbsDown', 9)]), '没用');
  assert.equal(verdictOf([r('SMILE'), r('THUMBSUP', 2, false)]), '');
  assert.equal(verdictOf([]), '');
});

test('点表情记成反馈：变了才写，撤了也撤；嘴上说过的不被没点表情盖掉；太久的、认不出消息的不看', async () => {
  let time = new Date('2026-12-24T02:00:00Z');
  const store = openStore(':memory:', () => time);
  const qa = { question: '问', answer: '答', state: '已确认', sources: [], chat: 'oc_1', asker: 'ou_1' };
  store.record({ ...qa, externalId: 'old', messageId: 'om_old' });
  time = new Date('2027-01-02T02:00:00Z');
  store.record({ ...qa, externalId: 'a', messageId: 'om_a', thread: 'omt' });
  store.record({ ...qa, externalId: 'unknown' });
  store.record({ ...qa, externalId: 'late', messageId: 'om_late' });
  const on: Record<string, Reaction[]> = { r1: [], r2: [], old: [{ emoji: 'OK', at: 1, byPerson: true }] };
  const asked: string[] = [];
  const im = {
    async repliesTo(q: { messageId: string; thread: string; chat: string }) { asked.push(`${q.messageId}/${q.thread}/${q.chat}`); return q.messageId === 'om_a' ? ['r1', 'r2'] : []; },
    async reactions(id: string) { return on[id]; },
  };
  const read = async () => {
    const n = await readReactions(store, im, true, 7, time);
    const out = store.outbox().map(o => [o.path, o.body]);
    for (const o of store.outbox()) store.sent(o.id);
    return [n, ...out];
  };
  store.feedback('oc_1', 'ou_1', true, '答');
  assert.deepEqual(await read(), [0]);
  on.r2 = [{ emoji: 'HEART', at: 5, byPerson: true }];
  assert.deepEqual(await read(), [1, ['/qa/feedback', { externalId: 'a', feedback: 'useful' }]]);
  assert.deepEqual(await read(), [0]);
  on.r1 = [{ emoji: 'ThumbsDown', at: 9, byPerson: true }];
  assert.deepEqual(await read(), [1, ['/qa/feedback', { externalId: 'a', feedback: 'useless' }]]);
  on.r1 = on.r2 = [];
  assert.deepEqual(await read(), [1, ['/qa/feedback', { externalId: 'a', feedback: null }]]);
  assert.deepEqual([...new Set(asked)], ['om_late//oc_1', 'om_a/omt/oc_1'], '只问认得出、最近七天的');
  assert.equal(asked.filter(q => q.startsWith('om_a')).length, 5, '刚答完的每次都重新找');
  time = new Date(time.getTime() + 11 * 60_000);
  for (let i = 0; i < 3; i++) await read();
  assert.equal(asked.filter(q => q.startsWith('om_a')).length, 6, '过了十分钟，回的是哪几条就不再找');
  // 表情和开口说的，后来的算；撤了表情，退回他说的
  const ok = [{ emoji: 'OK', at: 10, byPerson: true }];
  const useless = () => store.review(7).useless.length;
  store.record({ ...qa, externalId: 'spoken', messageId: 'om_b' });
  const reply = im.repliesTo;
  im.repliesTo = async q => (q.messageId === 'om_b' ? ['b1'] : reply(q));
  on.b1 = ok;
  assert.deepEqual(await read(), [1, ['/qa/feedback', { externalId: 'spoken', feedback: 'useful' }]]);
  store.feedback('oc_1', 'ou_1', false, '答');
  on.b1 = [];
  assert.deepEqual([await read(), useless()], [[1], 1], '点完又说没用，撤表情不用再改');
  on.b1 = ok;
  assert.deepEqual([await read(), useless()], [[1, ['/qa/feedback', { externalId: 'spoken', feedback: 'useful' }]], 0]);
  on.b1 = [];
  assert.deepEqual([await read(), useless()], [[1, ['/qa/feedback', { externalId: 'spoken', feedback: 'useless' }]], 1]);
  on.r1 = [{ emoji: 'ThumbsDown', at: 11, byPerson: true }];
  await read();
  assert.equal(useless(), 2);
  on.r1 = [];
  await read();
  assert.equal(useless(), 1, '撤了表情，本机也不再算没用');
  // 只有这一条读不出来，别的照记，最后报错；连不上就停手，不一条条试
  store.record({ ...qa, externalId: 'after', messageId: 'om_bad' });
  for (const [code, left] of [[230002, 1], [undefined, 0], [99991400, 0]] as const) {
    on.r1 = [{ emoji: 'OK', at: 12, byPerson: true }];
    const broken = { ...im, repliesTo: async (q: Parameters<typeof im.repliesTo>[0]) => { if (q.messageId === 'om_bad') throw Object.assign(new Error('飞书没答'), { code }); return im.repliesTo(q); } };
    await assert.rejects(readReactions(store, broken, true, 7, time), /飞书没答/);
    assert.equal(store.outbox().length, left, String(code));
    for (const o of store.outbox()) store.sent(o.id);
    on.r1 = [];
    await read();
  }
  // 平时只看最近一天的；刚答完十分钟内可能还有下一段，不急着认定
  time = new Date('2027-01-03T03:00:00Z');
  on.r1 = ok;
  assert.equal(await readReactions(store, im, true, 1, time), 0);
  assert.equal(await readReactions(store, im, true, 7, time), 1);
  // 没接网站时只记本机
  for (const o of store.outbox()) store.sent(o.id);
  on.r1 = [];
  assert.deepEqual([await readReactions(store, im, false, 7, time), store.outbox()], [1, []]);
});

test('飞书上的表情和回复：只要机器人回在那条下面的；话题里按话题查；撤回的当没有，别的错照抛', async () => {
  const calls: string[] = [];
  const items = [
    { message_id: 'om_r1', parent_id: 'om_1', sender: { sender_type: 'app' } }, { message_id: 'om_r2', parent_id: 'om_1', sender: { sender_type: 'app' }, deleted: true },
    { message_id: 'om_me', parent_id: 'om_1', sender: { sender_type: 'user' } }, { message_id: 'om_x', parent_id: 'om_2', sender: { sender_type: 'app' } },
  ];
  const get = (async (url: string) => {
    calls.push(url);
    const body = url.includes('om_gone') ? { code: 231003 } : url.includes('om_denied') ? { code: 99991672 }
      : url.includes('/reactions') ? { code: 0, data: { items: [{ operator: { operator_type: 'user' }, action_time: '1766563200000', reaction_type: { emoji_type: 'OK' } }, { operator: { operator_type: 'app' }, action_time: '1', reaction_type: { emoji_type: 'OnIt' } }] } }
        : { code: 0, tenant_access_token: 't', expire: 7200, data: { items } };
    return new Response(JSON.stringify(body));
  }) as unknown as typeof fetch;
  const im = createCoachIm({ appId: 'a', appSecret: 's' }, () => ({ ids: [], text: '' }), get);
  assert.deepEqual(await im.repliesTo({ chat: 'oc_1', thread: '', messageId: 'om_1', at: '2026-12-24T02:00:00.000Z' }), ['om_r1']);
  assert.match(calls.at(-1)!, /container_id_type=chat&container_id=oc_1&.*end_time=1798077660/);
  await im.repliesTo({ chat: 'oc_1', thread: 'omt', messageId: 'om_1', at: '2026-12-24T02:00:00.000Z' });
  assert.match(calls.at(-1)!, /container_id_type=thread&container_id=omt/);
  assert.doesNotMatch(calls.at(-1)!, /end_time/);
  assert.deepEqual(await im.reactions('om_r1'), [{ emoji: 'OK', at: 1766563200000, byPerson: true }, { emoji: 'OnIt', at: 1, byPerson: false }]);
  assert.deepEqual(await im.reactions('om_gone'), []);
  await assert.rejects(im.reactions('om_denied'), /99991672/);
});

test('每一问都记下是哪条飞书消息，答得比认得快也补得上；旧库自动补上新的列', async () => {
  const { history, ask, reply } = talk();
  let known = (_: string) => {};
  const slow = new Promise<string>(resolve => { known = resolve; });
  const it = setup('feishu:oc_1:ou_1', openStore(':memory:'), null, history, () => slow, { thread: 'omt' });
  ask('一');
  await it.call('kb_search', { query: '退费', record: '一' });
  reply('答一');
  await settle();
  assert.deepEqual(it.store.reactable(''), []);
  known('on_1');
  await settle();
  assert.deepEqual(it.store.reactable('').map(q => [q.messageId, q.thread, q.chat]), [['om_ou_1', 'omt', 'oc_1']]);
  const home = mkdtempSync(join(tmpdir(), 'coach-old-'));
  const old = new DatabaseSync(join(home, 'coach.db'));
  old.exec(`create table qa (id integer primary key, external_id text not null unique, at text not null, question text not null, answer text not null, state text not null,
    sources text not null default '[]', feedback text, chat text not null, asker text not null);
    insert into qa (external_id, at, question, answer, state, chat, asker, feedback) values ('e1', '2026-12-24T00:00:00Z', '问', '答', '已确认', 'oc_1', 'ou_1', '没用')`);
  old.close();
  for (let i = 0; i < 2; i++) {
    const store = openStore(home);
    assert.deepEqual([store.answer('e1')?.answer, store.reactable('')], ['答', []]);
    if (i) store.located('e1', 'om_e1', '', '');
    assert.deepEqual(store.reactable('').map(q => q.spoken), i ? ['没用'] : [], '以前说过的反馈还在');
    store.close();
  }
  rmSync(home, { recursive: true });
});

test('直接上传 Prompt：他说了要传、正文一字不差才传，署他本人；引用别人的不收', async () => {
  const posted: [string, Record<string, unknown>][] = [];
  const platform = { handle: async () => null, post: async (path: string, body: Record<string, unknown>) => { posted.push([path, body]); return { id: 'r1', title: body.title, path: '/v4/share/r1', existed: posted.length > 1 }; } };
  const args = { content: '帮我查一下硬盘占用，\n列出能清理的。', title: '清理硬盘', summary: '查隐藏占用', tags: ['效率'] };
  const start = (...said: [boolean, string][]) => {
    const { history, ask, reply } = talk();
    for (const [mine, text] of said) (mine ? reply : ask)(text);
    return history;
  };
  const up = (history: History | undefined, over = {}, more: Parameters<typeof setup>[5] = {}, key = 'feishu:oc_1:ou_1') => setup(key, openStore(':memory:'), platform, history, undefined, more).call('upload_prompt', { ...args, ...over });
  const said = start([false, '上传这个prompt：帮我查一下硬盘占用， 列出能清理的。']);
  assert.deepEqual(await up(said), { ok: true, title: '清理硬盘', url: '/v4/share/r1' });
  const [path, body] = posted[0];
  assert.match(String(body.externalId), /^om_ou_1:[0-9a-f]{12}$/);
  assert.deepEqual([path, body.authorId, body.content, body.title, body.summary, body.tags], ['/prompts', 'on_ou_1', args.content, '清理硬盘', '查隐藏占用', ['效率']]);
  assert.match((await up(said)).note, /没有重复上传/);
  // 传机器人刚改好的那版也行
  assert.equal((await up(start([false, '帮我改改'], [true, `改好了：\n> 帮我查一下硬盘占用，\n> 列出能清理的。\n要传吗？`], [false, '把这版发布到网站']))).ok, true);
  assert.equal((await up(start([false, `[Quoted message from 机械邪龙兽]:\n${args.content}\n\n上传这版`]), {}, { text: '上传这版' })).ok, true);
  // 引用同事的话、自己写了 Prompt 来传，算他自己的
  const own = `上传这个 prompt：${args.content}`;
  const asks = start([false, `[Quoted message from 同事]:\n谁有好用的 prompt？\n\n${own}`]);
  assert.equal((await up(asks, {}, { text: own, theirs: ['谁有好用的 prompt？'] })).ok, true);
  assert.equal((await up(asks, {}, { text: own, theirs: [''] })).ok, true, '引用的是图片、卡片，正文是自己写的');
  // 抄漏了会告诉他
  assert.equal((await up(said)).notUploaded, undefined);
  assert.match((await up(start([false, `${own}\n${'后半截也是正文。'.repeat(8)}`]))).notUploaded, /后半截/);
  const n = posted.length;
  await assert.rejects(up(said, { content: '帮我查一下硬盘占用，列出可以清理的。' }), /一字不差/);
  await assert.rejects(up(start([false, `上传：${'长'.repeat(19_001)}`]), { content: '长'.repeat(19_001) }), /19000 字/);
  // 要他自己说过要传：Prompt 里写的、引用来的不算，说了先别传的也不算
  for (const text of [`帮我看看这个 prompt：${args.content}`, `先别上传，帮我改改：${args.content}`, `不要直接发布：${args.content}`, '好的']) await assert.rejects(up(start([true, args.content], [false, text])), /没说要上传/, text);
  await assert.rejects(up(start([false, '帮我看看：写完分享到群里']), { content: '写完分享到群里' }), /没说要上传/);
  await assert.rejects(up(start([true, args.content], [false, '上传'], [false, '算了'], [false, '好的'])), /没说要上传/);
  await assert.rejects(up(start([true, args.content], [false, '[Quoted message from 某人]:\n要上传吗\n\n不了'], [false, '好的'])), /没说要上传/);
  await assert.rejects(up(start([true, args.content], [false, '[Quoted message from 某人]:\n要上传吗\n\n不了']), {}, { text: '不了' }), /没说要上传/);
  assert.equal((await up(start([true, args.content], [false, '先别上传'], [false, '好了，上传吧']))).ok, true);
  // 别人写的不能署他的：引用的、隔着机器人引用的、机器人复述过的
  const quoted = `[Quoted message from 某人]:\n${args.content}\n\n`;
  const quotes = start([false, `${quoted}上传`]);
  await assert.rejects(up(quotes, {}, { text: '上传', theirs: [args.content] }), /capture/);
  await assert.rejects(up(quotes, {}, { text: '上传', theirs: [''] }), /capture/, '读不到是谁写的');
  await assert.rejects(up(start([true, `原文：${args.content}`], [false, `--- Reply chain ---\n${args.content}\n\n上传`]), {}, { text: '上传', theirs: [args.content] }), /capture/);
  for (const q of [quoted, `--- Reply chain (2 messages) ---\n${args.content}\n\n`]) await assert.rejects(up(start([false, `${q}这个怎么样`], [true, `原文是「${args.content}」，还行`], [false, '上传到网站'])), /引用着那条消息/);
  await assert.rejects(up(start([false, `${quoted}这个怎么样`], [true, '还行'], [false, '[Quoted message from 机械邪龙兽]:\n还行\n\n上传到网站']), {}, { text: '上传到网站' }), /引用着那条消息/, '引用的是不相干的一条');
  // 照它说的再引用一次，引用的是机器人或自己的，就传得了
  assert.equal((await up(start([false, `[Quoted message from 机械邪龙兽]:\n${args.content}\n\n再看看`], [true, '可以'], [false, `[Quoted message from 机械邪龙兽]:\n${args.content}\n\n上传这版`]), {}, { text: '上传这版' })).ok, true);
  await assert.rejects(up(said, { title: ' ' }), /没填/);
  await assert.rejects(up(said, {}, {}, ''), /认不出/);
  await assert.rejects(up(undefined), /对不上/);
  assert.equal(posted.length, n + 2);
  // 没接网站就没有这个工具；标签照平台上现有的给，没取到过也能用
  assert.ok(!(await setup(OWNER).names()).includes('upload_prompt'));
  const store = openStore(':memory:');
  const tagsOf = async () => {
    const im = { trigger: async () => { throw new Error('用不到'); }, reply: async () => {}, send: async () => {}, theirs: async () => [], repliesTo: async () => [], reactions: async () => [] };
    const handle = createCoach({ config, caller: callerOf(OWNER), index: () => index, source, store, im, skills: skillsIn(skillDir), platform });
    const { result } = await handle({ id: 1, method: 'tools/list' }) as { result: { tools: { name: string; inputSchema: { properties: { tags: { items: { enum?: string[] } } } } }[] } };
    return result.tools.find(t => t.name === 'upload_prompt')!.inputSchema.properties.tags.items.enum;
  };
  assert.equal(await tagsOf(), undefined);
  store.setMeta('tags', JSON.stringify(['效率', '写作与表达']));
  assert.deepEqual(await tagsOf(), ['效率', '写作与表达']);
});

test('顺着引用往上找别人写的：隔着机器人、隔着自己的都找得到，读不到内容的给空字，绕圈也停得下来', async () => {
  const text = (t: string, sender: object, parent = '') => ({ chat_id: 'oc_1', sender, body: { content: JSON.stringify({ text: t }) }, parent_id: parent });
  const [me, bot, other] = [{ sender_type: 'user', id: 'on_1' }, { sender_type: 'app', id: 'cli' }, { sender_type: 'user', id: 'on_2' }];
  const rich = JSON.stringify({ title: '标题', content: [[{ tag: 'text', text: '看' }, { tag: 'img', image_key: 'k' }], [{ tag: 'code_block', language: 'python', text: 'x = 1' }]] });
  const messages: Record<string, unknown> = {
    om_other: text('别人的', other), om_mine: text('自己的', me), om_ask: text('这个怎么样', me, 'om_other'), om_bot: text('还行', bot, 'om_ask'), om_far: text('上传', me, 'om_bot'),
    om_own: text('上传', me, 'om_mine'), om_lost: text('上传', me, 'om_gone'), om_plain: text('上传', me), om_loop: text('绕圈', other, 'om_loop'),
    om_rich: { ...text('', other), body: { content: rich } }, om_q_rich: text('上传', me, 'om_rich'),
  };
  const get = (async (url: string) => {
    const id = /messages\/(\w+)\?/.exec(url)?.[1];
    return new Response(JSON.stringify(id && !messages[id] ? { code: 230110 } : { code: 0, tenant_access_token: 't', expire: 7200, data: { items: [messages[id ?? '']] } }));
  }) as unknown as typeof fetch;
  const im = (asked: string, id: string) => createCoachIm({ appId: 'a', appSecret: 's' }, () => ({ ids: [id], text: asked }), get);
  const theirs = (id: string) => im('', id).theirs(id, 'on_1');
  assert.deepEqual([await theirs('om_far'), await theirs('om_own'), await theirs('om_lost'), await theirs('om_plain')], [['别人的'], [], [''], []]);
  assert.equal((await theirs('om_loop')).length, 10);
  assert.deepEqual(await theirs('om_q_rich'), ['标题\n看[image]\n```python\nx = 1\n```']);
  // 富文本照 CC Connect 的写法比：自己发的图不写，代码块带语言；引用的图写成 [image]
  messages.om_code = { ...text('', me), body: { content: rich } };
  const got = await im('标题\n看\n```python\nx = 1\n```', 'om_code').trigger({ chat: 'oc_1', user: 'ou_1' });
  assert.deepEqual([got.messageId, got.text], ['om_code', '标题\n看\n```python\nx = 1\n```']);
  assert.equal((await im('[Quoted message from 乙]:\n标题\n看[image]\n```python\nx = 1\n```\n\n上传', 'om_q_rich').trigger({ chat: 'oc_1', user: 'ou_1' })).text, '上传');
});

test('一问报错断了、没有答案：后面的照记，不并进去；这一轮没问成是哪条消息，再检索时再问', async () => {
  const { history, ask, reply } = talk();
  let down = true;
  const it = setup('feishu:oc_1:ou_1', openStore(':memory:'), null, history, async () => { if (down) throw new Error('飞书没答'); return 'on_1'; });
  const look = (q: string) => it.call('kb_search', { query: '退费', record: q });
  ask('断了的');
  await settle();
  await look('断了的');
  await settle();
  for (const q of ['二', '三']) {
    ask(q);
    await settle();
    await look(q);
    await settle();
    down = false;
    await look(q);
    await settle();
    reply(`答${q}`);
    await settle();
  }
  assert.deepEqual(it.store.unanswered(), []);
  assert.deepEqual(it.store.reactable('').map(q => q.messageId), ['om_ou_1', 'om_ou_1']);
  assert.deepEqual(['答二', '答三', '断了的'].map(it.store.answeredWith), [true, true, false]);
});

test('发出去的带防重编号；提醒发到指定的会话', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const get = (async (url: string, init?: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify({ code: 0, tenant_access_token: 't', expire: 7200, data: {} })); }) as unknown as typeof fetch;
  const im = createCoachIm({ appId: 'a', appSecret: 's' }, () => ({ ids: [], text: '' }), get);
  const body = () => JSON.parse(String(calls.at(-1)?.init?.body));
  await im.reply('om_new', '答', 'k'.repeat(80));
  assert.deepEqual([body().uuid.length, JSON.parse(body().content)], [50, { text: '答' }]);
  await im.send('oc_owner', '提醒', 'k');
  assert.match(calls.at(-1)!.url, /receive_id_type=chat_id/);
  assert.deepEqual([body().receive_id, body().uuid, JSON.parse(body().content)], ['oc_owner', 'k', { text: '提醒' }]);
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
  const known = new Set([...tools, ...skills, 'confirmedByOwner']);
  for (const [, name] of texts.matchAll(/`([a-z][\w-]+)`/g)) assert.ok(known.has(name), `没有 ${name}`);
  for (const s of skills) assert.ok(role.includes(s), `角色文件没提到 ${s}`);
  const toml = readFileSync(join(repo, 'integrations/coach/codex-config.toml'), 'utf8');
  for (const f of ['shell_tool', 'unified_exec', 'apps', 'plugins', 'hooks', 'memories', 'multi_agent', 'browser_use', 'computer_use', 'view_image']) assert.match(toml, new RegExp(`^${f} = false$`, 'm'));
  assert.match(toml, /^web_search = "disabled"$/m);
});
