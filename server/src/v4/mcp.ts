// 平台的 MCP（stdio，一行一条 JSON-RPC），给亚古兽答疑用（PRD v4.0 第 5.3、11 节，issue #130）。接入说明：docs/亚古兽接入.md。
// 只做协议转换：权限、检查、存储都在平台的 /api/v4/agent/*。
// 提问人、消息编号、模型只认 Hermes 插件写进参数里的 _caller（会覆盖模型自己填的）；没有就不写入，免得记到别人头上。
import { createInterface } from 'node:readline';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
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
    description: '把刚回答的一个问题记进平台的问答记录，全公司登录的人都能看到。同事问的公司业务、流程、工具类问题，答完就记；没答上来的也记，answer 留空。在常浩的私聊里，他明确说要记才记。不要记：闲聊、私人问题、涉及个人评价或薪酬绩效、客户或同事的隐私。question 用一句话写清问题，去掉人名和联系方式。同一条消息再记一次是更新。',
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
];

export interface McpOptions { base: string; key: string; get?: typeof fetch; now?: () => Date }
type Reply = { result: unknown } | { error: { code: number; message: string } };

export function createMcp({ base, key, get = fetch, now = () => new Date() }: McpOptions) {
  const root = base.replace(/\/$/, '');
  /** 每个人在每个会话里最近记的那条，反馈记到它上面；重启就没了，那时如实说找不到 */
  const lastOf = new Map<string, string>();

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

  /** union_id 在两个飞书应用之间通用，优先用它 */
  function callerOf(args: Obj) {
    const c = obj(args._caller);
    const who = str(c.unionId) || str(c.userId);
    const message = str(c.messageId);
    if (!who || !message) throw new Error('拿不到提问人或飞书消息编号，没有记录');
    return { who, message, model: str(c.model), slot: `${str(c.chatId)}/${who}` };
  }

  const run: Record<string, (args: Obj) => Promise<unknown>> = {
    async search(args) {
      const found = await api('GET', `/search?${new URLSearchParams({ q: str(args.query) })}`);
      const tools = (Array.isArray(found.tools) ? found.tools : []).map(obj).map(({ path, ...t }) => ({ ...t, url: root + str(path) }));
      return { ...found, tools };
    },
    async record_answer(args) {
      const c = callerOf(args);
      await api('POST', '/qa', { externalId: c.message, question: args.question, answer: args.answer, sources: args.sources, askerOpenId: c.who, model: c.model, askedAt: now().toISOString() });
      lastOf.set(c.slot, c.message);
      return { ok: true };
    },
    async record_feedback(args) {
      const c = callerOf(args);
      if (typeof args.useful !== 'boolean') throw new Error('useful 要是 true 或 false');
      const last = lastOf.get(c.slot);
      if (!last) throw new Error('找不到他最近记录的问答，没有记');
      await api('POST', '/qa/feedback', { externalId: last, feedback: args.useful ? 'useful' : 'useless' });
      return { ok: true };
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
  const { TRAINEE_HUB_URL: base = '', TRAINEE_HUB_AGENT_KEY: key = '' } = process.env;
  if (!base || !key) {
    console.error('缺环境变量：TRAINEE_HUB_URL、TRAINEE_HUB_AGENT_KEY');
    process.exit(1);
  }
  const handle = createMcp({ base, key });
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
