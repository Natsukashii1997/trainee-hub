// v4.0 Prompt 资源库的测试（issue #107）：状态与可见性、发布条件、版本、取用、收藏、我的常用、下架与恢复。
// 连真测试库；成员和会话直接建，不走飞书。和其他后端测试用同一把测试锁。
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { changeStatus, createResource, getResource, listCommon, listMine, listPublished, listUnpublished, setFavorite, setHelp } from './resources.ts';
import { createSession, type Member, SESSION_COOKIE, upsertMember } from './session.ts';

const url = process.env.TEST_DATABASE_URL;
const refused = checkTestUrl(url);
if (refused) throw new Error(`不清库，停止测试：${refused}`);

const TEST_LOCK = 5_320_002;
let pool: pg.Pool;
let lockClient: pg.PoolClient;
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};

async function addMember(key: string, isAdmin = false) {
  const m = (await upsertMember(pool, { openId: `ou_${key}`, unionId: null, tenantKey: 't', name: `成员${key}`, avatarUrl: null }, isAdmin))!;
  ids[key] = m.id;
  cookies[key] = `${SESSION_COOKIE}=${encodeURIComponent(await createSession(pool, m.id))}`;
}

before(async () => {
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
});

type Body = Record<string, unknown>;
async function call(who: string | null, path: string, method = 'GET', body?: unknown): Promise<{ status: number; body: Body }> {
  const server = createApp(pool, { feishu: { config: null } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const headers: Record<string, string> = {};
    if (who) headers.cookie = cookies[who];
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as Body };
  } finally {
    server.close();
  }
}

const prompt = (over: Body = {}): Body => ({
  type: 'prompt',
  title: '经营分析助手',
  summary: '填几个空就能出一份经营分析',
  tags: ['调研与分析'],
  original: true,
  content: '你是一名经营分析师，请分析{{分析对象}}在{{时间范围}}的{{核心指标}}。',
  exampleInput: '分析对象：大学辅导',
  exampleOutput: '结论：试听转化率下降主要来自……',
  ...over,
});

