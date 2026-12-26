// v4 前端调后端的一层（issue #114）：/api/v4/* 都从这里走。
// 失败抛 V4Error，message 是后端给的中文原因，页面直接显示；status 0 是连不上后端，401 是没登录或登录过期。

export type ResourceType = 'prompt' | 'skill';
export type ResourceStatus = 'draft' | 'published' | 'unpublished';

export const TYPE_TEXT: Record<ResourceType, string> = { prompt: 'Prompt', skill: 'Skill' };
export const STATUS_TEXT: Record<ResourceStatus, string> = { draft: '草稿', published: '已上架', unpublished: '已下架' };
export const MAX_TAGS = 3;
export const MAX_PACKAGE_MB = 10;

export interface Me { id: string; name: string; avatarUrl: string | null; isAdmin: boolean }
export interface LoginOptions { feishu: boolean; demo: { key: string; name: string; isAdmin: boolean }[] }

/** 卡片底色，名字和后端 resources.ts 的 PAINTS 一致 */
export const PAINTS = ['blue', 'ink', 'sky', 'violet', 'green', 'yellow', 'peach', 'white'] as const;
export type Paint = (typeof PAINTS)[number];

export type DemoKind = 'compare' | 'before_after' | 'steps' | 'clarify' | 'insights' | 'dialogue';
export type DemoStatus = 'pending' | 'ready' | 'skipped' | 'hidden' | 'failed';
export interface DemoItem { label: string; text: string }
export interface DemoSpec {
  schemaVersion: 1;
  kind: DemoKind;
  input: string;
  items: DemoItem[];
  result: string;
}

export interface ResourceSummary {
  id: string;
  type: ResourceType;
  title: string;
  summary: string;
  tags: string[];
  authorName: string;
  original: boolean;
  status: ResourceStatus;
  publishedAt: string | null;
  updatedAt: string;
  favorited: boolean;
  /** 当前版本效果样例（输出）的开头一段，可能为空 */
  example: string;
  /** 效果样例截图的地址 */
  exampleImage?: string | null;
  /** 截图的高 ÷ 宽；以前传的、读不出来的为空 */
  imageRatio?: number | null;
  /** Prompt 正文里有变量，能填表生成 */
  fillable: boolean;
  /** 点过「帮到我了」的人数 */
  helpCount: number;
  /** 被复制、填表、下载、去 GitHub 过几次 */
  useCount: number;
  /** 上传的人选的底色；以前的为空，按编号定 */
  paint: Paint | null;
  /** Prompt 正文的开头一段 */
  excerpt: string;
  /** Skill 的来源，二选一：ZIP 的文件名和字节数，或 GitHub 仓库地址 */
  packageName: string | null;
  packageSize: number | null;
  githubUrl: string | null;
  isOwner: boolean;
  /** 别人收录的，署的是我的名字 */
  byMe: boolean;
  /** 能下架（已上架时）或恢复（已下架时） */
  canManage: boolean;
  /** 仅所有者或管理者可重新生成/隐藏模拟示例（不含仅有撤回权的署名原作者） */
  canEditDemo?: boolean;
}
export interface ResourceVersion {
  no: number;
  content: string;
  exampleInput: string;
  exampleOutput: string;
  changelog: string;
  createdAt: string;
  exampleImage?: string | null;
  /** 这一版用过的 AI 建议 */
  ai?: AiTrace | null;
  /** 预置组件库模拟示范（隐藏态由后端置空） */
  demoSpec?: DemoSpec | null;
  demoStatus?: DemoStatus;
  demoRunning?: boolean;
  canGenerateDemo?: boolean;
  demoAi?: AiTrace | null;
  /** files：包里的文件名；早先上传的没有 */
  package: { name: string; size: number; sha256: string; files?: string[] | null } | null;
  /** Skill 放在 GitHub 上时的仓库地址，这时没有文件包 */
  githubUrl?: string | null;
}
export interface Help {
  people: number;
  /** 北京时间周一以来：多少人点过、其中多少人留了心得 */
  week: { people: number; noted: number };
  /** 我点过没有；null = 没点过 */
  mine: { note: string } | null;
  notes: { name: string; note: string; at: string }[];
}
export interface ResourceDetail extends ResourceSummary {
  version: ResourceVersion;
  versions: { no: number; changelog: string; createdAt: string }[];
  help: Help;
  /** 已下架时：谁、什么时候、为什么 */
  unpublished: { by: string; reason: string; at: string; byAuthor: boolean } | null;
  /** 从飞书收录来的；ofOthers：署的是别人的名字 */
  collected: { messageUrl: string; agent: string; model: string; by: string; at: string; ofOthers: boolean } | null;
  /** 用途标签是 AI 归类的，留痕；人选的为空 */
  tagsAi?: AiTrace | null;
}
export interface InfoInput {
  title: string; summary: string; tags: string[]; original: boolean;
  paint?: Paint;
  /** 标签来自哪次 AI 归类 */
  tagsTaskId?: string;
}
export interface VersionInput {
  content: string;
  exampleInput: string;
  exampleOutput: string;
  changelog: string;
  package?: { name: string; data: string };
  githubUrl?: string;
  /** 新上传 ZIP 时浏览器提取的 SKILL.md 纯文本摘录（仅用于生成模拟示范，完成后服务端清空） */
  demoContext?: string;
  /** 截图的 base64；keep 是沿用当前版本的 */
  exampleImage?: string;
  aiTaskId?: string;
}

