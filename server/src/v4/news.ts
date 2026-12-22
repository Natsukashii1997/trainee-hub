// 发现页的 AI 资讯（PRD v4.0 第 4.4、6 节，issue #117）：取 aihot.news 的精选、最新日报和热点榜，在内存里缓存。
// 热点榜只用来把同一件事的几条报道并成一条（issue #142）。
// 对方限额：每分钟约 60 次、每小时 150 次。这里只在有人看且缓存过了间隔时才取：精选、日报平时最多各 12 次一小时，热点榜连同事件最多 22 次；
// 带 If-None-Match；收到 429 按 Retry-After 等，不重试。失败时继续给上次的内容。来源、原文链接、AIHOT 链接原样保留。

const BASE = 'https://aihot.news/api/v1';
/** 两次取数至少隔这么久；对方 cache-control 给得更长就按对方的 */
const MIN_GAP = 5 * 60_000;
/** 一次都没取到过时，失败后隔这么久再试 */
const RETRY_GAP = 60_000;
const TIMEOUT = 10_000;
/** 热点榜要连着取最多 10 个事件，间隔放长；事件取不到只是少并几条，不多等。精选只在启动后头一次等它，最多等 HOT_WAIT */
const HOT_GAP = 30 * 60_000;
const HOT_WAIT = 2_000;
const HOT_MAX = 10;
const STORY_TIMEOUT = 4_000;

export interface NewsItem { id: string; title: string; summary: string; source: string; aihot: string; original: string; publishedAt: string | null; category: string; score: number | null; reason: string }
/** 热点榜上的一件事：有几个来源在报、包含哪几条 */
export interface Story { url: string; sources: number; ids: string[] }
/** 精选里的一件事：分数最高的那条，more 是并进来的另外几条 */
export interface NewsEvent extends NewsItem { story: { url: string; sources: number } | null; more: number }
export interface Daily { date: string; aihot: string; lead: { title: string; text: string } | null; sections: { label: string; items: NewsItem[] }[] }
export interface Feed<T> { data: T | null; checkedAt: string | null; failed: boolean }
export interface News { read(): Promise<{ selected: Feed<NewsEvent[]>; daily: Feed<Daily> }> }

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** 外站给的链接只认 http(s)，防止 javascript: 之类进到页面 */
const link = (v: unknown) => (/^https?:\/\//.test(str(v)) ? str(v) : '');

function toItem(raw: unknown): NewsItem | null {
  const r = obj(raw);
  const links = obj(r.links);
  const item = {
    id: str(r.id), title: str(r.title), summary: str(r.summary), source: str(obj(r.source).name),
    aihot: link(links.aihot), original: link(links.original), publishedAt: str(r.publishedAt) || null,
    category: str(r.category), score: typeof r.score === 'number' ? r.score : null, reason: str(r.reason),
  };
  return item.id && item.title && item.aihot ? item : null;
}
const toItems = (v: unknown) => list(v).map(toItem).filter(i => i !== null);

export function parseSelected(body: unknown): NewsItem[] {
  const items = toItems(obj(body).items);
  if (!items.length) throw new Error('精选里没有能用的内容');
  return items;
}
export function parseDaily(body: unknown): Daily {
  const r = obj(obj(body).report);
  const lead = obj(r.lead);
  const sections = list(r.sections).map(s => ({ label: str(obj(s).label), items: toItems(obj(s).items) })).filter(s => s.items.length);
  const aihot = link(obj(r.links).aihot);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str(r.date)) || !aihot || !sections.length) throw new Error('日报的格式和约定的不一样');
  return { date: str(r.date), aihot, lead: str(lead.title) ? { title: str(lead.title), text: str(lead.leadParagraph) } : null, sections };
}

/** 按分数从高到低排；在热点榜同一件事里的只留分数最高的一条，其余记数 */
export function mergeStories(items: NewsItem[], stories: Story[]): NewsEvent[] {
  const events = new Map<string, NewsEvent>();
  for (const item of [...items].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))) {
    const story = stories.find(s => s.ids.includes(item.id));
    const key = story?.url ?? item.id;
    const first = events.get(key);
    if (first) first.more++;
    else events.set(key, { ...item, story: story ? { url: story.url, sources: story.sources } : null, more: 0 });
  }
  return [...events.values()];
}

