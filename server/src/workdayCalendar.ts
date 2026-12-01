// 工作日日历的查询与维护（issue #21）：
// - 所有已登录成员都可读（按月或按范围或全量）
// - 只有管理员（isAdmin = true）可以增删改，经统一授权入口 authorize() 校验，并在同一事务里记入 event_log
// - 改动工作日日历不自动修改已落成的任务或里程碑截止时间（重排走路径调整）
import type pg from 'pg';
import { type Actor, authorize } from './authorize.ts';
import { CommandError, text } from './commands/kit.ts';
import {
  addWorkdaysWithDb, bjYmd, daysBetween, isValidIsoWithTz, isValidMonth, isValidYmd,
  isWorkdayWithDb, rollToWorkdayWithDb, shiftWorkdaysWithDb, workdaysBetweenWithDb,
} from './workday.ts';

export interface WorkdayCalendarRecord {
  date: string;
  workday: boolean;
  name: string;
  isSample: boolean;
  updatedBy: string | null;
  updatedAt: string;
}

export interface WorkdayCalendarList {
  entries: WorkdayCalendarRecord[];
  hasSample: boolean;
  month: string | null;
}

const MAX_NAME_LEN = 50;

function needAdmin(actor: Actor | null): Actor {
  const gate = authorize(actor, { kind: 'admin', action: '维护工作日日历' });
  if (!gate.ok) throw new CommandError(gate.status, gate.reason);
  return actor as Actor;
}

function needRead(actor: Actor | null): Actor {
  const gate = authorize(actor, { kind: 'read' });
  if (!gate.ok) throw new CommandError(gate.status, gate.reason);
  return actor as Actor;
}

function parseDate(raw: unknown): string {
  if (typeof raw !== 'string' || !isValidYmd(raw.trim())) {
    throw new CommandError(400, '「日期」应为有效的 YYYY-MM-DD，如 2026-10-01');
  }
  return raw.trim();
}

function parseWorkday(raw: unknown): boolean {
  if (typeof raw !== 'boolean') throw new CommandError(400, '「是否工作日」应为布尔值');
  return raw;
}

function parseName(input: Record<string, unknown>): string {
  const name = text(input, 'name', '名称') as string;
  if (name.includes('\0')) throw new CommandError(400, '「名称」不能包含空字符');
  if (name.length > MAX_NAME_LEN) throw new CommandError(400, `「名称」不超过 ${MAX_NAME_LEN} 字`);
  return name;
}

const SELECT_COLS = `to_char(date, 'YYYY-MM-DD') as date, is_workday as workday, name, is_sample as "isSample", updated_by as "updatedBy", updated_at as "updatedAt"`;

