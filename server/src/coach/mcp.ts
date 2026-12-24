// 机械邪龙兽-Coach 的工具（MCP，stdio，一行一条 JSON-RPC），issue #160。接入说明：docs/机械邪龙兽接入.md。
// 机器人的终端、写文件、联网都关掉了，它能碰到的东西只有这里列出来的。
// 谁在问只看 CC Connect 给的会话标识，不看模型说的。负责人的工具只在他本人的私聊里出现，别人那里列不出来，硬调也会被拒。
import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { obj, str as raw } from '../v4/feishuApp.ts';
import { chatUrl, createImClient } from '../v4/feishuIm.ts';
import { createMcp, TOOLS as PLATFORM_TOOLS } from '../v4/mcp.ts';
import { type CoachConfig, credentialsOf, loadConfig } from './config.ts';
import { type Caller, callerOf, type CoachIm, createCoachIm, letters } from './im.ts';
import { createSource, type Index, loadIndex, outline, readDoc, search, type Source } from './kb.ts';
import { flush, type Post, postTo } from './platform.ts';
import { ccHistory, collect, type History } from './record.ts';
import { fromEnv } from './redact.ts';
import { beijing } from './render.ts';
import { KINDS, openStore, type Store } from './store.ts';
import { ccTurn } from './turn.ts';

type Obj = Record<string, unknown>;
/** 引用别的消息来说话时，CC Connect 在前面加的那段 */
const QUOTING = /^\s*(\[Quoted message|--- Reply chain)/;
/** 说的是要上传；「先别上传」「不要发布」这种不算 */
const UPLOADING = /上传|传到|传上|发布|发到|放到|分享|收录|收藏|存到|存进/;
const NOT_YET = new RegExp(`(别|不要|不用|不想|不必|没让你|暂不|先不)(先|再|急着|直接|马上|给我|帮我)*(${UPLOADING.source})`, 'g');
/** 只比字，不比空白。机器人给的改写常放在引用块里，行首的 > 不算正文 */
const squash = (s: string) => s.replace(/^[ \t]*>/gm, '').replace(/\s+/g, '');
type Handle = (msg: Obj) => Promise<{ result: unknown } | { error: { code: number; message: string } } | null>;
interface Tool { name: string; description: string; inputSchema: Obj; owner?: boolean; readOnly?: boolean }

/** 存的是 UTC，给模型的换成北京时间，免得半夜改的文档差一天 */
const readable = (_: string, v: unknown) => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) ? beijing(v) : v);
const str = (v: unknown, max = 5000) => raw(v).replaceAll('\0', '').trim().slice(0, max);
const strings = (v: unknown, max = 20) => (Array.isArray(v) ? v.map(x => str(x, 500)).filter(Boolean).slice(0, max) : []);
const schema = (properties: Obj, required: string[] = []): Obj => ({ type: 'object', properties, required, additionalProperties: false });
const S = (description: string, extra: Obj = {}) => ({ type: 'string', description, ...extra });
const ID = { type: 'integer', description: '问题编号' };
const RECORD = S('这一轮要记进问答记录的问题，标准化成一句话，去掉人名；同一轮每次都填一样的。闲聊、测试、私人问题、对人的评价、薪酬绩效、客户隐私、账号密钥，或者对方说别记的，填空字符串');

export function skillsIn(dir: string) {
  return new Map(readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => {
    const text = readFileSync(join(dir, d.name, 'SKILL.md'), 'utf8');
    return [d.name, { text: text.replace(/^---\n[\s\S]*?\n---\n/, '').trim(), description: /^description:\s*(.+)$/m.exec(text)?.[1] ?? '' }] as const;
  }));
}

export interface CoachOptions {
  config: CoachConfig; caller: Caller; index: () => Index; source: Source; store: Store; im: CoachIm;
  skills: ReturnType<typeof skillsIn>;
  /** 平台的搜索、收录工具，和写问答的接口；没配密钥就是 null，问答只存本机，不能收录 */
  platform: { handle: Handle; post: Post } | null;
  /** 从哪里抄发出去的答案；评测里没有，就不记 */
  history?: History;
  /** 正在用的模型名，网站上会显示 */
  model?: string;
  /** 隔多久看一次答完没有（毫秒） */
  wait?: number;
}