/** 被限流：wait 是还要等多久（毫秒） */
class Limited extends Error {
  wait: number;
  constructor(wait: number) { super('HTTP 429'); this.wait = wait; }
}

/** 一个接口一份缓存 */
function createFeed<T>(path: string, parse: (body: unknown) => T | Promise<T>, get: typeof fetch, now: () => number, minGap = MIN_GAP, retryGap = RETRY_GAP) {
  let data: T | null = null;
  let etag = '';
  let checkedAt: string | null = null;
  let failed = false;
  let nextAt = 0;
  let running: Promise<void> | null = null;

  async function refresh() {
    let gap = minGap;
    try {
      const res = await get(BASE + path, { headers: { accept: 'application/json', ...(etag ? { 'if-none-match': etag } : {}) }, signal: AbortSignal.timeout(TIMEOUT) });
      if (res.status === 429) throw new Limited(waitOf(res.headers.get('retry-after'), now()));
      if (res.status !== 304) {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        data = await parse(await res.json());
        etag = res.headers.get('etag') ?? '';
      }
      gap = Math.max(gap, Number(res.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] ?? 0) * 1000);
      checkedAt = new Date(now()).toISOString();
      failed = false;
    } catch (e) {
      failed = true;
      if (e instanceof Limited) gap = Math.max(gap, e.wait);
      // 从没取到过、又不是被限流，就早点再试
      else if (data === null) gap = retryGap;
      console.error(`AI 资讯没更新成功（${path}）：${(e as Error).message}`);
    }
    nextAt = now() + gap;
  }

  return async (): Promise<Feed<T>> => {
    // 同时来多少人都只取一次；有旧内容就先给旧的，不让人等
    if (!running && now() >= nextAt) running = refresh().finally(() => { running = null; });
    if (running && data === null) await running;
    return { data, checkedAt, failed };
  };
}

/** Retry-After 是秒数或日期；看不懂就等一小时（对方超额会暂停一小时） */
function waitOf(value: string | null, now: number): number {
  if (value && /^\d+$/.test(value)) return Number(value) * 1000;
  const at = Date.parse(value ?? '');
  return Number.isNaN(at) ? 3600_000 : at - now;
}

/** 热点榜只写了每件事的一条代表，其余几条要到事件接口里取；某个事件取不到就只认代表那一条 */
async function readStories(body: unknown, get: typeof fetch, now: () => number): Promise<Story[]> {
  const topics = list(obj(body).items).slice(0, HOT_MAX).map(obj);
  const stories = await Promise.all(topics.map(async (t): Promise<Story> => {
    const story = { url: link(obj(t.links).story), sources: Number(t.sourceCount) || 0, ids: [str(t.id)] };
    const id = str(t.storyPublicId);
    if (!story.url || !id) return story;
    try {
      const res = await get(`${BASE}/stories/${encodeURIComponent(id)}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(STORY_TIMEOUT) });
      if (res.status === 429) throw new Limited(waitOf(res.headers.get('retry-after'), now()));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      story.ids.push(...list(obj(obj(await res.json()).story).reports).map(r => str(obj(r).id)));
    } catch (e) {
      if (e instanceof Limited) throw e;
      console.error(`AI 资讯的事件没取到（${id}）：${(e as Error).message}`);
    }
    return story;
  }));
  return stories.filter(s => s.url);
}

export function createNews(get: typeof fetch = fetch, now: () => number = Date.now): News {
  const selected = createFeed('/items?mode=selected&limit=30', parseSelected, get, now);
  const daily = createFeed('/dailies/latest', parseDaily, get, now);
  const hot = createFeed('/hot-topics', body => readStories(body, get, now), get, now, HOT_GAP, MIN_GAP);
  let hotWait = HOT_WAIT;
  /** 热点榜可有可无：等不到就先不合并，让它在后台接着取 */
  async function stories(): Promise<Story[]> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), hotWait); });
    const feed = await Promise.race([hot(), late]);
    clearTimeout(timer);
    hotWait = 0;
    return feed?.data ?? [];
  }
  return {
    async read() {
      const [s, d, h] = await Promise.all([selected(), daily(), stories()]);
      return { selected: { ...s, data: s.data && mergeStories(s.data, h) }, daily: d };
    },
  };
}
