// v4.0 接口入口（/api/v4/*；PRD v4.0；issue #106）。
// 飞书会话只在这里认：v3.0 的业务接口（app.ts 里 /api/commands、/api/views 等）不看这个 cookie，非演示模式下照旧一律 401。
// 来源校验（checkSource）在 app.ts 里先做过。
import type http from 'node:http';
import type pg from 'pg';
import { cookieOf, send } from '../http.ts';
import { authorizeUrl, type FeishuClient, type FeishuConfig, FeishuError, newPkce } from './feishu.ts';
import { consumeLogin, createSession, memberOfSession, revokeSession, SESSION_COOKIE, sessionCookie, startLogin, upsertMember } from './session.ts';

export interface V4Deps {
  feishu: FeishuClient;
  /** null = 没配置飞书应用 */
  config: FeishuConfig | null;
}

/** 登录失败跳回首页时带的原因码（前端按码显示中文） */
export type LoginError = 'not_configured' | 'denied' | 'bad_state' | 'feishu_failed' | 'wrong_tenant' | 'disabled';

function redirect(res: http.ServerResponse, location: string, cookie?: string) {
  res.writeHead(302, { location, 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) });
  res.end();
}
const fail = (res: http.ServerResponse, reason: LoginError) => redirect(res, `/?login_error=${reason}`);
const isSecure = (config: FeishuConfig | null) => config?.redirectUri.startsWith('https://') ?? false;

async function callback(pool: pg.Pool, res: http.ServerResponse, url: URL, deps: V4Deps) {
  const { config, feishu } = deps;
  if (!config) return fail(res, 'not_configured');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!state) return fail(res, 'bad_state');
  // 先作废 state：即使用户拒绝授权，这个 state 也不能再用
  const verifier = await consumeLogin(pool, state);
  if (!verifier) return fail(res, 'bad_state');
  if (!code) return fail(res, 'denied');
  let user;
  try {
    user = await feishu.userInfo(await feishu.exchangeCode(config, code, verifier));
  } catch (e) {
    if (e instanceof FeishuError) {
      console.error(`飞书登录失败：${e.message}`);
      return fail(res, 'feishu_failed');
    }
    throw e;
  }
  if (user.tenantKey !== config.tenantKey) {
    // 企业标识不是机密；打出来方便第一次配置时照抄进 FEISHU_TENANT_KEY（docs/飞书登录.md）
    console.error(`飞书登录被拒：企业不符，收到的 tenant_key 是 ${user.tenantKey}`);
    return fail(res, 'wrong_tenant');
  }
  const member = await upsertMember(pool, user, config.adminOpenIds.has(user.openId));
  if (!member) return fail(res, 'disabled');
  const token = await createSession(pool, member.id);
  return redirect(res, '/', sessionCookie(token, isSecure(config)));
}

export async function handleV4(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, deps: V4Deps): Promise<void> {
  const { pathname } = url;
  const method = req.method ?? 'GET';

  if (pathname === '/api/v4/auth/feishu/start') {
    if (method !== 'GET') return send(res, 405, { error: '只支持 GET' });
    if (!deps.config) return send(res, 503, { error: '飞书登录未配置：需要在服务端设置 FEISHU_APP_ID、FEISHU_APP_SECRET、FEISHU_REDIRECT_URI、FEISHU_TENANT_KEY' });
    const { verifier, challenge } = newPkce();
    const state = await startLogin(pool, verifier);
    return redirect(res, authorizeUrl(deps.config, state, challenge));
  }
  if (pathname === '/api/v4/auth/feishu/callback') {
    if (method !== 'GET') return send(res, 405, { error: '只支持 GET' });
    return callback(pool, res, url, deps);
  }
  if (pathname === '/api/v4/auth/logout') {
    if (method !== 'POST') return send(res, 405, { error: '只支持 POST' });
    await revokeSession(pool, cookieOf(req, SESSION_COOKIE));
    res.setHeader('set-cookie', sessionCookie('', isSecure(deps.config), 0));
    return send(res, 200, { ok: true });
  }

  // 以下都要登录
  const member = await memberOfSession(pool, cookieOf(req, SESSION_COOKIE));
  if (!member) return send(res, 401, { error: '未登录：请先用飞书扫码登录' });
  if (pathname === '/api/v4/me') {
    if (method !== 'GET') return send(res, 405, { error: '只支持 GET' });
    return send(res, 200, { me: member });
  }
  return send(res, 404, { error: '没有这个接口' });
}
