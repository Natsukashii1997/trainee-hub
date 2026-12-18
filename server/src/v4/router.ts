// v4.0 接口入口（/api/v4/*；PRD v4.0；issue #106）。
// 飞书会话只在这里认：v3.0 的业务接口（app.ts 里 /api/commands、/api/views 等）不看这个 cookie，非演示模式下照旧一律 401。
// 来源校验（checkSource）在 app.ts 里先做过。
import type http from 'node:http';
import type pg from 'pg';
import { cookieOf, send } from '../http.ts';
import { handleResources } from './resourceRoutes.ts';
import { authorizeUrl, type FeishuClient, type FeishuConfig, FeishuError, newPkce } from './feishu.ts';
import {
  browserHasPendingLogin, consumeLogin, cookieName, createSession, LOGIN_COOKIE, loginCookie, memberOfSession, revokeSession, SESSION_COOKIE, sessionCookie,
  startLogin, upsertMember,
} from './session.ts';

export interface V4Deps {
  feishu: FeishuClient;
  /** null = 没配置飞书应用 */
  config: FeishuConfig | null;
}

/** 登录失败跳回首页时带的原因码（前端按码显示中文）；bad_state 含「回调不是回到发起登录的浏览器」 */
export type LoginError = 'not_configured' | 'denied' | 'bad_state' | 'feishu_failed' | 'wrong_tenant' | 'disabled';

function redirect(res: http.ServerResponse, location: string, cookies: string[] = []) {
  res.writeHead(302, { location, 'cache-control': 'no-store', ...(cookies.length ? { 'set-cookie': cookies } : {}) });
  res.end();
}
const isSecure = (config: FeishuConfig | null) => config?.redirectUri.startsWith('https://') ?? false;

async function callback(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, deps: V4Deps) {
  const { config, feishu } = deps;
  if (!config) return redirect(res, '/?login_error=not_configured');
  const browser = cookieOf(req, cookieName(LOGIN_COOKIE, isSecure(config)));
  // 每个出口都检查：这个浏览器没有别的登录在等了，就清掉绑定 cookie
  const finish = async (location: string, extra: string[] = []) => {
    const done = browser !== undefined && !(await browserHasPendingLogin(pool, browser));
    redirect(res, location, done ? [...extra, loginCookie('', isSecure(config), 0)] : extra);
  };
  const fail = (reason: LoginError) => finish(`/?login_error=${reason}`);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!state) return fail('bad_state');
  // state 和浏览器绑定都对上才用掉这一笔；用掉后即使用户拒绝授权、换令牌失败，这个 state 也不能再用
  const verifier = await consumeLogin(pool, state, browser);
  if (!verifier) return fail('bad_state');
  if (!code) return fail('denied');
  let user;
  try {
    user = await feishu.userInfo(await feishu.exchangeCode(config, code, verifier));
  } catch (e) {
    if (e instanceof FeishuError) {
      console.error(`飞书登录失败：${e.message}`);
      return fail('feishu_failed');
    }
    throw e;
  }
  if (user.tenantKey !== config.tenantKey) {
    // 企业标识不是机密；打出来方便第一次配置时照抄进 FEISHU_TENANT_KEY（docs/飞书登录.md）
    console.error(`飞书登录被拒：企业不符，收到的 tenant_key 是 ${user.tenantKey}`);
    return fail('wrong_tenant');
  }
  const member = await upsertMember(pool, user, config.adminOpenIds.has(user.openId));
  if (!member) return fail('disabled');
  const token = await createSession(pool, member.id);
  return finish('/', [sessionCookie(token, isSecure(config))]);
}

export async function handleV4(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, deps: V4Deps): Promise<void> {
  const { pathname } = url;
  const method = req.method ?? 'GET';

  if (pathname === '/api/v4/auth/feishu/start') {
    if (method !== 'GET') return send(res, 405, { error: '只支持 GET' });
    if (!deps.config) return send(res, 503, { error: '飞书登录未配置：需要在服务端设置 FEISHU_APP_ID、FEISHU_APP_SECRET、FEISHU_REDIRECT_URI、FEISHU_TENANT_KEY' });
    const { verifier, challenge } = newPkce();
    const { state, browser } = await startLogin(pool, verifier, cookieOf(req, cookieName(LOGIN_COOKIE, isSecure(deps.config))));
    return redirect(res, authorizeUrl(deps.config, state, challenge), [loginCookie(browser, isSecure(deps.config))]);
  }
  if (pathname === '/api/v4/auth/feishu/callback') {
    if (method !== 'GET') return send(res, 405, { error: '只支持 GET' });
    return callback(pool, req, res, url, deps);
  }
  if (pathname === '/api/v4/auth/logout') {
    if (method !== 'POST') return send(res, 405, { error: '只支持 POST' });
    // 不靠当前配置推断 cookie 名：配置丢了（或从 http 换到 https）时，之前发的会话也要能吊销、能清掉
    for (const secure of [true, false]) await revokeSession(pool, cookieOf(req, cookieName(SESSION_COOKIE, secure)));
    res.setHeader('set-cookie', [sessionCookie('', true, 0), sessionCookie('', false, 0)]);
    return send(res, 200, { ok: true });
  }

  // 以下都要登录
  const member = await memberOfSession(pool, cookieOf(req, cookieName(SESSION_COOKIE, isSecure(deps.config))));
  if (!member) return send(res, 401, { error: '未登录：请先用飞书扫码登录' });
  if (pathname === '/api/v4/me') {
    if (method !== 'GET') return send(res, 405, { error: '只支持 GET' });
    return send(res, 200, { me: member });
  }
  if (await handleResources(pool, req, res, url, member)) return;
  return send(res, 404, { error: '没有这个接口' });
}
