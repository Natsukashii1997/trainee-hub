-- 0008 v4.0 成员与登录（PRD v4.0 第 3、6 节；issue #106）。
-- v4.0 的成员独立建表，不复用 v3.0 的 app_user（带教 / 管培生角色不再适用）；两套数据互不影响。
-- 会话令牌、state、浏览器绑定值只存哈希，明文只在 cookie 和跳转参数里出现；PKCE 校验串见 login_attempt 的说明。

create table member (
  id            text primary key default gen_random_uuid()::text,
  open_id       text not null unique,
  union_id      text,
  tenant_key    text not null,
  name          text not null check (length(name) between 1 and 100),
  avatar_url    text,
  is_admin      boolean not null default false,
  created_at    timestamptz not null default now(),
  last_login_at timestamptz not null default now(),
  -- 停用后不能再登录，已有会话也不再认
  disabled_at   timestamptz
);

-- 飞书授权的中间态：一次性 state 和 PKCE 校验串，10 分钟内有效，用过即作废
-- 登录中间态：一笔登录一行，回调时整行删掉（成功、失败、拒绝授权都删），过期的在下一次发起登录时分批清掉。
-- state_hash：state 只存 SHA-256；browser_hash：浏览器绑定值只存 SHA-256（明文只在 th_login cookie 里），
-- 回调时 state 和浏览器绑定必须同时对上，防止把别人发起的登录回调塞给另一个浏览器（登录 CSRF）。
-- code_verifier：PKCE 校验串，换令牌时要用原文，所以明文短期保存（最长 10 分钟，用过即删）。
create table login_attempt (
  state_hash    text primary key check (state_hash ~ '^[0-9a-f]{64}$'),
  browser_hash  text not null check (browser_hash ~ '^[0-9a-f]{64}$'),
  code_verifier text not null check (length(code_verifier) between 43 and 128),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null
);
create index login_attempt_browser_idx on login_attempt (browser_hash);
create index login_attempt_expires_idx on login_attempt (expires_at);

create table member_session (
  token_hash  text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  member_id   text not null references member (id),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  revoked_at  timestamptz
);
create index member_session_member_idx on member_session (member_id);
