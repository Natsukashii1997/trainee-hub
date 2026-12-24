// 从飞书收录（issue #128）：Agent 写候选、收录人确认、原作者撤下和恢复。连真测试库，写法同 resources.test.ts。
import assert from 'node:assert/strict';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { after, before, beforeEach, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { agentCaptures } from './captures.ts';
import { createSession, SESSION_COOKIE, upsertMember } from './session.ts';

const url = process.env.TEST_DATABASE_URL;
const refused = checkTestUrl(url);
if (refused) throw new Error(`不清库，停止测试：${refused}`);

const TEST_LOCK = 5_320_002;
let pool: pg.Pool;
let lockClient: pg.PoolClient;
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};

async function addMember(key: string, isAdmin = false) {
  const m = (await upsertMember(pool, { openId: `ou_${key}`, unionId: `on_${key}`, tenantKey: 't', name: `成员${key}`, avatarUrl: null }, isAdmin))!;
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
  await addMember('carol');
  await addMember('admin', true);
});
after(async () => {
  await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
  lockClient.release();
  await pool.end();
});

type Body = Record<string, unknown>;
async function call(who: string | null, path: string, method = 'GET', body?: unknown, token?: string, demo = false): Promise<{ status: number; body: Body }> {
  const server = createApp(pool, { demo, feishu: { config: null } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (who) headers.cookie = cookies[who];
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as Body };
  } finally {
    server.close();
  }
}

let token: string;
beforeEach(async () => {
  token ??= (await call('admin', '/api/v4/admin/agent-keys', 'POST', { name: '亚古兽' })).body.token as string;
  await pool.query('delete from capture; delete from qa_entry');
});
/** alice 收录 bob 说的话 */
const capture = (over: Body = {}): Body => ({
  externalId: 'om_1', collectorId: 'on_alice', messageUrl: 'https://applink.feishu.cn/client/message/1', authorId: 'on_bob', authorName: '成员bob', destination: 'share',
  title: '周报提示词', summary: '三句话写周报', content: '把下面的事项写成周报', model: 'gpt', ...over,
});
const write = (over: Body = {}) => call(null, '/api/v4/agent/captures', 'POST', capture(over), token);
const pending = async (who = 'alice') => (await call(who, '/api/v4/captures')).body.captures as Body[];
const edited = (over: Body = {}): Body => ({ destination: 'share', title: '周报提示词', summary: '三句话写周报', content: '改过的正文', tags: ['写作与表达'], exampleOutput: '本周完成三件事', ...over });
const confirm = (id: unknown, over: Body = {}, who = 'alice') => call(who, `/api/v4/captures/${id}/confirm`, 'POST', edited(over));
const detail = async (who: string, id: unknown) => call(who, `/api/v4/resources/${id}`);
const act = (who: string, id: unknown, action: string) => call(who, `/api/v4/resources/${id}/${action}`, 'POST', {});
let n = 0;
/** alice 收录 bob 的并上架 */
async function shared(): Promise<string> {
  const { body } = await write({ externalId: `om_s${++n}` });
  const id = (await confirm(body.id)).body.resourceId as string;
  assert.equal((await act('alice', id, 'publish')).status, 200);
  return id;
}

