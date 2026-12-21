-- 0012 v4.0 问答记录、Agent 密钥、每日打开（PRD v4.0 第 5.3、7 节）。
-- 不复用 v3.0 的 qa_record 和 bot_client：那两张表绑着旧成员表、项目和里程碑。

-- Agent 写入用的密钥：只存哈希，停用后立即失效
create table agent_key (
  id           text primary key default gen_random_uuid()::text,
  name         text not null check (length(name) between 1 and 50),
  key_hash     text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_by   text not null references member (id),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);

-- external_id 是 Agent 那边的编号（如飞书消息 ID），同一个密钥名下重复写只更新。
-- answer 为空表示没答上来；提问人只存飞书 open_id，页面上不显示是谁问的。
create table qa_entry (
  id              text primary key default gen_random_uuid()::text,
  agent_name      text not null check (length(agent_name) between 1 and 50),
  external_id     text not null check (length(external_id) between 1 and 200),
  key_id          text not null references agent_key (id),
  model           text not null default '' check (length(model) <= 100),
  question        text not null check (length(question) between 1 and 5000),
  answer          text not null default '' check (length(answer) <= 20000),
  sources         jsonb not null default '[]' check (jsonb_typeof(sources) = 'array'),
  asker_open_id   text not null default '' check (length(asker_open_id) <= 100),
  feedback        text check (feedback in ('useful', 'useless')),
  resolution      text not null default '' check (length(resolution) <= 2000),
  resolved_by     text references member (id),
  resolved_at     timestamptz,
  asked_at        timestamptz not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (agent_name, external_id),
  check ((resolved_by is null) = (resolved_at is null))
);
create index qa_entry_asked_idx on qa_entry (asked_at desc);

-- 第 7 节「周打开人数」：一人一天一行（北京时间）
create table member_day (
  member_id text not null references member (id),
  day       date not null,
  primary key (member_id, day)
);
