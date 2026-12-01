// 服务端统一的工作日推算工具（issue #21，PRD 下篇 R2）：日期与时刻一律按北京时间（UTC+8，无夏令时）算。
// 默认周一到周五是工作日、周末休息；工作日日历只存例外：法定假期（workday = false）和调休上班（workday = true）。
import type pg from 'pg';

export interface WorkdayEntry {
  /** 北京时间日期，YYYY-MM-DD */
  date: string;
  /** true = 调休上班（工作日），false = 法定假期（休息） */
  workday: boolean;
  /** 假期或调休的名称，如「国庆节」「国庆调休」 */
  name: string;
  /** 是否为附带的示例数据 */
  isSample?: boolean;
}

export type WorkdayCalendar = readonly WorkdayEntry[];
type Db = pg.Pool | pg.PoolClient;

const H8 = 8 * 3_600_000;
const DAY = 86_400_000;
const MAX_SCAN_DAYS = 3660;
const pad = (n: number) => String(n).padStart(2, '0');

/** 示例假期与调休数据：2026 年第四季度到 2027 年初（中秋、国庆、调休、元旦），标明为示例 */
export const SAMPLE_WORKDAY_CALENDAR: readonly WorkdayEntry[] = [
  { date: '2026-09-25', workday: false, name: '中秋节', isSample: true },
  { date: '2026-09-27', workday: true, name: '国庆调休', isSample: true },
  ...['01', '02', '03', '04', '05', '06', '07'].map(d => ({ date: `2026-10-${d}`, workday: false, name: '国庆节', isSample: true })),
  { date: '2026-10-10', workday: true, name: '国庆调休', isSample: true },
  { date: '2027-01-01', workday: false, name: '元旦', isSample: true },
];

/** 校验 YYYY-MM-DD 是否是真实存在的公历日期（防止 2026-02-30 被 Date 自动归一） */
export function isValidYmd(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const ms = Date.parse(`${ymd}T00:00:00Z`);
  if (Number.isNaN(ms)) return false;
  return new Date(ms).toISOString().slice(0, 10) === ymd; // 北京时间：自然日校验用 UTC 零点往返核对
}

/** 校验 YYYY-MM 月份字符串 */
export function isValidMonth(ym: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(ym);
}

