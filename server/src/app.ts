// HTTP 入口：横切的保护在这里统一做（全局坑 G-07），各接口只管自己的业务。
import http from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type pg from 'pg';
import { type Actor, authorize } from './authorize.ts';
import { authenticateBot, issueBotKey, listBotClients, readMemberContext, recordBotDenied, revokeBotKey } from './bot.ts';
import { CommandError, isCommandId, runCommand } from './commands/index.ts';
import { DEMO_COOKIE } from './demo.ts';
import { currentMigration } from './migrate.ts';
import { runView } from './views/index.ts';
import { type FeishuClient, type FeishuConfig, httpFeishuClient, readFeishuConfig } from './v4/feishu.ts';
import { createKnowledge, type Knowledge } from './v4/knowledge.ts';
import { createLimiter } from './v4/limits.ts';
import { createNews, type News } from './v4/news.ts';
import { createProjects, type Projects } from './v4/projects.ts';
import { handleV4 } from './v4/router.ts';
import { calculateWorkday, createWorkdayCalendarEntry, deleteWorkdayCalendarEntry, listWorkdayCalendar, updateWorkdayCalendarEntry } from './workdayCalendar.ts';

export interface Health {
  ok: boolean;
  db: 'up' | 'down';
  /** 当前迁移版本；还没迁移过为 null */
  migration: string | null;
  /** 出错时的中文说明 */
  message?: string;
  /** ISO（UTC），前端按北京时间显示 */
  checkedAt: string;
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const hostnameOf = (hostHeader: string) => hostHeader.replace(/:\d+$/, '');
/** 前端开发服务与预览服务（vite.config.ts）经代理转来的请求，Origin 是它们 */
const FRONTEND_ORIGINS = new Set(['5320', '5321'].flatMap(p => [`http://127.0.0.1:${p}`, `http://localhost:${p}`]));

/**
 * 来源校验：只监听 127.0.0.1 挡不住本机浏览器里任意网页发来的请求（全局坑 G-07）。
 * Host 必须是本机（防 DNS 重绑定）；带了 Origin 的，必须同源或是本项目前端。
 * 部署到服务器后，经反向代理来的请求 Host 是正式域名：只认 publicOrigin 这一个，Origin 也只认它。
 */
export function checkSource(req: http.IncomingMessage, publicOrigin: string | null = null): string | null {
  const host = req.headers.host ?? '';
  if (publicOrigin && host === new URL(publicOrigin).host)
    return req.headers.origin === undefined || req.headers.origin === publicOrigin ? null : '不接受其他网站发来的请求';
  if (!LOCAL_HOSTS.has(hostnameOf(host))) return '只接受本机地址访问';
  const origin = req.headers.origin;
  if (origin !== undefined && origin !== `http://${host}` && !FRONTEND_ORIGINS.has(origin)) return '不接受其他网站发来的请求';
  return null;
}

/** 正式域名（环境变量 PUBLIC_ORIGIN，如 https://example.com）；没设返回 null，写得不合规直接报错，不悄悄当没设 */
export function readPublicOrigin(env: Record<string, string | undefined>, demo: boolean): string | null {
  const value = env.PUBLIC_ORIGIN?.trim();
  if (!value) return null;
  if (demo) throw new Error('演示模式不能对外开放：TRAINEE_HUB_DEMO=1 时不能设置 PUBLIC_ORIGIN');
  if (!URL.canParse(value) || new URL(value).protocol !== 'https:' || new URL(value).origin !== value)
    throw new Error('PUBLIC_ORIGIN 要写成 https://域名，不带路径和结尾的斜杠');
  return value;
}

/**
 * 出错日志里写在哪出的错：错误类型、请求方法和路径、本项目的代码位置（从里到外最多 4 层）。
 * 错误说明、SQL、参数、地址里的查询词可能带整行数据或连接串，一律不记，所以不能直接打印异常。
 */
function placeOf(e: unknown, req: http.IncomingMessage): string {
  const { name, message = '', stack = '' } = e instanceof Error ? e : { name: '' };
  // 先去掉错误说明再找：说明里可能夹着像代码位置的行，也可能特别长
  const start = stack.indexOf(message);
  const frames = start < 0 ? '' : stack.slice(start + message.length);
  const at = [...frames.matchAll(/^[ \t]+at .*\/server\/src\/([\w./-]+\.ts:\d+:\d+)\)?$/gm)].slice(0, 4).map(m => m[1]);
  return [/^\w{1,40}$/.test(name) ? name : '类型未知', req.method, (req.url ?? '').split('?')[0].slice(0, 200), ...at].join(' ');
}

