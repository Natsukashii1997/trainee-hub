// 发现页的 AI 资讯（PRD v4.0 第 4.4、6 节，issue #117）：取 aihot.news 的精选和最新日报，在内存里缓存。
// 对方限额：每分钟约 60 次、每小时 150 次。这里只在有人看且缓存过了间隔时才取，两个接口最多各 12 次一小时；
// 带 If-None-Match；收到 429 按 Retry-After 等，不重试。失败时继续给上次的内容。来源、原文链接、AIHOT 链接原样保留。

const BASE = 'https://aihot.news/api/v1';
/** 两次取数至少隔这么久；对方 cache-control 给得更长就按对方的 */
const MIN_GAP = 5 * 60_000;
/** 一次都没取到过时，失败后隔这么久再试 */
const RETRY_GAP = 60_000;
const TIMEOUT = 10_000;

export interface NewsItem { id: string; title: string; summary: string; source: string; aihot: string; original: string; publishedAt: string | null }
export interface Daily { date: string; aihot: string; lead: { title: string; text: string } | null; sections: { label: string; items: NewsItem[] }[] }
export interface Feed<T> { data: T | null; checkedAt: string | null; failed: boolean }
export interface News { read(): Promise<{ selected: Feed<NewsItem[]>; daily: Feed<Daily> }> }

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

/** 一个接口一份缓存 */
function createFeed<T>(path: string, parse: (body: unknown) => T, get: typeof fetch, now: () => number) {
  let data: T | null = null;
  let etag = '';
  let checkedAt: string | null = null;
  let failed = false;
  let nextAt = 0;
  let running: Promise<void> | null = null;

  async function refresh() {
    let gap = MIN_GAP;
    try {
      const res = await get(BASE + path, { headers: { accept: 'application/json', ...(etag ? { 'if-none-match': etag } : {}) }, signal: AbortSignal.timeout(TIMEOUT) });
      if (res.status === 429) gap = Math.max(gap, waitOf(res.headers.get('retry-after'), now()));
      if (res.status !== 304) {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        data = parse(await res.json());
        etag = res.headers.get('etag') ?? '';
      }
      gap = Math.max(gap, Number(res.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] ?? 0) * 1000);
      checkedAt = new Date(now()).toISOString();
      failed = false;
    } catch (e) {
      failed = true;
      // 从没取到过、又不是被限流，就早点再试
      if (data === null && gap === MIN_GAP) gap = RETRY_GAP;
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

export function createNews(get: typeof fetch = fetch, now: () => number = Date.now): News {
  const selected = createFeed('/items?mode=selected&limit=30', parseSelected, get, now);
  const daily = createFeed('/dailies/latest', parseDaily, get, now);
  return {
    async read() {
      const [s, d] = await Promise.all([selected(), daily()]);
      return { selected: s, daily: d };
    },
  };
}
