// v4.0 成员、登录中间态与会话（PRD v4.0 第 6 节；issue #106）。
// 会话令牌、state、浏览器绑定值库里只存 SHA-256；PKCE 校验串要原文换令牌，明文存最多 10 分钟、用过即删。
import { createHash, randomBytes } from 'node:crypto';
import type pg from 'pg';
import type { FeishuUser } from './feishu.ts';

export const SESSION_COOKIE = 'th_session';
/** 登录浏览器绑定：发起登录时发给浏览器，回调时必须带回来，且和那一笔登录对上 */
export const LOGIN_COOKIE = 'th_login';

/**
 * 回调地址是 https 时 cookie 名加 __Host- 前缀：浏览器只接受 Secure、Path=/、不带 Domain 的这种 cookie，
 * 兄弟子域写不进来（防同名 cookie 注入）。本机 http 开发用不了这个前缀，用原名；正式环境必须 https（readFeishuConfig 会拦）。
 */
export const cookieName = (base: string, secure: boolean) => (secure ? `__Host-${base}` : base);
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const CLEANUP_BATCH = 100;
/** 测试身份的企业标识：飞书登录进不来这个值（企业必须等于 FEISHU_TENANT_KEY，readFeishuConfig 不收它） */
export const DEMO_TENANT = 'demo';
export const SESSION_DAYS = 30;
export const LOGIN_MINUTES = 10;

export interface Member {
  id: string;
  name: string;
  avatarUrl: string | null;
  isAdmin: boolean;
}

export const sha256hex = (s: string) => createHash('sha256').update(s).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

/** 这个浏览器绑定值还有没用完、没过期的登录 */
export async function browserHasPendingLogin(pool: pg.Pool, browser: string | undefined): Promise<boolean> {
  if (!browser || !TOKEN_RE.test(browser)) return false;
  const { rows } = await pool.query<{ ok: boolean }>(
    'select exists (select 1 from login_attempt where browser_hash = $1 and expires_at > now()) as ok',
    [sha256hex(browser)],
  );
  return rows[0].ok;
}

/**
 * 开始一次登录：存一次性 state、浏览器绑定（都只存哈希）和 PKCE 校验串，返回明文 state 和绑定值。
 * 同一浏览器开多个标签页登录时沿用已有绑定值，避免后发起的覆盖前一个的 cookie；
 * 只沿用服务端发过、还有没用完登录的值，浏览器自带的陌生值一律换新。
 */
export async function startLogin(pool: pg.Pool, codeVerifier: string, browserCookie: string | undefined): Promise<{ state: string; browser: string }> {
  await pool.query(
    'delete from login_attempt where state_hash in (select state_hash from login_attempt where expires_at <= now() limit $1)',
    [CLEANUP_BATCH],
  );
  const browser = browserCookie && (await browserHasPendingLogin(pool, browserCookie)) ? browserCookie : newToken();
  const state = newToken();
  await pool.query(
    `insert into login_attempt (state_hash, browser_hash, code_verifier, expires_at) values ($1, $2, $3, now() + make_interval(mins => $4))`,
    [sha256hex(state), sha256hex(browser), codeVerifier, LOGIN_MINUTES],
  );
  return { state, browser };
}

/**
 * 用掉一笔登录：state 和浏览器绑定都对上才删掉这一行并返回校验串，过期的也删但不返回。
 * 删除是一条语句，同一 state 并发回调只有一个能拿到；对不上的不删，不影响真正发起的那个浏览器。
 */
export async function consumeLogin(pool: pg.Pool, state: string, browser: string | undefined): Promise<string | null> {
  if (!browser || !TOKEN_RE.test(browser)) return null;
  const { rows } = await pool.query<{ code_verifier: string; fresh: boolean }>(
    'delete from login_attempt where state_hash = $1 and browser_hash = $2 returning code_verifier, expires_at > now() as fresh',
    [sha256hex(state), sha256hex(browser)],
  );
  return rows[0]?.fresh ? rows[0].code_verifier : null;
}