export class V4Error extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : '出错了，请重试');

async function request(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`/api/v4${path}`, {
      method,
      credentials: 'same-origin',
      headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch {
    throw new V4Error(0, '连不上服务，请稍后重试');
  }
  if (res.ok) return res;
  const data = (await res.json().catch(() => ({}))) as { error?: unknown };
  // 代理在后端没起来时回 5xx 且没有 JSON 说明
  throw new V4Error(res.status, typeof data.error === 'string' ? data.error : `服务出错（${res.status}），请稍后重试`);
}
const json = async <T>(path: string, method?: string, body?: unknown, signal?: AbortSignal) => (await (await request(path, method, body, signal)).json()) as T;
const list = (path: string) => json<{ resources: ResourceSummary[] }>(path).then(r => r.resources);
const one = (path: string, method?: string, body?: unknown) => json<{ resource: ResourceDetail }>(path, method, body).then(r => r.resource);

export const FEISHU_LOGIN_URL = '/api/v4/auth/feishu/start';
export const fetchLoginOptions = () => json<LoginOptions>('/auth/options');
export const demoLogin = (key: string) => json('/auth/demo', 'POST', { key });
export const logout = () => json('/auth/logout', 'POST', {});
/** 最近上新，首页滚动带用 */
export const fetchLatest = () => list('/home/latest');
export const fetchMe = () => json<{ me: Me }>('/me').then(r => r.me);

/** 一页：total 是符合条件的总数 */
export interface Page<T> { rows: T[]; total: number }
/** favorites：同样条件下我收藏了几个 */
export interface ResourcePage extends Page<ResourceSummary> { favorites: number }
const query = (params: Record<string, string | number>) => {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, String(v));
  return qs.size ? `?${qs}` : '';
};
export const fetchResources = (filter: { type: string; tag: string; q: string; fav: string }, offset: number): Promise<ResourcePage> =>
  json<{ resources: ResourceSummary[]; total: number; favorites: number }>(`/resources${query({ ...filter, offset })}`).then(r => ({ rows: r.resources, total: r.total, favorites: r.favorites }));
/** 用途标签（PRD v4.0 第 2、6 节），管理者在管理页改 */
export const fetchTags = () => json<{ tags: string[] }>('/tags').then(r => r.tags);
/** 分享页用：used 是每种资源的哪些标签下有已上架的内容 */
export const fetchTagUse = () => json<{ tags: string[]; used: Record<ResourceType, string[]> }>('/tags');
/** 我上传的，外加它们本周帮到几位朋友 */
export const fetchMine = () => json<{ resources: ResourceSummary[]; helped: Help['week'] }>('/resources/mine');
/** 别人从飞书收录、署我名字的 */
export const fetchAuthored = () => list('/me/authored');
export const fetchCommon = () => list('/me/common');
export const fetchUnpublished = () => list('/admin/unpublished');
export const fetchResource = (id: string) => one(`/resources/${id}`);
export const fetchVersion = (id: string, no: number) => json<{ version: ResourceVersion }>(`/resources/${id}/versions/${no}`).then(r => r.version);

