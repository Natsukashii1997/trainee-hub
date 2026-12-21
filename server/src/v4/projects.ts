// 发现页的 GitHub 项目（PRD v4.0 第 4.4 节，issue #123）：读一份 JSON 文件，由 scripts/export-projects.mjs 从 Mac 上的 github-tidings 数据导出。
// 大陆服务器连不上 GitHub，所以这里不联网。文件变了才重读；新文件坏了就继续给上次的内容并标 failed。
import { readFile, stat } from 'node:fs/promises';

/** 近 1、7、30 天涨星榜，热点，精选 */
const BOARDS = ['d1', 'd7', 'd30', 'hot', 'picks'] as const;
export interface Project {
  repo: string; url: string; intro: string; lang: string; stars: number | null;
  /** 涨星榜：这段时间新增的星；热点：讨论热度；精选没有 */
  gain: number | null; heat: number | null;
  /** 精选的分类 */
  group: string;
  /** 简介由哪个 AI、什么时候写的；GitHub 上的原描述为 null */
  ai: { by: string; at: string } | null;
}
export interface Board { id: (typeof BOARDS)[number]; day: string; items: Project[] }
export interface Projects { read(): Promise<{ boards: Board[]; failed: boolean }> }

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function toProject(raw: unknown): Project | null {
  const r = obj(raw);
  const repo = str(r.repo);
  // 链接自己拼，不用文件里给的
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return null;
  const ai = obj(r.ai);
  return {
    repo, url: `https://github.com/${repo}`, intro: str(r.intro), lang: str(r.lang, 50), stars: num(r.stars), gain: num(r.gain), heat: num(r.heat), group: str(r.group, 50),
    ai: str(ai.by) && !Number.isNaN(Date.parse(str(ai.at))) ? { by: str(ai.by, 50), at: str(ai.at) } : null,
  };
}
export function parseBoards(body: unknown): Board[] {
  const given = list(obj(body).boards).map(obj);
  const boards = BOARDS.flatMap(id => {
    const b = given.find(x => x.id === id);
    const items = list(b?.items).map(toProject).filter(p => p !== null);
    return b && /^\d{4}-\d{2}-\d{2}$/.test(str(b.day)) && items.length ? [{ id, day: str(b.day), items }] : [];
  });
  if (!boards.length) throw new Error('文件里没有能用的榜单');
  return boards;
}

export function createProjects(file: string): Projects {
  let boards: Board[] = [];
  let version = '';
  let failed = false;
  return {
    async read() {
      try {
        const s = await stat(file);
        const now = `${s.mtimeMs}:${s.size}`;
        if (now !== version) {
          version = now;
          boards = parseBoards(JSON.parse(await readFile(file, 'utf8')));
          failed = false;
        }
      } catch (e) {
        // 还没导出过不算出错
        const absent = (e as NodeJS.ErrnoException).code === 'ENOENT';
        if (!absent && !failed) console.error(`GitHub 项目数据读不了：${(e as Error).message}`);
        failed = !absent || boards.length > 0;
        if (absent) version = '';
      }
      return { boards, failed };
    },
  };
}
