// 以应用身份调飞书接口的公用部分：连接、超时、应用令牌（tenant_access_token）。令牌只在内存里，不写日志。
// 令牌接口：POST /open-apis/auth/v3/tenant_access_token/internal（飞书开放平台文档，2026-12-21 读取）。
const BASE = 'https://open.feishu.cn/open-apis';
const TIMEOUT_MS = 15_000;

export interface AppCredentials { appId: string; appSecret: string }
export interface FeishuReply { status: number; body: Record<string, unknown> }
type Obj = Record<string, unknown>;
export const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
export const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** fail 把中文原因包成调用方自己的错误类型；飞书返回的业务错误码由调用方判断 */
export function createFeishuApp(config: AppCredentials, fail: (message: string) => Error, get: typeof fetch = fetch, now: () => number = Date.now) {
  let token = '';
  let tokenUntil = 0;

  async function call(path: string, init: RequestInit): Promise<FeishuReply> {
    let res: Response;
    try {
      res = await get(BASE + path, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw fail('连不上飞书');
    }
    return { status: res.status, body: obj(await res.json().catch(() => null)) };
  }

  async function authorization(): Promise<string> {
    if (token && now() < tokenUntil) return `Bearer ${token}`;
    const { status, body } = await call('/auth/v3/tenant_access_token/internal', {
      method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ app_id: config.appId, app_secret: config.appSecret }),
    });
    if (body.code !== 0 || !str(body.tenant_access_token)) throw fail(`飞书没有给出应用令牌（${body.code ?? status}）`);
    token = str(body.tenant_access_token);
    // 提前五分钟换新的
    tokenUntil = now() + (Number(body.expire) - 300) * 1000;
    return `Bearer ${token}`;
  }

  return {
    authorization,
    /** 带应用令牌调一次：不给 body 是读，给了是 POST */
    async request(path: string, body?: Obj): Promise<FeishuReply> {
      const headers = { authorization: await authorization(), ...(body && { 'content-type': 'application/json; charset=utf-8' }) };
      return call(path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers });
    },
  };
}
