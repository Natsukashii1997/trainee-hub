// 飞书知识库只读接口（wiki.ts）：翻页、限速、权限分得清。用替身 fetch，不连数据库。
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createWikiClient, type WikiError } from './wiki.ts';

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