describe('Agent 写候选', () => {
  test('密钥只能给自己企业的人写；只收 POST；不是收录的地址不处理，交给后面', async () => {
    const run = (tenant: string, path: string, method = 'POST') => agentCaptures(
      pool, Object.assign(Readable.from([Buffer.from(JSON.stringify(capture()))]), { method, headers: { 'content-type': 'application/json' } }) as unknown as http.IncomingMessage,
      {} as http.ServerResponse, new URL(path, 'http://x'), { id: 'k', name: '亚古兽', tenant });
    await assert.rejects(run('别的企业', '/api/v4/agent/captures'), (e: { status?: number }) => e.status === 404);
    await assert.rejects(run('t', '/api/v4/agent/captures', 'GET'), (e: { status?: number }) => e.status === 405);
    assert.equal(await run('t', '/api/v4/agent/ai/next'), false);
    assert.equal((await pool.query('select 1 from capture')).rowCount, 0);
  });

  test('只有收录人看得到；没处理前重写是更新；open_id 也认', async () => {
    const made = await write();
    assert.deepEqual([made.status, made.body.path], [201, '/v4/me?tab=captures']);
    assert.equal((await write({ title: '改了标题', collectorId: 'ou_alice' })).status, 200);
    const [c] = await pending();
    assert.deepEqual([c.title, c.authorName, c.agent, c.model, c.destination], ['改了标题', '成员bob', '亚古兽', 'gpt', 'share']);
    assert.deepEqual([await pending('bob'), await pending('admin')], [[], []]);
    // 换个收录人用同一个编号，不能改掉别人的
    assert.equal((await write({ collectorId: 'on_carol' })).status, 409);
    assert.equal((await call(null, '/api/v4/captures')).status, 401);
  });

  test('没登录过平台的收录人、缺原作者、乱写去向和链接、空正文都不收；没密钥不行', async () => {
    assert.equal((await write({ collectorId: 'on_nobody' })).status, 404);
    for (const over of [{ authorId: '' }, { authorName: '' }, { destination: 'wiki' }, { messageUrl: 'javascript:alert(1)' }, { content: ' ' }]) assert.equal((await write(over)).status, 400, JSON.stringify(over));
    assert.equal((await call(null, '/api/v4/agent/captures', 'POST', capture())).status, 401);
  });

  test('处理过的再写不会又冒出来；不要的就没了；别人的动不了', async () => {
    const { body } = await write();
    assert.equal((await confirm(body.id, {}, 'bob')).status, 404);
    assert.equal((await call('alice', `/api/v4/captures/${body.id}/dismiss`, 'POST', {})).status, 200);
    assert.equal((await write()).status, 409);
    assert.deepEqual(await pending(), []);
    assert.equal((await confirm(body.id)).status, 409);
  });
});

describe('确认', () => {
  test('团队分享：先是草稿，署原作者，原作者看不到；上架要有样例；详情写明来历', async () => {
    const { body } = await write();
    const id = (await confirm(body.id, { exampleOutput: '' })).body.resourceId;
    const mine = (await detail('alice', id)).body.resource as Body;
    assert.deepEqual([mine.status, mine.authorName, mine.isOwner, mine.original, (mine.version as Body).content], ['draft', '成员bob', true, false, '改过的正文']);
    const from = mine.collected as Body;
    assert.deepEqual([from.agent, from.model, from.by, from.messageUrl, from.ofOthers], ['亚古兽', 'gpt', '成员alice', 'https://applink.feishu.cn/client/message/1', true]);
    assert.equal((await detail('bob', id)).status, 404);
    assert.deepEqual((await call('bob', '/api/v4/me/authored')).body.resources, []);
    assert.equal((await act('alice', id, 'publish')).status, 409);
    assert.deepEqual(await pending(), []);
    // 介绍也不能事后改空
    const edit = (summary: string) => call('alice', `/api/v4/resources/${id}/edit`, 'POST', { title: '周报', summary, tags: [], original: false });
    assert.deepEqual([(await edit(' ')).status, (await edit('新介绍')).status], [400, 200]);
  });

  test('收藏到工具箱：存成自己的草稿并收藏；说的是平台已有资源就直接收藏', async () => {
    const id = (await confirm((await write({ destination: 'favorite' })).body.id, { destination: 'favorite' })).body.resourceId;
    const r = (await detail('alice', id)).body.resource as Body;
    assert.deepEqual([r.status, r.favorited], ['draft', true]);
    const target = await shared();
    const again = await write({ externalId: 'om_t', collectorId: 'on_carol', destination: 'favorite', resourceId: target, content: '' });
    assert.equal(((await pending('carol'))[0].target as Body).id, target);
    assert.equal((await call('carol', `/api/v4/captures/${again.body.id}/confirm`, 'POST', { destination: 'favorite' })).body.resourceId, target);
    const seen = (await detail('carol', target)).body.resource as Body;
    assert.deepEqual([seen.favorited, seen.isOwner], [true, false]);
    // 看不到的资源不能拿来收
    assert.equal((await write({ externalId: 'om_u', collectorId: 'on_carol', destination: 'favorite', resourceId: id, content: '' })).status, 404);
  });

  test('说的是平台已有资源，改成团队分享就是新建一份：照样要有样例才能上架', async () => {
    const target = await shared();
    const { body } = await write({ externalId: 'om_v', destination: 'favorite', resourceId: target, content: '' });
    const id = (await confirm(body.id, { exampleOutput: '' })).body.resourceId;
    assert.notEqual(id, target);
    assert.equal((await act('alice', id, 'publish')).status, 409);
  });

  test('常见问题：写进问答记录，标明是谁说的、谁确认的，不算 Agent 答过的次数', async () => {
    const { body } = await write();
    const done = await confirm(body.id, { destination: 'faq', title: '周报什么时候交？', content: '每周五下班前。' });
    assert.ok(done.body.qaId);
    const [e] = (await call('carol', '/api/v4/qa')).body.entries as Body[];
    assert.deepEqual([e.question, e.answer, e.collected, (e.sources as Body[])[0].title], ['周报什么时候交？', '每周五下班前。', { by: '成员alice', author: '成员bob' }, '飞书原消息']);
    assert.equal(((await call('admin', '/api/v4/admin/usage')).body.weeks as Body[])[0].asked, 0);
  });

  test('确认时内容不合格就不写，候选还在；收录自己的话就是自己的', async () => {
    const { body } = await write({ authorId: 'ou_alice', authorName: '改过的名字' });
    for (const over of [{ title: '' }, { title: '长'.repeat(101) }, { tags: ['没有的标签'] }, { destination: 'x' }]) assert.equal((await confirm(body.id, over)).status, 400);
    assert.equal((await pending()).length, 1);
    const r = (await detail('alice', (await confirm(body.id)).body.resourceId)).body.resource as Body;
    assert.deepEqual([r.authorName, (r.collected as Body).ofOthers], ['成员alice', false]);
  });
});