export function createCoach({ config, caller, index, source, store, im, skills, platform, history, model = '', wait = 1000 }: CoachOptions): Handle {
  const isOwner = caller.user === config.owner && caller.chat === config.ownerChat;
  const TOOLS: Tool[] = [
    { name: 'skill', readOnly: true, description: `取一份带教方法，照着做。${[...skills].map(([k, v]) => `${k}：${v.description}`).join(' ')}`, inputSchema: schema({ name: S('方法名', { enum: [...skills.keys()] }), record: RECORD }, ['name', 'record']) },
    { name: 'kb_search', readOnly: true, description: '查路觅管培知识库。用 1–4 个关键词，空格分开，不要整句；没找到就换同义词、减词再查。学校写中文全称；时间线表里期末写作 Final，学期写作 S1、S2、Term。返回片段、确认状态、更新时间和链接，要查几个词就在同一轮一起调用，不要查一个等一个。片段够下结论就直接答；条款、数字被截断时再用 kb_read。', inputSchema: schema({ query: S('关键词，如「安心学Max 退费」'), section: S('只在某个栏目或文档里找，如「04」「产品SKU标准档案」；一般不填'), record: RECORD }, ['query', 'record']) },
    { name: 'record', description: '这一轮没用 kb_search 也没用 skill，但答的是正经问题（比如接着上一条追问），回答之前调一次，这一问才会进问答记录。用过那两样的不用再调；除非前面填了问题、后来发现不该记，就再调一次填空字符串。', inputSchema: schema({ record: RECORD }, ['record']) },
    { name: 'kb_read', readOnly: true, description: '读一篇的原文。id、part 用 kb_search 返回的；一次读一段，返回 next 时可以接着读。', inputSchema: schema({ id: S('文档 id'), part: { type: 'integer', description: '从第几段读起，默认 1' } }, ['id']) },
    { name: 'kb_outline', readOnly: true, description: '看知识库有哪些栏目和文档。hasText 为 false 的只是目录页，没有正文，不能当依据。', inputSchema: schema({ section: S('栏目名，如「08」；不填列一级栏目') }) },
    {
      name: 'issue_add', description: '登记一个没有可靠答案的问题：知识库里没有、几处说法冲突、或只有未确认的依据又影响结论。同一轮先把能确定的答了，再登记，然后把编号告诉提问人。写进来的内容要去掉姓名、联系方式和对人的评价。',
      inputSchema: schema({
        question: S('标准化的问题，一句话'), background: S('理解问题必需的背景和适用条件，去掉个人信息'), kind: S('原因的初步判断', { enum: [...KINDS] }),
        checked: { type: 'array', items: { type: 'string' }, description: '已经查过的文档标题或关键词' }, gap: S('缺什么、或哪两处怎么冲突'), ownerHint: S('建议由谁确认，写岗位或部门；不知道就写「常浩」'),
      }, ['question', 'kind', 'gap', 'ownerHint']),
    },
    { name: 'my_issues', readOnly: true, description: '查当前提问人自己提过的问题有没有答复。', inputSchema: schema({}) },
    { name: 'record_feedback', description: '提问人明确说刚才的回答有用或没用时记下来，不要自己猜。', inputSchema: schema({ useful: { type: 'boolean' } }, ['useful']) },
    { name: 'issue_list', owner: true, readOnly: true, description: '负责人看待解决的问题，按出现次数排。', inputSchema: schema({ status: S('只看某种状态', { enum: ['待确认', '已确认', '已关闭', '已归并'] }) }) },
    { name: 'issue_confirm', owner: true, description: '负责人给出答案后存下来，以后别人问到会用。只存他这一轮亲口确认的内容，不替他补；答案会给所有提问人看，去掉私人内容。返回准备补答的原文，念给他看，等他说发才用 issue_reply。', inputSchema: schema({ id: ID, answer: S('确认的答案'), scope: S('适用范围和例外；他没说就写「未说明」'), sources: { type: 'array', items: { type: 'string' }, description: '依据的文档标题或链接' } }, ['id', 'answer', 'scope']) },
    { name: 'issue_reply', owner: true, description: '把确认过的答案回到每个提问人的原消息下面。会真的发给别人：只有负责人这一轮明确说「发」「回给他们」才用。', inputSchema: schema({ id: ID }, ['id']) },
    { name: 'issue_close', owner: true, description: '负责人说不用处理的问题，关掉。', inputSchema: schema({ id: ID }, ['id']) },
    { name: 'issue_merge', owner: true, description: '负责人确认两个问题是一回事时，把 id 并到 into。', inputSchema: schema({ id: ID, into: { type: 'integer', description: '并到哪一号' } }, ['id', 'into']) },
    { name: 'improvement_add', owner: true, description: '记一条改进建议（补哪篇知识、改哪个方法、修哪个工具）。只是建议，不会改任何正式内容。', inputSchema: schema({ cause: S('看到的问题和原因'), suggestion: S('建议怎么改、怎么验证'), issueIds: { type: 'array', items: { type: 'integer' }, description: '相关问题编号' } }, ['cause', 'suggestion']) },
    { name: 'improvement_set', owner: true, description: '负责人审过一条改进建议后改状态。', inputSchema: schema({ id: { type: 'integer', description: '建议编号' }, status: S('结果', { enum: ['已采纳', '不采纳', '已完成'] }) }, ['id', 'status']) },
    { name: 'review', owner: true, readOnly: true, description: '负责人要复盘时用：这段时间的问答、反馈、重复问题、改进建议和最近一次评测。notRecorded 是没进问答记录的回答条数，闲聊、测试也算在里面。', inputSchema: schema({ days: { type: 'integer', description: '看最近几天，默认 7' } }) },
  ];
  const tags = (() => {
    try {
      return strings(JSON.parse(store.meta('tags') || '[]'), 30);
    } catch {
      return [];
    }
  })();
  const UPLOAD: Tool = {
    name: 'upload_prompt',
    description: '把提问人自己的一份 Prompt 直接上架到管培生平台，署他的名字，所有同事都看得到。他说「上传这个 prompt：……」「把刚才那版发到网站」时用，不用他引用消息，也不用再确认；没说要上传就不用。引用别人的消息、或内容是别人写的，用 capture。',
    inputSchema: schema({
      content: S('Prompt 正文，从对话里一字不差地抄，不改写、不补充；去掉「上传这个 prompt：」这类不属于正文的话'), title: S('标题，说清拿它做什么，20 字以内'), summary: S('一句话介绍：什么时候用、能得到什么，60 字以内'),
      tags: { type: 'array', items: { type: 'string', ...(tags.length && { enum: tags }) }, description: '最贴切的 1 到 3 个用途标签，最贴切的放第一个' },
    }, ['content', 'title', 'summary', 'tags']),
  };
  const extra = !platform ? [] : [UPLOAD, ...PLATFORM_TOOLS.filter(t => t.name === 'capture' || t.name === 'search').map((t): Tool => (t.name === 'search' ? { ...t, name: 'platform_search', readOnly: true } : t))];
  const visible = [...TOOLS, ...extra].filter(t => !t.owner || isOwner);

  /** 不等它发完，免得网站慢的时候拖住回答；一批发完再发下一批，先后不会乱 */
  let sending: Promise<unknown> = Promise.resolve();
  function send() {
    if (platform) sending = sending.then(() => flush(store, platform.post)).catch(() => {});
  }
  function gather() {
    if (history && collect(store, history, index, Boolean(platform))) send();
  }

  /** 记这一轮：答案发出去以后再抄。不等它，不耽误回答 */
  let turn = { id: '', at: '', question: '', messageId: '', thread: '', locating: false };
  let watching = false;
  let who = '';
  function remember(asked: unknown) {
    if (!history || !caller.user) return;
    if (typeof asked !== 'string') throw new Error('record 没填：要记的写成一句话的问题，不该记的填空字符串');
    const question = str(asked, 500);
    if (question) void watch(question).catch(() => {});
  }
  const waiting = (id: string) => store.unanswered().some(w => w.id === id);
  async function watch(question: string) {
    const at = new Date().toISOString();
    // 上一问已经答完的先收掉；这时还在等答案的就是这一轮，几次检索只记一条
    gather();
    // 他又问了新的，说明上一问断了（额度用完、报错），不会再有答案，别把新的并进去
    if (waiting(turn.id) && (history?.asking(caller.chat, caller.user)?.at ?? 0) > Date.parse(turn.at)) store.answered(turn.id);
    if (!waiting(turn.id)) turn = { id: `coach-${randomUUID()}`, at, question, messageId: '', thread: '', locating: false };
    const mine = turn;
    mine.question = question;
    store.expect({ ...mine, chat: caller.chat, asker: caller.user, unionId: who, model });
    // 问飞书要一两秒，先登记再问，免得同一轮的几次检索各记一条；答案先到了也补得上。没问成的，这一轮再检索时再问
    if (!mine.messageId && !mine.locating) {
      mine.locating = true;
      await im.trigger(caller).then(t => {
        who = t.unionId;
        Object.assign(mine, { messageId: t.messageId, thread: t.thread });
        store.located(mine.id, t.messageId, t.thread, t.unionId);
      }, () => {});
      mine.locating = false;
    }
    if (watching) return;
    watching = true;
    try {
      for (let i = 0; waiting(turn.id) && i < 600; i++) {
        await sleep(wait);
        gather();
      }
    } finally {
      watching = false;
    }
  }

  async function viaPlatform(name: string, args: Obj, trigger?: Awaited<ReturnType<CoachIm['trigger']>>) {
    if (!platform) throw new Error('平台还没接上');
    const t = trigger ?? (name === 'search' ? null : await im.trigger(caller));
    const _caller = t && { userId: caller.user, unionId: t.unionId, messageId: t.messageId, chatId: caller.chat, threadId: t.thread };
    const reply = await platform.handle({ id: 1, method: 'tools/call', params: { name, arguments: { ...args, _caller } } });
    const result = obj(reply && 'result' in reply ? reply.result : null);
    const text = raw(obj(Array.isArray(result.content) ? result.content[0] : null).text);
    if (result.isError || !text) throw new Error(text || '平台没有返回结果');
    return JSON.parse(text) as unknown;
  }
  const publicAnswer = (r: Obj) => `关于你之前问的「${raw(r.question)}」，已经确认：\n${raw(r.answer)}${raw(r.scope) && r.scope !== '未说明' ? `\n适用范围：${raw(r.scope)}` : ''}`;

  const run: Record<string, (a: Obj) => unknown> = {
    skill(a) {
      remember(a.record);
      return skills.get(str(a.name))?.text ?? '没有这份方法';
    },
    record(a) {
      remember(a.record);
      if (!str(a.record)) {
        // 上一问已经答完的先收掉，剩下的才是这一轮
        gather();
        store.answered(turn.id);
      }
      return { ok: true };
    },
    kb_search(a) {
      remember(a.record);
      const query = str(a.query, 200);
      const ix = index();
      const hits = search(ix, query, str(a.section, 100));
      const confirmed = store.confirmed(query.toLowerCase().split(/\s+/).filter(Boolean));
      return { indexedAt: ix.syncedAt, ...(confirmed.length && { confirmedByOwner: confirmed }), hits, ...(!hits.length && !confirmed.length && { note: '没找到。换同义词或减词再查一次；还是没有，就说清知识库没有，并用 issue_add 登记' }) };
    },
    kb_read: a => readDoc(index(), source, str(a.id, 100), Number(a.part) || 1),
    kb_outline: a => outline(index(), str(a.section, 100)),
    async issue_add(a) {
      const question = str(a.question, 500);
      const kind = str(a.kind);
      if (!question || !(KINDS as readonly string[]).includes(kind)) throw new Error('question、kind 没填对');
      const messageId = await im.trigger(caller).then(t => t.messageId, () => '');
      const got = store.addIssue({ question, background: str(a.background), kind, checked: strings(a.checked), gap: str(a.gap), ownerHint: str(a.ownerHint, 100), chat: messageId && caller.chat, asker: messageId && caller.user, messageId });
      // 有没有别人问过、问的什么，只给负责人看
      return { ...(isOwner ? got : { id: got.id, status: got.status, answer: got.answer }), note: messageId ? '已登记，确认后能回到原消息补答' : '已登记，但没认出原消息，确认后不能自动补答' };
    },
    my_issues: () => (caller.user ? store.mine(caller.user) : []),
    async record_feedback(a) {
      if (typeof a.useful !== 'boolean') throw new Error('useful 要是 true 或 false');
      gather();
      const last = store.feedback(caller.chat, caller.user, a.useful, history?.last(caller.chat, caller.user) ?? '');
      if (platform) store.queue('/qa/feedback', { externalId: last.external_id, feedback: a.useful ? 'useful' : 'useless' });
      send();
      return { ok: true };
    },
    issue_list: a => store.list(str(a.status)),
    issue_confirm(a) {
      if (!str(a.answer)) throw new Error('answer 是空的');
      const r = store.confirm(Number(a.id), str(a.answer), str(a.scope) || '未说明', strings(a.sources));
      return { ok: true, waiting: store.waiting(Number(a.id)).length, preview: publicAnswer(r) };
    },
    async issue_reply(a) {
      const id = Number(a.id);
      const r = store.issue(id);
      if (r.status !== '已确认') throw new Error('这个问题还没确认答案，不能发');
      const results = { sent: 0, failed: [] as string[] };
      for (const w of store.waiting(id)) {
        try {
          await im.reply(String(w.message_id), publicAnswer(r), `coach-${id}-${String(w.message_id)}`);
          store.replied(id, String(w.chat), String(w.asker));
          results.sent++;
        } catch (e) {
          results.failed.push((e as Error).message);
        }
      }
      return results;
    },
    issue_close(a) { store.closeIssue(Number(a.id)); return { ok: true }; },
    issue_merge(a) { store.merge(Number(a.id), Number(a.into)); return { ok: true }; },
    improvement_add: a => ({ id: store.addImprovement(str(a.cause), str(a.suggestion), (Array.isArray(a.issueIds) ? a.issueIds : []).map(Number).filter(Number.isInteger)) }),
    improvement_set(a) { store.setImprovement(Number(a.id), str(a.status)); return { ok: true }; },
    review(a) {
      const days = Math.min(Math.max(Number(a.days) || 7, 1), 90);
      // 只给条数：漏记的和本来就不该记的程序分不开，原文不往外带
      const notRecorded = history?.replies(Date.now() - days * 86_400_000).filter(text => !store.answeredWith(text)).length;
      return { ...store.review(days), ...(notRecorded !== undefined && { notRecorded }) };
    },
    async upload_prompt(a) {
      if (!platform) throw new Error('平台还没接上');
      const [content, title] = [raw(a.content).replaceAll('\0', '').trim(), str(a.title, 100)];
      if (!content || !title) throw new Error('content、title 没填');
      // 对话记录每条只读得到前两万字，再长的没法核对
      if (content.length > 19_000) throw new Error('正文太长，对话里最多传 19000 字，请他到网站上传');
      const said = history?.recent(caller.chat, caller.user) ?? [];
      const now = said.findLast(e => !e.mine);
      const has = (text: string) => squash(text).includes(squash(content));
      const from = said.filter(e => has(e.text));
      if (!from.length) throw new Error('content 和对话里的原文对不上，要一字不差地抄，不能改写');
      const t = await im.trigger(caller);
      // 上架了全公司都看得到：要他自己说过要传。只看这一句和上一句，Prompt 正文、引用来的话里写的不算
      const before = said.filter(e => !e.mine && e !== now).at(-1)?.text ?? '';
      const orders = [t.text, QUOTING.test(before) ? '' : before].map(x => squash(x).replaceAll(squash(content), ''));
      const order = orders.find(x => UPLOADING.test(x)) ?? '';
      if (!UPLOADING.test(order.replace(NOT_YET, ''))) throw new Error('他没说要上传，先问一句');
      // 署的是他的名，别人写的不能算他的。引用的内容读不到时，要他自己写过、或对话里另外有
      const words = letters(content);
      const elsewhere = letters(t.text).includes(words) || from.some(e => e !== now);
      if ((await im.theirs(t.messageId, t.unionId)).map(letters).some(x => (x ? x.includes(words) : !elsewhere))) throw new Error('这是他引用的别人的消息，用 capture 收录，要署原作者');
      // 之前引用来的不知道是谁写的，机器人复述过也一样；这一句引用着它，上面就查清了
      const checked = now !== undefined && QUOTING.test(now.text) && from.includes(now);
      if (!checked && from.some(e => !e.mine && e !== now && QUOTING.test(e.text))) throw new Error('这段之前在他引用的消息里出现过，分不清是谁写的，请他引用着那条消息再说一次上传');
      const got = obj(await platform.post('/prompts', {
        externalId: `${t.messageId}:${createHash('sha256').update(content).digest('hex').slice(0, 12)}`, authorId: t.unionId, messageUrl: chatUrl(caller.chat), model,
        title, summary: str(a.summary, 300), content, tags: strings(a.tags, 3),
      }));
      return { ok: true, title: got.title, url: `${config.platform?.url.replace(/\/$/, '') ?? ''}${raw(got.path)}`, ...(got.existed === true && { note: '他之前已经传过一模一样的，没有重复上传' }),
        // 抄漏了也看得出来
        ...(has(t.text) && orders[0].length > 40 && { notUploaded: orders[0].slice(0, 200), tell: '他这条消息里还有这些没传进去，是正文的话告诉他' }) };
    },
    platform_search: a => viaPlatform('search', { query: a.query }),
    capture: a => viaPlatform('capture', a),
  };

  return async function handle(msg) {
    if (msg.id === undefined) return null;
    const params = obj(msg.params);
    switch (msg.method) {
      case 'initialize': return { result: { protocolVersion: raw(params.protocolVersion) || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'coach', version: '1.0.0' } } };
      case 'ping': return { result: {} };
      case 'tools/list': return { result: { tools: visible.map(({ owner: _o, readOnly, ...t }) => ({ ...t, annotations: { readOnlyHint: readOnly === true, destructiveHint: false, openWorldHint: false } })) } };
      case 'tools/call': {
        const name = raw(params.name);
        if (!visible.some(t => t.name === name)) return { error: { code: -32602, message: `没有这个工具：${name}` } };
        try {
          const out = await run[name](obj(params.arguments));
          return { result: { content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out, readable) }] } };
        } catch (e) {
          return { result: { content: [{ type: 'text', text: (e as Error).message }], isError: true } };
        }
      }
      default: return { error: { code: -32601, message: `Method not found: ${raw(msg.method)}` } };
    }
  };
}

/** 在标准输入输出上跑起来，一行一条。执行端可能把登录邮箱带进上下文，进来先用 clean 抹掉，不写进登记、问答和网站 */
export function serve(handle: Handle, clean: (text: string) => string = s => s) {
  const send = (message: Obj) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  createInterface({ input: process.stdin }).on('line', async got => {
    const line = clean(got);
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

if (import.meta.main) {
  const home = process.env.COACH_HOME ?? '';
  const config = loadConfig(home);
  const credentials = credentialsOf(config);
  const history = ccHistory(config);
  serve(createCoach({
    config, caller: callerOf(process.env.CC_SESSION_KEY), index: () => loadIndex(home), source: createSource(credentials), store: openStore(home), im: createCoachIm(credentials, ccTurn(config, history)),
    skills: skillsIn(join(home, 'app/skills')),
    platform: config.platform && {
      handle: createMcp({ base: config.platform.url, key: config.platform.key, im: createImClient(credentials) }),
      post: postTo(config.platform),
    },
    model: process.env.COACH_MODEL ?? '', history,
  }), await fromEnv());
}
