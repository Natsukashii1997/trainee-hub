// 飞书消息接口，给亚古兽的收录工具用（PRD v4.0 第 5.6 节，issue #136），用亚古兽自己的应用身份。
// 接口依据飞书开放平台文档（2026-12-22 读取）：
//   取消息   GET  /open-apis/im/v1/messages/:message_id（群消息还要 im:message.group_msg；机器人不在群里返回 230002）
//   历史消息 GET  /open-apis/im/v1/messages?container_id_type=chat|thread（一页最多 50；发送人只给 open_id；话题里的回复要按 thread 查）
//   群成员   GET  /open-apis/im/v1/chats/:chat_id/members（不含机器人，一页最多 100）
//   发消息   POST /open-apis/im/v1/messages（uuid 相同的一小时内最多发一条；对方不在应用可用范围返回 230013）
//   会话链接 https://applink.feishu.cn/client/chat/open?openChatId=…（只能打开会话，文档里没有定位到某条消息的写法）
import { type AppCredentials, createFeishuApp, obj, str } from './feishuApp.ts';

/** message 是给人看的中文，不含令牌和消息内容。lasting：飞书明确拒绝了，短时间内重试也没用（对方收不到、权限没开） */
export class ImError extends Error {
  readonly lasting: boolean;
  constructor(message: string, lasting = false) {
    super(message);
    this.lasting = lasting;
  }
}
const REASONS: Record<number, string> = {
  230002: '亚古兽不在这个群里', 230013: '对方不在亚古兽的可用范围里', 230029: '对方已离职', 230034: '对方的飞书编号无效', 230035: '没有给对方发消息的权限',
  232011: '亚古兽不在这个群里', 99991672: '亚古兽的飞书应用没开这个接口的权限',
};
/** 群成员最多翻这么多页（一万人），免得翻页标记出错时停不下来 */
const MAX_PAGES = 100;
/** 过一会儿就好，不算发不到：接口太快、触发限频、同一条正在发送中（消息发送文档的错误码） */
const PASSING = new Set([99991400, 230020, 230049]);

/** 被引用的那条消息；senderId 是 union_id */
export interface Quoted { chatId: string; senderId: string }
export interface Notice { title: string; collectorName: string; url: string }
export interface ImClient {
  /** 确认 messageId 就是提问人正在说的那条：之后他又发过、或别人又找过亚古兽，就抛错。threadId 是提问时所在的话题，不在话题里就留空 */
  assertLatest(messageId: string, threadId: string): Promise<void>;
  /** messageId 引用的是哪条；同时做上面的确认 */
  quoted(messageId: string, threadId: string): Promise<Quoted>;
  /** 群里某个人的名字；不在群里返回空 */
  memberName(chatId: string, unionId: string): Promise<string>;
  /** 告诉原作者；key 相同的一小时内只会发出一条 */
  notify(feishuId: string, key: string, notice: Notice): Promise<void>;
}

export const chatUrl = (chatId: string) => `https://applink.feishu.cn/client/chat/open?${new URLSearchParams({ openChatId: chatId })}`;

export function createImClient(config: AppCredentials, get: typeof fetch = fetch): ImClient {
  const app = createFeishuApp(config, message => new ImError(message), get);

  async function data(path: string, json?: Record<string, unknown>) {
    const { status, body } = await app.request(path, json);
    if (body.code === 0) return obj(body.data);
    const code = Number(body.code ?? 0);
    throw new ImError(REASONS[code] ?? `飞书返回错误（${code || `HTTP ${status}`}）`, code in REASONS || (status >= 400 && status < 500 && status !== 429 && !PASSING.has(code)));
  }
  async function message(id: string) {
    const { items } = await data(`/im/v1/messages/${encodeURIComponent(id)}?user_id_type=union_id`);
    return obj(Array.isArray(items) ? items[0] : null);
  }
  /**
   * 取提问的那条，并确认它是最新的。亚古兽忙着答上一条时又来的消息，Hermes 会接着处理，
   * 但会话信息（发送人、消息编号）还是上一条的（#136 审查跑出来的）；照着写就会记到别人头上、盖掉上一条。
   * Hermes 那边没有可靠的信号，所以直接问飞书：后面有新消息就不写。宁可多问一次，不写错。
   */
  async function latest(id: string, thread: string) {
    const m = await message(id);
    // 用提问当时的话题，不看这条现在有没有话题：事后有人在它下面开话题，它的 thread_id 会变
    const query = new URLSearchParams({ container_id_type: thread ? 'thread' : 'chat', container_id: thread || str(m.chat_id), sort_type: 'ByCreateTimeDesc', page_size: '50' });
    const got = await data(`/im/v1/messages?${query}`);
    const items = (Array.isArray(got.items) ? got.items : []).map(obj);
    const at = items.findIndex(i => i.message_id === id);
    // 最近 50 条里都没有它，说明后面已经来了很多
    const mine = obj(items[at]?.sender).id;
    const newer = at < 0 || items.slice(0, at).some(i => {
      const sender = obj(i.sender);
      return sender.sender_type === 'user' && (!!thread || sender.id === mine || (Array.isArray(i.mentions) && i.mentions.length > 0));
    });
    if (newer) throw new ImError('处理的时候这里又来了新消息，分不清说的是哪一条，这次没有写入');
    return m;
  }

  return {
    async assertLatest(messageId, threadId) {
      await latest(messageId, threadId);
    },
    async quoted(messageId, threadId) {
      const parent = str((await latest(messageId, threadId)).parent_id);
      if (!parent) throw new ImError('没有引用消息：要在飞书里回复（引用）想收录的那条，再让我收');
      const m = await message(parent);
      const sender = obj(m.sender);
      if (m.deleted === true) throw new ImError('原消息已经撤回，不能收录');
      if (m.msg_type === 'merge_forward') throw new ImError('合并转发的消息分不清是谁写的，不能收录；请到原来的群里引用那一条');
      if (sender.sender_type !== 'user') throw new ImError('原消息不是同事发的（可能是机器人），不能收录');
      const chatId = str(m.chat_id);
      const senderId = str(sender.id);
      if (!chatId || !senderId) throw new ImError('飞书没有给出原消息的发送人');
      return { chatId, senderId };
    },
    async memberName(chatId, unionId) {
      let page = '';
      for (let n = 0; n < MAX_PAGES; n++) {
        const query = new URLSearchParams({ member_id_type: 'union_id', page_size: '100', ...(page && { page_token: page }) });
        const got = await data(`/im/v1/chats/${encodeURIComponent(chatId)}/members?${query}`);
        const found = (Array.isArray(got.items) ? got.items : []).map(obj).find(p => p.member_id === unionId);
        if (found) return str(found.name).trim();
        page = got.has_more === true ? str(got.page_token) : '';
        if (!page) break;
      }
      return '';
    },
    async notify(feishuId, key, { title, collectorName, url }) {
      const text = (t: string) => ({ tag: 'text', text: t });
      const content = [
        [text(`${collectorName}把你在飞书里发的一段内容整理后分享到了管培生平台，署名是你：`)],
        [{ tag: 'a', text: title, href: url }],
        [text('不想公开的话，打开后点「下架」就行，不用写理由。')],
      ];
      // 富文本里的文字原样显示；用纯文本消息的话，标题里的 <at> 和链接写法会被飞书解析
      await data(`/im/v1/messages?receive_id_type=${feishuId.startsWith('on_') ? 'union_id' : 'open_id'}`, {
        receive_id: feishuId, msg_type: 'post', content: JSON.stringify({ zh_cn: { title: '你的内容被分享了', content } }), uuid: key,
      });
    },
  };
}