const ISO_WITH_TZ = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.(\d+))?)?(?:[Zz]|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

/** 校验带显式时区的 ISO 8601 时刻（避免无时区字符串按部署机器时区解释） */
export function isValidIsoWithTz(iso: string): boolean {
  const m = ISO_WITH_TZ.exec(iso);
  if (!m || !isValidYmd(m[1])) return false;
  return !Number.isNaN(Date.parse(iso));
}

function assertYmd(ymd: string): number {
  if (!isValidYmd(ymd)) throw new Error(`无效日期：${ymd}`);
  return Date.parse(`${ymd}T00:00:00Z`);
}

function parseIso(iso: string): number {
  if (!isValidIsoWithTz(iso)) {
    throw new Error(`无效时刻（需带显式时区，如 2026-11-05T18:00:00+08:00 或 Z）：${iso}`);
  }
  return Date.parse(iso);
}

const msYmd = (ms: number) => new Date(ms).toISOString().slice(0, 10); // 北京时间：毫秒已是北京自然日零点

/** ISO 时刻 → 北京时间日期 YYYY-MM-DD */
export function bjYmd(iso: string): string {
  const d = new Date(parseIso(iso) + H8); // 北京时间：UTC+8，无夏令时
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** ISO 时刻 → 北京时间的「HH:mm」 */
export function bjHm(iso: string): string {
  const d = new Date(parseIso(iso) + H8); // 北京时间
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** 北京时间日期 + 时分 → ISO（UTC） */
export function atBj(ymd: string, hm = '00:00'): string {
  assertYmd(ymd);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hm)) throw new Error(`无效时分：${hm}`);
  return new Date(`${ymd}T${hm}:00+08:00`).toISOString();
}

/** 日期加减自然日 */
export function addDays(ymd: string, n: number): string {
  if (!Number.isInteger(n)) throw new Error(`自然日偏移应为整数：${n}`);
  return msYmd(assertYmd(ymd) + n * DAY);
}

/** 星期几：0 = 周日 … 6 = 周六 */
export function weekdayOf(ymd: string): number {
  return new Date(assertYmd(ymd)).getUTCDay();
}

/** 所在周的周一 */
export function mondayOf(ymd: string): string {
  return addDays(ymd, -((weekdayOf(ymd) + 6) % 7));
}

/** 两个日期相差几个自然日（b − a） */
export function daysBetween(a: string, b: string): number {
  return Math.round((assertYmd(b) - assertYmd(a)) / DAY);
}

const cache = new WeakMap<WorkdayCalendar, Map<string, WorkdayEntry>>();
function lookup(cal: WorkdayCalendar): Map<string, WorkdayEntry> {
  let m = cache.get(cal);
  if (!m) {
    m = new Map(cal.map(e => [e.date, e]));
    cache.set(cal, m);
  }
  return m;
}

/** 日历里这一天的例外（假期或调休），没有则 undefined */
export function calendarEntry(ymd: string, cal: WorkdayCalendar): WorkdayEntry | undefined {
  assertYmd(ymd);
  return lookup(cal).get(ymd);
}

/** 某天是不是工作日：先看日历例外，没有例外则周一至周五为工作日、周末休息 */
export function isWorkday(ymd: string, cal: WorkdayCalendar): boolean {
  const e = calendarEntry(ymd, cal);
  if (e) return e.workday;
  const w = weekdayOf(ymd);
  return w !== 0 && w !== 6;
}

/** 从某日起（不含）往后（n>0）或往前（n<0）数第 |n| 个工作日的日期；n=0 返回原日期 */
export function shiftWorkdays(ymd: string, n: number, cal: WorkdayCalendar): string {
  assertYmd(ymd);
  if (!Number.isInteger(n)) throw new Error(`工作日偏移应为整数：${n}`);
  let d = ymd;
  const step = n >= 0 ? 1 : -1;
  let scanned = 0;
  for (let left = Math.abs(n); left > 0;) {
    if (++scanned > MAX_SCAN_DAYS) throw new Error('推算范围过长，请检查工作日日历配置');
    d = addDays(d, step);
    if (isWorkday(d, cal)) left--;
  }
  return d;
}

/** 某时刻加减 n 个工作日，保留北京时间的时分（n 可为负） */
export function addWorkdays(iso: string, n: number, cal: WorkdayCalendar): string {
  return atBj(shiftWorkdays(bjYmd(iso), n, cal), bjHm(iso));
}

/** 当天不是工作日时，往后（dir=1）或往前（dir=-1）滚到最近的工作日；当天已是工作日则原样返回 */
export function rollToWorkday(ymd: string, dir: 1 | -1, cal: WorkdayCalendar): string {
  assertYmd(ymd);
  let d = ymd;
  let scanned = 0;
  while (!isWorkday(d, cal)) {
    if (++scanned > MAX_SCAN_DAYS) throw new Error('找不到可用工作日，请检查工作日日历配置');
    d = addDays(d, dir);
  }
  return d;
}

/** (from, to] 之间按北京时间自然日有几个工作日；to 早于 from 时为负数，同一天为 0 */
export function workdaysBetween(fromIso: string, toIso: string, cal: WorkdayCalendar): number {
  let a = bjYmd(fromIso);
  let b = bjYmd(toIso);
  let sign = 1;
  if (b < a) {
    [a, b] = [b, a];
    sign = -1;
  }
  let n = 0;
  for (let d = addDays(a, 1); d <= b; d = addDays(d, 1)) {
    if (isWorkday(d, cal)) n++;
  }
  return n * sign;
}

// ---- 数据库读取与实时推算 ----

export interface CalendarFilter {
  month?: string;
  from?: string;
  to?: string;
}

/** 从数据库读取工作日日历例外，按日期升序返回 */
export async function loadWorkdayCalendar(db: Db, filter: CalendarFilter = {}): Promise<WorkdayEntry[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filter.month) {
    if (!isValidMonth(filter.month)) throw new Error(`无效月份：${filter.month}`);
    params.push(`${filter.month}-01`);
    where.push(`date >= $${params.length}::date and date < ($${params.length}::date + interval '1 month')`);
  }
  if (filter.from) {
    assertYmd(filter.from);
    params.push(filter.from);
    where.push(`date >= $${params.length}::date`);
  }
  if (filter.to) {
    assertYmd(filter.to);
    params.push(filter.to);
    where.push(`date <= $${params.length}::date`);
  }
  const sql = `select to_char(date, 'YYYY-MM-DD') as date, is_workday as workday, name, is_sample as "isSample"
               from workday_calendar${where.length ? ` where ${where.join(' and ')}` : ''}
               order by date`;
  const { rows } = await db.query<WorkdayEntry>(sql, params);
  return rows;
}

/** 按数据库当前日历实时推算（日历改动后立即生效；已落成的任务截止不自动改） */
export async function isWorkdayWithDb(db: Db, ymd: string): Promise<boolean> {
  return isWorkday(ymd, await loadWorkdayCalendar(db, { from: ymd, to: ymd }));
}

export async function shiftWorkdaysWithDb(db: Db, ymd: string, n: number): Promise<string> {
  return shiftWorkdays(ymd, n, await loadWorkdayCalendar(db));
}

export async function addWorkdaysWithDb(db: Db, iso: string, n: number): Promise<string> {
  return addWorkdays(iso, n, await loadWorkdayCalendar(db));
}

export async function rollToWorkdayWithDb(db: Db, ymd: string, dir: 1 | -1): Promise<string> {
  return rollToWorkday(ymd, dir, await loadWorkdayCalendar(db));
}

export async function workdaysBetweenWithDb(db: Db, fromIso: string, toIso: string): Promise<number> {
  const a = bjYmd(fromIso);
  const b = bjYmd(toIso);
  const [from, to] = a <= b ? [a, b] : [b, a];
  return workdaysBetween(fromIso, toIso, await loadWorkdayCalendar(db, { from, to }));
}
