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
  /** 触发这一轮的消息；认不出就抛错。unionId 是提问人在不同飞书应用之间通用的编号 */
  trigger(caller: Caller): Promise<{ messageId: string; unionId: string; name: string; thread: string }>;
  /** key 相同的一小时内只会发出一次 */
  reply(messageId: string, text: string, key: string): Promise<void>;
  /** 往一个会话里发一条，key 同上。只用来提醒负责人 */
  send(chat: string, text: string, key: string): Promise<void>;
}

/** current：正在答的是哪条消息，见 turn.ts */
export function createCoachIm(config: AppCredentials, current: (caller: Caller) => string, get: typeof fetch = fetch): CoachIm {
  const app = createFeishuApp(config, message => new Error(message), get);
  async function call(path: string, body?: Record<string, unknown>) {
    const got = await app.request(path, body);
    if (got.body.code === 0) return obj(got.body.data);
    throw new Error(`飞书返回错误（${String(got.body.code ?? `HTTP ${got.status}`)}）`);
  }
  return {
    async trigger(caller) {
      const messageId = caller.user && current(caller);
      if (!messageId) throw new Error('认不出触发这一轮的飞书消息');
      const { items } = await call(`/im/v1/messages/${encodeURIComponent(messageId)}?user_id_type=union_id`);
      const m = obj(Array.isArray(items) ? items[0] : null);
      if (str(m.chat_id) !== caller.chat || obj(m.sender).sender_type !== 'user') throw new Error('认不出触发这一轮的飞书消息');
      return { messageId, unionId: str(obj(m.sender).id), name: '', thread: str(m.thread_id) };
    },
    async reply(messageId, text, key) {
      await call(`/im/v1/messages/${encodeURIComponent(messageId)}/reply`, { msg_type: 'text', content: JSON.stringify({ text }), uuid: key.slice(0, 50) });
    },
    async send(chat, text, key) {
      await call('/im/v1/messages?receive_id_type=chat_id', { receive_id: chat, msg_type: 'text', content: JSON.stringify({ text }), uuid: key.slice(0, 50) });
    },
  };
}