export const createResource = (type: ResourceType, info: InfoInput, version: VersionInput) => one('/resources', 'POST', { type, ...info, ...version });
export interface PromptInput extends InfoInput { content: string; /** 标签来自那次归类的第几条，从 0 数 */ tagsAt?: number; /** 正文里的空是哪次任务标的 */ aiTaskId?: string }
/** 一次录入并上架多条 Prompt：有一条不行就都不录 */
export const createPrompts = (items: PromptInput[], tagsTaskId: string) => json<{ ids: string[] }>('/resources/batch', 'POST', { items, tagsTaskId }).then(r => r.ids);
export const editResource = (id: string, info: InfoInput) => one(`/resources/${id}/edit`, 'POST', info);
export const addVersion = (id: string, version: VersionInput) => json<{ version: { no: number } }>(`/resources/${id}/versions`, 'POST', version);
export const changeStatus = (id: string, action: 'publish' | 'unpublish' | 'restore', reason = '') => one(`/resources/${id}/${action}`, 'POST', { reason });
export const setHelp = (id: string, note: string) => one(`/resources/${id}/help`, 'PUT', { note });
export const removeHelp = (id: string) => one(`/resources/${id}/help`, 'DELETE');
export const regenerateDemo = (id: string) => one(`/resources/${id}/demo`, 'POST', {});
export const hideDemo = (id: string) => one(`/resources/${id}/demo`, 'DELETE');
export const setFavorite = (id: string, on: boolean) => json(`/favorites/${id}`, on ? 'PUT' : 'DELETE');

export interface NewsItem { id: string; title: string; summary: string; source: string; aihot: string; original: string; publishedAt: string | null; category: string; score: number | null; reason: string }
/** 精选里的一件事；story：热点榜上有几个来源在报，more：并进来的另外几条报道 */
export interface NewsEvent extends NewsItem { story: { url: string; sources: number } | null; more: number }
/** 后端缓存的一份：failed = 最近一次没更新成功，data 是上次的内容（一次都没成功过就是 null） */
export interface Feed<T> { data: T | null; checkedAt: string | null; failed: boolean }
export const fetchNews = () => json<{ selected: Feed<NewsEvent[]> }>('/discover/news');

/** GitHub Tidings 上的一个项目和它的封面；字段含义见 server/src/v4/projects.ts */
export interface Cover { image: string; how: 'multiply' | 'screen' | 'fade' | 'crisp' | 'photo' | 'logo'; dark: boolean; bg: string; bg2: string; accent: string; ratio: number; whole: boolean; cut: boolean }
export interface Project {
  source: string; name: string; url: string; avatar: string | null; cover: Cover | null; line: string; intro: string; uses: string[]; kind: string; group: string;
  stars: number | null; gain: number | null; daily: (number | null)[]; installs: number | null; skills: number | null;
  /** 简介由哪个 AI、什么时候写的；GitHub 上的原描述为 null */
  ai: { by: string; at: string } | null;
}
export type BoardId = 'picks' | 'd7' | 'd30' | 'skills';
/** late：晚了一次更新以上，页面上写明数据停在几号 */
export interface Board { id: BoardId; day: string; items: Project[]; late?: boolean }
/** failed：最新的数据文件读不了，boards 是上次的 */
export const fetchProjects = () => json<{ boards: Board[]; failed: boolean }>('/discover/projects');

export interface QaEntry {
  id: string; agent: string; model: string; question: string; answer: string; sources: { title: string; url: string }[];
  feedback: 'useful' | 'useless' | null; askedAt: string; resolution: { text: string; by: string; at: string } | null;
  /** 从飞书收录的：谁确认的、原话是谁说的；null 是 Agent 答的 */
  collected: { by: string; author: string } | null;
  /** 以下四项只有带教问答才有，早先的记录没有 */
  askerName?: string; channel?: Channel; answeredAt?: string | null; delivery?: Delivery;
  /** 提问人和话题的编号，只给带教负责人本人，用来打开追问时间线，不显示 */
  askerId?: string; threadId?: string;
}
export type Channel = 'p2p' | 'group';
export type Delivery = 'pending' | 'sent' | 'failed' | 'uncertain';
/** canReviewCoach：当前登录的是不是带教负责人，只有他能看精选；askers：当前可见问答里的提问人名单 */
export interface QaPage extends Page<QaEntry> { canReviewCoach: boolean; askers: string[] }
export const fetchQa = (q: string, offset: number, signal?: AbortSignal, asker = ''): Promise<QaPage> =>
  json<{ entries: QaEntry[]; total: number; askers?: string[]; canReviewCoach?: boolean }>(`/qa${query({ q, asker, offset })}`, 'GET', undefined, signal)
    .then(r => ({ rows: r.entries, total: r.total, askers: r.askers ?? [], canReviewCoach: r.canReviewCoach === true }));
