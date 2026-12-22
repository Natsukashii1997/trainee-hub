// 平台的 MCP（stdio，一行一条 JSON-RPC），给亚古兽答疑、收录用（PRD v4.0 第 5.3、5.6、11 节，issue #130、#136）。接入说明：docs/亚古兽接入.md。
// 只做协议转换：权限、检查、存储都在平台的 /api/v4/agent/*。
// 提问人、消息编号、模型只认 Hermes 插件写进参数里的 _caller（会覆盖模型自己填的）；没有就不写入，免得记到别人头上。
// 收录时原消息是谁发的、在哪个群，由这里拿消息编号去问飞书，也不采用模型填的。
import { createInterface } from 'node:readline';
import { obj } from './feishuApp.ts';
import { chatUrl, createImClient, type ImClient } from './feishuIm.ts';
import { createNotifier, NOTIFY_EVERY_MS, type PendingNotice } from './notifier.ts';

type Obj = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const TOOLS = [
  {
    name: 'search',
    description: '搜管培生平台：企业知识（飞书知识库文档）、团队工具（Prompt、Skill）、历史问答。回答公司业务、流程、工具类问题前先搜。所有词都要命中，所以用 1–3 个关键词、空格分开，不要整句；没结果就换词或减词再搜。摘要只有一句，要引用具体内容先打开原文读。',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: '关键词，如「补考 退费」' } }, required: ['query'] },
  },
  {
    name: 'record_answer',
    description: '把刚回答的一个问题记进平台的问答记录，全公司登录的人都能看到。同事问的公司业务、流程、工具类问题，答完就记；没答上来的也记，answer 留空。在常浩的私聊里，他明确说要记才记。没记上就算了，不要让提问人为了记录再问一遍。不要记：闲聊、私人问题、涉及个人评价或薪酬绩效、客户或同事的隐私。question 用一句话写清问题，去掉人名和联系方式。同一条消息再记一次是更新。',
    inputSchema: {
      type: 'object',
      properties: {
        question: { type: 'string', description: '问题，一句话' },
        answer: { type: 'string', description: '答案；没答上来就留空' },
        sources: { type: 'array', description: '答案依据的文档，最多 20 条', items: { type: 'object', properties: { title: { type: 'string' }, url: { type: 'string', description: '以 https:// 开头' } }, required: ['url'] } },
      },
      required: ['question'],
    },
  },
  {
    name: 'record_feedback',
    description: '提问人说刚才的回答有用或没用时，记到他最近一条已经记录的问答上。只在他明确表态时用，不要自己猜。',
    inputSchema: { type: 'object', properties: { useful: { type: 'boolean' } }, required: ['useful'] },
  },
  {
    name: 'capture',
    description: '把提问人引用（回复）的那条飞书消息收进平台的「待确认」，他到网站上改好、确认后才会保存。只在他明确说要收录、收藏、分享这条消息时用；没有引用消息就先请他引用那一条再说；不要停下来反问去向。返回说又来了新消息时，请他等你答完再单独引用一次。原作者和原消息由程序核对，不用你填。私聊里引用的消息会算成他自己写的，别人的内容请他到原来的群里引用。正文忠于原消息，只整理格式，不加原文没有的内容；去掉客户和同事的隐私、联系方式。收好后把返回的网址和原作者名字发给他，请他核对，说明要打开确认才算数。',
    inputSchema: {
      type: 'object',
      properties: {
        destination: { type: 'string', enum: ['favorite', 'share', 'faq', 'experience'], description: 'favorite 收藏到他自己的工具箱（只有他看得到）；share 分享给全公司；faq 收为常见问题；experience 标记为有价值的经验。他没说清就用 favorite' },
        title: { type: 'string', description: '标题，最多 100 字；faq 时写问题' },
        summary: { type: 'string', description: '一句话介绍，最多 300 字；faq 时不用填' },
        content: { type: 'string', description: '正文；faq 时写答案。消息只是一个 GitHub 链接时，写链接和一段摘要' },
        resourceId: { type: 'string', description: '消息说的就是平台上已有的 Prompt 或 Skill 时，填它网址里 /v4/share/ 后面那段，这时 content 可以不填' },
      },
      required: ['destination', 'title'],
    },
  },
];

export interface McpOptions { base: string; key: string; get?: typeof fetch; now?: () => Date; im: ImClient }
type Reply = { result: unknown } | { error: { code: number; message: string } };

