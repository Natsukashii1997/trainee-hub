// 飞书消息接口，给亚古兽的收录工具用（PRD v4.0 第 5.6 节，issue #136），用亚古兽自己的应用身份。
// 接口依据飞书开放平台文档（2026-12-22 读取）：
//   取消息   GET  /open-apis/im/v1/messages/:message_id（群消息还要 im:message.group_msg；机器人不在群里返回 230002）
//   群成员   GET  /open-apis/im/v1/chats/:chat_id/members（不含机器人，一页最多 100）
//   发消息   POST /open-apis/im/v1/messages（uuid 相同的一小时内最多发一条；对方不在应用可用范围返回 230013）
//   会话链接 https://applink.feishu.cn/client/chat/open?openChatId=…（只能打开会话，文档里没有定位到某条消息的写法）
import { type AppCredentials, createFeishuApp, obj, str } from './feishuApp.ts';

/** message 是给人看的中文，不含令牌和消息内容。lasting：短时间内重试也没用（对方收不到、权限没开） */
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

/** 被引用的那条消息；senderId 是 union_id */
export interface Quoted { chatId: string; senderId: string }
export interface Notice { title: string; collectorName: string; url: string }
export interface ImClient {
  /** messageId 引用的是哪条 */
  quoted(messageId: string): Promise<Quoted>;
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
    throw new ImError(REASONS[code] ?? `飞书返回错误（${code || `HTTP ${status}`}）`, code in REASONS);
  }
  async function message(id: string) {
    const { items } = await data(`/im/v1/messages/${encodeURIComponent(id)}?user_id_type=union_id`);
    return obj(Array.isArray(items) ? items[0] : null);
  }

  return {
    async quoted(messageId) {
      const parent = str((await message(messageId)).parent_id);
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
