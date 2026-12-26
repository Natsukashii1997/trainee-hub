// AI 任务、设置、AI 助手，以及效果样例截图和包内文件清单（issue #132）：连真测试库，写法同 resources.test.ts。CLI 用替身。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { check, createWorker, type Run, sandboxProfile } from './aiWorker.ts';
import { createSession, SESSION_COOKIE, upsertMember } from './session.ts';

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
const report = (codex = true, claude = false, over: Obj = {}) =>
  call(null, '/agent/ai/next', 'POST', { executors: { codex: { ok: codex, detail: codex ? '' : '额度用尽', checkedAt: at() }, claude: { ok: claude, detail: claude ? '' : '没有登录', checkedAt: at() } }, ...over });
const PROMPT = { feature: 'prompt_vars', content: '分析 2026 年第三季度的经营，写给{{读者}}。' };
const VARS = { variables: [{ text: '2026 年第三季度', name: '时间', multiline: false, required: true }] };

test('没人改过时，默认执行方是 Claude，五个功能都跟随默认', async () => {
  const { body } = await call('admin', '/admin/ai');
  assert.equal(body.byDefault, 'claude');
  assert.deepEqual(body.features.map((f: Obj) => f.id).sort(), ['batch', 'classify', 'demo', 'projects', 'prompt_vars', 'skill_info', 'wiki']);
  assert.ok(body.features.every((f: Obj) => f.executor === null && f.backup === null));
});