/** 带教问答的管理记录，只给负责人本人；和 QaEntry 分开，管理字段不进成员页面 */
export interface CoachRecord {
  id: string; question: string; answer: string; sources: { title: string; url: string }[];
  askerName: string; /** 提问人和话题的编号，只用来取数，不显示 */ askerId: string; threadId: string;
  askedAt: string; answeredAt: string | null; channel: Channel; delivery: Delivery;
  approvedAt: string | null; reactions: string[];
  model: string; effort: string; /** true 是没拿到实际模型、用配置里的名字顶上的 */ modelConfigured: boolean; elapsedMs: number | null;
  revision: string; private: boolean; recalled: boolean;
}
export interface CoachFilter { q?: string; asker?: string; askerName?: string; thread?: string; channel?: string }
export interface CoachPage extends Page<CoachRecord> { askers: string[] }
export const fetchCoach = (view: 'featured' | 'records', filter: CoachFilter, offset: number, signal?: AbortSignal): Promise<CoachPage> =>
  json<{ entries: CoachRecord[]; total: number; askers?: string[] }>(`/coach/${view}${query({ q: '', asker: '', askerName: '', thread: '', channel: '', ...filter, offset })}`, 'GET', undefined, signal)
    // 撤回了的后端仍带着正文，进页面之前就去掉
    .then(r => ({ rows: r.entries.map(e => (e.recalled ? { ...e, question: '', answer: '', sources: [], reactions: [] } : e)), total: r.total, askers: r.askers ?? [] }));
export const resolveQa = (id: string, text: string) => json<{ entry: QaEntry }>(`/qa/${id}/resolution`, 'PUT', { text }).then(r => r.entry);
/** 知识库的一页（列表里的样子） */
export interface KnowledgeCard { id: string; title: string; summary: string; topic: string; status: 'draft' | 'published'; updatedAt: string }
export interface KnowledgePage extends KnowledgeCard {
  content: string; version: number; ai: AiTrace | null;
  /** 正文里的 [[标题]] 对应哪一页 */
  links: Record<string, string>;
  /** 编号只给管理者 */
  sources: { id?: string; title: string; url: string }[];
  /** 依据变了、页面跟着改了什么，最新的在前；on 是依据改动的日期 */
  changes: { on: string; text: string }[];
  /** 并进这一页的页面，只给管理者 */
  merged: { id: string; title: string; version: number }[];
}
export interface PageInput { title: string; topic: string; summary: string; content: string; publish: boolean; version?: number }
export interface WikiSource {
  id: string; title: string; url: string; /** 在飞书知识库的哪个目录下 */ place: string; size: number; /** 飞书里最后修改的时间；问答是收进来的时间 */ editedAt: string;
  /** 自动整理到哪一步；note 写没做成的原因或没写进去的说明 */
  status: 'waiting' | 'running' | 'done' | 'failed'; note: string;
  /** 从问答记录来的 */
  fromQa: boolean;
  pages: { id: string; title: string }[];
}
export type WikiAction = 'create' | 'edit' | 'merge' | 'restore';
/** by 为空是 AI 存的 */
export interface WikiVersion { version: number; title: string; action: WikiAction; why: string; at: string; by: string | null }
/** 自动整理的进度；problem 不为空是 AI 现在用不了；log 是最近 20 次变动，into 是并进了哪一页 */
export interface WikiAuto { paused: boolean; waiting: number; running: boolean; toCheck: number; failed: number; problem: string; /** 自查没做成的页面 */ stuck: { id: string; title: string; note: string }[]; /** 连着三次没做成，歇到什么时候 */ restUntil: string | null; log: (WikiVersion & { pageId: string; canUndo: boolean; into: string | null })[] }
export const fetchKnowledge = (filter: { q: string; topic: string; status: string }, offset: number): Promise<Page<KnowledgeCard>> =>
  json<{ cards: KnowledgeCard[]; total: number }>(`/knowledge${query({ ...filter, offset })}`).then(r => ({ rows: r.cards, total: r.total }));
export const fetchTopics = () => json<{ topics: { name: string; count: number }[] }>('/knowledge/topics').then(r => r.topics);
export const fetchKnowledgePage = (id: string) => json<{ page: KnowledgePage }>(`/knowledge/pages/${id}`).then(r => r.page);
export const savePage = (id: string | null, input: PageInput) =>
  json<{ page: KnowledgePage }>(id ? `/knowledge/pages/${id}` : '/knowledge/pages', id ? 'PUT' : 'POST', input).then(r => r.page);
