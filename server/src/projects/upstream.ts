// GitHub Tidings 的上游（issue #216）：GH Archive 事件文件、GitHub 官方接口和热门页、skills.sh。
// 每个请求都有超时；连不上、5xx 当场再试两次，还不行就抛错，由下一次运行接着补。被限流不在这里干等，直接抛错。
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import type { Candidate, Week } from './rank.ts';
import { WEEKS } from './rank.ts';

const TRIES = 3;
const TIMEOUT = 60_000;
/** 服务器下载事件文件慢（2026-12-26 实测 4 MB 要十几秒以上） */
const ARCHIVE_TIMEOUT = 180_000;
/** 一次查这么多个仓库 */
const BATCH = 100;
/** 连着这么多次 403 又没说是哪个仓库被封，就是在拒绝我们 */
const REFUSED = 5;
/** 被拒绝、token 不对时停这么久。一轮做完进程就退出，等于这一轮不再发 */
const PAUSE = 15 * 60_000;
/** 头像和网页最大读这么多 */
const MAX_BYTES = 5 * 1024 * 1024;

export interface Repo { id: number; name: string; ownerId: number | null; description: string; topics: string[]; stars: number }
export interface Skill { name: string; id: string; source: string; installs: number }
export interface Upstream {
  /** 一个小时的加星事件；对方还没有这个文件返回 null */
  hour(hour: string): Promise<Candidate[] | null>;
  trending(since: 'weekly' | 'monthly'): Promise<Candidate[]>;
  /** 官方星数历史；仓库删了、转私有、被封了返回 null */
  stars(c: Candidate): Promise<Week[] | null>;
  repo(c: Candidate): Promise<Repo | null>;
  /** 按名字一次查一批，和给的一一对应；仓库不在了是 null，这次没给出来是 undefined */
  repos(names: string[]): Promise<(Repo | null | undefined)[]>;
  /** 全站总星数前 100 */
  mostStars(): Promise<Repo[]>;
  /** README 原文；没有返回空 */
  readme(id: number): Promise<string>;
  skills(): Promise<Skill[]>;
  /** 作者头像，或网站自己的图标 */
  avatar(of: { id: number } | { login: string } | { site: string }): Promise<Buffer>;
}

/** 缺 token：要它的几步先不做，别的照常 */
export class NoToken extends Error { constructor() { super('还没有 GitHub token'); } }

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const REPO = /^[A-Za-z0-9][A-Za-z0-9-]*\/[\w.-]+$/;
const PICTURE = /^(\x89PNG|\xff\xd8\xff|RIFF.{4}WEBP)/s;

