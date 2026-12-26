// GitHub Tidings 用到的日子（issue #216）。不联网、不连库。
// 涨星榜的统计日按 GitHub 官方星数历史的分日，也就是美国太平洋时间；每天北京时间 18:00 起出前一个统计日的榜。
// 历史榜和精选按北京时间记哪天的，也是 18:00 换一天。
const HOUR = 3600e3;
const DAY = 24 * HOUR;
/** 北京时间几点起该有新的一期 */
const DUE_HOUR = 18;

const iso = (ms: number) => new Date(ms).toISOString();
export const shift = (day: string, n: number) => iso(Date.parse(`${day}T00:00:00Z`) + n * DAY).slice(0, 10);

/** 现在该有哪一天的历史榜和精选 */
export const runDay = (now: Date) => iso(now.getTime() + (8 - DUE_HOUR) * HOUR).slice(0, 10);
/** 现在该有哪个统计日的涨星榜 */
export const statDay = (now: Date) => shift(runDay(now), -1);
/** 这一期从什么时候起算晚：该出的时候过去多久（毫秒） */
export const sinceDue = (now: Date) => (now.getTime() + (8 - DUE_HOUR) * HOUR) % DAY;

export type BoardId = 'picks' | 'd7' | 'd30' | 'skills';
/** 错过了一整次更新才算晚：18:00 刚过、正在补的不算 */
export const isLate = (id: BoardId, day: string, now: Date) => {
  const before = new Date(now.getTime() - DAY);
  return day < (id === 'd7' || id === 'd30' ? statDay(before) : runDay(before));
};

const PACIFIC = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' });
/** 太平洋某日零点是哪一刻：冬令时 08:00Z，夏令时 07:00Z */
function startOf(day: string): number {
  for (const h of ['08', '07']) {
    const at = Date.parse(`${day}T${h}:00:00Z`);
    if (PACIFIC.format(at) === day && PACIFIC.format(at - 1) !== day) return at;
  }
  throw new Error(`算不出 ${day} 的太平洋零点`);
}
/** 统计日包含的 UTC 小时，写成事件文件名里的样子（2026-12-25-8）；换夏令时那两天是 23、25 个 */
export function hoursOf(day: string): string[] {
  const [from, to] = [startOf(day), startOf(shift(day, 1))];
  return Array.from({ length: (to - from) / HOUR }, (_, i) => {
    const at = iso(from + i * HOUR);
    return `${at.slice(0, 10)}-${Number(at.slice(11, 13))}`;
  });
}
/** 这个小时过完多久了（毫秒） */
export function hourAge(hour: string, now: Date): number {
  const [, day, h] = hour.match(/^(\d{4}-\d{2}-\d{2})-(\d{1,2})$/)!;
  return now.getTime() - Date.parse(`${day}T00:00:00Z`) - (Number(h) + 1) * HOUR;
}
/** 到 day 为止的 n 天，从早到晚 */
export const daysTo = (day: string, n: number) => Array.from({ length: n }, (_, i) => shift(day, i - n + 1));
/** 官方星数历史里的哪一周（周日的 UTC 零点，秒）、第几格 */
export function bucketOf(day: string) {
  const at = Date.parse(`${day}T00:00:00Z`);
  const index = new Date(at).getUTCDay();
  return { week: at / 1000 - index * 86400, index };
}