export const fetchWikiSources = () => json<{ sources: WikiSource[] }>('/knowledge/sources').then(r => r.sources);
/** 每晚扫飞书知识库：last 是上次的结果，message 写哪些没读到或为什么没扫成 */
export interface WikiScan { configured: boolean; running: boolean; last: { finishedAt: string; ok: boolean; message: string; docs: number; changed: number } | null }
export const fetchWikiScan = () => json<WikiScan>('/knowledge/scan');
export const startWikiScan = () => json<WikiScan>('/knowledge/scan', 'POST', {});
export const retryWikiSource = (id: string) => json<{ ok: true }>(`/knowledge/sources/${id}/retry`, 'POST', {});
export const fetchWikiAuto = () => json<WikiAuto>('/knowledge/auto');
export const pauseWiki = (paused: boolean) => json<WikiAuto>('/knowledge/auto', 'PUT', { paused });
export const fetchVersions = (id: string) => json<{ versions: (WikiVersion & { current: boolean })[] }>(`/knowledge/pages/${id}/versions`).then(r => r.versions);
/** current 是页面上看到的现在这一版，中间又被改过就不恢复 */
export const restoreVersion = (id: string, version: number, current: number) => json<{ versions: unknown[] }>(`/knowledge/pages/${id}/versions`, 'POST', { version, current });
export const searchAll = (q: string) => json<{ knowledge: KnowledgeCard[]; knowledgeTotal: number; tools: ResourceSummary[]; toolTotal: number; qa: QaEntry[]; qaTotal: number }>(`/search?${new URLSearchParams({ q })}`);

export type Destination = 'favorite' | 'share' | 'faq' | 'experience';
export const DESTINATION_TEXT: Record<Destination, string> = { favorite: '收藏到我的工具箱', share: '提交为公开分享', faq: '收为常见问题', experience: '标记为有价值的经验' };
/** 待确认的飞书收录；target：说的就是平台上这个资源 */
export interface Capture {
  id: string; agent: string; model: string; messageUrl: string; authorName: string; destination: Destination; title: string; summary: string; content: string;
  target: { id: string; title: string } | null; createdAt: string;
}
export const fetchCaptures = () => json<{ captures: Capture[] }>('/captures').then(r => r.captures);
export const confirmCapture = (id: string, input: { destination: Destination; title: string; summary: string; content: string; tags: string[]; exampleOutput: string }) =>
  json<{ resourceId: string | null; qaId: string | null }>(`/captures/${id}/confirm`, 'POST', input);
export const dismissCapture = (id: string) => json(`/captures/${id}/dismiss`, 'POST', {});

export interface UsageWeek { week: string; opened: number; uses: number; helps: number; published: number; publishers: number; asked: number; useless: number }
/** 密钥给谁用：飞书 Agent 写问答和收录，AI 助手取 AI 任务，两种不通用 */
export type KeyPurpose = 'feishu' | 'ai';
export interface AgentKey { id: string; name: string; purpose: KeyPurpose; createdBy: string; createdAt: string; lastUsedAt: string | null; revokedAt: string | null; /** 生成的人停用了或不再是管理者，密钥已经失效 */ ownerGone: boolean }
export const fetchUsage = () => json<{ members: number; weeks: UsageWeek[] }>('/admin/usage');
/** about：这一类放什么，AI 归类时看 */
export interface TagRow { name: string; about: string; used: number }
const tags = (path = '', body?: unknown) => json<{ tags: TagRow[] }>(`/admin/tags${path}`, body ? 'POST' : 'GET', body).then(r => r.tags);
export const fetchTagRows = () => tags();
export const addTag = (name: string) => tags('', { name });
export const editTag = (from: string, to: string, about: string) => tags('/rename', { from, to, about });
export const removeTag = (name: string, into: string | null) => tags('/remove', { name, into });
export const orderTags = (names: string[]) => tags('/order', { names });
export const fetchAgentKeys = () => json<{ keys: AgentKey[] }>('/admin/agent-keys').then(r => r.keys);
export const createAgentKey = (name: string, purpose: KeyPurpose) => json<{ token: string; keys: AgentKey[] }>('/admin/agent-keys', 'POST', { name, purpose });
export const revokeAgentKey = (id: string) => json<{ keys: AgentKey[] }>(`/admin/agent-keys/${id}`, 'DELETE').then(r => r.keys);