describe('AI 任务', () => {
  beforeEach(async () => {
    await pool.query('update resource_version set ai_task_id = null');
    await pool.query('update resource set tags_ai_task_id = null');
    await pool.query('delete from ai_task');
    await pool.query('delete from ai_executor');
    await pool.query(`update ai_setting set executor = case when feature = 'default' then 'codex' end, backup = null`);
  });

  test('助手不在线、执行方用不了：说明原因，不排任务；要登录，设置只给管理者', async () => {
    const off = await call('alice', '/ai/tasks', 'POST', PROMPT);
    assert.deepEqual([off.status, off.body.error], [503, 'AI 助手不在线。可以先自己填']);
    await report(false);
    assert.match((await call('admin', '/ai/tasks', 'POST', PROMPT)).body.error, /Codex 用不了：额度用尽。.*「AI 接入」/);
    assert.equal((await call('alice', '/ai')).body.features.prompt_vars.problem, 'Codex 用不了：额度用尽');
    await report();
    await pool.query(`update ai_executor set seen_at = now() - interval '2 minutes'`);
    assert.equal((await call('alice', '/ai')).body.features.skill_info.problem, 'AI 助手不在线');
    assert.equal((await call('alice', '/admin/ai')).status, 403);
    await report(false);
    assert.deepEqual((await call('admin', '/admin/ai')).body.executors.map((e: Obj) => e.problem), ['没有登录', '额度用尽']);
    assert.equal((await fetch(`${base}/api/v4/ai`)).status, 401);
    assert.equal((await pool.query('select 1 from ai_task')).rowCount, 0);
  });

  test('走完一次：取到的提示里有正文；结果只留对得上原文的；正文做完就清；别人看不到', async () => {
    await report();
    const { id } = (await call('alice', '/ai/tasks', 'POST', PROMPT)).body;
    assert.equal((await call('alice', '/ai/tasks', 'POST', PROMPT)).status, 409);
    assert.equal((await report(true, false, { busy: true })).body.task, null);
    const { task } = (await report()).body;
    assert.deepEqual([task.id, task.executor], [id, 'codex']);
    assert.ok(task.prompt.includes(PROMPT.content));
    assert.equal((await report()).body.task, null);
    const output = { variables: [...VARS.variables, { text: '正文里没有的', name: '假的', multiline: false, required: false }, { text: '读者', name: '人', multiline: false, required: false }, { text: '经营', name: '坏{名}', multiline: false, required: false }] };
    assert.equal((await call(null, '/agent/ai/done', 'POST', { id, output, model: 'gpt-x' })).status, 200);
    const done = (await call('alice', `/ai/tasks/${id}`)).body.task;
    assert.deepEqual([done.status, done.result], ['done', VARS]);
    assert.deepEqual([done.trace.executor, done.trace.wanted, done.trace.model, done.trace.handover], ['codex', 'codex', 'gpt-x', '']);
    assert.equal((await call('bob', `/ai/tasks/${id}`)).status, 404);
    assert.equal((await pool.query('select input from ai_task')).rows[0].input, null);
    assert.equal((await call(null, '/agent/ai/done', 'POST', { id, output })).status, 404);
  });

  test('Skill 补全只留现有的标签；格式不对、等太久都算失败', async () => {
    await report();
    const ask = async () => (await call('alice', '/ai/tasks', 'POST', { feature: 'skill_info', skill: '---\nname: a\n---', files: ['SKILL.md'], needs: ['jq'] })).body.id;
    const first = await ask();
    assert.match((await report()).body.task.prompt, /jq/);
    await call(null, '/agent/ai/done', 'POST', { id: first, output: { usage: '适合……', tags: ['调研与分析', '没有的标签'] } });
    assert.deepEqual((await call('alice', `/ai/tasks/${first}`)).body.task.result, { usage: '适合……', tags: ['调研与分析'] });
    const second = await ask();
    await report();
    await call(null, '/agent/ai/done', 'POST', { id: second, output: '乱来' });
    assert.match((await call('alice', `/ai/tasks/${second}`)).body.task.error, /不合格式/);
    const third = await ask();
    await pool.query(`update ai_task set created_at = now() - interval '5 minutes' where id = $1`, [third]);
    const late = (await call('alice', `/ai/tasks/${third}`)).body.task;
    assert.deepEqual([late.status, late.error], ['failed', 'AI 助手太久没有回应，请重试']);
  });

  test('超长的文件名、使用说明正好从表情中间截断：照样排得上、存得下（#152）', async () => {
    await report();
    const asked = await call('alice', '/ai/tasks', 'POST', { feature: 'skill_info', skill: '---\nname: a\n---', files: [`${'长'.repeat(299)}😀.md`], needs: [] });
    assert.equal(asked.status, 201);
    await report();
    assert.equal((await call(null, '/agent/ai/done', 'POST', { id: asked.body.id, output: { usage: `${'说'.repeat(4999)}😀`, tags: [] } })).status, 200);
    assert.equal((await call('alice', `/ai/tasks/${asked.body.id}`)).body.task.result.usage, `${'说'.repeat(4999)}\ufffd`);
  });

  test('切换：下一次调用生效；没设备用不换家；设了备用只转一次，留痕写明原因', async () => {
    await report(true, true);
    const set = (body: Obj) => call('admin', '/admin/ai', 'PUT', body);
    assert.equal((await set({ feature: 'default', executor: 'claude' })).body.byDefault, 'claude');
    assert.equal((await call('alice', '/ai')).body.features.prompt_vars.executor, 'claude');
    const plain = (await call('alice', '/ai/tasks', 'POST', PROMPT)).body.id;
    assert.equal((await report(true, true)).body.task.executor, 'claude');
    await call(null, '/agent/ai/done', 'POST', { id: plain, error: '额度用尽' });
    assert.deepEqual([(await call('alice', `/ai/tasks/${plain}`)).body.task.error, (await report(true, true)).body.task], ['额度用尽', null]);

    await set({ feature: 'prompt_vars', executor: null, backup: 'codex' });
    const { id } = (await call('alice', '/ai/tasks', 'POST', PROMPT)).body;
    await report(true, true);
    await call(null, '/agent/ai/done', 'POST', { id, error: '额度用尽' });
    assert.equal((await report(true, true)).body.task.executor, 'codex');
    await call(null, '/agent/ai/done', 'POST', { id, output: VARS, model: 'gpt-x' });
    const { trace } = (await call('alice', `/ai/tasks/${id}`)).body.task;
    assert.deepEqual([trace.executor, trace.wanted, trace.handover], ['codex', 'claude', '额度用尽']);
    // 一开始就用不了的，直接排给备用
    await report(true, false);
    await call('alice', '/ai/tasks', 'POST', PROMPT);
    assert.equal((await report(true, false)).body.task.executor, 'codex');
    for (const bad of [{ feature: 'default' }, { feature: 'x' }, { feature: 'prompt_vars', executor: 'codex', backup: 'codex' }, { feature: 'prompt_vars', executor: 'gpt' }]) assert.equal((await set(bad)).status, 400);
  });

  test('自动归类：只留现有标签；内容又改了，没开始的旧任务作废，正在做的不挡新的；不占其他功能的名额（#158）', async () => {
    await report();
    const ask = async (content: string) => call('alice', '/ai/tasks', 'POST', { feature: 'classify', type: 'prompt', title: '', content });
    assert.equal((await call('alice', '/ai/tasks', 'POST', { feature: 'classify', type: 'prompt', content: ' ' })).status, 400);
    const old = (await ask('旧内容')).body.id;
    const next = (await ask('把销售数据做成周报')).body.id;
    assert.match((await call('alice', `/ai/tasks/${old}`)).body.task.error, /内容又改了/);
    const { task } = (await report()).body;
    assert.equal(task.id, next);
    assert.ok(task.prompt.includes('把销售数据做成周报') && task.prompt.includes('\n- 调研与分析：从资料和数据里得出结论'));
    assert.equal((await ask('正在做的时候又改了')).status, 201);
    assert.equal((await call('alice', '/ai/tasks', 'POST', PROMPT)).status, 201);
    await call(null, '/agent/ai/done', 'POST', { id: next, output: { tags: ['调研与分析', '编的标签', '调研与分析', '写作与表达'] }, model: 'gpt-x' });
    assert.deepEqual((await call('alice', `/ai/tasks/${next}`)).body.task.result, { title: '', summary: '', tags: ['调研与分析', '写作与表达'], blanks: [] });
  });

  test('标签和归类结果一样才记成 AI 归的；自己改过、别人的任务都不算；之后改了标签就清掉（#158）', async () => {
    await report();
    const { id } = (await call('alice', '/ai/tasks', 'POST', { feature: 'classify', type: 'prompt', content: '做周报' })).body;
    await report();
    await call(null, '/agent/ai/done', 'POST', { id, output: { tags: ['调研与分析', '写作与表达'] }, model: 'gpt-x' });
    const make = async (who: string, tags: string[]) => (await call(who, '/resources', 'POST', { type: 'prompt', title: '周报', summary: '', tags, content: '做周报', tagsTaskId: id })).body.resource;
    const mine = await make('alice', ['写作与表达', '调研与分析']);
    assert.deepEqual([mine.tagsAi.executor, mine.tagsAi.model], ['codex', 'gpt-x']);
    assert.equal((await make('alice', ['调研与分析'])).tagsAi, null);
    assert.equal((await make('bob', ['调研与分析', '写作与表达'])).tagsAi, null);
    const edit = async (over: Obj) => (await call('alice', `/resources/${mine.id}/edit`, 'POST', { title: '周报', summary: '改介绍', tags: ['调研与分析', '写作与表达'], original: false, ...over })).body.resource.tagsAi;
    assert.equal((await edit({})).model, 'gpt-x');
    assert.equal(await edit({ tags: ['调研与分析'] }), null);
  });

  test('批量归类：按第几条对回去，漏的给空的，只留现有标签；条数、空正文要查；新的一批顶掉没开始的旧一批（#176）', async () => {
    await report();
    const ask = (items: unknown) => call('alice', '/ai/tasks', 'POST', { feature: 'batch', items });
    assert.match((await ask([])).body.error, /1 到 30 条/);
    assert.equal((await ask(Array.from({ length: 31 }, () => ({ content: '甲' })))).status, 400);
    assert.match((await ask([{ content: '甲' }, { content: ' ' }])).body.error, /第 2 条的正文/);
    const old = (await ask([{ content: '旧的' }])).body.id;
    const { id } = (await ask([{ title: '周报', content: '甲'.repeat(50000) }, { content: '乙' }, { content: '丙' }])).body;
    assert.match((await call('alice', `/ai/tasks/${old}`)).body.task.error, /内容又改了/);
    const { task } = (await report()).body;
    assert.equal(task.id, id);
    // 整批一共给 AI 看 60000 字，每条平分
    assert.equal(task.prompt.match(/甲/g).length, 20000);
    assert.match(task.prompt, /标题：周报\n正文：/);
    await call(null, '/agent/ai/done', 'POST', { id, model: 'm', output: { items: [{ no: 3, title: '丙名', name_line: true, tags: ['调研与分析', '没有的'] }, { no: 1, title: '周报', summary: '改成三段。', name_line: false, tags: ['写作与表达'] }] } });
    assert.deepEqual((await call('alice', `/ai/tasks/${id}`)).body.task.result, { items: [
      { title: '周报', summary: '改成三段', nameLine: false, tags: ['写作与表达'], blanks: [] }, { title: '', summary: '', nameLine: false, tags: [], blanks: [] }, { title: '丙名', summary: '', nameLine: true, tags: ['调研与分析'], blanks: [] }] });
    const empty = (await ask([{ content: '甲' }])).body.id;
    await report();
    await call(null, '/agent/ai/done', 'POST', { id: empty, model: 'm', output: { items: [] } });
    assert.match((await call('alice', `/ai/tasks/${empty}`)).body.task.error, /不合格式/);
  });

  test('Prompt 归类时一起给标题、介绍和占位的名字；只换程序找出来的占位，Skill 还是只有标签（#176）', async () => {
    await report();
    const content = '分析最近XX天的 PR，发给[负责人]。\n【角色】你是XX公司的员工\n见 [文档](https://a.b)，XXL 码，{{城市}}';
    const { id } = (await call('alice', '/ai/tasks', 'POST', { feature: 'classify', type: 'prompt', title: '', content })).body;
    const { task } = (await report()).body;
    assert.deepEqual(task.schema.required, ['title', 'summary', 'tags', 'blanks']);
    for (const line of ['1. 分析最近〔XX〕天的 PR，', '2. 分析最近XX天的 PR，发给〔[负责人]〕。', '〔【角色】〕', '4. ']) assert.ok(task.prompt.includes(line), line);
    assert.ok(!task.prompt.includes('5. '));
    await call(null, '/agent/ai/done', 'POST', { id, model: 'm', output: { title: '近期 PR 分析', summary: '找出最慢的几个。', tags: ['调研与分析'],
      blanks: [{ no: 1, name: '天数', multiline: false }, { no: 2, name: '负责人', multiline: false }, { no: 3, name: '', multiline: false }, { no: 4, name: '坏{名}', multiline: false }, { no: 9, name: '没有这处', multiline: false }] } });
    const { result } = (await call('alice', `/ai/tasks/${id}`)).body.task;
    assert.deepEqual(result, { title: '近期 PR 分析', summary: '找出最慢的几个', tags: ['调研与分析'], blanks: [{ at: 4, text: 'XX', name: '天数', multiline: false }, { at: content.indexOf('[负责人]'), text: '[负责人]', name: '负责人', multiline: false }] });
    // 正文里的空是这次任务标的，版本上写明；别人的任务编号不收
    const made = async (who: string) => call(who, '/resources/batch', 'POST', { tagsTaskId: '', items: [{ title: '近期 PR 分析', summary: '找出最慢的几个', tags: ['调研与分析'], content: '分析最近{{天数}}天的 PR', aiTaskId: id }] });
    const { body: { resource } } = await call('alice', `/resources/${(await made('alice')).body.ids[0]}`);
    assert.deepEqual([resource.summary, resource.version.ai.model], ['找出最慢的几个', 'm']);
    assert.equal((await made('bob')).status, 400);
    const skill = (await call('alice', '/ai/tasks', 'POST', { feature: 'classify', type: 'skill', content: '做周报 XX' })).body.id;
    assert.deepEqual((await report()).body.task.schema.required, ['tags']);
    await call(null, '/agent/ai/done', 'POST', { id: skill, model: 'm', output: { tags: ['调研与分析'] } });
    assert.deepEqual((await call('alice', `/ai/tasks/${skill}`)).body.task.result, { tags: ['调研与分析'] });
  });

  test('一次录入多条 Prompt：都上架、顺序和贴的一样、标签记着是 AI 归的；有一条不行就都不录（#176）', async () => {
    await report();
    const { id } = (await call('alice', '/ai/tasks', 'POST', { feature: 'batch', items: [{ content: '甲' }, { content: '乙' }] })).body;
    await report();
    await call(null, '/agent/ai/done', 'POST', { id, model: 'm', output: { items: [{ no: 1, title: '甲名', name_line: false, tags: ['调研与分析'] }, { no: 2, title: '乙名', name_line: false, tags: ['写作与表达'] }] } });
    const put = (items: unknown, who = 'alice') => call(who, '/resources/batch', 'POST', { items, tagsTaskId: id });
    const [a, b, c] = [{ title: '甲名', tags: ['调研与分析'], paint: 'sky', content: '甲', tagsAt: 0 }, { title: '乙名', tags: ['写作与表达'], paint: 'ink', content: '乙\n1. 步骤', tagsAt: 1 }, { title: '丙名', tags: ['调研与分析'], content: '丙', tagsAt: 1 }];
    const count = async () => (await pool.query('select count(*)::int as n from resource')).rows[0].n;
    const before = await count();
    for (const [items, why] of [[[], /1 到 30 条/], [[a, { ...b, title: '' }], /^第 2 条：标题不能为空/], [[a, { ...b, content: ' ' }], /^第 2 条：正文不能为空/], [[a, { ...b, tags: ['没有的'] }], /没有「没有的」这个用途标签/],
      [[a, { ...b, tagsAt: 30 }], /^第 2 条：AI 归类的序号/], [[a, 'x'], /^第 2 条/]] as [unknown, RegExp][]) {
      const got = await put(items);
      assert.deepEqual([got.status, why.test(got.body.error)], [400, true], got.body.error);
    }
    assert.equal(await count(), before);
    const made = await put([a, b, c]);
    assert.equal(made.status, 201);
    const list = (await call('bob', '/resources')).body.resources.slice(0, 3);
    assert.deepEqual(list.map((r: Obj) => [r.id, r.title, r.paint, r.status]), [[made.body.ids[0], '甲名', 'sky', 'published'], [made.body.ids[1], '乙名', 'ink', 'published'], [made.body.ids[2], '丙名', null, 'published']]);
    const full = await Promise.all(made.body.ids.map((x: string) => call('bob', `/resources/${x}`)));
    assert.equal(full[1].body.resource.version.content, '乙\n1. 步骤');
    // 第三条的标签和第 2 条归类的结果不一样，算人选的
    assert.deepEqual(full.map(f => Boolean(f.body.resource.tagsAi)), [true, true, false]);
    // 别人的归类编号不算
    const other = await put([a], 'bob');
    assert.equal((await call('bob', `/resources/${other.body.ids[0]}`)).body.resource.tagsAi, null);
    assert.equal((await call('alice', '/resources/batch')).status, 405);
    await pool.query('update resource set tags_ai_task_id = null');
  });

  test('一小时最多 20 次', async () => {
    await report();
    await pool.query(`insert into ai_task (member_id, feature, wanted, executor, status, error, finished_at) select id, 'prompt_vars', 'codex', 'codex', 'failed', 'x', now() from member, generate_series(1, 20) where open_id = 'ou_bob'`);
    assert.equal((await call('bob', '/ai/tasks', 'POST', PROMPT)).status, 429);
  });

  test('存版本时记下用了哪次建议；别人的、没做完的、类型不对的不认', async () => {
    await report();
    const { id } = (await call('alice', '/ai/tasks', 'POST', PROMPT)).body;
    const input = { type: 'prompt', title: '季报', summary: '写季报', tags: [], content: '分析{{时间}}', exampleOutput: '样例', aiTaskId: id };
    assert.equal((await call('alice', '/resources', 'POST', input)).status, 400);
    await report();
    await call(null, '/agent/ai/done', 'POST', { id, output: VARS, model: 'gpt-x' });
    assert.equal((await call('bob', '/resources', 'POST', input)).status, 400);
    const made = (await call('alice', '/resources', 'POST', input)).body.resource;
    assert.deepEqual([made.version.ai.executor, made.version.ai.model], ['codex', 'gpt-x']);
    await call('alice', `/resources/${made.id}/versions`, 'POST', { content: '手写的' });
    assert.equal((await call('alice', `/resources/${made.id}`)).body.resource.version.ai, null);
  });
});