/** 浏览器绑定 cookie：SameSite=Lax 让飞书跳回来的那一下能带上；https 时按 __Host- 规则 Path=/，本机 http 时只发给登录接口这一段路径 */
export function loginCookie(browser: string, secure: boolean, maxAgeSeconds = LOGIN_MINUTES * 60): string {
  const attrs = secure ? 'Path=/' : 'Path=/api/v4/auth/feishu';
  return `${cookieName(LOGIN_COOKIE, secure)}=${browser}; ${attrs}; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
}

type MemberRow = { id: string; name: string; avatar_url: string | null; is_admin: boolean; disabled_at: Date | null };
const toMember = (r: MemberRow): Member => ({ id: r.id, name: r.name, avatarUrl: r.avatar_url, isAdmin: r.is_admin });

/** 首次登录建成员，再次登录更新姓名、头像和管理者标记；已停用的返回 null（不让登录） */
export async function upsertMember(pool: pg.Pool, user: FeishuUser, isAdmin: boolean): Promise<Member | null> {
  const { rows } = await pool.query<MemberRow>(
    `insert into member (open_id, union_id, tenant_key, name, avatar_url, is_admin)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (open_id) do update set
       union_id = excluded.union_id, tenant_key = excluded.tenant_key, name = excluded.name,
       avatar_url = excluded.avatar_url, is_admin = excluded.is_admin, last_login_at = now()
     returning id, name, avatar_url, is_admin, disabled_at`,
    [user.openId, user.unionId, user.tenantKey, user.name.slice(0, 100), user.avatarUrl, isAdmin],
  );
  const row = rows[0];
  return row.disabled_at ? null : toMember(row);
}

export async function createSession(pool: pg.Pool, memberId: string): Promise<string> {
  const token = newToken();
  await pool.query(
    `insert into member_session (token_hash, member_id, expires_at) values ($1, $2, now() + make_interval(days => $3))`,
    [sha256hex(token), memberId, SESSION_DAYS],
  );
  return token;
}

/** 会话有效（没吊销、没过期）且成员没停用才认；测试身份（demoLogin.ts）的会话只在演示模式下认 */
export async function memberOfSession(pool: pg.Pool, token: string | undefined, demo = false): Promise<Member | null> {
  if (!token) return null;
  const { rows } = await pool.query<MemberRow>(
    `select m.id, m.name, m.avatar_url, m.is_admin, m.disabled_at
       from member_session s join member m on m.id = s.member_id
      where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now() and m.disabled_at is null
        and ($2 or m.tenant_key <> $3)`,
    [sha256hex(token), demo, DEMO_TENANT],
  );
  return rows[0] ? toMember(rows[0]) : null;
}

/**
 * 启动时按名单重算管理者（#134）：名单在环境变量里，改了要重启才生效，正好这时把库里的标记对齐，
 * 从名单里去掉的人不用等他重新登录就不再是管理者。测试身份不动。
 */
export async function syncAdmins(pool: pg.Pool, openIds: ReadonlySet<string>): Promise<void> {
  await pool.query('update member set is_admin = open_id = any($1) where tenant_key <> $2 and is_admin <> (open_id = any($1))', [[...openIds], DEMO_TENANT]);
}

export const listMembers = async (pool: pg.Pool) =>
  (await pool.query<{ id: string; name: string; admin: boolean; disabled: boolean }>(
    'select id, name, is_admin as admin, disabled_at is not null as disabled from member where tenant_key <> $1 order by disabled, name, id', [DEMO_TENANT])).rows;

/** 停用或恢复一个成员，返回姓名；没有这个人返回 null。停用时连同会话一起吊销，恢复后要重新登录 */
export async function setDisabled(pool: pg.Pool, id: string, disabled: boolean): Promise<string | null> {
  const { rows } = await pool.query<{ name: string }>(
    `with m as (update member set disabled_at = case when $2 then coalesce(disabled_at, now()) end where id = $1 returning id, name),
          s as (update member_session set revoked_at = now() where $2 and revoked_at is null and member_id in (select id from m))
     select name from m`, [id, disabled]);
  return rows[0]?.name ?? null;
}

export async function revokeSession(pool: pg.Pool, token: string | undefined): Promise<void> {
  if (!token) return;
  await pool.query('update member_session set revoked_at = now() where token_hash = $1 and revoked_at is null', [sha256hex(token)]);
}

/** 会话 cookie：HttpOnly；SameSite=Lax（飞书授权回来是跨站跳转，Strict 会让跳回首页的那一下带不上）；回调地址是 https 时加 Secure */
export function sessionCookie(token: string, secure: boolean, maxAgeSeconds = SESSION_DAYS * 24 * 3600): string {
  return `${cookieName(SESSION_COOKIE, secure)}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
}