/** 调平台的 Agent 接口；失败时抛中文原因 */
function createApi({ base, key, get = fetch }: Pick<McpOptions, 'base' | 'key' | 'get'>) {
  const root = base.replace(/\/$/, '');
  async function api(method: string, path: string, body?: Obj): Promise<Obj> {
    let res: Response;
    try {
      res = await get(`${root}/api/v4/agent${path}`, {
        method, headers: { authorization: `Bearer ${key}`, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new Error('连不上管培生平台');
    }
    const data = obj(await res.json().catch(() => null));
    if (!res.ok) throw new Error(`管培生平台没接受（${res.status}）：${str(data.error) || '没有说明原因'}`);
    return data;
  }
  return { root, api };
}

/** 通知原作者要用的平台那一半 */
export function noticeSource(options: Pick<McpOptions, 'base' | 'key' | 'get'>) {
  const { root, api } = createApi(options);
  return {
    async list(): Promise<PendingNotice[]> {
      const { notices } = await api('GET', '/notices');
      return (Array.isArray(notices) ? notices : []).map(obj)
        .map(n => ({ resourceId: str(n.resourceId), title: str(n.title), authorId: str(n.authorId), collectorName: str(n.collectorName), url: root + str(n.path) }));
    },
    async done(resourceId: string) {
      await api('POST', '/notices', { resourceId });
    },
    async failed(resourceId: string) {
      await api('POST', '/notices', { resourceId, failed: true });
    },
  };
}

export function createMcp({ base, key, get, now = () => new Date(), im }: McpOptions) {
  const { root, api } = createApi({ base, key, get });
  /** 每个人在每个会话里最近记的那条，反馈记到它上面；重启就没了，那时如实说找不到 */
  const lastOf = new Map<string, string>();

  /** union_id 在两个飞书应用之间通用，优先用它 */
  function callerOf(args: Obj) {
    const c = obj(args._caller);
    const who = str(c.unionId) || str(c.userId);
    const message = str(c.messageId);
    if (!who || !message) throw new Error('拿不到提问人或飞书消息编号，没有记录');
    return { who, message, model: str(c.model), name: str(c.userName), unionId: str(c.unionId), thread: str(c.threadId), slot: `${str(c.chatId)}/${who}` };
  }

  const run: Record<string, (args: Obj) => Promise<unknown>> = {
    async search(args) {
      const found = await api('GET', `/search?${new URLSearchParams({ q: str(args.query) })}`);
      const tools = (Array.isArray(found.tools) ? found.tools : []).map(obj).map(({ path, ...t }) => ({ ...t, url: root + str(path) }));
      return { ...found, tools };
    },
    async record_answer(args) {
      const c = callerOf(args);
      // 先忘掉上一条：这条没记上时，后面的「没用」不能算到上一条头上
      lastOf.delete(c.slot);
      await im.assertLatest(c.message, c.thread);
      await api('POST', '/qa', { externalId: c.message, question: args.question, answer: args.answer, sources: args.sources, askerOpenId: c.who, model: c.model, askedAt: now().toISOString() });
      lastOf.set(c.slot, c.message);
      return { ok: true };
    },
    async record_feedback(args) {
      const c = callerOf(args);
      if (typeof args.useful !== 'boolean') throw new Error('useful 要是 true 或 false');
      const last = lastOf.get(c.slot);
      if (!last) throw new Error('找不到他最近记录的问答，没有记');
      await im.assertLatest(c.message, c.thread);
      await api('POST', '/qa/feedback', { externalId: last, feedback: args.useful ? 'useful' : 'useless' });
      return { ok: true };
    },
    async capture(args) {
      const c = callerOf(args);
      if (!c.unionId) throw new Error('拿不到收录人的飞书编号，没有收录');
      const { chatId, senderId } = await im.quoted(c.message, c.thread);
      const authorName = (senderId === c.unionId && c.name) || (await im.memberName(chatId, senderId));
      if (!authorName) throw new Error('查不到原作者的名字（可能已经不在这个群里），没有收录');
      const saved = await api('POST', '/captures', {
        externalId: c.message, collectorId: c.unionId, messageUrl: chatUrl(chatId), authorId: senderId, authorName, model: c.model,
        destination: args.destination, title: args.title, summary: args.summary, content: args.content, resourceId: args.resourceId,
      });
      return { ok: true, url: root + str(saved.path), author: authorName };
    },
  };

  /** 处理一条请求；通知（没有 id）不回，返回 null */
  return async function handle(msg: Obj): Promise<Reply | null> {
    if (msg.id === undefined) return null;
    const params = obj(msg.params);
    switch (msg.method) {
      case 'initialize': {
        const asked = str(params.protocolVersion);
        return { result: { protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'traineehub', version: '1.0.0' } } };
      }
      case 'ping': return { result: {} };
      case 'tools/list': return { result: { tools: TOOLS } };
      case 'tools/call': {
        const name = str(params.name);
        if (!Object.hasOwn(run, name)) return { error: { code: -32602, message: `没有这个工具：${name}` } };
        try {
          return { result: { content: [{ type: 'text', text: JSON.stringify(await run[name](obj(params.arguments))) }] } };
        } catch (e) {
          return { result: { content: [{ type: 'text', text: (e as Error).message }], isError: true } };
        }
      }
      default: return { error: { code: -32601, message: `Method not found: ${String(msg.method)}` } };
    }
  };
}

if (import.meta.main) {
  const { TRAINEE_HUB_URL: base = '', TRAINEE_HUB_AGENT_KEY: key = '', FEISHU_APP_ID: appId = '', FEISHU_APP_SECRET: appSecret = '', TRAINEE_HUB_NOTIFY: notify = '' } = process.env;
  if (!base || !key || !appId || !appSecret) {
    console.error('缺环境变量：TRAINEE_HUB_URL、TRAINEE_HUB_AGENT_KEY、FEISHU_APP_ID、FEISHU_APP_SECRET');
    process.exit(1);
  }
  const im = createImClient({ appId, appSecret });
  const handle = createMcp({ base, key, im });
  if (notify === '1') {
    // stdout 只能走协议，日志写 stderr；unref：Hermes 关掉输入后进程照常退出
    const tick = createNotifier({ ...noticeSource({ base, key }), im, log: line => console.error(line) });
    setInterval(() => void tick(), NOTIFY_EVERY_MS).unref();
    void tick();
  }
  const send = (message: Obj) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  createInterface({ input: process.stdin }).on('line', async line => {
    if (!line.trim()) return;
    let msg: Obj;
    try {
      msg = obj(JSON.parse(line));
    } catch {
      send({ id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    const reply = await handle(msg);
    if (reply) send({ id: msg.id, ...reply });
  });
}
