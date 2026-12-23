// v4 接口共用的请求检查：取文字字段、读请求体、限定方法、只给管理者。
import type http from 'node:http';
import { readJson } from '../http.ts';
import { ApiError } from './resources.ts';
import type { Member } from './session.ts';

export type Body = Record<string, unknown>;
export const bad = (message: string) => new ApiError(400, message);

export function text(body: Body, key: string, label: string, max: number, required = false): string {
  const v = body[key] ?? '';
  if (typeof v !== 'string') throw bad(`${label}要是文字`);
  const s = v.trim();
  if (required && !s) throw bad(`${label}不能为空`);
  if (s.length > max) throw bad(`${label}最多 ${max} 个字`);
  return s;
}
/** 写进 JSON 列的内容：从中间截断的表情换成「�」（文字列由数据库驱动自动换），不然整条存不进去 */
export const jsonOf = (value: unknown) => JSON.stringify(value, (_, v) => (typeof v === 'string' ? v.toWellFormed() : v));
export async function bodyOf(req: http.IncomingMessage): Promise<Body> {
  const body = await readJson(req, 256 * 1024);
  if (!body) throw bad('请求体要是 JSON 对象，最大 256 KB');
  return body;
}
export const allow = (req: http.IncomingMessage, method: string) => {
  if ((req.method ?? 'GET') !== method) throw new ApiError(405, `只支持 ${method}`);
};
export const needAdmin = (m: Member) => {
  if (!m.isAdmin) throw new ApiError(403, '只有管理者能用');
};
