// 知识库 Wiki：原料、AI 建议、确认后存页面、谁能看到什么。连真测试库，写法同 resources.test.ts。
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { createSession, SESSION_COOKIE, sha256hex, upsertMember } from './session.ts';

const url = process.env.TEST_DATABASE_URL;
const refused = checkTestUrl(url);
if (refused) throw new Error(`不清库，停止测试：${refused}`);

const TEST_LOCK = 5_320_002;
let pool: pg.Pool;
let lockClient: pg.PoolClient;
let server: ReturnType<typeof createApp>;
let base: string;
const cookies: Record<string, string> = {};
const KEY = `th_agent_${'a'.repeat(43)}`;
type Obj = Record<string, any>;

before(async () => {
  pool = createPool(url);
  lockClient = await pool.connect();
  const wrong = await checkConnectedTestDb(lockClient);
  if (wrong) throw new Error(`不清库，停止测试：${wrong}`);
  await lockClient.query('select pg_advisory_lock($1)', [TEST_LOCK]);
  await lockClient.query('drop schema public cascade; create schema public');
  await migrate(pool);
  for (const [who, isAdmin] of [['bob', false], ['admin', true]] as const) {
    const m = (await upsertMember(pool, { openId: `ou_${who}`, unionId: null, tenantKey: 't', name: who, avatarUrl: null }, isAdmin))!;
    cookies[who] = `${SESSION_COOKIE}=${encodeURIComponent(await createSession(pool, m.id))}`;
    if (isAdmin) await pool.query(`insert into agent_key (name, key_hash, created_by, purpose) values ('Mac', $1, $2, 'ai')`, [sha256hex(KEY), m.id]);
  }
  server = createApp(pool, { feishu: { config: null } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  await new Promise(resolve => server.close(resolve));
  await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
  lockClient.release();
  await pool.end();
});
beforeEach(() => pool.query('delete from wiki_page; delete from wiki_source; delete from ai_task'));

async function call(who: string | null, path: string, method = 'GET', body?: unknown): Promise<{ status: number; body: Obj }> {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(who === 'agent' ? { authorization: `Bearer ${KEY}` } : who ? { cookie: cookies[who] } : {}) };
  const res = await fetch(`${base}/api/v4${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as Obj };
}
const page = (over: Obj = {}) => ({ title: '怎样提问', topic: '方法', summary: '先说目标', content: '## 做法\n先说目标，再给材料。', publish: true, ...over });
const save = async (over: Obj = {}) => (await call('admin', '/knowledge/pages', 'POST', page(over))).body.page;
const source = async (over: Obj = {}) => (await call('admin', '/knowledge/sources', 'POST', { title: '提问笔记', url: '', content: '提问要先说目标，再给材料。', ...over })).body.id as string;
const titles = async (who: string, query = '') => ((await call(who, `/knowledge${query}`)).body.cards as Obj[]).map(c => c.title).sort();

describe('页面', () => {
  test('发布的都能看能搜（正文也搜得到），草稿只有管理者看得到；没登录看不了', async () => {
    const shown = await save();
    const draft = await save({ title: '没写完', topic: '杂项', publish: false });
    assert.deepEqual(await titles('bob'), ['怎样提问']);
    assert.deepEqual(await titles('bob', '?q=给材料'), ['怎样提问']);
    assert.deepEqual((await call('bob', '/knowledge/topics')).body.topics, [{ name: '方法', count: 1 }]);
    assert.equal((await call('bob', '/knowledge?status=draft')).status, 403);
    assert.deepEqual(await titles('admin', '?status=draft'), ['没写完']);
    assert.equal((await call('bob', `/knowledge/pages/${draft.id}`)).status, 404);
    assert.equal((await call('bob', `/knowledge/pages/${shown.id}`)).body.page.content, page().content);
    const found = (await call('bob', '/search?q=目标')).body;
    assert.deepEqual([(found.knowledge as Obj[]).map(k => k.title), found.knowledgeTotal], [['怎样提问'], 1]);
    assert.equal((await call(null, '/knowledge')).status, 401);
  });

  test('按主题筛选，能和关键词一起用', async () => {
    await save();
    await save({ title: '分支', topic: 'Git', content: '先说目标' });
    assert.deepEqual(await titles('bob', '?topic=Git'), ['分支']);
    assert.deepEqual(await titles('bob', `?topic=${encodeURIComponent('方法')}&q=${encodeURIComponent('目标')}`), ['怎样提问']);
    assert.deepEqual(await titles('bob', '?topic=没有'), []);
  });

  test('只有管理者能写；每存一次留一版；拿旧版本号来存不覆盖', async () => {
    for (const [path, method] of [['/knowledge/pages', 'POST'], ['/knowledge/sources', 'POST'], ['/knowledge/sources', 'GET']]) assert.equal((await call('bob', path, method, method === 'POST' ? page() : undefined)).status, 403);
    const p = await save();
    assert.equal((await call('bob', `/knowledge/pages/${p.id}`, 'PUT', page())).status, 403);
    const next = (await call('admin', `/knowledge/pages/${p.id}`, 'PUT', page({ content: '新正文', version: 1 }))).body.page;
    assert.deepEqual([next.version, next.content], [2, '新正文']);
    assert.equal((await call('admin', `/knowledge/pages/${p.id}`, 'PUT', page({ content: '旧窗口', version: 1 }))).status, 409);
    assert.deepEqual((await pool.query('select version, content from wiki_page_version order by version')).rows, [{ version: 1, content: page().content }, { version: 2, content: '新正文' }]);
  });

  test('标题不能重复、不能带方括号；空正文、编的来源不收，收不下时什么都不留', async () => {
    await save();
    assert.equal((await call('admin', '/knowledge/pages', 'POST', page())).status, 409);
    for (const over of [{ title: '[[x]]' }, { title: '新', content: ' ' }, { title: '新', sourceIds: ['没有这个'] }, { title: '新', publish: undefined }, { title: '新', aiTaskId: '没有' }]) assert.equal((await call('admin', '/knowledge/pages', 'POST', page(over))).status, 400);
    assert.deepEqual(await titles('admin'), ['怎样提问']);
  });

  test('[[标题]] 给出链接，指向草稿的只给管理者；成员只看得到有公开地址的来源', async () => {
    const draft = await save({ title: '草稿页', publish: false });
    const shown = await save({ title: '公开页' });
    const p = await save({ title: '总览', content: '见 [[公开页]]、[[草稿页]]、[[没有的]]', sourceIds: [await source(), await source({ title: '公开文章', url: 'https://example.com/a' })] });
    assert.deepEqual(p.links, { 公开页: shown.id, 草稿页: draft.id });
    assert.equal(p.sources.length, 2);
    const seen = (await call('bob', `/knowledge/pages/${p.id}`)).body.page;
    assert.deepEqual([seen.links, seen.sources], [{ 公开页: shown.id }, [{ title: '公开文章', url: 'https://example.com/a' }]]);
  });
});

describe('AI 整理', () => {
  const now = () => new Date().toISOString();
  const next = async () => (await call('agent', '/agent/ai/next', 'POST', { executors: { claude: { ok: true, checkedAt: now() }, codex: { ok: true, checkedAt: now() } } })).body.task as Obj;
  const suggest = (over: Obj = {}) => ({ pageId: '', title: '新页', topic: '方法', summary: '一句话', content: '正文', why: '原料讲了新东西', ...over });

  test('只有管理者能用；提示里有原料和相关页面；建议确认后才存，存的那一版记着是谁做的', async () => {
    await next();
    const old = await save();
    const sourceId = await source();
    assert.equal((await call('bob', '/ai/tasks', 'POST', { feature: 'wiki', sourceId })).status, 403);
    assert.equal((await call('admin', '/ai/tasks', 'POST', { feature: 'wiki', sourceId: 'x' })).status, 404);
    const { id } = (await call('admin', '/ai/tasks', 'POST', { feature: 'wiki', sourceId })).body;
    const task = await next();
    assert.ok(task.prompt.includes('提问要先说目标') && task.prompt.includes(old.id) && task.prompt.includes(old.content));
    await call('agent', '/agent/ai/done', 'POST', { id, model: 'claude-x', output: { pages: [suggest({ pageId: old.id, title: '怎样提问', content: '更新后的正文' })] } });
    const { result } = (await call('admin', `/ai/tasks/${id}`)).body.task;
    assert.deepEqual([result.pages.length, result.pages[0].pageId], [1, old.id]);
    assert.equal((await call('admin', `/knowledge/pages/${old.id}`)).body.page.content, old.content);
    const { pageId: _p, why: _w, ...fields } = result.pages[0];
    assert.equal(fields.version, 1);
    const saved = (await call('admin', `/knowledge/pages/${old.id}`, 'PUT', { ...fields, publish: true, sourceIds: [sourceId], aiTaskId: id })).body.page;
    assert.deepEqual([saved.content, saved.ai.executor, saved.ai.model, saved.sources[0].id], ['更新后的正文', 'claude', 'claude-x', sourceId]);
  });

  test('整理期间页面被改过：旧建议存不进去，不盖掉新内容', async () => {
    await next();
    const old = await save();
    const { id } = (await call('admin', '/ai/tasks', 'POST', { feature: 'wiki', sourceId: await source() })).body;
    await next();
    await call('admin', `/knowledge/pages/${old.id}`, 'PUT', page({ content: '刚手改的', version: 1 }));
    await call('agent', '/agent/ai/done', 'POST', { id, output: { pages: [suggest({ pageId: old.id, title: '怎样提问', content: '按旧正文写的' })] } });
    const { pageId, why: _w, ...fields } = (await call('admin', `/ai/tasks/${id}`)).body.task.result.pages[0];
    assert.equal((await call('admin', `/knowledge/pages/${pageId}`, 'PUT', { ...fields, publish: true, aiTaskId: id })).status, 409);
    assert.equal((await call('admin', `/knowledge/pages/${pageId}`)).body.page.content, '刚手改的');
  });

  test('没给过全文的页面不许更新；和别的页面重名、空的、多出来的都去掉', async () => {
    await next();
    await save();
    const sourceId = await source({ title: 'zzz', content: 'zzz' });
    const { id } = (await call('admin', '/ai/tasks', 'POST', { feature: 'wiki', sourceId })).body;
    await next();
    const pages = [suggest({ pageId: '编的', title: '怎样提问' }), suggest({ content: '' }), suggest({ pageId: '编的' }), suggest(), suggest({ title: '二' }), suggest({ title: '三' }), suggest({ title: '四' })];
    await call('agent', '/agent/ai/done', 'POST', { id, output: { pages } });
    const { result } = (await call('admin', `/ai/tasks/${id}`)).body.task;
    assert.deepEqual(result.pages.map((p: Obj) => [p.pageId, p.title]), [['', '新页'], ['', '二'], ['', '三']]);
    assert.equal(result.dropped, 4);
  });
});
