// 飞书消息客户端（issue #136）：飞书用替身，不发真消息。
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createImClient } from './feishuIm.ts';

type Obj = Record<string, unknown>;
/** replies：路径（不含查询串）→ 依次返回的内容 */
function fake(replies: Record<string, Obj[]>) {
  const hits: { method: string; url: string; body: Obj }[] = [];
  const get = (async (input: string, init: RequestInit = {}) => {
    const url = input.replace('https://open.feishu.cn/open-apis', '');
    if (url.startsWith('/auth/')) return Response.json({ code: 0, tenant_access_token: 't-1', expire: 7200 });
    assert.equal((init.headers as Record<string, string>).authorization, 'Bearer t-1');
    hits.push({ method: init.method ?? 'GET', url, body: init.body ? JSON.parse(String(init.body)) : {} });
    const next = replies[url.split('?')[0]]?.shift();
    assert.ok(next, `没准备的请求：${url}`);
    return Response.json(next, { status: next.code === 0 ? 200 : 400 });
  }) as typeof fetch;
  return { im: createImClient({ appId: 'cli_x', appSecret: 's' }, get), hits };
}
const msg = (over: Obj) => ({ code: 0, data: { items: [{ chat_id: 'oc_1', msg_type: 'text', deleted: false, sender: { id: 'on_bob', id_type: 'union_id', sender_type: 'user' }, ...over }] } });
const ASK = '/im/v1/messages/om_ask';
const LIST = '/im/v1/messages';
/** 会话里的消息，新的在前；历史消息接口只给 open_id */
const history = (...items: Obj[]) => ({ code: 0, data: { has_more: false, items } });
const said = (message_id: string, who: string, over: Obj = {}) => ({ message_id, sender: { id: who, id_type: 'open_id', sender_type: 'user' }, ...over });
const alone = () => history(said('om_ask', 'ou_a'));
const PARENT = '/im/v1/messages/om_parent';

describe('引用的是哪条', () => {
  test('先查提问那条引用了谁，再查原消息的发送人和群', async () => {
    const { im, hits } = fake({ [ASK]: [msg({ parent_id: 'om_parent' })], [LIST]: [alone()], [PARENT]: [msg({})] });
    assert.deepEqual(await im.quoted('om_ask', ''), { chatId: 'oc_1', senderId: 'on_bob' });
    assert.deepEqual(hits.map(h => h.url), [`${ASK}?user_id_type=union_id`, `${LIST}?container_id_type=chat&container_id=oc_1&sort_type=ByCreateTimeDesc&page_size=50`, `${PARENT}?user_id_type=union_id`]);
  });

  test('没引用、撤回了、合并转发、机器人发的、不在群里：说清原因', async () => {
    await assert.rejects(fake({ [ASK]: [msg({})], [LIST]: [alone()] }).im.quoted('om_ask', ''), /没有引用消息/);
    const cases: [Obj, RegExp][] = [
      [msg({ deleted: true }), /撤回/], [msg({ msg_type: 'merge_forward' }), /合并转发/], [msg({ sender: { id: 'cli_a', sender_type: 'app' } }), /机器人/],
      [msg({ sender: { sender_type: 'user' } }), /没有给出/], [{ code: 230002, msg: 'out' }, /不在这个群里/], [{ code: 12345 }, /12345/],
    ];
    for (const [parent, why] of cases) await assert.rejects(fake({ [ASK]: [msg({ parent_id: 'om_parent' })], [LIST]: [alone()], [PARENT]: [parent] }).im.quoted('om_ask', ''), why);
  });
});

test('处理时又来了新消息就不写：他自己又发、别人又 @、话题里有人说、早被刷过去；别人闲聊和机器人的不算', async () => {
  const ask = said('om_ask', 'ou_a');
  const check = (items: Obj[], over: Obj = {}) => fake({ [ASK]: [msg(over)], [LIST]: [history(...items)] }).im.assertLatest('om_ask', '');
  await check([said('om_2', 'ou_b'), said('om_3', 'cli_x', { sender: { id: 'cli_x', sender_type: 'app' }, mentions: [{ id: 'ou_a' }] }), ask, said('om_0', 'ou_a')]);
  for (const items of [[said('om_2', 'ou_a'), ask], [said('om_2', 'ou_b', { mentions: [{ id: 'ou_bot' }] }), ask], [said('om_2', 'ou_b')]]) await assert.rejects(check(items), /又来了新消息/);
  // 在主会话里问的，事后被人开了话题：仍然查主会话
  await assert.rejects(check([said('om_2', 'ou_a'), ask], { thread_id: 'omt_9' }), /又来了新消息/);
  const { im, hits } = fake({ [ASK]: [msg({ thread_id: 'omt_1' })], [LIST]: [history(said('om_2', 'ou_b'), ask)] });
  await assert.rejects(im.assertLatest('om_ask', 'omt_1'), /又来了新消息/);
  assert.match(hits[1].url, /container_id_type=thread&container_id=omt_1/);
});

test('群成员翻页找名字；找不到返回空', async () => {
  const path = '/im/v1/chats/oc_1/members';
  const pages = () => ({ [path]: [
    { code: 0, data: { has_more: true, page_token: 'p2', items: [{ member_id: 'on_a', name: '甲' }] } }, { code: 0, data: { has_more: false, items: [{ member_id: 'on_bob', name: '小白' }] } },
  ] });
  const { im, hits } = fake(pages());
  assert.equal(await im.memberName('oc_1', 'on_bob'), '小白');
  assert.deepEqual(hits.map(h => h.url), [`${path}?member_id_type=union_id&page_size=100`, `${path}?member_id_type=union_id&page_size=100&page_token=p2`]);
  assert.equal(await fake(pages()).im.memberName('oc_1', 'on_none'), '');
});