function toRecord(row: { date: string; workday: boolean; name: string; isSample: boolean; updatedBy: string | null; updatedAt: Date | string }): WorkdayCalendarRecord {
  return {
    date: row.date,
    workday: row.workday,
    name: row.name,
    isSample: row.isSample,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

/** 查询工作日日历例外：可按月（month=YYYY-MM）或按范围（from/to=YYYY-MM-DD）过滤，不传则返回全部 */
export async function listWorkdayCalendar(
  db: pg.Pool | pg.PoolClient,
  actor: Actor | null,
  query: { month?: string | null; from?: string | null; to?: string | null } = {},
): Promise<WorkdayCalendarList> {
  needRead(actor);
  const month = query.month?.trim() || null;
  const from = query.from?.trim() || null;
  const to = query.to?.trim() || null;
  if (month && (from || to)) throw new CommandError(400, '不能同时传 month 和 from/to');
  const where: string[] = [];
  const params: unknown[] = [];
  if (month) {
    if (!isValidMonth(month)) throw new CommandError(400, '「月份」应为 YYYY-MM，如 2026-10');
    params.push(`${month}-01`);
    where.push(`date >= $${params.length}::date and date < ($${params.length}::date + interval '1 month')`);
  }
  if (from) {
    if (!isValidYmd(from)) throw new CommandError(400, '「开始日期」应为有效的 YYYY-MM-DD');
    params.push(from);
    where.push(`date >= $${params.length}::date`);
  }
  if (to) {
    if (!isValidYmd(to)) throw new CommandError(400, '「结束日期」应为有效的 YYYY-MM-DD');
    params.push(to);
    where.push(`date <= $${params.length}::date`);
  }
  if (from && to && from > to) throw new CommandError(400, '开始日期不能晚于结束日期');

  const { rows } = await db.query<{ date: string; workday: boolean; name: string; isSample: boolean; updatedBy: string | null; updatedAt: Date }>(
    `select ${SELECT_COLS} from workday_calendar${where.length ? ` where ${where.join(' and ')}` : ''} order by date`,
    params,
  );
  const entries = rows.map(toRecord);
  return { entries, hasSample: entries.some(e => e.isSample), month };
}

/** 管理员新增一条假期或调休；同一天已有记录时返回 409 */
export async function createWorkdayCalendarEntry(
  pool: pg.Pool,
  actor: Actor | null,
  input: Record<string, unknown>,
): Promise<WorkdayCalendarRecord> {
  const me = needAdmin(actor);
  const date = parseDate(input.date);
  const workday = parseWorkday(input.workday);
  const name = parseName(input);

  const tx = await pool.connect();
  try {
    await tx.query('begin');
    const existing = await tx.query<{ name: string }>('select name from workday_calendar where date = $1::date for update', [date]);
    if (existing.rows[0]) {
      throw new CommandError(409, `${date} 已有记录（${existing.rows[0].name}），同一天只能有一条，请编辑或先删除`);
    }
    const { rows } = await tx.query<{ date: string; workday: boolean; name: string; isSample: boolean; updatedBy: string | null; updatedAt: Date }>(
      `insert into workday_calendar (date, is_workday, name, is_sample, updated_by, updated_at)
       values ($1::date, $2, $3, false, $4, now())
       returning ${SELECT_COLS}`,
      [date, workday, name, me.id],
    );
    await tx.query(
      'insert into event_log (type, subject_type, subject_id, actor_id, source, payload) values ($1, $2, $3, $4, $5, $6)',
      ['workday_calendar_create', 'workday_calendar', date, me.id, 'web', JSON.stringify({ date, workday, name })],
    );
    await tx.query('commit');
    return toRecord(rows[0]);
  } catch (e) {
    await tx.query('rollback');
    throw e;
  } finally {
    tx.release();
  }
}

/** 管理员修改某一天的已有假期/调休（只更新现存记录；记录不存在或已被删除时返回 404，修改后不再标记为示例） */
export async function updateWorkdayCalendarEntry(
  pool: pg.Pool,
  actor: Actor | null,
  rawDate: string,
  input: Record<string, unknown>,
): Promise<WorkdayCalendarRecord> {
  const me = needAdmin(actor);
  const date = parseDate(rawDate);
  const workday = parseWorkday(input.workday);
  const name = parseName(input);

  const tx = await pool.connect();
  try {
    await tx.query('begin');
    const prev = (await tx.query<{ is_workday: boolean; name: string; is_sample: boolean }>(
      'select is_workday, name, is_sample from workday_calendar where date = $1::date for update',
      [date],
    )).rows[0];
    if (!prev) {
      throw new CommandError(404, `${date} 的假期或调休记录不存在（可能已被删除），请刷新后重试`);
    }
    const { rows } = await tx.query<{ date: string; workday: boolean; name: string; isSample: boolean; updatedBy: string | null; updatedAt: Date }>(
      `update workday_calendar
       set is_workday = $2, name = $3, is_sample = false, updated_by = $4, updated_at = now()
       where date = $1::date
       returning ${SELECT_COLS}`,
      [date, workday, name, me.id],
    );
    await tx.query(
      'insert into event_log (type, subject_type, subject_id, actor_id, source, payload) values ($1, $2, $3, $4, $5, $6)',
      [
        'workday_calendar_update',
        'workday_calendar',
        date,
        me.id,
        'web',
        JSON.stringify({ date, workday, name, previous: { workday: prev.is_workday, name: prev.name, isSample: prev.is_sample } }),
      ],
    );
    await tx.query('commit');
    return toRecord(rows[0]);
  } catch (e) {
    await tx.query('rollback');
    throw e;
  } finally {
    tx.release();
  }
}

const MAX_CALC_WORKDAYS = 1000;

function parseIsoInput(raw: unknown, label: string): string {
  if (typeof raw !== 'string' || !isValidIsoWithTz(raw.trim())) {
    throw new CommandError(400, `「${label}」应为带显式时区的时间，如 2026-11-05T18:00:00+08:00`);
  }
  return raw.trim();
}

function parseOffsetInput(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    throw new CommandError(400, '「工作日偏移」应为整数');
  }
  if (Math.abs(raw) > MAX_CALC_WORKDAYS) {
    throw new CommandError(400, `「工作日偏移」绝对值不能超过 ${MAX_CALC_WORKDAYS}`);
  }
  return raw;
}

/** 服务端统一工作日推算入口：按当前数据库工作日日历实时计算，所有已登录成员可调用 */
export async function calculateWorkday(
  db: pg.Pool | pg.PoolClient,
  actor: Actor | null,
  input: Record<string, unknown>,
): Promise<{ op: string; result: string | number | boolean }> {
  needRead(actor);
  const op = input.op;
  switch (op) {
    case 'addWorkdays': {
      const from = parseIsoInput(input.from, '起始时刻');
      const workdays = parseOffsetInput(input.workdays);
      return { op, result: await addWorkdaysWithDb(db, from, workdays) };
    }
    case 'shiftWorkdays': {
      const date = parseDate(input.date);
      const workdays = parseOffsetInput(input.workdays);
      return { op, result: await shiftWorkdaysWithDb(db, date, workdays) };
    }
    case 'workdaysBetween': {
      const from = parseIsoInput(input.from, '开始时刻');
      const to = parseIsoInput(input.to, '结束时刻');
      if (Math.abs(daysBetween(bjYmd(from), bjYmd(to))) > 3660) {
        throw new CommandError(400, '开始与结束时刻间隔不能超过 10 年');
      }
      return { op, result: await workdaysBetweenWithDb(db, from, to) };
    }
    case 'rollToWorkday': {
      const date = parseDate(input.date);
      if (input.direction !== 1 && input.direction !== -1) {
        throw new CommandError(400, '「滚动方向」应为 1（往后）或 -1（往前）');
      }
      return { op, result: await rollToWorkdayWithDb(db, date, input.direction) };
    }
    case 'isWorkday': {
      const date = parseDate(input.date);
      return { op, result: await isWorkdayWithDb(db, date) };
    }
    default:
      throw new CommandError(400, '不支持的推算类型，应为 addWorkdays / shiftWorkdays / workdaysBetween / rollToWorkday / isWorkday');
  }
}

/** 管理员删除某一天的假期或调休例外（恢复默认周一至周五工作日、周末休息） */
export async function deleteWorkdayCalendarEntry(
  pool: pg.Pool,
  actor: Actor | null,
  rawDate: string,
): Promise<{ deleted: true; date: string }> {
  const me = needAdmin(actor);
  const date = parseDate(rawDate);

  const tx = await pool.connect();
  try {
    await tx.query('begin');
    const { rows } = await tx.query<{ is_workday: boolean; name: string; is_sample: boolean }>(
      'delete from workday_calendar where date = $1::date returning is_workday, name, is_sample',
      [date],
    );
    if (!rows[0]) throw new CommandError(404, `${date} 没有假期或调休记录`);
    await tx.query(
      'insert into event_log (type, subject_type, subject_id, actor_id, source, payload) values ($1, $2, $3, $4, $5, $6)',
      ['workday_calendar_delete', 'workday_calendar', date, me.id, 'web', JSON.stringify({ date, previous: { workday: rows[0].is_workday, name: rows[0].name, isSample: rows[0].is_sample } })],
    );
    await tx.query('commit');
    return { deleted: true, date };
  } catch (e) {
    await tx.query('rollback');
    throw e;
  } finally {
    tx.release();
  }
}