export function createUpstream({ token = '', get = fetch, sleep = (ms: number) => new Promise<unknown>(r => setTimeout(r, ms)), now = Date.now }: {
  token?: string; get?: typeof fetch; sleep?: (ms: number) => Promise<unknown>; now?: () => number } = {}): Upstream {
  /** 停到什么时候、为什么；搜索和 GraphQL 的额度和别的分开算 */
  const blocked = new Map<string, { until: number; why: string }>();
  let refused = 0;
  const block = (kind: string, until: number, why: string) => {
    blocked.set(kind, { until, why });
    return new Final(why);
  };

  /** read 也算在里面：头收到了、正文断在半路，一样再试 */
  async function ask<T>(label: string, url: string, init: RequestInit, read: (res: Response) => Promise<T>, timeout = TIMEOUT): Promise<T> {
    for (let n = 1; ; n++) {
      try {
        const res = await get(url, { ...init, signal: AbortSignal.timeout(timeout) });
        if (res.status >= 500) throw new Error(`返回 ${res.status}`);
        return await read(res);
      } catch (e) {
        if (e instanceof Final) throw e;
        const { message, cause } = e as Error & { cause?: { code?: string } };
        if (n >= TRIES) throw new Error(`${label}没取到：${cause?.code ?? message}`);
        await sleep(n * 2000);
      }
    }
  }
  /** 再试也一样的 */
  class Final extends Error {}

  /** 查不到（404、版权下架 451、写明封禁的 403）返回 null */
  async function api(kind: 'core' | 'search' | 'graphql', path: string, body?: unknown, accept = 'application/vnd.github+json'): Promise<string | null> {
    if (!token) throw new NoToken();
    const stop = blocked.get(kind);
    if (stop && stop.until > now()) throw new Error(stop.why);
    return ask(`GitHub ${path.split('?')[0]} `, `https://api.github.com${path}`, {
      method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
      headers: { authorization: `Bearer ${token}`, accept, 'x-github-api-version': '2022-11-28', 'user-agent': 'trainee-hub' },
    }, async res => {
      const text = await res.text();
      if (res.ok) {
        refused = 0;
        return text;
      }
      if (res.status === 404 || res.status === 451 || (res.status === 403 && text.includes('Repository access blocked'))) return null;
      const wait = Number(res.headers.get('retry-after'));
      if (res.status === 429 || (res.status === 403 && (wait || res.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(text)))) {
        const used = res.headers.get('x-ratelimit-remaining') === '0' && Number(res.headers.get('x-ratelimit-reset')) * 1000;
        const until = wait ? now() + wait * 1000 : used || now() + PAUSE;
        throw block(kind, until, `GitHub 额度用完了，${new Date(until).toISOString()} 恢复`);
      }
      const why = `GitHub ${path.split('?')[0]} 返回 ${res.status}`;
      if (res.status === 401) throw block(kind, now() + PAUSE, `${why}：token 不对或过期了`);
      if (res.status === 403 && ++refused >= REFUSED) throw block(kind, now() + PAUSE, `${why}：连着被拒绝，先停一停`);
      throw new Final(why);
    });
  }
  const pathOf = (c: Candidate) => (c.id ? `/repositories/${c.id}` : `/repos/${c.name}`);
  const toRepo = (v: unknown): Repo => {
    const r = obj(v);
    const [id, stars] = [num(r.id), num(r.stargazers_count)];
    if (!id || stars === null || !str(r.full_name)) throw new Error('GitHub 返回的仓库资料不完整');
    return { id, stars, name: str(r.full_name), ownerId: num(obj(r.owner).id), description: str(r.description), topics: list(r.topics).map(str).filter(Boolean) };
  };

  /** 图标的地址是别人网页里写的，不让它指到本机的服务上：每跳一步都要是 https */
  async function open(url: string, hops = 5): Promise<{ url: string; body: Buffer }> {
    if (!url.startsWith('https://')) throw new Error(`不是 https：${url}`);
    const got = await ask(new URL(url).hostname, url, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0' } }, async res => {
      if (res.status > 300 && res.status < 400) return res.headers.get('location') ?? '';
      if (!res.ok) throw new Final(`${url} 返回 ${res.status}`);
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        if ((size += chunk.length) > MAX_BYTES) throw new Final(`${url} 太大`);
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    }, 25_000);
    if (typeof got !== 'string') return { url, body: got };
    if (!got || !hops) throw new Error(`${url} 跳不到头`);
    return open(new URL(got, url).href, hops - 1);
  }

  return {
    hour: hour => ask(`事件文件 ${hour} `, `https://data.gharchive.org/${hour}.json.gz`, {}, async res => {
      if (res.status === 404) return null;
      if (!res.ok || !res.body) throw new Error(`返回 ${res.status}`);
      return starsIn(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream));
    }, ARCHIVE_TIMEOUT),
    trending: since => ask('GitHub 热门页', `https://github.com/trending?since=${since}`, { headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0' } }, async res => {
      if (!res.ok) throw new Error(`返回 ${res.status}`);
      return parseTrending(await res.text());
    }),
    async stars(c) {
      const text = await api('core', `${pathOf(c)}/stargazers/history?per_page=${WEEKS}`);
      if (text === null) return null;
      return list(JSON.parse(text)).map(obj).map(w => ({ week: Number(w.week), days: list(w.days).map(Number) }));
    },
    async repo(c) {
      const text = await api('core', pathOf(c));
      return text === null ? null : toRepo(JSON.parse(text));
    },
    async repos(names) {
      const out: (Repo | null | undefined)[] = [];
      for (let from = 0; from < names.length; from += BATCH) {
        const part = names.slice(from, from + BATCH);
        const query = part.map((name, i) => {
          const [owner, repo] = name.split('/').map(s => JSON.stringify(s));
          return `r${i}: repository(owner: ${owner}, name: ${repo}) { databaseId nameWithOwner description stargazerCount owner { ... on User { databaseId } ... on Organization { databaseId } } repositoryTopics(first: 20) { nodes { topic { name } } } }`;
        }).join('\n');
        const { data, errors } = obj(JSON.parse((await api('graphql', '/graphql', { query: `query {\n${query}\n}` })) ?? '{}'));
        if (!data) throw new Error('GitHub 没有给出仓库资料');
        const gone = new Set(list(errors).map(obj).filter(e => e.type === 'NOT_FOUND').map(e => list(e.path)[0]));
        part.forEach((_, i) => {
          const r = obj(obj(data)[`r${i}`]);
          const [id, stars] = [num(r.databaseId), num(r.stargazerCount)];
          out.push(id && stars !== null ? {
            id, stars, name: str(r.nameWithOwner), ownerId: num(obj(r.owner).databaseId), description: str(r.description),
            topics: list(obj(r.repositoryTopics).nodes).map(n => str(obj(obj(n).topic).name)).filter(Boolean),
          } : gone.has(`r${i}`) ? null : undefined);
        });
      }
      return out;
    },
    async mostStars() {
      // 门槛只是让搜索条件成立，前 100 名远高于它
      const body = obj(JSON.parse((await api('search', `/search/repositories?q=${encodeURIComponent('stars:>=10000 fork:true')}&sort=stars&order=desc&per_page=100`)) ?? '{}'));
      if (body.incomplete_results !== false || !Array.isArray(body.items) || !body.items.length) throw new Error('GitHub 搜索结果不全');
      return body.items.map(toRepo).sort((a, b) => b.stars - a.stars);
    },
    async readme(id) {
      return (await api('core', `/repositories/${id}/readme`, undefined, 'application/vnd.github.raw+json')) ?? '';
    },
    skills: () => ask('skills.sh ', 'https://www.skills.sh/', { headers: { 'user-agent': 'trainee-hub' } }, async res => {
      if (!res.ok) throw new Error(`返回 ${res.status}`);
      return parseSkills(await res.text());
    }),
    async avatar(of) {
      let url: string;
      if ('site' in of) url = iconIn(await open(`https://${of.site}/`));
      else {
        const id = 'id' in of ? of.id : num(obj(JSON.parse((await api('core', `/users/${of.login}`)) ?? '{}')).id);
        if (!id) throw new Error('GitHub 上没有这个账号');
        url = `https://avatars.githubusercontent.com/u/${id}?s=176&v=4`;
      }
      const { body } = await open(url);
      if (!PICTURE.test(body.toString('latin1', 0, 12))) throw new Error('取到的不是图片');
      return body;
    },
  };
}

