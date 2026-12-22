// 飞书知识库卡片（issue #127）：同步规则、浏览和搜索、管理者看状态；飞书接口一层用替身 fetch。连真测试库，写法同 resources.test.ts。
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { createKnowledge, type Knowledge, summaryOf, type WikiSource } from './knowledge.ts';
import { createSession, SESSION_COOKIE, upsertMember } from './session.ts';
import { createWikiClient, type WikiClient, WikiError, type WikiNode } from './wiki.ts';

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
const DAY = new Date('2026-12-20T02:00:00Z');
const node = (token: string, title: string, over: Partial<WikiNode> = {}): WikiNode =>
  ({ token, docToken: `d_${token}`, kind: 'docx', title, url: `https://x.feishu.cn/wiki/${token}`, hasChild: false, editedAt: DAY, ...over });

/** 替身知识库：tree 的键是「空间/上级节点」 */
let names: Record<string, string | Error>;
let tree: Record<string, WikiNode[] | Error>;
let texts: Record<string, string | Error>;
let reads: string[];
const wiki: WikiClient = {
  spaceName: async id => {
    const v = names[id];
    if (v instanceof Error) throw v;
    return v;
  },
  children: async (space, parent) => {
    const v = tree[`${space}/${parent}`] ?? [];
    if (v instanceof Error) throw v;
    return v;
  },
  text: async token => {
    reads.push(token);
    const v = texts[token] ?? '这是一段足够长的正文开头。';
    if (v instanceof Error) throw v;
    return v;
  },
};
const from = (spaceId: string, skip: string[] = []): WikiSource => ({ wiki, spaceId, skip: new Set(skip) });
let knowledge: Knowledge;
beforeEach(async () => {
  await pool.query('delete from knowledge_card; delete from knowledge_sync');
  names = { s1: '员工手册', s2: '财务内部' };
  tree = {
    's1/': [node('a', '入职', { hasChild: true }), node('b', '请假流程')],
    's1/a': [node('c', '电脑申领'), node('d', '别处文档的快捷方式')],
    's2/': [node('z', '工资表')],
  };
  texts = {};
  reads = [];
  knowledge = createKnowledge(pool, from('s1'));
});

async function call(who: string | null, path: string, method = 'GET', k = knowledge): Promise<{ status: number; body: Body }> {
  const server = createApp(pool, { feishu: { config: null }, knowledge: k });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method, headers: who ? { cookie: cookies[who] } : {} });
    return { status: res.status, body: (await res.json()) as Body };
  } finally {
    server.close();
  }
}
const titles = async (query = '') => ((await call('bob', `/api/v4/knowledge${query}`)).body.cards as Body[]).map(c => c.title).sort();
const state = async () => (await call('admin', '/api/v4/admin/knowledge')).body as { cards: number; last: Body };