describe('原作者', () => {
  test('能撤下；撤下后所有者和管理者都恢复不了，只有原作者能', async () => {
    const id = await shared();
    assert.deepEqual(((await call('bob', '/api/v4/me/authored')).body.resources as Body[]).map(r => [r.id, r.canManage, r.isOwner]).filter(r => r[0] === id), [[id, true, false]]);
    assert.equal((await act('carol', id, 'unpublish')).status, 403);
    assert.equal((await act('bob', id, 'unpublish')).status, 200);
    for (const who of ['alice', 'admin']) {
      const r = (await detail(who, id)).body.resource as Body;
      assert.deepEqual([r.canManage, (r.unpublished as Body).byAuthor], [false, true]);
      const refused = await act(who, id, 'restore');
      assert.deepEqual([refused.status, refused.body.error], [403, '这是原作者撤下的，只有原作者能恢复']);
    }
    assert.equal((await detail('carol', id)).status, 404);
    assert.equal((await act('bob', id, 'restore')).status, 200);
    assert.equal(((await detail('alice', id)).body.resource as Body).canManage, true);
  });

  test('管理者或所有者下架的，原作者看得到但不能恢复', async () => {
    const id = await shared();
    for (const who of ['admin', 'alice']) {
      assert.equal((await act(who, id, 'unpublish')).status, 200);
      assert.equal(((await detail('bob', id)).body.resource as Body).canManage, false);
      assert.equal((await act('bob', id, 'restore')).status, 403);
      assert.equal((await act('alice', id, 'restore')).status, 200);
    }
  });

  test('不能改内容、发版本，不能给自己点「帮到我了」', async () => {
    const id = await shared();
    assert.equal((await call('bob', `/api/v4/resources/${id}/edit`, 'POST', { title: 'x', summary: 'x', tags: [], original: false })).status, 403);
    assert.equal((await call('bob', `/api/v4/resources/${id}/versions`, 'POST', { content: 'x' })).status, 403);
    assert.equal((await call('bob', `/api/v4/resources/${id}/help`, 'PUT', { note: '' })).status, 403);
    assert.equal((await call('carol', `/api/v4/resources/${id}/help`, 'PUT', { note: '' })).status, 200);
  });
});