async function create(who: string, over: Body = {}) {
  const r = await call(who, '/api/v4/resources', 'POST', prompt(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return (r.body.resource as { id: string }).id;
}
async function publish(who: string, id: string) {
  const r = await call(who, `/api/v4/resources/${id}/publish`, 'POST', {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
}
const listIds = (r: { body: Body }) => (r.body.resources as { id: string }[]).map(x => x.id);

describe('新建与校验', () => {
  test('没登录一律 401', async () => {
    assert.equal((await call(null, '/api/v4/resources')).status, 401);
    assert.equal((await call(null, '/api/v4/resources', 'POST', prompt())).status, 401);
  });

  test('新建是草稿、版本 1，署名默认是自己；Skill 不带文件包不收（上传规则见 skills.test.ts）', async () => {
    const r = await call('alice', '/api/v4/resources', 'POST', prompt());
    assert.equal(r.status, 201);
    const res = r.body.resource as Body;
    assert.equal(res.status, 'draft');
    assert.equal(res.authorName, '成员alice');
    assert.equal((res.version as Body).no, 1);
    const skill = await call('alice', '/api/v4/resources', 'POST', prompt({ type: 'skill' }));
    assert.equal(skill.status, 400);
    assert.match(String(skill.body.error), /文件包/);
  });

  test('标题、正文必填，介绍可以空着；标签只能是九个用途之一、最多三个', async () => {
    for (const bad of [{ title: '' }, { content: '' }, { paint: 'red' }, { tags: ['随便'] }, { tags: ['写作与表达', '调研与分析', '产品与设计', '编程与开发'] }, { tags: '写作与表达' }, { original: 'yes' }]) {
      const r = await call('alice', '/api/v4/resources', 'POST', prompt(bad));
      assert.equal(r.status, 400, JSON.stringify(bad));
    }
    assert.equal((await call('alice', '/api/v4/resources', 'POST', prompt({ summary: '' }))).status, 201);
  });

  test('选的卡片底色存下来，列表里就是它（含新增 peach/white）；没选的为空；改信息时不带底色就不动（#158、#190）', async () => {
    const id = await create('alice', { title: '底色-选了', paint: 'violet' });
    const peach = await create('alice', { title: '底色-朝霞', paint: 'peach' });
    const white = await create('alice', { title: '底色-瓷白', paint: 'white' });
    const plain = await create('alice', { title: '底色-没选' });
    for (const x of [id, peach, white, plain]) await publish('alice', x);
    const rows = (await call('bob', '/api/v4/resources?q=底色-')).body.resources as Body[];
    assert.deepEqual(Object.fromEntries(rows.map(r => [r.title, r.paint])), { '底色-选了': 'violet', '底色-朝霞': 'peach', '底色-瓷白': 'white', '底色-没选': null });
    const info = { title: '底色-选了', summary: 's', tags: [], original: false };
    assert.equal(((await call('alice', `/api/v4/resources/${id}/edit`, 'POST', info)).body.resource as Body).paint, 'violet');
    assert.equal(((await call('alice', `/api/v4/resources/${id}/edit`, 'POST', { ...info, paint: 'ink' })).body.resource as Body).paint, 'ink');
  });

  test('卡片上的次数是真实取用次数，正文开头给卡片用；只看收藏由服务端筛，总数和收藏数对得上（#158）', async () => {
    const id = await create('alice', { title: '次数-甲', content: '字'.repeat(300) });
    const other = await create('alice', { title: '次数-乙' });
    await publish('alice', id);
    await publish('alice', other);
    for (const who of ['bob', 'bob', 'alice']) assert.equal((await call(who, `/api/v4/resources/${id}/use`, 'POST', { method: 'copy' })).status, 200);
    await call('bob', `/api/v4/favorites/${id}`, 'PUT');
    const all = (await call('bob', '/api/v4/resources?q=次数-')).body;
    assert.deepEqual([all.total, all.favorites], [2, 1]);
    const fav = (await call('bob', '/api/v4/resources?q=次数-&fav=1')).body;
    const [card] = fav.resources as Body[];
    assert.deepEqual([fav.total, card.id, card.useCount, card.helpCount, card.excerpt], [1, id, 3, 0, '字'.repeat(200)]);
    assert.equal((await call('alice', '/api/v4/resources?q=次数-&fav=1')).body.total, 0);
  });
});

describe('状态与可见性', () => {
  test('草稿只有所有者和管理者看得到，不进列表；别人看是 404', async () => {
    const id = await create('alice');
    assert.equal((await call('alice', `/api/v4/resources/${id}`)).status, 200);
    assert.equal((await call('admin', `/api/v4/resources/${id}`)).status, 200);
    assert.equal((await call('bob', `/api/v4/resources/${id}`)).status, 404);
    assert.ok(!listIds(await call('bob', '/api/v4/resources')).includes(id));
    assert.ok(!listIds(await call('alice', '/api/v4/resources')).includes(id));
    assert.ok(listIds(await call('alice', '/api/v4/resources/mine')).includes(id));
  });

  test('没有效果样例也能上架（#158）；只有所有者能上架', async () => {
    await publish('alice', await create('alice', { exampleOutput: '' }));
    const id2 = await create('alice');
    assert.equal((await call('bob', `/api/v4/resources/${id2}/publish`, 'POST', {})).status, 404);
    assert.equal((await call('admin', `/api/v4/resources/${id2}/publish`, 'POST', {})).status, 403);
  });

  test('上架后全员可见、进列表和最近上新，可按类型、标签、关键词筛', async () => {
    const id = await create('alice', { title: '周报润色', tags: ['写作与表达'] });
    await publish('alice', id);
    assert.equal((await call('bob', `/api/v4/resources/${id}`)).status, 200);
    assert.ok(listIds(await call('bob', '/api/v4/resources')).includes(id));
    assert.ok(listIds(await call('bob', `/api/v4/resources?tag=${encodeURIComponent('写作与表达')}`)).includes(id));
    assert.ok(!listIds(await call('bob', `/api/v4/resources?tag=${encodeURIComponent('调研与分析')}`)).includes(id));
    assert.ok(listIds(await call('bob', `/api/v4/resources?q=${encodeURIComponent('润色')}`)).includes(id));
    assert.ok(!listIds(await call('bob', '/api/v4/resources?type=skill')).includes(id));
    assert.equal(listIds(await call('bob', '/api/v4/home/latest'))[0], id);
    assert.equal((await call('bob', '/api/v4/resources?tag=xx')).status, 400);
  });

  test('下架：所有者或管理者可以，别人不行；下架后别人看不到，不退回草稿，可以恢复；都留痕', async () => {
    const id = await create('alice');
    await publish('alice', id);
    assert.equal((await call('bob', `/api/v4/resources/${id}/unpublish`, 'POST', {})).status, 403);
    const off = await call('admin', `/api/v4/resources/${id}/unpublish`, 'POST', { reason: '内容重复' });
    assert.equal(off.status, 200);
    assert.equal((off.body.resource as Body).status, 'unpublished');
    assert.equal((await call('bob', `/api/v4/resources/${id}`)).status, 404);
    assert.ok(!listIds(await call('bob', '/api/v4/resources')).includes(id));
    assert.equal((await call('alice', `/api/v4/resources/${id}`)).status, 200);
    assert.equal((await call('alice', `/api/v4/resources/${id}/publish`, 'POST', {})).status, 409);
    const back = await call('alice', `/api/v4/resources/${id}/restore`, 'POST', {});
    assert.equal((back.body.resource as Body).status, 'published');
    assert.equal((await call('bob', `/api/v4/resources/${id}`)).status, 200);
    const { rows } = await pool.query('select action, reason, actor_id from resource_event where resource_id = $1 order by created_at', [id]);
    assert.deepEqual(rows.map(r => r.action), ['create', 'publish', 'unpublish', 'restore']);
    assert.equal(rows[2].reason, '内容重复');
    assert.equal(rows[2].actor_id, ids.admin);
  });

  test('草稿不能下架，已上架不能再上架', async () => {
    const id = await create('alice');
    assert.equal((await call('alice', `/api/v4/resources/${id}/unpublish`, 'POST', {})).status, 409);
    await publish('alice', id);
    assert.equal((await call('alice', `/api/v4/resources/${id}/publish`, 'POST', {})).status, 409);
    assert.equal((await call('alice', `/api/v4/resources/${id}/restore`, 'POST', {})).status, 409);
  });
});

describe('版本与编辑', () => {
  test('新版本编号递增、成为当前版本，旧版本还能查；只有所有者能发新版本和改信息', async () => {
    const id = await create('alice');
    await publish('alice', id);
    const v2 = await call('alice', `/api/v4/resources/${id}/versions`, 'POST', { content: '第二版正文', exampleOutput: '新的效果', changelog: '补了一个变量' });
    assert.equal(v2.status, 201);
    const detail = (await call('bob', `/api/v4/resources/${id}`)).body.resource as Body;
    assert.equal((detail.version as Body).no, 2);
    assert.equal((detail.version as Body).content, '第二版正文');
    assert.deepEqual((detail.versions as Body[]).map(v => v.no), [2, 1]);
    const old = await call('bob', `/api/v4/resources/${id}/versions/1`);
    assert.equal((old.body.version as Body).content, prompt().content);
    assert.equal((await call('bob', `/api/v4/resources/${id}/versions/9`)).status, 404);
    assert.equal((await call('bob', `/api/v4/resources/${id}/versions`, 'POST', { content: 'x', exampleOutput: 'y' })).status, 403);
    assert.equal((await call('admin', `/api/v4/resources/${id}/versions`, 'POST', { content: 'x', exampleOutput: 'y' })).status, 403);
    const edit = await call('alice', `/api/v4/resources/${id}/edit`, 'POST', { title: '改了标题', summary: '新介绍', tags: ['调研与分析'], original: false });
    assert.equal((edit.body.resource as Body).title, '改了标题');
    assert.equal((await call('bob', `/api/v4/resources/${id}/edit`, 'POST', { title: 'x', summary: 'y', tags: [], original: false })).status, 403);
  });

  test('同时发两个新版本，编号不撞', async () => {
    const id = await create('alice');
    // 每人同时最多占 2 个上传名额（limits.ts），发 3 个时慢的那次会回 503
    const rs = await Promise.all([1, 2].map(i => call('alice', `/api/v4/resources/${id}/versions`, 'POST', { content: `并发${i}`, exampleOutput: 'o' })));
    assert.deepEqual(rs.map(r => r.status), [201, 201]);
    const { rows } = await pool.query('select no from resource_version where resource_id = $1 order by no', [id]);
    assert.deepEqual(rows.map(r => r.no), [1, 2, 3]);
  });
});

describe('取用、收藏、我的常用', () => {
  test('取用返回当前版本正文并留记录；看不到的不能取用；方法只能是复制或填表', async () => {
    const id = await create('alice');
    await publish('alice', id);
    const r = await call('bob', `/api/v4/resources/${id}/use`, 'POST', { method: 'copy' });
    assert.equal(r.status, 200);
    assert.equal(r.body.content, prompt().content);
    assert.equal((await call('bob', `/api/v4/resources/${id}/use`, 'POST', { method: 'download' })).status, 400);
    const draft = await create('alice');
    assert.equal((await call('bob', `/api/v4/resources/${draft}/use`, 'POST', { method: 'copy' })).status, 404);
    assert.equal((await call('alice', `/api/v4/resources/${draft}/use`, 'POST', { method: 'copy' })).status, 200);
    const n = (await pool.query('select count(*)::int as n from resource_use where member_id = $1 and resource_id = $2', [ids.bob, id])).rows[0].n;
    assert.equal(n, 1);
  });

  test('收藏：看得到才能收藏，重复收藏不报错，可以取消；详情里标出是否已收藏', async () => {
    const id = await create('alice');
    await publish('alice', id);
    assert.equal((await call('bob', `/api/v4/favorites/${id}`, 'PUT')).status, 200);
    assert.equal((await call('bob', `/api/v4/favorites/${id}`, 'PUT')).status, 200);
    assert.equal(((await call('bob', `/api/v4/resources/${id}`)).body.resource as Body).favorited, true);
    assert.equal((await call('bob', `/api/v4/favorites/${id}`, 'DELETE')).status, 200);
    assert.equal(((await call('bob', `/api/v4/resources/${id}`)).body.resource as Body).favorited, false);
    const draft = await create('alice');
    assert.equal((await call('bob', `/api/v4/favorites/${draft}`, 'PUT')).status, 404);
  });

  test('我的常用：收藏的排前（按收藏时间倒序），其余按最近取用倒序，同一资源只出现一次；下架的别人那里不再出现', async () => {
    await addMember('carol');
    const [a, b, c, d] = [await create('alice', { title: 'A' }), await create('alice', { title: 'B' }), await create('alice', { title: 'C' }), await create('alice', { title: 'D' })];
    for (const id of [a, b, c, d]) await publish('alice', id);
    const use = (id: string) => call('carol', `/api/v4/resources/${id}/use`, 'POST', { method: 'copy' });
    await use(c);
    await use(d);
    await use(c);
    await use(a);
    await call('carol', `/api/v4/favorites/${b}`, 'PUT');
    await call('carol', `/api/v4/favorites/${a}`, 'PUT');
    const common = (await call('carol', '/api/v4/me/common')).body.resources as { id: string; favorited: boolean }[];
    assert.deepEqual(common.map(x => x.id), [a, b, c, d]);
    assert.deepEqual(common.map(x => x.favorited), [true, true, false, false]);
    await call('admin', `/api/v4/resources/${c}/unpublish`, 'POST', {});
    assert.deepEqual(((await call('carol', '/api/v4/me/common')).body.resources as { id: string }[]).map(x => x.id), [a, b, d]);
  });

  test('收藏多了，早收藏的也还在「我的常用」里：收藏只有这一处能看', async () => {
    await addMember('dave');
    const kept: string[] = [];
    for (let i = 1; i <= 26; i++) {
      const id = await create('alice', { title: `收藏 ${i}` });
      await publish('alice', id);
      await call('dave', `/api/v4/favorites/${id}`, 'PUT');
      kept.unshift(id);
    }
    assert.deepEqual(((await call('dave', '/api/v4/me/common')).body.resources as { id: string }[]).map(x => x.id), kept);
  });
});

describe('并发：取用与下架、发新版本互不穿插（审查 TH109-P1-01）', () => {
  /** 轮询数据库，直到有别的连接正被 holder 挡住（请求确实卡在锁上），最多等 5 秒 */
  async function waitUntilBlockedBy(holderPid: number) {
    for (let i = 0; i < 250; i++) {
      const { rows } = await pool.query('select exists (select 1 from pg_stat_activity where $1 = any (pg_blocking_pids(pid))) as blocked', [holderPid]);
      if (rows[0].blocked) return;
      await new Promise(r => setTimeout(r, 20));
    }
    assert.fail('请求没有进入锁等待：资源行锁保护可能失效');
  }

  /** 另开一个连接锁住资源行，确认请求已在等这把锁，再在锁里改状态或换版本；请求必须等它提交后再判断 */
  async function underLock(id: string, change: (c: pg.PoolClient) => Promise<void>, during: () => Promise<{ status: number; body: Body }>) {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query('select id from resource where id = $1 for update', [id]);
      const holderPid = (await c.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0].pid;
      const pending = during();
      await waitUntilBlockedBy(holderPid);
      await change(c);
      await c.query('commit');
      return await pending;
    } catch (e) {
      await c.query('rollback');
      throw e;
    } finally {
      c.release();
    }
  }

  test('取用时资源正好被下架：取用等下架提交后再判断，看不到了就 404，不留取用记录', async () => {
    const id = await create('alice');
    await publish('alice', id);
    const r = await underLock(
      id,
      c => c.query(`update resource set status = 'unpublished', unpublished_at = now() where id = $1`, [id]).then(() => {}),
      () => call('bob', `/api/v4/resources/${id}/use`, 'POST', { method: 'copy' }),
    );
    assert.equal(r.status, 404);
    assert.equal((await pool.query('select count(*)::int as n from resource_use where resource_id = $1', [id])).rows[0].n, 0);
  });

  test('取用时正好发了新版本：返回的正文和取用记录是同一个版本（新版本）', async () => {
    const id = await create('alice');
    await publish('alice', id);
    let v2 = '';
    const r = await underLock(
      id,
      async c => {
        const { rows } = await c.query(
          `insert into resource_version (resource_id, no, content, example_output, created_by) values ($1, 2, '并发的第二版', 'o', $2) returning id`,
          [id, ids.alice],
        );
        v2 = rows[0].id;
        await c.query('update resource set current_version_id = $2 where id = $1', [id, v2]);
      },
      () => call('bob', `/api/v4/resources/${id}/use`, 'POST', { method: 'copy' }),
    );
    assert.equal(r.status, 200);
    assert.equal(r.body.content, '并发的第二版');
    assert.equal(r.body.versionNo, 2);
    const { rows } = await pool.query('select version_id from resource_use where resource_id = $1', [id]);
    assert.deepEqual(rows.map(x => x.version_id), [v2]);
  });

  test('收藏时资源正好被下架：等下架提交后判断，看不到了就 404，不留收藏', async () => {
    const id = await create('alice');
    await publish('alice', id);
    const r = await underLock(
      id,
      c => c.query(`update resource set status = 'unpublished', unpublished_at = now() where id = $1`, [id]).then(() => {}),
      () => call('bob', `/api/v4/favorites/${id}`, 'PUT'),
    );
    assert.equal(r.status, 404);
    assert.equal((await pool.query('select count(*)::int as n from resource_favorite where resource_id = $1', [id])).rows[0].n, 0);
  });
});

describe('数据库约束：版本只能属于自己的资源（审查 TH109-P2-01）', () => {
  test('当前版本指向别的资源的版本、取用记录配错版本，数据库都拒绝', async () => {
    const a = await create('alice');
    const b = await create('alice');
    const vb = (await pool.query('select current_version_id as v from resource where id = $1', [b])).rows[0].v;
    await assert.rejects(pool.query('update resource set current_version_id = $2 where id = $1', [a, vb]), /foreign key/);
    await assert.rejects(
      pool.query(`insert into resource_use (member_id, resource_id, version_id, method) values ($1, $2, $3, 'copy')`, [ids.alice, a, vb]),
      /foreign key/,
    );
  });
});

describe('帮到我了（PRD 5.4，issue #116）', () => {
  type Help = { people: number; week: { people: number; noted: number }; mine: { note: string } | null; notes: { name: string; note: string }[] };
  const help = (id: string, who: string, note = '') => call(who, `/api/v4/resources/${id}/help`, 'PUT', { note });
  const seen = async (id: string, who: string) => ((await call(who, `/api/v4/resources/${id}`)).body.resource as Body).help as Help;

  test('同一个人点几次只算一次，后写的心得生效；能撤回；列表上有人数', async () => {
    const id = await create('alice');
    await publish('alice', id);
    assert.deepEqual(await seen(id, 'bob'), { people: 0, week: { people: 0, noted: 0 }, mine: null, notes: [] });
    assert.equal((await help(id, 'bob')).status, 200);
    assert.deepEqual((await seen(id, 'bob')).mine, { note: '' });
    await help(id, 'bob', ' 省了半天 ');
    await help(id, 'admin');
    const h = await seen(id, 'alice');
    assert.equal(h.people, 2);
    assert.deepEqual(h.week, { people: 2, noted: 1 });
    assert.equal(h.mine, null);
    assert.deepEqual(h.notes.map(n => [n.name, n.note]), [['成员bob', '省了半天']]);
    const card = ((await call('bob', '/api/v4/resources')).body.resources as Body[]).find(r => r.id === id)!;
    assert.equal(card.helpCount, 2);
    assert.equal((await call('bob', `/api/v4/resources/${id}/help`, 'DELETE')).status, 200);
    assert.equal((await seen(id, 'alice')).people, 1);
  });

  test('作者不能给自己点；草稿对别人 404；下架后不能再点；心得超长 400', async () => {
    const id = await create('alice');
    assert.equal((await help(id, 'bob')).status, 404);
    await publish('alice', id);
    assert.equal((await help(id, 'alice')).status, 403);
    assert.equal((await help(id, 'bob', 'x'.repeat(501))).status, 400);
    assert.equal((await call('bob', `/api/v4/resources/${id}/help`, 'POST', {})).status, 405);
    await call('alice', `/api/v4/resources/${id}/unpublish`, 'POST', {});
    assert.equal((await help(id, 'admin')).status, 409);
    assert.equal((await pool.query('select count(*)::int as n from resource_help where resource_id = $1', [id])).rows[0].n, 0);
  });

  test('本周只算北京时间周一以来的；同一个人帮到两个资源，作者那里只算一位', async () => {
    await pool.query('delete from resource_help');
    const a = await create('alice');
    const b = await create('alice');
    for (const id of [a, b]) {
      await publish('alice', id);
      await help(id, 'bob', id === a ? '好用' : '');
    }
    await help(a, 'admin');
    await pool.query(
      `update resource_help set created_at = (date_trunc('week', now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai') - interval '1 second' where member_id = $1`,
      [ids.admin],
    );
    assert.deepEqual((await call('alice', '/api/v4/resources/mine')).body.helped, { people: 1, noted: 1 });
    const h = await seen(a, 'alice');
    assert.equal(h.people, 2);
    assert.equal(h.week.people, 1);
  });

  test('能不能填表：看当前版本正文里有没有 {{变量}}', async () => {
    for (const [content, expected] of [
      ['分析{{对象}}', true], ['写{{ 内容 | textarea:required }}', true], ['没有变量', false], ['空的{{ }}不算', false], ['{单括号}不算', false],
    ] as const) {
      const id = await create('alice', prompt({ content }));
      assert.equal(((await call('alice', `/api/v4/resources/${id}`)).body.resource as Body).fillable, expected, content);
    }
  });
});

test('发现页的 AI 资讯（issue #117）：要登录才给', async () => {
  assert.equal((await call(null, '/api/v4/discover/news')).status, 401);
  assert.equal((await call('bob', '/api/v4/discover/news', 'POST', {})).status, 405);
});

describe('resources.ts 的现有行为（直接调用，不经路由）', () => {
  const as = (key: string): Member => ({ id: ids[key], name: `成员${key}`, avatarUrl: null, isAdmin: key === 'admin' }) as Member;
  const info = (title: string, tags: string[] = []) => ({ title, summary: '基准', tags, original: false });
  const version = { content: '正文', exampleInput: '', exampleOutput: '样例', changelog: '', package: null };
  const fails = (p: Promise<unknown>, status: number) => assert.rejects(p, (e: { status?: number }) => e.status === status);
  const make = (title: string) => createResource(pool, as('alice'), 'prompt', info(title), version);

  test('新建：署名是建的人，第 1 版，记一条 create；标签不对就什么都不留', async () => {
    const r = await make('基准-新建');
    assert.deepEqual([r.authorName, r.status, r.version.no, r.isOwner, r.canManage], ['成员alice', 'draft', 1, true, true]);
    const events = await pool.query('select action, actor_id from resource_event where resource_id = $1', [r.id]);
    assert.deepEqual(events.rows, [{ action: 'create', actor_id: ids.alice }]);
    await assert.rejects(createResource(pool, as('alice'), 'prompt', info('基准-坏标签', ['没有这个标签']), version));
    assert.equal((await pool.query(`select 1 from resource where title = '基准-坏标签'`)).rowCount, 0);
  });

  test('草稿：所有者和管理者看得到，别人当不存在，也不能收藏', async () => {
    const { id } = await make('基准-草稿');
    const seen = await getResource(pool, as('admin'), id);
    assert.deepEqual([seen.isOwner, seen.canManage], [false, true]);
    await fails(getResource(pool, as('bob'), id), 404);
    await fails(setFavorite(pool, as('bob'), id, true), 404);
  });

  test('下架和恢复：别人不行，所有者能恢复管理者下架的；下架后从收藏里消失，恢复后回来', async () => {
    const { id } = await make('基准-下架');
    await changeStatus(pool, as('alice'), id, 'publish');
    await fails(setHelp(pool, as('alice'), id, ''), 403);
    await setFavorite(pool, as('bob'), id, true);
    await setFavorite(pool, as('bob'), id, true);
    const common = async () => (await listCommon(pool, as('bob'))).filter(r => r.id === id).map(r => r.favorited);
    assert.deepEqual(await common(), [true]);
    const listed = async (who: string) => (await listPublished(pool, as(who), { words: ['基准-下架'], limit: 10 })).resources.map(r => [r.favorited, r.canManage]);
    assert.deepEqual([await listed('bob'), await listed('alice')], [[[true, false]], [[false, true]]]);
    await fails(changeStatus(pool, as('bob'), id, 'unpublish'), 403);
    const off = await changeStatus(pool, as('admin'), id, 'unpublish', '过期');
    assert.deepEqual([off.unpublished?.by, off.unpublished?.reason], ['成员admin', '过期']);
    assert.deepEqual(await common(), []);
    assert.ok((await listUnpublished(pool, as('admin'))).some(r => r.id === id));
    assert.equal((await listMine(pool, as('alice'))).find(r => r.id === id)?.status, 'unpublished');
    await fails(changeStatus(pool, as('bob'), id, 'restore'), 404);
    const on = await changeStatus(pool, as('alice'), id, 'restore');
    assert.deepEqual([on.status, on.unpublished], ['published', null]);
    assert.deepEqual(await common(), [true]);
  });
});
