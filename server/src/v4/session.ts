// v4.0 成员、登录中间态与会话（PRD v4.0 第 6 节；issue #106）。
// 库里只存 SHA-256 哈希；明文 state 只在跳转参数里出现一次，明文会话令牌只在 cookie 里。
import { createHash, randomBytes } from 'node:crypto';
import type pg from 'pg';
import type { FeishuUser } from './feishu.ts';

export const SESSION_COOKIE = 'th_session';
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

/** 开始一次登录：存一次性 state（哈希）和 PKCE 校验串，返回明文 state */
export async function startLogin(pool: pg.Pool, codeVerifier: string): Promise<string> {
  const state = newToken();
  await pool.query(
    `insert into login_attempt (state_hash, code_verifier, expires_at) values ($1, $2, now() + make_interval(mins => $3))`,
    [sha256hex(state), codeVerifier, LOGIN_MINUTES],
  );
  return state;
}

/** 用掉 state：没用过、没过期才返回校验串，并在同一条语句里标记已用（同一 state 并发回调只有一个能成功） */
export async function consumeLogin(pool: pg.Pool, state: string): Promise<string | null> {
  const { rows } = await pool.query<{ code_verifier: string }>(
    `update login_attempt set used_at = now()
      where state_hash = $1 and used_at is null and expires_at > now()
      returning code_verifier`,
    [sha256hex(state)],
  );
  return rows[0]?.code_verifier ?? null;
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

/** 会话有效（没吊销、没过期）且成员没停用才认 */
export async function memberOfSession(pool: pg.Pool, token: string | undefined): Promise<Member | null> {
  if (!token) return null;
  const { rows } = await pool.query<MemberRow>(
    `select m.id, m.name, m.avatar_url, m.is_admin, m.disabled_at
       from member_session s join member m on m.id = s.member_id
      where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now() and m.disabled_at is null`,
    [sha256hex(token)],
  );
  return rows[0] ? toMember(rows[0]) : null;
}

export async function revokeSession(pool: pg.Pool, token: string | undefined): Promise<void> {
  if (!token) return;
  await pool.query('update member_session set revoked_at = now() where token_hash = $1 and revoked_at is null', [sha256hex(token)]);
}

/** 会话 cookie：HttpOnly；SameSite=Lax（飞书授权回来是跨站跳转，Strict 会让跳回首页的那一下带不上）；回调地址是 https 时加 Secure */
export function sessionCookie(token: string, secure: boolean, maxAgeSeconds = SESSION_DAYS * 24 * 3600): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
}
