// 机械邪龙兽要的两件飞书消息的事（issue #160）：找出这一轮是哪条消息触发的，把确认后的答案回到原消息下面。
import { type AppCredentials, createFeishuApp, obj, str } from '../v4/feishuApp.ts';

export interface Caller { chat: string; user: string }
/**
 * CC Connect 启动执行端时给的会话标识：feishu:<会话>:<人>。这是程序给的，模型改不了。
 * 拿不到、或者不是这个样子（比如按话题分会话时没有人），就当不认识，只给公开的功能。
 */
export function callerOf(sessionKey: string | undefined): Caller {
  const m = /^feishu:(oc_\w+):(ou_\w+)$/.exec(sessionKey ?? '');
  return m ? { chat: m[1], user: m[2] } : { chat: '', user: '' };
}

export interface CoachIm {
  /** 触发这一轮的消息：这个人在这个会话里最近发的一条，要在十分钟内。话题里的消息这样查不到，没有这个限制就会认成他更早的一条 */
  trigger(caller: Caller): Promise<{ messageId: string; unionId: string; name: string; thread: string }>;
  /** 提问人在不同飞书应用之间通用的编号 */
  unionId(caller: Caller): Promise<string>;
  /** key 相同的一小时内只会发出一次 */
  reply(messageId: string, text: string, key: string): Promise<void>;
}

export function createCoachIm(config: AppCredentials, get: typeof fetch = fetch): CoachIm {
  const app = createFeishuApp(config, message => new Error(message), get);
  async function call(path: string, body?: Record<string, unknown>) {
    const got = await app.request(path, body);
    if (got.body.code === 0) return obj(got.body.data);
    throw new Error(`飞书返回错误（${String(got.body.code ?? `HTTP ${got.status}`)}）`);
  }
  async function latest({ chat, user }: Caller) {
    if (!chat || !user) throw new Error('认不出提问人');
    const query = new URLSearchParams({ container_id_type: 'chat', container_id: chat, sort_type: 'ByCreateTimeDesc', page_size: '30' });
    const { items } = await call(`/im/v1/messages?${query}`);
    const mine = (Array.isArray(items) ? items : []).map(obj).find(m => obj(m.sender).sender_type === 'user' && obj(m.sender).id === user);
    const messageId = str(mine?.message_id);
    if (!messageId) throw new Error('找不到触发这一轮的飞书消息');
    const full = await call(`/im/v1/messages/${encodeURIComponent(messageId)}?user_id_type=union_id`);
    const m = obj(Array.isArray(full.items) ? full.items[0] : null);
    return { messageId, unionId: str(obj(m.sender).id), name: '', thread: str(m.thread_id), sentAt: Number(mine?.create_time) };
  }
  return {
    async trigger(caller) {
      const { sentAt, ...m } = await latest(caller);
      if (!(Date.now() - sentAt < 600_000)) throw new Error('找不到触发这一轮的飞书消息');
      return m;
    },
    unionId: async caller => (await latest(caller)).unionId,
    async reply(messageId, text, key) {
      await call(`/im/v1/messages/${encodeURIComponent(messageId)}/reply`, { msg_type: 'text', content: JSON.stringify({ text }), uuid: key.slice(0, 50) });
    },
  };
}