/** 事件文件解开几十 MB，边下边数，不整个放进内存；断在半路会抛错 */
async function starsIn(body: Readable): Promise<Candidate[]> {
  const rows = new Map<number, Candidate>();
  const take = (line: string) => {
    if (!line.includes('"WatchEvent"')) return;
    const e = obj(JSON.parse(line));
    const repo = obj(e.repo);
    const id = num(repo.id);
    if (e.type !== 'WatchEvent' || !id) return;
    const row = rows.get(id) ?? { id, name: str(repo.name), events: 0 };
    row.events++;
    rows.set(id, row);
  };
  const text = createGunzip();
  body.on('error', e => text.destroy(e));
  let rest = '';
  for await (const chunk of body.pipe(text).setEncoding('utf8')) {
    const lines = (rest + String(chunk)).split('\n');
    rest = lines.pop()!;
    lines.forEach(take);
  }
  if (rest) take(rest);
  return [...rows.values()];
}

export function parseTrending(html: string): Candidate[] {
  const items = [...html.matchAll(/<article class="Box-row">([\s\S]*?)<\/article>/g)].flatMap(([, a]) => {
    const name = a.match(/<h2[^>]*>\s*<a[^>]*href="\/([^"]+)"/)?.[1] ?? '';
    return REPO.test(name) ? [{ id: Number(a.match(/repository_id&quot;:(\d+)/)?.[1]) || null, name, events: 0 }] : [];
  });
  if (!items.length) throw new Error('GitHub 热门页里没认出项目，页面可能改版了');
  return items;
}

/** 首页脚本里嵌着全时段排行，引号写成 \" */
export function parseSkills(html: string): Skill[] {
  const all = new Map<string, Skill>();
  for (const [, source, id, name, installs] of html.replaceAll('\\"', '"').matchAll(/\{"source":"([^"]+)","skillId":"([^"]+)","name":"([^"]+)","installs":(\d+)/g)) {
    const key = `${source}/${id}`.toLowerCase();
    if (!all.has(key)) all.set(key, { source, id, name, installs: Number(installs) });
  }
  if (all.size < 50) throw new Error(`skills.sh 首页只认出 ${all.size} 个 Skill，页面可能改版了`);
  return [...all.values()].sort((a, b) => b.installs - a.installs || a.name.localeCompare(b.name));
}

/** 首页里写明的图标，挑够清楚的里面最小的；没写就试给苹果设备用的那张 */
function iconIn({ url, body }: { url: string; body: Buffer }): string {
  const icons = (body.toString('utf8').match(/<link\b[^>]*>/gi) ?? []).flatMap(tag => {
    const href = /\brel=["'][^"']*icon/i.test(tag) && tag.match(/\bhref=["']([^"']+)/i)?.[1];
    const size = Number(tag.match(/\bsizes=["'](\d+)/i)?.[1] ?? (/apple/i.test(tag) ? 180 : 0));
    return href && size >= 96 ? [{ href, size }] : [];
  }).sort((a, b) => a.size - b.size);
  return new URL(icons[0]?.href ?? '/apple-touch-icon.png', url).href;
}
