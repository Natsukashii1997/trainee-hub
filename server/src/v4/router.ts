// v4.0 接口入口（/api/v4/*；PRD v4.0；issue #106）。
// 飞书会话只在这里认：v3.0 的业务接口（app.ts 里 /api/commands、/api/views 等）不看这个 cookie，非演示模式下照旧一律 401。
// 来源校验（checkSource）在 app.ts 里先做过。
import type http from 'node:http';
import type pg from 'pg';
import { cookieOf, readJson, send } from '../http.ts';
import { handleAi } from './ai.ts';
import { handleCaptures } from './captures.ts';
import { DEMO_MEMBERS, demoSession } from './demoLogin.ts';
import { imageHeaders } from './exampleImage.ts';
import { handleResources } from './resourceRoutes.ts';
import { authorizeUrl, type FeishuClient, type FeishuConfig, FeishuError, newPkce, NO_ACCESS } from './feishu.ts';
import { handleKnowledge } from './knowledge.ts';
import type { WikiScan } from './wikiScan.ts';
import type { News } from './news.ts';
import type { Projects } from './projects.ts';
import { handleAgent, handleQa, recordOpen } from './qa.ts';
import { handleTags } from './tags.ts';
import {
  browserHasPendingLogin, consumeLogin, cookieName, createSession, LOGIN_COOKIE, loginCookie, memberOfSession, revokeSession, SESSION_COOKIE, sessionCookie,
  startLogin, upsertMember,
} from './session.ts';

export interface V4Deps {
  feishu: FeishuClient;
  /** null = 没配置飞书应用 */
  config: FeishuConfig | null;
  news: News;
  projects: Projects;
  /** 每晚扫飞书知识库 */
  wikiScan: WikiScan;
  /** 发起登录、登录回调的限流：不登录就能调，每次都要写库 */
  loginLimit: (source: string) => boolean;
  /** 演示模式：开了才有测试身份登录 */
  demo: boolean;
}

/** 前端的中转地址，没有页面（#150）：登录成功或失败都跳到这里，前端再送去登录前要去的页面，失败的带着原因回首页 */
const LOGIN_PAGE = '/v4/login';

/** 登录失败时带给前端的原因码（前端按码显示中文）；bad_state 含「回调不是回到发起登录的浏览器」 */
export type LoginError = 'not_configured' | 'denied' | 'bad_state' | 'no_access' | 'feishu_failed' | 'wrong_tenant' | 'disabled';

function redirect(res: http.ServerResponse, location: string, cookies: string[] = []) {
  res.writeHead(302, { location, 'cache-control': 'no-store', ...(cookies.length ? { 'set-cookie': cookies } : {}) });
  res.end();
}
const isSecure = (config: FeishuConfig | null) => config?.redirectUri.startsWith('https://') ?? false;

async function callback(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, deps: V4Deps) {
  const { config, feishu } = deps;
  if (!config) return redirect(res, `${LOGIN_PAGE}?login_error=not_configured`);
  const browser = cookieOf(req, cookieName(LOGIN_COOKIE, isSecure(config)));
  // 每个出口都检查：这个浏览器没有别的登录在等了，就清掉绑定 cookie
  const finish = async (location: string, extra: string[] = []) => {
    const done = browser !== undefined && !(await browserHasPendingLogin(pool, browser));
    redirect(res, location, done ? [...extra, loginCookie('', isSecure(config), 0)] : extra);
  };
  const fail = (reason: LoginError) => finish(`${LOGIN_PAGE}?login_error=${reason}`);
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
      return fail(e.code === NO_ACCESS ? 'no_access' : 'feishu_failed');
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
  return finish(LOGIN_PAGE, [sessionCookie(token, isSecure(config))]);
}

export async function handleV4(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, deps: V4Deps): Promise<void> {
  const { pathname } = url;
  const method = req.method ?? 'GET';

  if (pathname.startsWith('/api/v4/auth/feishu/')) {
    // 后端只听本机，经 Caddy 进来的才有这个头；Caddy 不信外面带来的，写的是真实来源。最后一个就是它
    const source = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim();
    if (source && !deps.loginLimit(source)) return send(res, 429, { error: '登录太频繁，请一分钟后再试' });
  }

  // 首页的「登录」按钮用：有哪些登录办法
  if (pathname === '/api/v4/auth/options') {
    if (method !== 'GET') return send(res, 405, { error: '只支持 GET' });
    return send(res, 200, { feishu: deps.config !== null, demo: deps.demo ? DEMO_MEMBERS : [] });
  }
  if (pathname === '/api/v4/auth/demo') {
    if (!deps.demo) return send(res, 404, { error: '没有这个接口' });
    if (method !== 'POST') return send(res, 405, { error: '只支持 POST' });
    const token = await demoSession(pool, (await readJson(req))?.key);
    if (!token) return send(res, 400, { error: '没有这个测试身份' });
    res.setHeader('set-cookie', sessionCookie(token, isSecure(deps.config)));
    return send(res, 200, { ok: true });
  }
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

  if (await handleAgent(pool, req, res, url, deps.demo)) return;

  // 以下都要登录
  const member = await memberOfSession(pool, cookieOf(req, cookieName(SESSION_COOKIE, isSecure(deps.config))), deps.demo);
  if (!member) return send(res, 401, { error: '未登录：请先用飞书扫码登录' });
  if (pathname === '/api/v4/me') {
    if (method !== 'GET') return send(res, 405, { error: '只支持 GET' });
    // 每次打开页面都会先问「我是谁」，顺手记一天一次的打开（PRD v4.0 第 7 节）
    await recordOpen(pool, member);
    return send(res, 200, { me: member });
  }
  if (pathname === '/api/v4/discover/news') {
    if (method !== 'GET') return send(res, 405, { error: '只支持 GET' });
    return send(res, 200, await deps.news.read());
  }
  if (pathname === '/api/v4/discover/projects') {
    if (method !== 'GET') return send(res, 405, { error: '只支持 GET' });
    return send(res, 200, await deps.projects.read());
  }
  const picture = pathname.match(/^\/api\/v4\/discover\/(avatars\/[\w.-]+|covers\/[\w.-]+\/[\w.-]+)$/)?.[1];
  if (picture) {
    if (method !== 'GET') return send(res, 405, { error: '只支持 GET' });
    const name = picture.slice(picture.indexOf('/') + 1);
    const image = await (picture.startsWith('covers/') ? deps.projects.cover(name) : deps.projects.avatar(name));
    if (!image) return send(res, 404, { error: '没有这张图' });
    res.writeHead(200, { ...imageHeaders(image), 'cache-control': 'private, max-age=86400' });
    return void res.end(image.data);
  }
  if (await handleAi(pool, req, res, url, member)) return;
  if (await handleTags(pool, req, res, url, member)) return;
  if (await handleKnowledge(pool, req, res, url, member, deps.wikiScan)) return;
  if (await handleCaptures(pool, req, res, url, member)) return;
  if (await handleQa(pool, req, res, url, member)) return;
  if (await handleResources(pool, req, res, url, member)) return;
  return send(res, 404, { error: '没有这个接口' });
}
