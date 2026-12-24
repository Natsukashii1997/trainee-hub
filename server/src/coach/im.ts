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

/** 一个表情：飞书的代号、什么时候点的、是不是人点的 */
export interface Reaction { emoji: string; at: number; byPerson: boolean }
/** 触发这一轮的消息。unionId 是提问人在不同飞书应用之间通用的编号；text 是他自己写的字，不含引用的内容 */
export interface Trigger { messageId: string; unionId: string; name: string; thread: string; text: string }

export interface CoachIm {
  /** 认不出就抛错 */
  trigger(caller: Caller): Promise<Trigger>;
  /** 这条消息往上一层层引用的里面，别人（不是机器人、也不是他自己）写的字；读不到内容的（卡片、撤回了）是空字 */
  theirs(messageId: string, unionId: string): Promise<string[]>;
  /** key 相同的一小时内只会发出一次 */
  reply(messageId: string, text: string, key: string): Promise<void>;
  /** 往一个会话里发一条，key 同上。只用来提醒负责人 */
  send(chat: string, text: string, key: string): Promise<void>;
  /** 机器人回在这条消息下面的几条；at 是这一问什么时候答完的 */
  repliesTo(q: { chat: string; thread: string; messageId: string; at: string }): Promise<string[]>;
  /** 一条消息上的表情；消息撤回了就是没有 */
  reactions(messageId: string): Promise<Reaction[]>;
}

/** 只留文字和数字来比：CC Connect 会去掉 @机器人、改写空白和标点 */
export const letters = (s: string) => s.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
/** 消息里写的字，不含 @ 谁；图片、语音没有字。写法跟 CC Connect 一样：链接、代码块照它的写；富文本里的图，它只在被引用时写成 [image] */
function textOf(m: Record<string, unknown>, quoted = false): string {
  let content: unknown;
  try {
    content = JSON.parse(str(obj(m.body).content));
  } catch {
    return '';
  }
  const write = (v: unknown): string => {
    if (Array.isArray(v)) return v.map(write).join(v.some(Array.isArray) ? '\n' : '');
    const { tag, title, text, href, language, content: inner } = obj(v);
    if (tag === 'at') return '';
    if (tag === 'img') return quoted ? '[image]' : '';
    if (tag === 'a' && str(text) && str(href)) return `[${str(text)}](${str(href)})`;
    if (tag === 'code_block' && str(text)) return `\`\`\`${str(language)}\n${str(text)}\n\`\`\``;
    return [str(title), str(text), write(inner ?? [])].filter(Boolean).join('\n');
  };
  return write(content).replace(/@_(user_\d+|all)/g, '');
}
const wordsOf = (m: Record<string, unknown>, quoted = false) => letters(textOf(m, quoted));

/** 去掉「@名字」：正文里的 @ 谁由飞书另外给 */
const withoutNames = (text: string, ...from: Record<string, unknown>[]) => from.flatMap(m => (Array.isArray(m.mentions) ? m.mentions : [])).map(x => str(obj(x).name)).filter(Boolean).reduce((s, n) => s.replaceAll(`@${n}`, ''), text);
/** 飞书说消息已撤回、已删除或找不到 */
const GONE = [230011, 230110, 231003];
/** 引用最多往上看几层，比 CC Connect 拼给模型的多 */
const CHAIN = 10;

