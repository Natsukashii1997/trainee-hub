-- 0008 v4.0 成员与登录（PRD v4.0 第 3、6 节；issue #106）。
-- v4.0 的成员独立建表，不复用 v3.0 的 app_user（带教 / 管培生角色不再适用）；两套数据互不影响。
-- 会话和登录中间态只存哈希，明文只在 cookie 和跳转参数里出现一次。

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
create table login_attempt (
  state_hash    text primary key check (state_hash ~ '^[0-9a-f]{64}$'),
  code_verifier text not null check (length(code_verifier) between 43 and 128),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  used_at       timestamptz
);

create table member_session (
  token_hash  text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  member_id   text not null references member (id),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  revoked_at  timestamptz
);
create index member_session_member_idx on member_session (member_id);
