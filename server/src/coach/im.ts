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

/** 这一问的原文，和可能就是它的几条消息，新的在前 */
export interface Asked { ids: string[]; text: string }

export interface CoachIm {
  /** 触发这一轮的消息；认不出就抛错。unionId 是提问人在不同飞书应用之间通用的编号 */
  trigger(caller: Caller): Promise<{ messageId: string; unionId: string; name: string; thread: string }>;
  /** key 相同的一小时内只会发出一次 */
  reply(messageId: string, text: string, key: string): Promise<void>;
  /** 往一个会话里发一条，key 同上。只用来提醒负责人 */
  send(chat: string, text: string, key: string): Promise<void>;
}

/** 只留文字和数字来比：CC Connect 会去掉 @机器人、改写空白和标点 */
const letters = (s: string) => s.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
/** 消息里写的字，不含 @ 谁；图片、语音没有字 */
function wordsOf(m: Record<string, unknown>): string {
  let content: unknown;
  try {
    content = JSON.parse(str(obj(m.body).content));
  } catch {
    return '';
  }
  const texts = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap(texts) : obj(v).tag === 'at' ? [] : [str(obj(v).title), str(obj(v).text), ...texts(obj(v).content ?? [])]);
  return letters(texts(content).join('').replace(/@_(user_\d+|all)/g, ''));
}

/** asked：正在答的那一问，见 turn.ts */
export function createCoachIm(config: AppCredentials, asked: (caller: Caller) => Asked, get: typeof fetch = fetch): CoachIm {
  const app = createFeishuApp(config, message => new Error(message), get);
  async function call(path: string, body?: Record<string, unknown>) {
    const got = await app.request(path, body);
    if (got.body.code === 0) return obj(got.body.data);
    throw new Error(`飞书返回错误（${String(got.body.code ?? `HTTP ${got.status}`)}）`);
  }
  const found = (m: Record<string, unknown>, messageId: string) => ({ messageId, unionId: str(obj(m.sender).id), name: '', thread: str(m.thread_id) });
  return {
    async trigger(caller) {
      const { ids, text } = caller.user ? asked(caller) : { ids: [], text: '' };
      let quoted: Record<string, unknown> | undefined;
      for (const id of ids) {
        // 撤回的取不到，接着看下一条
        const { items } = await call(`/im/v1/messages/${encodeURIComponent(id)}?user_id_type=union_id`).catch((): Record<string, unknown> => ({}));
        const m = obj(Array.isArray(items) ? items[0] : null);
        const words = wordsOf(m);
        if (!words || str(m.chat_id) !== caller.chat || obj(m.sender).sender_type !== 'user') continue;
        const names = (Array.isArray(m.mentions) ? m.mentions : []).map(x => str(obj(x).name)).filter(Boolean);
        const said = letters(names.reduce((s, n) => s.replaceAll(`@${n}`, ''), text));
        if (said === words) return found(m, id);
        // 引用别的消息来问时，前面多一段被引用的内容。先不急着认，后面有一字不差的以它为准
        if (said.endsWith(words)) quoted ??= { ...m, message_id: id };
      }
      if (!quoted) throw new Error('认不出触发这一轮的飞书消息');
      return found(quoted, str(quoted.message_id));
    },
    async reply(messageId, text, key) {
      await call(`/im/v1/messages/${encodeURIComponent(messageId)}/reply`, { msg_type: 'text', content: JSON.stringify({ text }), uuid: key.slice(0, 50) });
    },
    async send(chat, text, key) {
      await call('/im/v1/messages?receive_id_type=chat_id', { receive_id: chat, msg_type: 'text', content: JSON.stringify({ text }), uuid: key.slice(0, 50) });
    },
  };
}