describe('本人在飞书里直接上传 Prompt', () => {
  const upload = (over: Body = {}, key = token) => call(null, '/api/v4/agent/prompts', 'POST', {
    externalId: `om_up${n}`, authorId: 'on_alice', messageUrl: 'https://applink.feishu.cn/client/message/9', title: '清理硬盘', summary: '', content: `查一下硬盘占用 ${n}`, tags: ['写作与表达', '没有的标签'], model: 'opus', ...over,
  }, key);
  beforeEach(() => { n++; });

  test('直接上架、署上传人；没有的标签不要；不进待确认；介绍和样例都可以没有，和网站上传一样', async () => {
    const made = await upload();
    assert.deepEqual([made.status, made.body.existed, made.body.path], [201, false, `/v4/share/${made.body.id}`]);
    const r = (await detail('bob', made.body.id)).body.resource as Body;
    assert.deepEqual([r.status, r.authorName, r.title, r.tags, r.collected, r.canManage], ['published', '成员alice', '清理硬盘', ['写作与表达'], null, false]);
    assert.deepEqual(await pending(), []);
    // 之后按自己上传的管：改信息不逼着补介绍，下架再恢复、发新版本都行
    assert.equal((await call('alice', `/api/v4/resources/${made.body.id}/edit`, 'POST', { title: '改名', summary: '', tags: [], original: false })).status, 200);
    assert.equal((await call('alice', `/api/v4/resources/${made.body.id}/versions`, 'POST', { content: '新的' })).status, 201);
    assert.equal((await act('alice', made.body.id, 'unpublish')).status, 200);
    assert.equal((await act('alice', made.body.id, 'restore')).status, 200);
  });

  test('同一条消息重试、同时来两次、换条消息传一样的正文，都不会多出一份；别人传一样的算他自己的', async () => {
    const [a, b] = await Promise.all([upload(), upload()]);
    assert.deepEqual([[a.status, b.status].sort(), a.body.id === b.body.id], [[200, 201], true]);
    const again = await upload({ externalId: `om_other${n}`, title: '换个标题' });
    assert.deepEqual([again.status, again.body.existed, again.body.id, again.body.title], [200, true, a.body.id, '清理硬盘']);
    const bobs = await upload({ externalId: `om_bob${n}`, authorId: 'on_bob' });
    assert.deepEqual([bobs.status, bobs.body.id === a.body.id], [201, false]);
  });

  test('编号已经用在别人、别的收录上的，退回，不留半份；操作记录写明是谁代传的', async () => {
    const made = await upload();
    const { rows } = await pool.query("select reason from resource_event where resource_id = $1 and action = 'publish'", [made.body.id]);
    assert.deepEqual(rows, [{ reason: '由亚古兽在飞书里代传' }]);
    const before = (await pool.query('select 1 from resource')).rowCount;
    assert.equal((await upload({ authorId: 'on_bob', content: '别的' })).status, 409);
    await write({ externalId: `om_cap${n}` });
    assert.equal((await upload({ externalId: `om_cap${n}`, content: '再别的' })).status, 409);
    assert.equal((await pool.query('select 1 from resource')).rowCount, before);
  });

  test('没登录过平台的人、缺标题或正文、乱写链接、没密钥都不收；只收 POST', async () => {
    const before = (await pool.query('select 1 from resource')).rowCount;
    assert.equal((await upload({ authorId: 'on_nobody' })).status, 404);
    for (const over of [{ title: '' }, { content: ' ' }, { externalId: '' }, { messageUrl: 'javascript:alert(1)' }, { title: '长'.repeat(101) }]) assert.equal((await upload(over)).status, 400, JSON.stringify(over).slice(0, 60));
    assert.equal((await upload({}, 'x')).status, 401);
    assert.equal((await call(null, '/api/v4/agent/prompts', 'GET', undefined, token)).status, 405);
    assert.equal((await pool.query('select 1 from resource')).rowCount, before);
  });

  test('Agent 能取用途标签，按平台的顺序', async () => {
    const got = (await call(null, '/api/v4/agent/tags', 'GET', undefined, token)).body.tags as string[];
    assert.deepEqual(got, (await pool.query('select name from resource_tag order by sort, name')).rows.map(r => r.name));
    assert.ok(got.includes('写作与表达'));
  });
});
