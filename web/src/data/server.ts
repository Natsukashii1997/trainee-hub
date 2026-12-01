// 调后端接口的一层（A 级数据都从这里来）：查询 GET /api/views/…、业务命令 POST /api/commands/:id、演示登录 /api/demo/*。
// 失败时抛 ServerError，message 是后端给的中文原因，页面直接给用户看；status 用来区分没登录（401）、没权限（403）等。
// B 级原型继续读前端示例数据（api.ts 里的其他函数），不调这里。

/** 后端 authorize.ts 的 Actor */
export interface Actor {
  id: string;
  name: string;
  role: 'trainee' | 'mentor';
  isAdmin: boolean;
}

/** 演示模式下可切换的示例身份 */
export interface Identity extends Actor {}

export class ServerError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: 'same-origin', ...init, headers: { accept: 'application/json', ...(init?.body ? { 'content-type': 'application/json' } : {}), ...init?.headers } });
  } catch {
    throw new ServerError(0, '连不上后端服务，请确认已用 npm run dev:all 启动');
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ServerError(res.status, typeof body.error === 'string' ? body.error : `请求失败（${res.status}）`);
  return body as T;
}

/** 当前登录身份；没登录时抛 401 */
export const fetchMe = () => call<{ me: Actor; demo: boolean }>('/api/me');

/** 演示模式下的示例身份；非演示模式下后端没有这个接口（404） */
export const fetchIdentities = () => call<{ identities: Identity[] }>('/api/demo/identities').then(r => r.identities);

export const demoLogin = (userId: string) => call<{ me: Actor }>('/api/demo/login', { method: 'POST', body: JSON.stringify({ userId }) }).then(r => r.me);

export const demoLogout = () => call<{ ok: boolean }>('/api/demo/logout', { method: 'POST', body: '{}' });

/** A 级查询，如 view('todo')、view('projects/pj-1') */
export const view = <T>(route: string) => call<{ result: T }>(`/api/views/${route}`).then(r => r.result);

/** 业务命令，如 command('C02', { projectId }) */
export const command = <T = Record<string, unknown>>(id: string, input: Record<string, unknown>) =>
  call<{ result: T }>(`/api/commands/${id}`, { method: 'POST', body: JSON.stringify(input) }).then(r => r.result);

/** 工作日日历例外（issue #21）：后端 workday_calendar 表 */
export interface WorkdayCalendarEntry {
  date: string;
  workday: boolean;
  name: string;
  isSample: boolean;
  updatedBy: string | null;
  updatedAt: string;
}
export interface WorkdayCalendarResponse {
  entries: WorkdayCalendarEntry[];
  hasSample: boolean;
  month: string | null;
}
export const fetchWorkdayCalendar = (params?: { month?: string; from?: string; to?: string }) => {
  const qs = new URLSearchParams();
  if (params?.month) qs.set('month', params.month);
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return call<WorkdayCalendarResponse>(`/api/workday-calendar${suffix}`);
};
export const createWorkdayEntry = (input: { date: string; workday: boolean; name: string }) =>
  call<{ entry: WorkdayCalendarEntry }>('/api/workday-calendar', { method: 'POST', body: JSON.stringify(input) }).then(r => r.entry);
export const saveWorkdayEntry = (date: string, input: { workday: boolean; name: string }) =>
  call<{ entry: WorkdayCalendarEntry }>(`/api/workday-calendar/${encodeURIComponent(date)}`, { method: 'PUT', body: JSON.stringify(input) }).then(r => r.entry);
export const deleteWorkdayEntry = (date: string) =>
  call<{ deleted: true; date: string }>(`/api/workday-calendar/${encodeURIComponent(date)}`, { method: 'DELETE' });

export type WorkdayCalcRequest =
  | { op: 'addWorkdays'; from: string; workdays: number }
  | { op: 'shiftWorkdays'; date: string; workdays: number }
  | { op: 'workdaysBetween'; from: string; to: string }
  | { op: 'rollToWorkday'; date: string; direction: 1 | -1 }
  | { op: 'isWorkday'; date: string };

/** 服务端统一工作日推算（POST /api/workday-calendar/calculate）：按数据库当前日历实时计算 */
export function calculateWorkday(req: { op: 'addWorkdays'; from: string; workdays: number }): Promise<string>;
export function calculateWorkday(req: { op: 'shiftWorkdays'; date: string; workdays: number }): Promise<string>;
export function calculateWorkday(req: { op: 'workdaysBetween'; from: string; to: string }): Promise<number>;
export function calculateWorkday(req: { op: 'rollToWorkday'; date: string; direction: 1 | -1 }): Promise<string>;
export function calculateWorkday(req: { op: 'isWorkday'; date: string }): Promise<boolean>;
export function calculateWorkday(req: WorkdayCalcRequest): Promise<string | number | boolean> {
  return call<{ result: string | number | boolean }>('/api/workday-calendar/calculate', {
    method: 'POST',
    body: JSON.stringify(req),
  }).then(r => r.result);
}
/** 机器人接口密钥状态（管理区「AI 与接入」用，PRD 15.2、15.5；只返回是否配置，不返回密钥明文或哈希） */
export type BotScope = 'context:read' | 'qa:write' | 'receipts:write';

export interface BotClientStatus {
  clientKey: string;
  name: string;
  keyConfigured: boolean;
  activeClientId: string | null;
  scopes: BotScope[];
  memberIds: string[] | null;
  issuedAt: string | null;
  lastCalledAt: string | null;
}

export const fetchBotClients = () => call<{ clients: BotClientStatus[] }>('/api/admin/bot-clients').then(r => r.clients);

export const issueBotKey = (input: {
  clientKey?: string;
  name?: string;
  scopes: BotScope[];
  memberIds?: string[] | null;
  expectedActiveClientId?: string | null;
}) => call<{ client: BotClientStatus; token: string }>('/api/admin/bot-clients/issue', { method: 'POST', body: JSON.stringify(input) });

export const revokeBotKey = (input: { clientKey?: string; clientId?: string }) =>
  call<{ client: BotClientStatus; revokedCount: number }>('/api/admin/bot-clients/revoke', { method: 'POST', body: JSON.stringify(input) });
