// 发现页的 GitHub Tidings（PRD v4.0 第 4.4 节，issue #123、#144）：读一份 JSON 文件，由 scripts/export-projects.mjs 从 Mac 上的 github-tidings 数据导出。
// 大陆服务器连不上 GitHub，所以这里不联网，头像也在文件里。文件变了才重读；新文件坏了就继续给上次的内容并标 failed。
import { readFile, stat } from 'node:fs/promises';
import { type ExampleImage, parseImage } from './exampleImage.ts';

/** 精选；近 7、30 天涨星榜；历史榜（Skill 累计安装量） */
const BOARDS = ['picks', 'd7', 'd30', 'skills'] as const;
export interface Project {
  /** GitHub 的 作者/仓库；历史榜里还可能是 Skill 所在的网站 */
  source: string;
  /** 仓库名；历史榜是 Skill 名 */
  name: string;
  url: string;
  /** 平台自己的头像地址；没有为空 */
  avatar: string | null;
  line: string; intro: string; uses: string[]; kind: string;
  /** 精选的分类 */
  group: string;
  stars: number | null;
  /** 涨星榜：榜单那段时间新增的星；精选：daily 这些天新增的星 */
  gain: number | null;
  /** 每天新增的星，从早到晚，最多 30 天；那天没有数据为空 */
  daily: (number | null)[];
  /** 历史榜：这个 Skill 的累计安装次数；同一个来源有几个 Skill 上了榜 */
  installs: number | null; skills: number | null;
  /** 简介由哪个 AI、什么时候写的；GitHub 上的原描述为 null */
  ai: { by: string; at: string } | null;
}
export interface Board { id: (typeof BOARDS)[number]; day: string; items: Project[] }
type Avatars = Map<string, Pick<ExampleImage, 'type' | 'data'>>;
export interface Projects {
  read(): Promise<{ boards: Board[]; failed: boolean }>;
  /** owner 是小写的 GitHub 用户名 */
  avatar(owner: string): Promise<Pick<ExampleImage, 'type' | 'data'> | null>;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const REPO = /^[\w.-]+\/[\w.-]+$/;
const SITE = /^[\w-]+(\.[\w-]+)+$/;
/** 链接自己拼，不用文件里给的。历史榜去 skills.sh：排名就是那里来的，看得到怎么装，大陆也打得开 */
function urlOf(board: Board['id'], source: string): string | null {
  if (board === 'skills') return REPO.test(source) ? `https://www.skills.sh/${source}` : SITE.test(source) ? `https://www.skills.sh/site/${source}` : null;
  return REPO.test(source) ? `https://github.com/${source}` : null;
}

function toProject(board: Board['id'], raw: unknown, avatars: Avatars): Project | null {
  const r = obj(raw);
  const source = str(r.source);
  const url = urlOf(board, source);
  if (!url) return null;
  const ai = obj(r.ai);
  const owner = source.split('/')[0].toLowerCase();
  return {
    source, url, name: str(r.name, 200) || source.split('/').at(-1)!, avatar: avatars.has(owner) ? `/api/v4/discover/avatars/${owner}` : null,
    line: str(r.line), intro: str(r.intro), uses: list(r.uses).map(u => str(u, 100)).filter(Boolean).slice(0, 3), kind: str(r.kind, 50), group: str(r.group, 50),
    stars: num(r.stars), gain: num(r.gain), daily: list(r.daily).slice(-30).map(num), installs: num(r.installs), skills: num(r.skills),
    ai: str(ai.by) && !Number.isNaN(Date.parse(str(ai.at))) ? { by: str(ai.by, 50), at: str(ai.at) } : null,
  };
}
function parseAvatars(body: unknown): Avatars {
  return new Map(Object.entries(obj(obj(body).avatars)).flatMap(([owner, raw]) => {
    const image = parseImage(raw);
    return /^[\w.-]+$/.test(owner) && typeof image !== 'string' ? [[owner, image]] : [];
  }));
}
function parseBoards(body: unknown, avatars: Avatars): Board[] {
  const given = list(obj(body).boards).map(obj);
  const boards = BOARDS.flatMap(id => {
    const b = given.find(x => x.id === id);
    const items = list(b?.items).map(i => toProject(id, i, avatars)).filter(p => p !== null);
    return b && /^\d{4}-\d{2}-\d{2}$/.test(str(b.day)) && items.length ? [{ id, day: str(b.day), items }] : [];
  });
  if (!boards.length) throw new Error('文件里没有能用的榜单');
  return boards;
}

export function createProjects(file: string): Projects {
  let boards: Board[] = [];
  let avatars: Avatars = new Map();
  let version = '';
  let failed = false;
  let loading: Promise<void> | null = null;
  /** 同时来的请求等同一次读取，不会拿到读了一半的 */
  const refresh = () => (loading ??= load().finally(() => { loading = null; }));
  async function load() {
    try {
      const s = await stat(file);
      const now = `${s.mtimeMs}:${s.size}`;
      if (now !== version) {
        version = now;
        const body: unknown = JSON.parse(await readFile(file, 'utf8'));
        const images = parseAvatars(body);
        boards = parseBoards(body, images);
        avatars = images;
        failed = false;
      }
    } catch (e) {
      // 还没导出过不算出错
      const absent = (e as NodeJS.ErrnoException).code === 'ENOENT';
      if (!absent && !failed) console.error(`GitHub 项目数据读不了：${(e as Error).message}`);
      failed = !absent || boards.length > 0;
      if (absent) version = '';
    }
  }
  return {
    async read() {
      await refresh();
      return { boards, failed };
    },
    async avatar(owner) {
      await refresh();
      return avatars.get(owner) ?? null;
    },
  };
}
