// 用途标签管理、搜索范围、翻页、GitHub 项目数据（issue #123）。连真测试库，写法同 resources.test.ts。
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { createProjects } from './projects.ts';
import { createSession, SESSION_COOKIE, upsertMember } from './session.ts';
import { checkTags } from './tags.ts';

const url = process.env.TEST_DATABASE_URL;
const refused = checkTestUrl(url);
if (refused) throw new Error(`不清库，停止测试：${refused}`);

const TEST_LOCK = 5_320_002;
let pool: pg.Pool;
let lockClient: pg.PoolClient;
let dir = '';
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};

async function addMember(key: string, isAdmin = false) {
  const m = (await upsertMember(pool, { openId: `ou_${key}`, unionId: null, tenantKey: 't', name: `成员${key}`, avatarUrl: null }, isAdmin))!;
  ids[key] = m.id;
  cookies[key] = `${SESSION_COOKIE}=${encodeURIComponent(await createSession(pool, m.id))}`;
}

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'trainee-hub-projects-'));
  pool = createPool(url);
  lockClient = await pool.connect();
  const wrong = await checkConnectedTestDb(lockClient);
  if (wrong) throw new Error(`不清库，停止测试：${wrong}`);
  await lockClient.query('select pg_advisory_lock($1)', [TEST_LOCK]);
  await lockClient.query('drop schema public cascade; create schema public');
  await migrate(pool);
  await addMember('alice');
  await addMember('bob');
  await addMember('admin', true);
});
after(async () => {
  await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
  lockClient.release();
  await pool.end();
  await rm(dir, { recursive: true });
});

type Body = Record<string, unknown>;
async function call(who: string | null, path: string, method = 'GET', body?: unknown): Promise<{ status: number; type: string; body: Body }> {
  const server = createApp(pool, { feishu: { config: null }, projects: createProjects(join(dir, 'projects.json')) });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const headers: Record<string, string> = {};
    if (who) headers.cookie = cookies[who];
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const type = res.headers.get('content-type') ?? '';
    return { status: res.status, type, body: (type.startsWith('application/json') ? await res.json() : {}) as Body };
  } finally {
    server.close();
  }
}

