// 涨星榜怎么算（issue #216，规则照搬 github-tidings 的 ADR 0001）。不联网、不连库。
// 全站事件只用来挑候选；上榜的数字全部来自 GitHub 官方的星数历史。
import { bucketOf, daysTo } from './days.ts';

/** 事件里的一个仓库；官方热门页来的 events 是 0 */
export interface Candidate { id: number | null; name: string; events: number }
export interface Week { week: number; days: number[] }
/** 核过数的候选 */
export interface Verified extends Candidate { gain: number; weeks: Week[] }

/** 官方星数历史一次要几周：近 30 天最多跨 6 周 */
export const WEEKS = 6;
const TOP = 20;
/** 漏掉一个够格上榜的项目的概率要低于这个数 */
const MAX_MISS = 0.01;

/**
 * 同一个项目可能用几个名字出现（改过名）：有编号的按编号合，名字取后出现的；只有名字的按名字合。
 * 返回新的，不改传进来的
 */
export function merge(rows: Candidate[]): Candidate[] {
  const byId = new Map<number, Candidate>();
  const byName = new Map<string, Candidate>();
  for (const r of rows) {
    const name = r.name.toLowerCase();
    const named = byName.get(name);
    const known = r.id ? byId.get(r.id) ?? (named && !named.id ? named : undefined) : named;
    const row = known ?? { ...r, events: 0 };
    if (r.id) Object.assign(row, { id: r.id, name: r.name });
    row.events += r.events;
    if (row.id) byId.set(row.id, row);
    byName.set(name, row);
  }
  return [...new Set([...byId.values(), ...byName.values()])];
}
export const byEvents = (a: Candidate, b: Candidate) => b.events - a.events || (a.name < b.name ? -1 : 1);

/** 这几天每天新增多少：历史里没有那一周的，项目那时还不存在记 0，否则是缺数据，记 null（缺了不当成 0） */
export function dailyOf(weeks: Week[], day: string, n: number): (number | null)[] {
  return daysTo(day, n).map(d => {
    const { week, index } = bucketOf(d);
    const hit = weeks.find(w => w.week === week);
    if (hit) return hit.days[index] ?? null;
    return weeks.length < WEEKS && weeks.every(w => w.week > week) ? 0 : null;
  });
}
/** 这几天一共新增多少；缺一天就算不出 */
export function gainOf(weeks: Week[], day: string, n: number): number | null {
  const daily = dailyOf(weeks, day, n);
  return daily.includes(null) ? null : daily.reduce<number>((s, v) => s + v!, 0);
}

/** 前 20，末位同分的一起上 */
export function top<T extends { gain: number; name: string }>(items: T[]): T[] {
  const sorted = [...items].sort((a, b) => b.gain - a.gain || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1));
  return sorted.filter((x, i) => i < TOP || x.gain === sorted[TOP - 1].gain);
}

/** 泊松分布 P(X ≤ k)，在对数里加，不会下溢 */
function atMost(lambda: number, k: number): number {
  if (k < 0) return 0;
  if (lambda <= 0) return 1;
  let log = -lambda;
  let sum = log;
  for (let i = 1; i <= k; i++) {
    log += Math.log(lambda) - Math.log(i);
    sum = Math.max(sum, log) + Math.log1p(Math.exp(-Math.abs(sum - log)));
  }
  return Math.min(1, Math.exp(sum));
}
/**
 * 事件数据只记下一部分 Star。按上榜项目估出记录比例，再算和最后一名涨得一样多的项目，
 * 有多大可能因为记录太少没当上候选。lower 是没过时该把门槛降到多少
 */
export function selfCheck(entries: { gain: number; events: number }[], threshold: number) {
  const gains = entries.reduce((s, e) => s + e.gain, 0);
  if (!gains) return { passed: false, lower: 1 };
  const expected = (entries.reduce((s, e) => s + e.events, 0) / gains) * entries.at(-1)!.gain;
  if (atMost(expected, threshold - 1) < MAX_MISS) return { passed: true, lower: threshold };
  let lower = 1;
  while (lower + 1 < threshold && atMost(expected, lower) < MAX_MISS) lower++;
  return { passed: false, lower };
}
