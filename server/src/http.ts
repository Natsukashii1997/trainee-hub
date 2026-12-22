// HTTP 小工具：回 JSON、读 JSON 请求体、读 cookie，给 v4/ 用。app.ts 里有同样的三个（v3.0 接口用），没有测试保护前不挪（agent-kit#210），以后 app.ts 有了测试再合并成一份。
import type http from 'node:http';

export function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

/**
 * 请求体里最多几个 {、[、逗号：十几 MB 的空对象解析后要占几百 MB，一个请求就能撑爆进程（#134）。
 * 正常请求到不了：文件是 base64，不含这三种字符；文字字段加起来不到 8 万字。
 */
const MAX_JSON_PARTS = 200_000;
function tooManyParts(raw: Buffer): boolean {
  let n = 0;
  for (const byte of raw) if ((byte === 0x7b || byte === 0x5b || byte === 0x2c) && ++n > MAX_JSON_PARTS) return true;
  return false;
}

/** 读 JSON 请求体，最多 limit 字节（默认 64 KB）；超长、结构太碎或不是合法 JSON 对象返回 null */
export async function readJson(req: http.IncomingMessage, limit = 64 * 1024): Promise<Record<string, unknown> | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) return null;
    chunks.push(chunk as Buffer);
  }
  const raw = Buffer.concat(chunks);
  if (tooManyParts(raw)) return null;
  try {
    const v: unknown = JSON.parse(raw.toString('utf8') || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * 读一个 cookie。同名出现不止一次时返回 undefined（当作没有）：别的子域可以写 Domain cookie 混进来，
 * 浏览器发送的先后不可靠，不能挑第一个用。
 */
export function cookieOf(req: http.IncomingMessage, name: string): string | undefined {
  const found: string[] = [];
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) found.push(part.slice(i + 1).trim());
  }
  if (found.length !== 1) return undefined;
  try {
    return decodeURIComponent(found[0]);
  } catch {
    return undefined;
  }
}