/** asked：正在答的那一问，见 turn.ts */
export function createCoachIm(config: AppCredentials, asked: (caller: Caller) => Asked, get: typeof fetch = fetch): CoachIm {
  const app = createFeishuApp(config, message => new Error(message), get);
  async function call(path: string, body?: Record<string, unknown>) {
    const got = await app.request(path, body);
    if (got.body.code === 0) return obj(got.body.data);
    throw Object.assign(new Error(`飞书返回错误（${String(got.body.code ?? `HTTP ${got.status}`)}）`), { code: got.body.code });
  }
  /** 撤回的当成空的；别的错照样抛，不能当它不存在 */
  async function message(id: string) {
    const { items } = await call(`/im/v1/messages/${encodeURIComponent(id)}?user_id_type=union_id`).catch((e: Error & { code?: number }): Record<string, unknown> => {
      if (GONE.includes(Number(e.code))) return {};
      throw e;
    });
    const m = obj(Array.isArray(items) ? items[0] : null);
    return m.deleted === true ? {} : m;
  }
  return {
    async trigger(caller) {
      const { ids, text } = caller.user ? asked(caller) : { ids: [], text: '' };
      const mine = (await Promise.all(ids.map(async id => ({ id, m: await message(id) })))).map(x => ({ ...x, words: wordsOf(x.m) }))
        .filter(({ m, words }) => words && str(m.chat_id) === caller.chat && obj(m.sender).sender_type === 'user');
      let hits = mine.filter(({ m, words }) => letters(withoutNames(text, m)) === words);
      if (!hits.length) {
        // 引用别的消息来问时，前面多一段被引用的内容：结尾要对得上，被引用的那条也要对得上
        const quoting = mine.filter(({ m, words }) => str(m.parent_id) && letters(withoutNames(text, m)).endsWith(words));
        const parents = await Promise.all(quoting.map(({ m }) => message(str(m.parent_id))));
        // 被引用的是卡片、图片就没法比，只有一条可选时才认
        hits = quoting.filter(({ m }, i) => (wordsOf(parents[i], true) ? letters(withoutNames(text, m, parents[i])).includes(wordsOf(parents[i], true)) : quoting.length === 1));
      }
      // 同一句话连发几遍，挂在哪条都一样，取最新的；内容、引用、话题有一样不同就分不清，不猜
      if (new Set(hits.map(({ m }) => JSON.stringify([obj(m.body).content, m.parent_id, m.thread_id]))).size !== 1) throw new Error('认不出触发这一轮的飞书消息');
      const { id, m } = hits[0];
      return { messageId: id, unionId: str(obj(m.sender).id), name: '', thread: str(m.thread_id), text: textOf(m).trim() };
    },
    async theirs(messageId, unionId) {
      const found: string[] = [];
      let above = str((await message(messageId)).parent_id);
      for (let i = 0; above && i < CHAIN; i++) {
        const m = await message(above);
        const { sender_type: type, id } = obj(m.sender);
        if (type !== 'app' && id !== unionId) found.push(textOf(m, true).trim());
        above = str(m.parent_id);
      }
      return found;
    },
    async repliesTo({ chat, thread, messageId, at }) {
      // 话题里的消息要按话题查，那种查法不能给时间范围
      const query = new URLSearchParams(thread ? { container_id_type: 'thread', container_id: thread, sort_type: 'ByCreateTimeDesc' }
        : { container_id_type: 'chat', container_id: chat, sort_type: 'ByCreateTimeDesc', end_time: String(Math.floor(Date.parse(at) / 1000) + 60) });
      const { items } = await call(`/im/v1/messages?${query}&page_size=50`);
      return (Array.isArray(items) ? items : []).map(obj).filter(m => m.parent_id === messageId && obj(m.sender).sender_type === 'app' && m.deleted !== true).map(m => str(m.message_id));
    },
    async reactions(messageId) {
      const { items } = await call(`/im/v1/messages/${encodeURIComponent(messageId)}/reactions?page_size=50`).catch((e: Error & { code?: number }): Record<string, unknown> => {
        if (GONE.includes(Number(e.code))) return {};
        throw e;
      });
      return (Array.isArray(items) ? items : []).map(obj).map(r => ({ emoji: str(obj(r.reaction_type).emoji_type), at: Number(r.action_time), byPerson: obj(r.operator).operator_type === 'user' }));
    },
    async reply(messageId, text, key) {
      await call(`/im/v1/messages/${encodeURIComponent(messageId)}/reply`, { msg_type: 'text', content: JSON.stringify({ text }), uuid: key.slice(0, 50) });
    },
    async send(chat, text, key) {
      await call('/im/v1/messages?receive_id_type=chat_id', { receive_id: chat, msg_type: 'text', content: JSON.stringify({ text }), uuid: key.slice(0, 50) });
    },
  };
}