describe('同步', () => {
  test('只收指定的空间；主题是上级节点；正文只留一句摘要', async () => {
    texts.d_c = '电脑申领\n一、说明\n新同事入职当天到行政领取电脑，需要带工牌。\n第二段是不该存下来的正文';
    await knowledge.sync();
    assert.deepEqual(await titles(), ['入职', '电脑申领', '请假流程', '别处文档的快捷方式'].sort());
    const card = ((await call('bob', '/api/v4/knowledge?q=申领')).body.cards as Body[])[0];
    assert.deepEqual([card.space, card.topic, card.summary, card.url], ['员工手册', '入职', '新同事入职当天到行政领取电脑，需要带工牌。', 'https://x.feishu.cn/wiki/c']);
    assert.ok(!JSON.stringify((await pool.query('select * from knowledge_card')).rows).includes('不该存下来'));
    assert.deepEqual((await call('bob', '/api/v4/knowledge/spaces')).body.spaces, [{ id: 's1', name: '员工手册', count: 4, topics: [{ name: '入职', count: 2 }] }]);
    assert.deepEqual([(await state()).last.ok, (await state()).last.message], [true, '']);
  });

  test('文档删掉、换了空间，卡片跟着没；没改过的文档不重读', async () => {
    await knowledge.sync();
    assert.equal(reads.length, 4);
    tree['s1/'] = [node('a', '入职', { hasChild: true }), node('e', '报销流程')];
    await knowledge.sync();
    assert.deepEqual(reads.slice(4), ['d_e']);
    assert.deepEqual(await titles(), ['入职', '报销流程', '电脑申领', '别处文档的快捷方式'].sort());
    await createKnowledge(pool, from('s2')).sync();
    assert.deepEqual(await titles(), ['工资表']);
  });

  test('点名跳过的目录连同下级都不收；后来才跳过的，下次同步就没了', async () => {
    await knowledge.sync();
    assert.equal((await titles()).length, 4);
    await createKnowledge(pool, from('s1', ['a'])).sync();
    assert.deepEqual(await titles(), ['请假流程']);
  });

  test('应用被移出空间：卡片全删，说明原因；别的错保留上次的卡片', async () => {
    await knowledge.sync();
    tree['s1/a'] = new WikiError('飞书返回错误（131007）');
    await knowledge.sync();
    assert.equal((await titles()).length, 4);
    assert.deepEqual([(await state()).last.ok, (await state()).last.message], [false, '飞书返回错误（131007）']);
    names.s1 = new WikiError('没有权限', { denied: true });
    await knowledge.sync();
    assert.deepEqual(await titles(), []);
    assert.deepEqual([(await state()).last.ok, (await state()).last.message], [false, '飞书应用还没被加进这个知识库']);
  });

  test('应用没权限的子树不收，其余照常；读不了的文档不留旧摘要', async () => {
    await knowledge.sync();
    tree['s1/a'] = new WikiError('没有权限', { denied: true });
    tree['s1/'] = [node('a', '入职', { hasChild: true }), node('b', '请假流程', { editedAt: new Date('2026-12-21T02:00:00Z') })];
    texts.d_b = new WikiError('没有权限', { denied: true });
    await knowledge.sync();
    assert.deepEqual(await titles(), ['入职', '请假流程'].sort());
    assert.equal(((await call('bob', '/api/v4/knowledge?q=请假')).body.cards as Body[])[0].summary, '');
    assert.equal((await state()).last.message, '1 篇文档没读到摘要，下次再试');
  });

  test('快捷方式的原文档已删：不收，并告诉管理者是哪篇', async () => {
    texts.d_d = new WikiError('飞书返回错误（1770003）', { gone: true });
    await knowledge.sync();
    assert.deepEqual(await titles(), ['入职', '电脑申领', '请假流程'].sort());
    assert.equal((await state()).last.message, '1 篇的原文档已经删除，没有收：别处文档的快捷方式');
  });

  test('没开读文档的权限：卡片照收、只试一次、说明原因', async () => {
    texts = { d_a: new WikiError('没权限', { noScope: true }), d_b: new WikiError('没权限', { noScope: true }), d_c: new WikiError('没权限', { noScope: true }) };
    await knowledge.sync();
    assert.equal((await titles()).length, 4);
    assert.equal(reads.length, 1);
    assert.equal((await state()).last.message, '飞书应用没开读文档的权限，卡片暂时没有摘要');
  });

  test('同时触发只跑一次；刚成功过的不会一启动又跑', async () => {
    await Promise.all([knowledge.sync(), knowledge.sync()]);
    assert.equal(reads.length, 4);
    const again = createKnowledge(pool, { ...from('s1'), wiki: { ...wiki, spaceName: async () => { throw new Error('不该再跑'); } } });
    const stop = again.schedule();
    await new Promise(resolve => setTimeout(resolve, 100));
    stop();
    assert.equal((await state()).last.ok, true);
  });
});

describe('浏览、搜索、权限', () => {
  test('按空间和主题筛；全局搜索里有知识一组；没登录看不了', async () => {
    await knowledge.sync();
    assert.deepEqual(await titles(`?space=s1&topic=${encodeURIComponent('入职')}`), ['别处文档的快捷方式', '电脑申领'].sort());
    assert.deepEqual(await titles('?space=s2'), []);
    const all = (await call('bob', `/api/v4/search?q=${encodeURIComponent('请假')}`)).body;
    assert.deepEqual([(all.knowledge as Body[]).map(c => c.title), all.knowledgeTotal], [['请假流程'], 1]);
    assert.equal((await call(null, '/api/v4/knowledge')).status, 401);
  });

  test('状态和手动同步只给管理者；没配飞书应用时说明白', async () => {
    assert.equal((await call('bob', '/api/v4/admin/knowledge')).status, 403);
    assert.equal((await call('bob', '/api/v4/admin/knowledge/sync', 'POST')).status, 403);
    assert.equal((await call('admin', '/api/v4/admin/knowledge/sync', 'POST')).status, 202);
    await knowledge.sync();
    assert.equal((await state()).cards, 4);
    const none = await call('admin', '/api/v4/admin/knowledge/sync', 'POST', createKnowledge(pool, null));
    assert.deepEqual([none.status, none.body.error], [409, '服务端没配飞书应用或知识库编号，不能同步']);
  });
});

