// 历史榜和精选怎么排（issue #216，规则照搬 github-tidings）。不联网、不连库。
import type { Item, RepoRow } from './store.ts';
import type { Skill } from './upstream.ts';
import { REPO } from './upstream.ts';

/** 历史榜显示这么多个来源 */
const SOURCES = 50;
/** 两个来源的 Skill 有这么多相同（按少的那份算，至少 3 个），是同一套放在两处，并进安装量高的那个 */
const SAME = 0.8;
const MIN_SAME = 3;

/** 同一来源的几个 Skill 合成一行，数字是其中安装量最高的。skills 按安装量从高到低 */
export function skillsBoard(skills: Skill[]): Item[] {
  const groups = new Map<string, { best: Skill; ids: Set<string> }>();
  for (const s of skills) {
    const g = groups.get(s.source.toLowerCase());
    if (g) g.ids.add(s.id.toLowerCase());
    else groups.set(s.source.toLowerCase(), { best: s, ids: new Set([s.id.toLowerCase()]) });
  }
  const kept: { best: Skill; ids: Set<string> }[] = [];
  for (const g of groups.values()) {
    const copied = kept.some(k => {
      const fewer = Math.min(k.ids.size, g.ids.size);
      return fewer >= MIN_SAME && [...g.ids].filter(id => k.ids.has(id)).length >= SAME * fewer;
    });
    if (!copied) kept.push(g);
  }
  return kept.slice(0, SOURCES).map(({ best, ids }) => ({ id: null, name: best.source, title: best.name, installs: best.installs, skills: ids.size }));
}
export const isRepo = (source: string) => REPO.test(source);

/** 精选的分类，按显示顺序；note 是给 AI 看的说明。改了名字或说明，要加一条迁移把 project_repo.tags 清空重归 */
export const TAGS = [
  { name: '多 Agent 协同', note: '让多个 AI 智能体分工、并行或互相配合干活的编排、调度和管理工具' },
  { name: '编程技能', note: '给 Claude Code、Codex 这类 AI 编程助手装的 Skill、规范和工作流，让 AI 写代码更靠谱；不是教人学编程的教程、课程、面试题或书单' },
  { name: '创作与设计', note: '用 AI 做界面设计、画图、视频、音频、3D 等内容创作的工具' },
  { name: '本地模型与记忆', note: '在本机跑大模型、加速推理，或给 AI 加长期记忆、上下文检索的项目' },
  { name: '实用工具', note: '解决某个具体问题、装上就能用的小工具（逆向拆解、文件处理、系统和设备工具等）；不是资料合集或接口清单' },
];
/** 一个项目最多归这么多类 */
export const MAX_TAGS = 2;
const PER_TAG = 7;

/** 每类按总星数取前 7；trend 给出这个项目最近的走势。repos 按星数从高到低 */
export const picksBoard = (repos: RepoRow[], trend: (id: number) => Pick<Item, 'gain' | 'daily'>): Item[] =>
  TAGS.flatMap(t => repos.filter(r => r.tags?.includes(t.name)).slice(0, PER_TAG).map(r => ({ id: r.id, name: r.name, group: t.name, ...trend(r.id) })));

/**
 * 精选没有官方的每日新增，用每天存下的「全站总星数前 100」相减：最多 30 天，从早到晚。
 * 中间缺几天的，把这几天的增量摊平。最近一天不在前 100 的没有走势：停在以前某天的数不能当成最近的
 */
export function trendOf(totals: Map<string, Record<string, number>>) {
  const DAY = 864e5;
  const last = Date.parse([...totals.keys()].at(-1) ?? '');
  const days = [...totals].map(([day, stars]) => ({ at: Date.parse(day), stars })).filter(d => d.at >= last - 30 * DAY);
  return (id: number): { gain: number | null; daily: number[] } => {
    const known = days.filter(d => d.stars[id] !== undefined);
    if (!known.length || known.at(-1) !== days.at(-1)) return { gain: null, daily: [] };
    const daily = known.slice(1).flatMap((d, i) => {
      const n = Math.round((d.at - known[i].at) / DAY);
      return Array<number>(n).fill(Math.round((d.stars[id] - known[i].stars[id]) / n));
    });
    return { daily, gain: daily.length ? known.at(-1)!.stars[id] - known[0].stars[id] : null };
  };
}
