-- 0018 v4.0 平台里的 AI 功能（PRD v4.0 第 5.1、5.2、11 节）：设置、执行方状态、任务。
-- 平台不直接调 AI：任务排在这里，由 Mac 上的 AI 助手（server/src/v4/aiWorker.ts）来取，用本机 CLI 跑完交回。
create table ai_setting (
  -- default 是默认执行方，其余一行一个功能；executor 为空 = 跟随默认，backup 为空 = 不设备用
  feature    text primary key check (feature in ('default', 'skill_info', 'prompt_vars')),
  executor   text check (executor in ('claude', 'codex')),
  backup     text check (backup in ('claude', 'codex')),
  updated_by text references member (id),
  updated_at timestamptz not null default now(),
  check (feature <> 'default' or (executor is not null and backup is null))
);
insert into ai_setting (feature, executor) values ('default', 'codex'), ('skill_info', null), ('prompt_vars', null);

create table ai_executor (
  executor   text primary key check (executor in ('claude', 'codex')),
  ok         boolean not null,
  detail     text not null default '' check (length(detail) <= 300),
  -- checked_at：AI 助手上次检查它能不能用；seen_at：AI 助手上次来取任务
  checked_at timestamptz not null,
  seen_at    timestamptz not null default now()
);

create table ai_task (
  id          text primary key default gen_random_uuid()::text,
  member_id   text not null references member (id),
  feature     text not null check (feature in ('skill_info', 'prompt_vars')),
  -- wanted：设置里定的执行方；executor：实际做的；不一样时 handover 写转交原因
  wanted      text not null check (wanted in ('claude', 'codex')),
  executor    text not null check (executor in ('claude', 'codex')),
  backup      text check (backup in ('claude', 'codex')),
  handover    text not null default '' check (length(handover) <= 300),
  -- 作者还没发布的内容，做完就清掉
  input       jsonb,
  status      text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  result      jsonb,
  error       text not null default '' check (length(error) <= 300),
  model       text not null default '' check (length(model) <= 100),
  created_at  timestamptz not null default now(),
  finished_at timestamptz,
  check ((status in ('done', 'failed')) = (finished_at is not null)),
  check ((status = 'done') = (result is not null)),
  check (status not in ('done', 'failed') or input is null)
);
create index ai_task_open_idx on ai_task (created_at) where status in ('queued', 'running');
create index ai_task_member_idx on ai_task (member_id, created_at desc);

-- 这一版用了哪次 AI 建议；确认人就是存这一版的人
alter table resource_version add column ai_task_id text references ai_task (id);
