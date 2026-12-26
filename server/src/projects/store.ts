// GitHub Tidings 存在库里的东西（issue #216，表见 migrations/0033）。取到一样存一样，中途停了下次接着来。
// project_doc 的几种 kind：
//   hour      一个小时的加星事件，键是 2026-12-25-8；一天齐了就合成 day、删掉
//   day       一个统计日的加星事件，键是日期；missing 是对方一直没有的小时
//   trending  官方热门页，键是 统计日/weekly
//   stars     一个候选的官方星数历史，键是 统计日/编号或名字；weeks 为空是仓库不在了
//   board     出好的榜，键是 榜/日期
//   totals    全站总星数前 100，键是日期，内容是 编号 → 星数
//   pool      那天的精选候选更新过了，键是日期
//   status    最近一轮没做成的几步，键是 last
//   alert     提醒过管理者哪几个榜晚了，键是 late（server/src/v4/projectsWatch.ts）
//   avatar    作者头像，键是小写的作者名；image 为空是没取到
import type pg from 'pg';
import type { BoardId } from './days.ts';
import type { Candidate, Week } from './rank.ts';
import type { Repo } from './upstream.ts';

/** 涨星榜用 gain、daily，历史榜用 title、installs、skills，精选用 group；name 是 作者/仓库 或网站 */
export interface Item {
  id: number | null; name: string; gain?: number | null; daily?: (number | null)[];
  title?: string; installs?: number; skills?: number; group?: string;
}
interface Docs {
  hour: Candidate[];
  day: { rows: Candidate[]; missing: string[] };
  trending: Candidate[];
  stars: { name: string; weeks: Week[] | null };
  board: { day: string; items: Item[] };
  totals: Record<string, number>;
  pool: { size: number };
  status: { at: string; failed: { step: string; reason: string }[] };
  alert: { late: string[] };
  avatar: { image: string; at: string };
}
type Kind = keyof Docs;

export interface Intro { line: string; what: string; uses: string[]; type: string; by: string; at: string }
export interface RepoRow { id: number; name: string; ownerId: number | null; description: string; stars: number | null; intro: Intro | null; tags: string[] | null }

/** 库里存不了 \0 */
const clean = (s: string) => s.replaceAll('\0', '');
const REPO_COLUMNS = `id::float8 as id, full_name as name, owner_id::float8 as "ownerId", description, stars, intro, tags`;

export function createStore(pool: pg.Pool) {
  return {
    async get<K extends Kind>(kind: K, key: string): Promise<Docs[K] | null> {
      const { rows } = await pool.query<{ body: Docs[K] }>('select body from project_doc where kind = $1 and key = $2', [kind, key]);
      return rows[0]?.body ?? null;
    },
    /** 键以 prefix 开头的全部，按键排 */
    async all<K extends Kind>(kind: K, prefix = ''): Promise<Map<string, Docs[K]>> {
      const { rows } = await pool.query<{ key: string; body: Docs[K] }>('select key, body from project_doc where kind = $1 and starts_with(key, $2) order by key collate "C"', [kind, prefix]);
      return new Map(rows.map(r => [r.key, r.body]));
    },
    async keys(kind: Kind): Promise<Set<string>> {
      const { rows } = await pool.query<{ key: string }>('select key from project_doc where kind = $1', [kind]);
      return new Set(rows.map(r => r.key));
    },
    async put<K extends Kind>(kind: K, key: string, body: Docs[K]) {
      await pool.query('insert into project_doc (kind, key, body) values ($1, $2, $3) on conflict (kind, key) do update set body = excluded.body, updated_at = now()', [kind, key, clean(JSON.stringify(body))]);
    },
    async drop(kind: Kind, keys: string[]) {
      await pool.query('delete from project_doc where kind = $1 and key = any ($2)', [kind, keys]);
    },
    /** 最近的一期 */
    async board(id: BoardId): Promise<Docs['board'] | null> {
      const { rows } = await pool.query<{ body: Docs['board'] }>(`select body from project_doc where kind = 'board' and starts_with(key, $1) order by key collate "C" desc limit 1`, [`${id}/`]);
      return rows[0]?.body ?? null;
    },

    async saveRepos(repos: Repo[], inPool: boolean) {
      for (const r of repos) {
        await pool.query(
          `insert into project_repo (id, full_name, owner_id, description, topics, stars, in_pool) values ($1, $2, $3, $4, $5, $6, $7)
           on conflict (id) do update set full_name = excluded.full_name, owner_id = excluded.owner_id, description = excluded.description,
             topics = excluded.topics, stars = excluded.stars, in_pool = project_repo.in_pool or excluded.in_pool, updated_at = now()`,
          [r.id, r.name, r.ownerId, clean(r.description).slice(0, 1000), r.topics, r.stars, inPool]);
      }
    },
    async repos(ids: number[], names: string[]): Promise<RepoRow[]> {
      return (await pool.query<RepoRow>(`select ${REPO_COLUMNS} from project_repo where id = any ($1) or lower(full_name) = any ($2)`, [ids, names.map(n => n.toLowerCase())])).rows;
    },
    /** 归过精选分类的，每类取前 most 个，星数多的在前 */
    async tagged(most: number): Promise<RepoRow[]> {
      return (await pool.query<RepoRow>(
        `select ${REPO_COLUMNS} from project_repo where id in (
           select id from (select id, row_number() over (partition by tag order by stars desc nulls last, id) as no from project_repo, unnest(tags) as tag where in_pool) t where no <= $1)
          order by stars desc nulls last, id`, [most])).rows;
    },
    /** 仓库不在了，不再当精选候选 */
    async leavePool(ids: number[]) {
      await pool.query('update project_repo set in_pool = false where id = any ($1)', [ids]);
    },
    /** 现在页面上看得到的就是这些 */
    async list(ids: number[]) {
      await pool.query('update project_repo set listed = (id = any ($1)) where listed <> (id = any ($1))', [ids]);
    },
    /** 看得到、还没读过 README 或读了很久的 */
    async unread(days: number): Promise<number[]> {
      return (await pool.query<{ id: number }>(`select id::float8 as id from project_repo where listed and (readme_at is null or readme_at < now() - $1 * interval '1 day') order by readme_at nulls first`, [days])).rows.map(r => r.id);
    },
    async saveReadme(id: number, text: string, hash: string) {
      await pool.query('update project_repo set readme = $2, readme_hash = $3, readme_at = now() where id = $1', [id, clean(text), hash]);
    },
  };
}
export type Store = ReturnType<typeof createStore>;