export async function readHealth(pool: pg.Pool): Promise<Health> {
  const checkedAt = new Date().toISOString();
  try {
    const migration = await currentMigration(pool);
    return { ok: migration !== null, db: 'up', migration, checkedAt, ...(migration === null ? { message: '数据库已连通，但还没有执行迁移' } : {}) };
  } catch (e) {
    return { ok: false, db: 'down', migration: null, message: '数据库连不上，请检查数据库状态与连接配置', checkedAt };
  }
}

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

/** 读 JSON 请求体，最多 64 KB；不是合法 JSON 对象返回 null */
async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown> | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 64 * 1024) return null;
    chunks.push(chunk as Buffer);
  }
  try {
    const v: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function cookieOf(req: http.IncomingMessage, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

async function findActor(pool: pg.Pool, id: string | undefined): Promise<Actor | null> {
  if (!id) return null;
  const { rows } = await pool.query<{ id: string; name: string; role: Actor['role']; is_admin: boolean }>(
    'select id, name, role, is_admin from app_user where id = $1 and stopped_at is null', [id]);
  return rows[0] ? { id: rows[0].id, name: rows[0].name, role: rows[0].role, isAdmin: rows[0].is_admin } : null;
}

/** 当前登录的人：演示模式下认演示身份 cookie；非演示模式在飞书登录做好之前（PRD 下篇 R1）一律当作未登录 */
async function currentActor(pool: pg.Pool, req: http.IncomingMessage, demo: boolean): Promise<Actor | null> {
  return demo ? findActor(pool, cookieOf(req, DEMO_COOKIE)) : null;
}

const demoCookie = (value: string, maxAge?: number) =>
  `${DEMO_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict${maxAge === undefined ? '' : `; Max-Age=${maxAge}`}`;

export interface AppOptions {
  /** 演示模式（demo.ts 的 resolveDemo 决定）；默认关 */
  demo?: boolean;
  /** 正式域名（readPublicOrigin）；默认没有，只接受本机访问 */
  publicOrigin?: string | null;
  /** v4.0 飞书登录：默认读环境变量、用真实飞书接口；测试里换替身 */
  feishu?: { client?: FeishuClient; config?: FeishuConfig | null };
  /** v4.0 发现页的 AI 资讯：默认取 aihot.news；测试里换替身 */
  news?: News;
  /** v4.0 发现页的 GitHub 项目：默认读 PROJECTS_FILE 指的文件；测试里换替身 */
  projects?: Projects;
  /** v4.0 飞书知识库：index.ts 传进来并定时同步；不传就只读库里已有的卡片 */
  knowledge?: Knowledge;
}

/** 本机和 scripts/export-projects.mjs 的默认位置一致；服务器上由 deploy/trainee-hub.service 指定 */
const PROJECTS_FILE = join(homedir(), 'Library/Application Support/trainee-hub/projects.json');

export function createApp(pool: pg.Pool, options: AppOptions = {}): http.Server {
  const demo = options.demo === true;
  const v4 = {
    demo,
    // 同一个办公室出口是一个地址，留够一起登录的量：一次登录算两次
    loginLimit: createLimiter(60, 60_000),
    feishu: options.feishu?.client ?? httpFeishuClient,
    news: options.news ?? createNews(),
    knowledge: options.knowledge ?? createKnowledge(pool, null),
    projects: options.projects ?? createProjects(process.env.PROJECTS_FILE || PROJECTS_FILE),
    config: options.feishu && 'config' in options.feishu ? options.feishu.config ?? null : readFeishuConfig(process.env),
  };
  return http.createServer(async (req, res) => {
    try {
      const refused = checkSource(req, options.publicOrigin);
      if (refused) return send(res, 403, { error: refused });
      if (!URL.canParse(req.url ?? '/', 'http://127.0.0.1')) return send(res, 400, { error: '请求地址不对' }); // 如 //[
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const { pathname } = url;
      if (pathname === '/api/health') {
        if (req.method !== 'GET') return send(res, 405, { error: '只支持 GET' });
        const health = await readHealth(pool);
        return send(res, health.db === 'up' ? 200 : 503, health);
      }

      // v4.0 接口（团队 AI 资源分享平台）：飞书会话只在这一组里认，见 v4/router.ts
      if (pathname.startsWith('/api/v4/')) return await handleV4(pool, req, res, url, v4);

      // 带教机器人接口最小版（PRD 第 2.2、14、15.5 节；issue #17）：非演示模式在飞书登录与对象级权限做好之前一律拒绝；
      // 演示模式下凭 Bearer 密钥鉴权，走统一授权入口与业务命令，越权记事件日志
      if (pathname.startsWith('/bot/v1/')) {
        if (!demo) {
          return send(res, 401, { error: '未登录：非演示模式在飞书登录做好之前不开放业务接口' });
        }
        const auth = await authenticateBot(pool, req);
        if (!auth.ok) {
          await recordBotDenied(pool, {
            status: 401,
            method: req.method ?? 'GET',
            path: pathname,
            reason: auth.reason,
            clientId: auth.clientId,
            clientKey: auth.clientKey,
            actorId: auth.actorId,
          });
          return send(res, 401, { error: auth.reason });
        }
        const botActor = auth.actor;
        const bot = botActor.bot!;
        const unauthBot = async (reason: string) => {
          await recordBotDenied(pool, {
            status: 401,
            method: req.method ?? 'GET',
            path: pathname,
            reason,
            clientId: bot.clientId,
            clientKey: bot.clientKey,
            actorId: botActor.id,
          });
          return send(res, 401, { error: reason });
        };
        const denyBot = async (reason: string, requiredScope?: string, personId?: string | null) => {
          await recordBotDenied(pool, {
            status: 403,
            method: req.method ?? 'GET',
            path: pathname,
            reason,
            clientId: bot.clientId,
            clientKey: bot.clientKey,
            actorId: botActor.id,
            personId: personId ?? null,
            requiredScope,
            scopes: bot.scopes,
          });
          return send(res, 403, { error: reason });
        };

        if (pathname === '/bot/v1/me/context') {
          if (req.method !== 'GET') return send(res, 405, { error: '只支持 GET' });
          try {
            return send(res, 200, { result: await readMemberContext(pool, botActor, url.searchParams) });
          } catch (e) {
            if (e instanceof CommandError) {
              if (e.status === 401) return await unauthBot(e.message);
              if (e.status === 403) return await denyBot(e.message, 'context:read');
              return send(res, e.status, { error: e.message });
            }
            throw e;
          }
        }

        if (pathname === '/bot/v1/qa' || pathname === '/bot/v1/receipts') {
          if (req.method !== 'POST') return send(res, 405, { error: '只支持 POST' });
          const command = pathname === '/bot/v1/qa' ? 'C23' : 'C26';
          const requiredScope = pathname === '/bot/v1/qa' ? 'qa:write' : 'receipts:write';
          const pre = authorize(botActor, { kind: 'command', command });
          if (!pre.ok) return await denyBot(pre.reason, requiredScope);
          const body = await readJson(req);
          if (!body) return send(res, 400, { error: '请求体应为 JSON 对象' });
          try {
            return send(res, 200, { result: await runCommand(pool, botActor, command, body, 'bot') });
          } catch (e) {
            if (e instanceof CommandError) {
              if (e.status === 401) return await unauthBot(e.message);
              if (e.status === 403) return await denyBot(e.message, requiredScope);
              return send(res, e.status, { error: e.message });
            }
            const code = (e as { code?: string }).code;
            if (code?.startsWith('23')) return send(res, 409, { error: '数据不符合约束，没有写入' });
            throw e;
          }
        }

        return send(res, 404, { error: '没有这个接口' });
      }

      // 演示登录：只在演示模式下存在
      if (pathname.startsWith('/api/demo/')) {
        if (!demo) return send(res, 404, { error: '没有这个接口' });
        if (pathname === '/api/demo/identities' && req.method === 'GET') {
          const { rows } = await pool.query('select id, name, role, is_admin as "isAdmin" from app_user where stopped_at is null order by role desc, id');
          return send(res, 200, { identities: rows });
        }
        if (pathname === '/api/demo/login' && req.method === 'POST') {
          const body = await readJson(req);
          const actor = await findActor(pool, typeof body?.userId === 'string' ? body.userId : undefined);
          if (!actor) return send(res, 400, { error: '没有这个示例身份' });
          res.setHeader('set-cookie', demoCookie(actor.id));
          return send(res, 200, { me: actor, demo });
        }
        if (pathname === '/api/demo/logout' && req.method === 'POST') {
          res.setHeader('set-cookie', demoCookie('', 0));
          return send(res, 200, { ok: true });
        }
        return send(res, 404, { error: '没有这个接口' });
      }

      // 其余 /api/* 都是业务接口：先过统一授权入口（authorize.ts），没登录一律 401
      const actor = await currentActor(pool, req, demo);
      const gate = authorize(actor, { kind: 'read' });
      if (!gate.ok) return send(res, gate.status, { error: demo ? gate.reason : `${gate.reason}：非演示模式在飞书登录做好之前不开放业务接口` });
      if (pathname === '/api/me' && req.method === 'GET') return send(res, 200, { me: actor, demo });

      // 管理区「AI 与接入」：机器人密钥状态查询、签发、吊销（只对管理者开放，PRD 15.2、15.5）
      if (pathname === '/api/admin/bot-clients') {
        if (req.method !== 'GET') return send(res, 405, { error: '只支持 GET' });
        try {
          return send(res, 200, { clients: await listBotClients(pool, actor) });
        } catch (e) {
          if (e instanceof CommandError) return send(res, e.status, { error: e.message });
          throw e;
        }
      }
      if (pathname === '/api/admin/bot-clients/issue' || pathname === '/api/admin/bot-clients/revoke') {
        if (req.method !== 'POST') return send(res, 405, { error: '只支持 POST' });
        const body = await readJson(req);
        if (!body) return send(res, 400, { error: '请求体应为 JSON 对象' });
        try {
          const result = pathname.endsWith('/issue')
            ? await issueBotKey(pool, actor, body)
            : await revokeBotKey(pool, actor, body);
          return send(res, 200, result);
        } catch (e) {
          if (e instanceof CommandError) return send(res, e.status, { error: e.message });
          const code = (e as { code?: string }).code;
          if (code?.startsWith('23')) return send(res, 409, { error: '数据不符合约束，没有写入' });
          throw e;
        }
      }

      // 业务命令：POST /api/commands/C01 …（PRD 4.2），都经执行器 runCommand（commands/index.ts）
      const cmd = /^\/api\/commands\/([A-Z]\d{2})$/.exec(pathname);
      if (cmd) {
        if (req.method !== 'POST') return send(res, 405, { error: '只支持 POST' });
        if (!isCommandId(cmd[1])) return send(res, 404, { error: '没有这个命令' });
        const body = await readJson(req);
        if (!body) return send(res, 400, { error: '请求体应为 JSON 对象' });
        try {
          return send(res, 200, { result: await runCommand(pool, actor, cmd[1], body) });
        } catch (e) {
          if (e instanceof CommandError) return send(res, e.status, { error: e.message });
          const code = (e as { code?: string }).code;
          // 数据库约束兜底（23xxx）：命令里的校验没拦住的情况，不暴露内部细节
          if (code?.startsWith('23')) return send(res, 409, { error: '数据不符合约束，没有写入' });
          throw e;
        }
      }
      // A 级查询：GET /api/views/…（views/index.ts），每个查询都过统一授权入口
      if (pathname.startsWith('/api/views/')) {
        if (req.method !== 'GET') return send(res, 405, { error: '只支持 GET' });
        try {
          return send(res, 200, { result: await runView(pool, actor as Actor, pathname.slice('/api/views/'.length)) });
        } catch (e) {
          if (e instanceof CommandError) return send(res, e.status, { error: e.message });
          throw e;
        }
      }
      // 工作日日历（issue #21）：所有已登录成员可读（可按 month / from / to 过滤）；只有管理员可增删改
      if (pathname === '/api/workday-calendar') {
        try {
          if (req.method === 'GET') {
            return send(res, 200, await listWorkdayCalendar(pool, actor, {
              month: url.searchParams.get('month'),
              from: url.searchParams.get('from'),
              to: url.searchParams.get('to'),
            }));
          }
          if (req.method === 'POST') {
            const body = await readJson(req);
            if (!body) return send(res, 400, { error: '请求体应为 JSON 对象' });
            return send(res, 201, { entry: await createWorkdayCalendarEntry(pool, actor, body) });
          }
          return send(res, 405, { error: '只支持 GET 或 POST' });
        } catch (e) {
          if (e instanceof CommandError) return send(res, e.status, { error: e.message });
          const code = (e as { code?: string }).code;
          if (code === '23505') return send(res, 409, { error: '这一天已有记录，同一天只能有一条' });
          if (code?.startsWith('23')) return send(res, 409, { error: '数据不符合约束，没有写入' });
          throw e;
        }
      }
      if (pathname === '/api/workday-calendar/calculate') {
        if (req.method !== 'POST') return send(res, 405, { error: '只支持 POST' });
        const body = await readJson(req);
        if (!body) return send(res, 400, { error: '请求体应为 JSON 对象' });
        try {
          return send(res, 200, await calculateWorkday(pool, actor, body));
        } catch (e) {
          if (e instanceof CommandError) return send(res, e.status, { error: e.message });
          throw e;
        }
      }
      if (pathname.startsWith('/api/workday-calendar/')) {
        const rawParam = pathname.slice('/api/workday-calendar/'.length);
        if (!rawParam || rawParam.includes('/')) return send(res, 404, { error: '没有这个接口' });
        let dateParam: string;
        try {
          dateParam = decodeURIComponent(rawParam);
        } catch {
          return send(res, 400, { error: '日期的 URL 编码不合法' });
        }
        try {
          if (req.method === 'PUT') {
            const body = await readJson(req);
            if (!body) return send(res, 400, { error: '请求体应为 JSON 对象' });
            return send(res, 200, { entry: await updateWorkdayCalendarEntry(pool, actor, dateParam, body) });
          }
          if (req.method === 'DELETE') {
            return send(res, 200, await deleteWorkdayCalendarEntry(pool, actor, dateParam));
          }
          return send(res, 405, { error: '只支持 PUT 或 DELETE' });
        } catch (e) {
          if (e instanceof CommandError) return send(res, e.status, { error: e.message });
          const code = (e as { code?: string }).code;
          if (code?.startsWith('23')) return send(res, 409, { error: '数据不符合约束，没有写入' });
          throw e;
        }
      }
      return send(res, 404, { error: '没有这个接口' });
    } catch (e) {
      const code = (e as { code?: unknown })?.code;
      // 文字里带 NUL 字符：Postgres 的文字列（22021）和 JSON 列（22P05）都存不了
      if ((code === '22021' || code === '22P05') && !res.headersSent) return send(res, 400, { error: '文字里有存不了的字符，去掉后再试' });
      console.error('服务内部出错', typeof code === 'string' && /^[A-Z0-9]{5}$/.test(code) ? code : 'UNKNOWN', placeOf(e, req));
      if (!res.headersSent) send(res, 500, { error: '服务内部出错' });
    }
  });
}
