// 飞书网页登录（PRD v4.0 第 6 节；issue #106）：OAuth 授权码 + PKCE。
// 接口依据飞书开放平台文档（2026-12-18 读取）：
//   授权页  GET  https://accounts.feishu.cn/open-apis/authen/v1/authorize（client_id、response_type=code、redirect_uri、state、code_challenge）
//   换令牌  POST https://open.feishu.cn/open-apis/authen/v2/oauth/token（grant_type=authorization_code、client_id、client_secret、code、redirect_uri、code_verifier；响应字段在顶层）
//   用户信息 GET https://open.feishu.cn/open-apis/authen/v1/user_info（Bearer user_access_token；字段在 data 里）
// 凭据只从环境变量读，不进仓库；令牌只在内存里用一次，不存库、不写日志。
import { createHash, randomBytes } from 'node:crypto';

export const AUTHORIZE_URL = 'https://accounts.feishu.cn/open-apis/authen/v1/authorize';
// 授权页带 PKCE 时，飞书文档要求换令牌暂时搭配 v2；用 v3 会报 20049（PKCE 校验失败，2026-12-21 真实登录实测，docs/飞书登录.md）
export const TOKEN_URL = 'https://open.feishu.cn/open-apis/authen/v2/oauth/token';
export const USER_INFO_URL = 'https://open.feishu.cn/open-apis/authen/v1/user_info';

export interface FeishuConfig {
  appId: string;
  appSecret: string;
  /** 飞书应用「安全设置」里登记的回调地址，指向 /api/v4/auth/feishu/callback */
  redirectUri: string;
  /** 只接受这个企业的成员登录 */
  tenantKey: string;
  /** 管理者的 open_id；每次登录按这份名单重算 */
  adminOpenIds: Set<string>;
}

export interface FeishuUser {
  openId: string;
  unionId: string | null;
  tenantKey: string;
  name: string;
  avatarUrl: string | null;
}

/** 和飞书打交道的两步；测试里换成替身 */
export interface FeishuClient {
  exchangeCode(config: FeishuConfig, code: string, codeVerifier: string): Promise<string>;
  userInfo(accessToken: string): Promise<FeishuUser>;
}

/** 飞书那边没成功；message 是给人看的中文，不含令牌和密钥；code 是换令牌失败时飞书的业务错误码，没给就空着 */
export class FeishuError extends Error {
  readonly code?: number;
  constructor(message: string, code?: number) {
    super(message);
    this.code = code;
  }
}
/** 这个人没有应用的使用权限：不在可用范围里，或用的是别的企业的账号 */
export const NO_ACCESS = 20010;

/** 回调地址只能是 https；本机开发（127.0.0.1、localhost）才允许 http。正式环境用 http 会丢掉 __Host- cookie 保护 */
function redirectAllowed(uri: string): boolean {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  return u.protocol === 'https:' || (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost'));
}

/** 四项缺一项（或回调地址不合规）就算没配置（返回 null），登录入口直接报「未配置」，不猜默认值 */
export function readFeishuConfig(env: Record<string, string | undefined>): FeishuConfig | null {
  const appId = env.FEISHU_APP_ID?.trim();
  const appSecret = env.FEISHU_APP_SECRET?.trim();
  const redirectUri = env.FEISHU_REDIRECT_URI?.trim();
  const tenantKey = env.FEISHU_TENANT_KEY?.trim();
  if (!appId || !appSecret || !redirectUri || !tenantKey || !redirectAllowed(redirectUri)) return null;
  // 'demo' 留给测试身份（session.ts 的 DEMO_TENANT），真实企业不会是这个值
  if (tenantKey === 'demo') return null;
  const adminOpenIds = new Set((env.FEISHU_ADMIN_OPEN_IDS ?? '').split(',').map(s => s.trim()).filter(Boolean));
  return { appId, appSecret, redirectUri, tenantKey, adminOpenIds };
}

const base64url = (buf: Buffer) => buf.toString('base64url');

/** PKCE：43 位校验串和它的 S256 挑战值 */
export function newPkce(): { verifier: string; challenge: string } {
  const verifier = base64url(randomBytes(32));
  return { verifier, challenge: base64url(createHash('sha256').update(verifier).digest()) };
}

export function authorizeUrl(config: FeishuConfig, state: string, challenge: string): string {
  const u = new URL(AUTHORIZE_URL);
  u.searchParams.set('client_id', config.appId);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('redirect_uri', config.redirectUri);
  u.searchParams.set('state', state);
  u.searchParams.set('code_challenge', challenge);
  u.searchParams.set('code_challenge_method', 'S256');
  return u.toString();
}

const TIMEOUT_MS = 10_000;

async function readBody(res: Response): Promise<Record<string, unknown>> {
  try {
    const v: unknown = await res.json();
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** 飞书的业务错误码（是数字才要；不带响应原文，免得带出令牌） */
const numberOf = (body: Record<string, unknown>) => (typeof body.code === 'number' ? body.code : undefined);
const codeOf = (body: Record<string, unknown>) => (numberOf(body) === undefined ? '' : `（${numberOf(body)}）`);

export const httpFeishuClient: FeishuClient = {
  async exchangeCode(config, code, codeVerifier) {
    let res: Response;
    try {
      res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          client_id: config.appId,
          client_secret: config.appSecret,
          code,
          redirect_uri: config.redirectUri,
          code_verifier: codeVerifier,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new FeishuError('连不上飞书，换取登录凭证失败');
    }
    const body = await readBody(res);
    if (!res.ok) throw new FeishuError(`飞书换令牌接口返回 HTTP ${res.status}${codeOf(body)}`, numberOf(body));
    if (body.code !== 0 || typeof body.access_token !== 'string' || !body.access_token) {
      throw new FeishuError(`飞书没有给出登录凭证（${numberOf(body) ?? res.status}）`, numberOf(body));
    }
    return body.access_token;
  },

  async userInfo(accessToken) {
    let res: Response;
    try {
      res = await fetch(USER_INFO_URL, { headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new FeishuError('连不上飞书，读取用户信息失败');
    }
    const body = await readBody(res);
    if (!res.ok) throw new FeishuError(`飞书用户信息接口返回 HTTP ${res.status}${codeOf(body)}`);
    const data = body.data as Record<string, unknown> | undefined;
    const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
    const openId = str(data?.open_id);
    const tenantKey = str(data?.tenant_key);
    const name = str(data?.name);
    if (body.code !== 0 || !openId || !tenantKey || !name) {
      throw new FeishuError(`飞书没有返回完整的用户信息（${typeof body.code === 'number' ? body.code : res.status}）`);
    }
    return { openId, unionId: str(data?.union_id), tenantKey, name, avatarUrl: str(data?.avatar_url) };
  },
};