test('摘要：跳过标题、小标题和图片文件名，太长截断，空文档留空', () => {
  assert.equal(summaryOf('请假流程\n说明\n提前一天在飞书里提交审批。', '请假流程'), '提前一天在飞书里提交审批。');
  assert.equal(summaryOf('长'.repeat(300), 't').length, 100);
  assert.equal(summaryOf('\n请假流程\n', '请假流程'), '');
  assert.equal(summaryOf('img_v3_0210i_ab9e64cf.jpg\n常规4月 价格图.PNG\n五月主推灵活学课时卡。', 't'), '五月主推灵活学课时卡。');
});

describe('飞书接口', () => {
  type Hit = { url: string; auth: string | null };
  function fake(replies: Record<string, { status?: number; body: unknown }[]>) {
    const hits: Hit[] = [];
    const slept: number[] = [];
    const get = (async (input: string, init?: RequestInit) => {
      const u = new URL(input);
      hits.push({ url: u.pathname + u.search, auth: new Headers(init?.headers).get('authorization') });
      if (u.pathname.endsWith('/tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 't-1', expire: 7200 });
      const next = replies[u.pathname.replace('/open-apis', '')].shift()!;
      return Response.json(next.body, { status: next.status ?? 200 });
    }) as typeof fetch;
    return { hits, slept, client: createWikiClient({ appId: 'a', appSecret: 's' }, get, async ms => { slept.push(ms); }) };
  }

  test('翻页取全，令牌只换一次；没带网址的自己拼', async () => {
    const path = '/wiki/v2/spaces/s1/nodes';
    const { client, hits } = fake({ [path]: [
      { body: { code: 0, data: { has_more: true, page_token: 'p2', items: [{ node_token: 'n1', obj_token: 'd1', obj_type: 'docx', title: '一', has_child: true, obj_edit_time: '1766196000', node_type: 'origin', url: 'javascript:alert(1)' }] } } },
      { body: { code: 0, data: { has_more: false, items: [{ node_token: 'n2', obj_type: 'sheet', title: '二', node_type: 'shortcut' }, { title: '没编号' }] } } },
    ] });
    const nodes = await client.children('s1', 'up');
    assert.deepEqual(nodes.map(n => [n.token, n.url, n.hasChild, n.editedAt?.toISOString() ?? null]), [
      ['n1', 'https://feishu.cn/wiki/n1', true, new Date(1766196000_000).toISOString()], ['n2', 'https://feishu.cn/wiki/n2', false, null]]);
    assert.deepEqual(hits.map(h => h.url.replace('/open-apis', '')), ['/auth/v3/tenant_access_token/internal', `${path}?page_size=50&parent_node_token=up`, `${path}?page_size=50&parent_node_token=up&page_token=p2`]);
    assert.equal(hits[1].auth, 'Bearer t-1');
  });

  test('太快了就等一会再来；没权限、没开接口分得清', async () => {
    const { client, slept } = fake({
      '/wiki/v2/spaces/s1': [{ status: 400, body: { code: 99991400 } }, { body: { code: 0, data: { space: { space_id: 's1', name: '手册', visibility: 'private' } } } }],
      '/wiki/v2/spaces/s1/nodes': [{ status: 400, body: { code: 131006, msg: 'permission denied' } }],
      '/docx/v1/documents/d1/raw_content': [{ status: 400, body: { code: 99991672, msg: 'Access denied' } }, { status: 400, body: { code: 1770003, msg: 'resource deleted' } }],
    });
    assert.equal(await client.spaceName('s1'), '手册');
    assert.ok(slept.includes(2000));
    await assert.rejects(client.children('s1', ''), (e: WikiError) => e.denied && !e.noScope);
    await assert.rejects(client.text('d1'), (e: WikiError) => e.noScope && !e.denied);
    await assert.rejects(client.text('d1'), (e: WikiError) => e.gone && !e.denied);
  });
});