export type Executor = 'claude' | 'codex';
export type AiFeature = 'skill_info' | 'prompt_vars' | 'classify' | 'batch' | 'wiki' | 'demo' | 'projects';
export const EXECUTOR_TEXT: Record<Executor, string> = { claude: 'Claude', codex: 'Codex' };
/** AI 产出的留痕：wanted 是原定执行方，转交给备用时 handover 写原因 */
export interface AiTrace { executor: Executor; model: string; at: string; wanted: Executor; handover: string }
export interface AiTask { id: string; status: 'queued' | 'running' | 'done' | 'failed'; error: string; result: unknown; trace: AiTrace }
export interface AiAdmin {
  byDefault: Executor;
  /** problem 为空就是可用 */
  executors: { id: Executor; problem: string; checkedAt: string | null }[];
  features: { id: AiFeature; executor: Executor | null; backup: Executor | null }[];
}
/** 每个功能现在由谁做、能不能用 */
export const fetchAi = () => json<{ features: Record<AiFeature, { executor: Executor; problem: string }> }>('/ai').then(r => r.features);
export const startAi = (feature: AiFeature, input: Record<string, unknown>) => json<{ id: string }>('/ai/tasks', 'POST', { feature, ...input }).then(r => r.id);
export const fetchAiTask = (id: string) => json<{ task: AiTask }>(`/ai/tasks/${id}`).then(r => r.task);
export const fetchAiAdmin = () => json<AiAdmin>('/admin/ai');
export const saveAi = (input: { feature: 'default' | AiFeature; executor: Executor | null; backup: Executor | null }) => json<AiAdmin>('/admin/ai', 'PUT', input);

/** 从下载响应头取文件名：优先 UTF-8 那份 */
export function fileNameOf(disposition: string | null): string {
  const utf8 = disposition?.match(/filename\*=UTF-8''([^;]+)/)?.[1];
  if (utf8) {
    try {
      return decodeURIComponent(utf8);
    } catch { /* 编码坏了就用下面的 ASCII 名 */ }
  }
  return disposition?.match(/filename="([^"]+)"/)?.[1] ?? 'skill.zip';
}

/** 取用：Prompt 复制正文，Skill 下载 ZIP；都会记一次取用。返回给用户看的结果 */
export async function takeResource(r: { id: string; type: ResourceType }): Promise<string> {
  if (r.type === 'prompt') {
    const { content } = await json<{ content: string }>(`/resources/${r.id}/use`, 'POST', { method: 'copy' });
    await copyText(content);
    return '已复制';
  }
  const res = await request(`/resources/${r.id}/download`, 'POST', {});
  const name = fileNameOf(res.headers.get('content-disposition'));
  const href = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return `已下载 ${name}`;
}

/** 去 GitHub 下载：仓库由链接打开，这里只记一次取用 */
export const recordGithub = (id: string) => json(`/resources/${id}/use`, 'POST', { method: 'github' });

/** 填表取用：拿当前版本的正文回来填，并记一次取用 */
export const takeForForm = (id: string) => json<{ content: string; versionNo: number }>(`/resources/${id}/use`, 'POST', { method: 'form' });

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    throw new V4Error(0, '浏览器没让复制，请打开详情页手动选中正文复制');
  }
}

/** 选中的 ZIP 转成接口要的样子；不合格抛中文原因（后端还会再查一遍结构） */
export async function readPackage(file: File): Promise<{ name: string; data: string }> {
  const problem = packageProblem(file);
  if (problem) throw new V4Error(400, problem);
  return { name: file.name, data: await base64Of(file) };
}
async function base64Of(file: File): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new V4Error(0, '读不了这个文件，请重新选择'));
    reader.readAsDataURL(file);
  });
  return url.slice(url.indexOf(',') + 1);
}
export const MAX_IMAGE_MB = 3;
export async function readImage(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new V4Error(400, '截图只收 PNG、JPEG、WebP');
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) throw new V4Error(400, `截图最大 ${MAX_IMAGE_MB} MB，这张有 ${sizeText(file.size)}`);
  return base64Of(file);
}
export function packageProblem(file: File): string | null {
  if (!/\.zip$/i.test(file.name)) return '只收 ZIP：把 Skill 文件夹直接拖进来，或先压缩成 .zip';
  if (file.size === 0) return '这个文件是空的';
  if (file.size > MAX_PACKAGE_MB * 1024 * 1024) return `文件最大 ${MAX_PACKAGE_MB} MB，这个有 ${sizeText(file.size)}`;
  return null;
}
export const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