describe('AI 助手', () => {
  const HEALTHY: Run = async (command, args) => (command === 'claude' && args[0] === 'auth' ? { code: 0, out: '{"loggedIn":true}', err: '' } : { code: 0, out: '', err: '' });

  test('检查两家：没安装、没登录分开说', async () => {
    const run: Run = async command => (command === 'claude' ? { code: 1, out: '{"loggedIn":false}', err: '' } : { code: null, out: '', err: '没有安装' });
    const got = await check(run);
    assert.deepEqual([got.claude.ok, got.claude.detail, got.codex.ok, got.codex.detail], [false, '没有登录', false, '没有安装']);
  });

  test('接真后端走一遍：Codex 套着沙箱、关掉工具；Claude 不给工具；临时目录用完就删', async () => {
    await pool.query(`update ai_setting set executor = 'codex' where feature = 'default'`);
    const ran: { command: string; args: string[]; cwd: string; input: string }[] = [];
    const run: Run = async (command, args, o) => {
      if (o.input === '') return HEALTHY(command, args, o);
      ran.push({ command, args, cwd: o.cwd, input: o.input });
      if (command === 'claude') return { code: 0, out: JSON.stringify({ is_error: false, structured_output: VARS, modelUsage: { 'claude-x': {} } }), err: '' };
      await writeFile(args[args.indexOf('-o') + 1], JSON.stringify(VARS));
      return { code: 0, out: '', err: 'model: gpt-y\n' };
    };
    const turn = createWorker({ base, key, run });
    assert.equal(await turn(), false);
    for (const [who, executor, model] of [['alice', 'codex', 'gpt-y'], ['bob', 'claude', 'claude-x']]) {
      await pool.query(`delete from ai_task where status = 'failed'`);
      await call('admin', '/admin/ai', 'PUT', { feature: 'default', executor });
      const { id } = (await call(who, '/ai/tasks', 'POST', PROMPT)).body;
      assert.equal(await turn(), true);
      const { task } = (await call(who, `/ai/tasks/${id}`)).body;
      assert.deepEqual([task.status, task.trace.executor, task.trace.model], ['done', executor, model]);
    }
    const [codex, claude] = ran;
    assert.equal(codex.command, '/usr/bin/sandbox-exec');
    assert.ok(codex.args.includes('features.shell_tool=false') && codex.args.includes('--ignore-user-config'));
    assert.equal(claude.args[claude.args.indexOf('--tools') + 1], '');
    assert.ok(ran.every(r => r.input.includes(PROMPT.content) && !r.args.join(' ').includes(PROMPT.content) && !existsSync(r.cwd)));
  });

  test('沙箱：个人目录不让读，规则、配置、历史在例外之后再禁一次', () => {
    const lines = sandboxProfile('/Users/x').split('\n');
    assert.equal(lines[2], '(deny file-read-data (subpath "/Users/x"))');
    assert.equal(lines[3], '(allow file-read-data (subpath "/Users/x/.codex"))');
    assert.match(lines[4], /^\(deny .*AGENTS\|config\|history.*sessions/);
  });
});

/** 只有目录结构的 ZIP：文件都是空的 */
function zip(names: string[]): Buffer {
  const heads: Buffer[] = [];
  const dir: Buffer[] = [];
  let offset = 0;
  for (const n of names) {
    const name = Buffer.from(n);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    heads.push(local, name);
    dir.push(central, name);
    offset += 30 + name.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(names.length, 8);
  end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(Buffer.concat(dir).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...heads, ...dir, end]);
}

describe('效果样例截图、包内文件', () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const image = (who: string, path: string) => fetch(base + path, { headers: { cookie: cookies[who] } });

  test('只有截图也能上架；卡片和详情给地址；草稿的图别人看不到；发新版本能沿用', async () => {
    const input = { type: 'prompt', title: '海报', summary: '出海报', tags: [], content: '画', exampleImage: PNG.toString('base64') };
    const { id, version } = (await call('alice', '/resources', 'POST', input)).body.resource;
    assert.equal((await image('bob', version.exampleImage)).status, 404);
    assert.equal((await call('alice', `/resources/${id}/publish`, 'POST', {})).status, 200);
    const card = (await call('bob', '/resources?q=海报')).body.resources[0];
    assert.equal(card.exampleImage, `/api/v4/resources/${id}/versions/1/image`);
    const got = await image('bob', card.exampleImage);
    assert.deepEqual([got.headers.get('content-type'), got.headers.get('x-content-type-options')], ['image/png', 'nosniff']);
    assert.ok(Buffer.from(await got.arrayBuffer()).equals(PNG));
    await call('alice', `/resources/${id}/versions`, 'POST', { content: '画二', exampleImage: 'keep' });
    const kept = await image('bob', `/api/v4/resources/${id}/versions/2/image`);
    assert.ok(Buffer.from(await kept.arrayBuffer()).equals(PNG));
    // 沿用的不再存一份；接着沿用，指向的还是真存着图的第 1 版
    await call('alice', `/resources/${id}/versions`, 'POST', { content: '画二改', exampleImage: 'keep' });
    assert.equal((await call('bob', `/resources/${id}`)).body.resource.version.exampleImage, `/api/v4/resources/${id}/versions/3/image`);
    assert.equal((await call('bob', '/resources?q=海报')).body.resources[0].exampleImage, `/api/v4/resources/${id}/versions/3/image`);
    assert.equal((await call('bob', '/resources?q=海报')).body.resources[0].imageRatio, 1, '沿用的截图也给得出高宽比');
    assert.ok(Buffer.from(await (await image('bob', `/api/v4/resources/${id}/versions/3/image`)).arrayBuffer()).equals(PNG));
    // 只有沿用来的截图，没有文字样例，也算有效果样例
    const draft = (await call('alice', '/resources', 'POST', { ...input, title: '草稿图' })).body.resource.id;
    await call('alice', `/resources/${draft}/versions`, 'POST', { content: '改一改', exampleImage: 'keep' });
    assert.equal((await call('alice', `/resources/${draft}/publish`, 'POST', {})).status, 200);
    const stored = await pool.query('select v.no, octet_length(v.example_image) as size, f.no as source from resource_version v left join resource_version f on f.id = v.image_from where v.resource_id = $1 order by v.no', [id]);
    assert.deepEqual(stored.rows, [{ no: 1, size: PNG.length, source: null }, { no: 2, size: null, source: 1 }, { no: 3, size: null, source: 1 }]);
    await call('alice', `/resources/${id}/versions`, 'POST', { content: '画三', exampleOutput: '文字' });
    assert.equal((await call('bob', `/resources/${id}`)).body.resource.version.exampleImage, null);
    assert.equal((await image('bob', `/api/v4/resources/${id}/versions/4/image`)).status, 404);
  });

  test('不是图片的、太大的不收', async () => {
    const make = async (b: Buffer) => (await call('alice', '/resources', 'POST', { type: 'prompt', title: 'x', summary: 'x', content: 'x', exampleImage: b.toString('base64') })).body.error;
    assert.equal(await make(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), '截图只收 PNG、JPEG、WebP');
    assert.equal(await make(Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)])), '截图最大 3 MB');
  });

  test('Skill 详情列出包里的文件，不列目录和系统杂文件', async () => {
    const data = zip(['周报/', '周报/SKILL.md', '周报/scripts/a.py', '周报/.DS_Store', '__MACOSX/周报/._a']).toString('base64');
    const { version } = (await call('alice', '/resources', 'POST', { type: 'skill', title: '周报', summary: '写周报', package: { name: '周报.zip', data } })).body.resource;
    assert.deepEqual(version.package.files, ['周报/SKILL.md', '周报/scripts/a.py']);
  });
});