async function create(over: Body = {}, who = 'alice', publish = true) {
  const made = await call(who, '/api/v4/resources', 'POST', { type: 'prompt', title: '标题', summary: '介绍', tags: [], original: false, content: '正文', exampleOutput: '样例', ...over });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const { id } = made.body.resource as { id: string };
  if (publish) assert.equal((await call(who, `/api/v4/resources/${id}/publish`, 'POST', {})).status, 200);
  return id;
}
const tagsOf = async (id: string) => ((await call('admin', `/api/v4/resources/${id}`)).body.resource as { tags: string[] }).tags;
const names = async () => (await call('bob', '/api/v4/tags')).body.tags as string[];
const admin = (action: string, body: Body) => call('admin', `/api/v4/admin/tags${action}`, 'POST', body);
const find = async (query: string, who = 'bob') => {
  const r = await call(who, `/api/v4/resources?${new URLSearchParams(query)}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { ids: (r.body.resources as { id: string }[]).map(x => x.id), total: r.body.total as number };
};

describe('用途标签', () => {
  test('一开始是 PRD 的九个；全员能读，没登录不能；管理接口只给管理者', async () => {
    assert.deepEqual(await names(), ['AI 协作', '思考与决策', '编程与开发', '产品与设计', '调研与分析', '写作与表达', '品牌与营销', '办公与效率', '学习与生活']);
    assert.equal((await call(null, '/api/v4/tags')).status, 401);
    assert.equal((await call('bob', '/api/v4/admin/tags')).status, 403);
    for (const action of ['', '/rename', '/remove', '/order']) assert.equal((await call('bob', `/api/v4/admin/tags${action}`, 'POST', { name: '调研与分析' })).status, 403);
    assert.equal((await names()).length, 9);
  });

  test('新增：排在最后，马上能用；空的、太长的、重名的不收', async () => {
    const r = await admin('', { name: ' 留学业务 ' });
    assert.deepEqual((r.body.tags as Body[]).at(-1), { name: '留学业务', about: '', used: 0 });
    assert.deepEqual(await tagsOf(await create({ tags: ['留学业务'] })), ['留学业务']);
    assert.equal((await admin('', { name: '留学业务' })).status, 409);
    for (const name of ['', '  ', '字'.repeat(21), 3]) assert.equal((await admin('', { name } as Body)).status, 400);
  });

  test('改名：资源和筛选一起变，草稿也变；改成已有的名字不行', async () => {
    const id = await create({ tags: ['调研与分析', '编程与开发'] });
    const draft = await create({ tags: ['调研与分析'] }, 'alice', false);
    assert.equal((await admin('/rename', { from: '调研与分析', to: '数据与表格' })).status, 200);
    assert.deepEqual(await tagsOf(id), ['数据与表格', '编程与开发']);
    assert.deepEqual(await tagsOf(draft), ['数据与表格']);
    assert.equal((await names())[4], '数据与表格');
    assert.deepEqual((await find('tag=数据与表格')).ids, [id]);
    assert.equal((await call('bob', `/api/v4/resources?tag=${encodeURIComponent('调研与分析')}`)).status, 400);
    assert.equal((await admin('/rename', { from: '数据与表格', to: '编程与开发' })).status, 409);
    assert.equal((await admin('/rename', { from: '没有的', to: '新的' })).status, 404);
  });

  test('这一类放什么：每个都写了，能改、能清空，改名不丢；太长的不收', async () => {
    const about = async (name: string) => ((await call('admin', '/api/v4/admin/tags')).body.tags as { name: string; about: string }[]).find(t => t.name === name)?.about;
    assert.ok(((await call('admin', '/api/v4/admin/tags')).body.tags as { name: string; about: string }[]).filter(t => t.name !== '留学业务').every(t => t.about));
    assert.equal((await admin('/rename', { from: 'AI 协作', to: 'AI 协作', about: ' 让 AI\n更会干活 ' })).status, 200);
    assert.equal(await about('AI 协作'), '让 AI 更会干活');
    assert.equal((await admin('/rename', { from: 'AI 协作', to: '和 AI 协作' })).status, 200);
    assert.equal(await about('和 AI 协作'), '让 AI 更会干活');
    for (const bad of ['字'.repeat(201), 3, null]) assert.equal((await admin('/rename', { from: '和 AI 协作', to: '和 AI 协作', about: bad })).status, 400);
    assert.equal((await admin('/rename', { from: '和 AI 协作', to: 'AI 协作', about: '' })).status, 200);
    assert.equal(await about('AI 协作'), '');
  });

  test('哪些标签下有内容：按种类分开，只算已上架的', async () => {
    const used = async () => (await call('bob', '/api/v4/tags')).body.used as { prompt: string[]; skill: string[] };
    await admin('', { name: '空的类' });
    assert.ok(!(await used()).prompt.includes('空的类'));
    const id = await create({ tags: ['空的类'] }, 'alice', false);
    assert.ok(!(await used()).prompt.includes('空的类'));
    assert.equal((await call('alice', `/api/v4/resources/${id}/publish`, 'POST', {})).status, 200);
    assert.equal((await used()).prompt.filter(t => t === '空的类').length, 1);
    assert.ok(!(await used()).skill.includes('空的类'));
  });

  test('删除：在用的要选并入哪个，并入后不重复；没人用的直接删', async () => {
    const both = await create({ tags: ['产品与设计', '品牌与营销', '写作与表达'] });
    const one = await create({ tags: ['品牌与营销'] });
    const refusedRemove = await admin('/remove', { name: '品牌与营销' });
    assert.equal(refusedRemove.status, 409);
    assert.match(String(refusedRemove.body.error), /2 个资源/);
    assert.equal((await admin('/remove', { name: '品牌与营销', into: '品牌与营销' })).status, 400);
    assert.equal((await admin('/remove', { name: '品牌与营销', into: '没有的' })).status, 404);
    assert.deepEqual(await tagsOf(one), ['品牌与营销']);
    assert.equal((await admin('/remove', { name: '品牌与营销', into: '产品与设计' })).status, 200);
    assert.deepEqual(await tagsOf(both), ['产品与设计', '写作与表达']);
    assert.deepEqual(await tagsOf(one), ['产品与设计']);
    assert.equal((await admin('/remove', { name: '学习与生活' })).status, 200);
    assert.ok(!(await names()).includes('学习与生活'));
    const gone = await call('alice', '/api/v4/resources', 'POST', { type: 'prompt', title: 'x', summary: 'x', tags: ['学习与生活'], original: false, content: 'x', exampleOutput: 'x' });
    assert.equal(gone.status, 400);
    assert.match(String(gone.body.error), /学习与生活.*取消选它/);
  });

  test('排序：要给全部标签；少一个、多一个都不收', async () => {
    const now = await names();
    const next = [...now].reverse();
    assert.equal((await admin('/order', { names: next })).status, 200);
    assert.deepEqual(await names(), next);
    assert.equal((await admin('/order', { names: next.slice(1) })).status, 409);
    assert.equal((await admin('/order', { names: [...next.slice(1), next[1]] })).status, 409);
    assert.equal((await admin('/order', { names: 'x' })).status, 400);
  });

  test('正在保存的资源用着这个标签时，改名等它存完再改，不留下旧名字', async () => {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await checkTags(c, ['写作与表达']);
      let done = false;
      const renaming = admin('/rename', { from: '写作与表达', to: '写作' }).then(r => { done = true; return r; });
      await new Promise(r => setTimeout(r, 200));
      assert.equal(done, false);
      const { rows } = await c.query<{ id: string }>(
        `insert into resource (type, title, summary, tags, author_name, owner_id) values ('prompt', '并发', '并发', array['写作与表达'], 'x', $1) returning id`, [ids.alice]);
      await c.query('commit');
      assert.equal((await renaming).status, 200);
      assert.deepEqual((await pool.query('select tags from resource where id = $1', [rows[0].id])).rows[0].tags, ['写作']);
      await pool.query('delete from resource where id = $1', [rows[0].id]);
    } finally {
      c.release();
    }
  });
});

describe('搜索和翻页', () => {
  test('正文、作者、标签都能搜到；多个词要都命中；标题命中的排前面；草稿和旧版本的正文搜不到', async () => {
    const inTitle = await create({ title: '退费话术', content: '普通正文' });
    const inBody = await create({ title: '客服助手', content: '处理退费时先安抚，再核对合同 100%' });
    const draft = await create({ title: '草稿', content: '退费草稿' }, 'alice', false);
    assert.deepEqual((await find('q=退费')).ids, [inTitle, inBody]);
    assert.deepEqual((await find('q=退费 合同')).ids, [inBody]);
    assert.deepEqual((await find('q=合同 100%')).ids, [inBody]);
    assert.deepEqual((await find('q=退费 不存在')), { ids: [], total: 0 });
    assert.ok((await find('q=成员ALICE')).ids.includes(inTitle));
    assert.ok(!(await find('q=退费', 'admin')).ids.includes(draft));
    assert.equal((await call('alice', `/api/v4/resources/${inBody}/versions`, 'POST', { content: '改写了', exampleOutput: '样例' })).status, 201);
    assert.deepEqual((await find('q=退费')).ids, [inTitle]);
    const all = (await call('bob', `/api/v4/search?q=${encodeURIComponent('退费')}`)).body;
    assert.deepEqual([all.toolTotal, all.qaTotal, (all.tools as Body[]).length], [1, 0, 1]);
  });

  test('超过 50 条能翻到后面，不重不漏；总数对', async () => {
    await pool.query(`insert into resource (type, title, summary, author_name, owner_id, status, published_at)
      select 'prompt', '批量' || n, '介绍', 'x', $1, 'published', now() from generate_series(1, 60) n`, [ids.alice]);
    await pool.query(`with v as (insert into resource_version (resource_id, no, content, created_by) select id, 1, '正文', $1 from resource where title like '批量%' returning id, resource_id)
      update resource r set current_version_id = v.id from v where v.resource_id = r.id`, [ids.alice]);
    const first = await find('q=批量');
    const next = await find('q=批量&offset=50');
    assert.deepEqual([first.ids.length, next.ids.length, first.total, next.total], [50, 10, 60, 60]);
    assert.equal(new Set([...first.ids, ...next.ids]).size, 60);
    for (const offset of ['-1', 'x', '1.5']) assert.equal((await call('bob', `/api/v4/resources?offset=${offset}`)).status, 400);
  });

  test('问答也能翻页、能搜多个词', async () => {
    const key = await pool.query<{ id: string }>(`insert into agent_key (name, key_hash, created_by) values ('k', repeat('a', 64), $1) returning id`, [ids.admin]);
    await pool.query(`insert into qa_entry (agent_name, external_id, key_id, question, answer, asked_at)
      select 'k', n::text, $1, '问题' || n, case when n = 7 then '签证 材料' else '' end, now() - make_interval(mins => n) from generate_series(1, 55) n`, [key.rows[0].id]);
    const page = async (query: string) => (await call('bob', `/api/v4/qa?${new URLSearchParams(query)}`)).body as { entries: { question: string }[]; total: number };
    assert.deepEqual([(await page('')).entries.length, (await page('offset=50')).entries.length, (await page('')).total], [50, 5, 55]);
    assert.equal((await page('filter=unanswered')).total, 54);
    assert.deepEqual((await page('q=材料 问题7')).entries.map(e => e.question), ['问题7']);
  });
});

describe('GitHub 项目', () => {
  const file = () => join(dir, 'projects.json');
  const board = (items: unknown[], day = '2026-12-18', id = 'd7') => ({ id, day, items });
  const good = { source: 'a/b', line: '一句话', uses: ['甲', '乙', '丙', '丁'], stars: 10, gain: 3, daily: [1, null, 2], ai: { by: 'Codex', at: '2026-12-18T00:00:00Z' } };
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);

  test('没有文件是空的，不算出错；要登录才能看', async () => {
    assert.equal((await call(null, '/api/v4/discover/projects')).status, 401);
    assert.equal((await call(null, '/api/v4/discover/avatars/a')).status, 401);
    assert.deepEqual((await call('bob', '/api/v4/discover/projects')).body, { boards: [], failed: false });
  });

  test('只收认得的榜和像仓库名的项目，链接自己拼；缺的字段给空', async () => {
    await writeFile(file(), JSON.stringify({ boards: [
      board([{ source: 'x/find', name: 'find-skills', installs: 90, skills: 2 }, { source: 'open.feishu.cn', name: 'lark-doc' }, { source: 'javascript:alert(1)' }], '2026-12-20', 'skills'),
      board([good, { source: 'javascript:alert(1)' }, { source: 'open.feishu.cn' }, { source: 'c/d', url: 'https://evil.example' }]), board([good], '2026-12-18', '别的'),
    ] }));
    const r = (await call('bob', '/api/v4/discover/projects')).body as { boards: { id: string; items: Body[] }[] };
    assert.deepEqual(r.boards.map(b => [b.id, ...b.items.map(i => [i.name, i.url])]), [
      ['d7', ['b', 'https://github.com/a/b'], ['d', 'https://github.com/c/d']],
      ['skills', ['find-skills', 'https://www.skills.sh/x/find'], ['lark-doc', 'https://www.skills.sh/site/open.feishu.cn']],
    ]);
    const [full, bare] = r.boards[0].items;
    assert.deepEqual([full.uses, full.daily], [['甲', '乙', '丙'], [1, null, 2]]);
    assert.deepEqual([bare.stars, bare.ai, bare.avatar, bare.daily], [null, null, null, []]);
  });

  test('头像由平台给：只认图片，没有的不给地址', async () => {
    const avatars = { a: PNG.toString('base64'), c: Buffer.from('<svg onload="alert(1)"/>').toString('base64') };
    await writeFile(file(), JSON.stringify({ boards: [board([{ ...good, source: 'A/b' }, { ...good, source: 'c/d' }])], avatars }));
    // 页面打开着、服务刚重启时会先要头像
    const projects = createProjects(file());
    assert.deepEqual(await Promise.all([projects.avatar('a'), projects.avatar('a')]).then(r => r.map(i => i?.type)), ['image/png', 'image/png']);
    const { boards } = (await call('bob', '/api/v4/discover/projects')).body as { boards: { items: Body[] }[] };
    assert.deepEqual(boards[0].items.map(i => i.avatar), ['/api/v4/discover/avatars/a', null]);
    const image = await call('bob', '/api/v4/discover/avatars/a');
    assert.deepEqual([image.status, image.type], [200, 'image/png']);
    assert.equal((await call('bob', '/api/v4/discover/avatars/c')).status, 404);
  });

  test('封面只给精选：图由平台给，换了图地址跟着换；颜色和铺法不认得的整个不要', async () => {
    const look = { image: PNG.toString('base64'), how: 'screen', dark: true, bg: '#101820', bg2: '#101820', accent: '#3366ff', ratio: 2, whole: true, cut: false, rule: 'x', at: '2026-12-18T00:00:00Z' };
    const covers = { 'a/b': look, 'c/d': { ...look, bg: 'red;background:url(//evil.example)' }, 'e/f': { ...look, how: '别的' }, 'g/h': { ...look, image: Buffer.from('<svg/>').toString('base64') } };
    const save = (more: object = {}) => writeFile(file(), JSON.stringify({ boards: [board([good]), board(Object.keys(covers).map(source => ({ ...good, source })), '2026-12-18', 'picks')], covers: { ...covers, ...more } }));
    const read = async () => ((await call('bob', '/api/v4/discover/projects')).body as { boards: { items: { cover: Body | null }[] }[] }).boards.map(b => b.items.map(i => i.cover));
    await save();
    const [[cover, ...bad], [plain]] = await read();
    const { image, ...rest } = cover!;
    assert.deepEqual(rest, { how: 'screen', dark: true, bg: '#101820', bg2: '#101820', accent: '#3366ff', ratio: 2, whole: true, cut: false });
    assert.match(String(image), /^\/api\/v4\/discover\/covers\/a\/b\?v=[0-9a-f]{8}$/);
    assert.deepEqual([bad, plain], [[null, null, null], null]);
    const got = await call('bob', String(image));
    assert.deepEqual([got.status, got.type], [200, 'image/png']);
    assert.equal((await call(null, String(image))).status, 401);
    assert.equal((await call('bob', '/api/v4/discover/covers/c/d')).status, 404);
    await save({ 'a/b': { ...look, image: Buffer.concat([PNG, Buffer.from([1])]).toString('base64') } });
    assert.notEqual((await read())[0][0]!.image, image);
  });

  test('文件更新就换新的；新文件坏了继续给上次的并标出来，修好就恢复', async () => {
    const projects = createProjects(file());
    await writeFile(file(), JSON.stringify({ boards: [board([good])] }));
    assert.equal((await projects.read()).boards[0].day, '2026-12-18');
    await writeFile(file(), '{ 坏的');
    for (let i = 0; i < 2; i++) assert.deepEqual(await projects.read().then(r => [r.boards.length, r.failed]), [1, true]);
    await writeFile(file(), JSON.stringify({ boards: [board([good, good], '2026-12-19')] }));
    assert.deepEqual(await projects.read().then(r => [r.boards[0].day, r.failed]), ['2026-12-19', false]);
  });
});
