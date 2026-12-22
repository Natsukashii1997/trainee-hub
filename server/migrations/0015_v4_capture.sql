-- 0015 v4.0 从飞书收录（PRD v4.0 第 5.6 节；issue #128）。

-- 收录别人的内容时记下原作者的飞书编号（open_id 或 union_id）；空着就是所有者自己写的。
-- 原作者撤下的，只有原作者能恢复，所以单独记。
alter table resource add column author_feishu_id text check (length(author_feishu_id) between 1 and 100);
alter table resource add column withdrawn_by_author boolean not null default false;
alter table resource add column author_notified_at timestamptz;
alter table resource add constraint resource_withdrawn_check check (not withdrawn_by_author or (status = 'unpublished' and author_feishu_id is not null));
create index resource_author_idx on resource (author_feishu_id) where author_feishu_id is not null;

-- 收录候选：Agent 写进来，收录人确认或不要。external_id 是 Agent 那边的编号，没处理前重复写只更新。
create table capture (
  id               text primary key default gen_random_uuid()::text,
  agent_name       text not null check (length(agent_name) between 1 and 50),
  external_id      text not null check (length(external_id) between 1 and 200),
  key_id           text not null references agent_key (id),
  model            text not null default '' check (length(model) <= 100),
  collector_id     text not null references member (id),
  message_url      text not null check (message_url ~ '^https?://' and length(message_url) <= 2000),
  author_name      text not null check (length(author_name) between 1 and 100),
  author_feishu_id text not null check (length(author_feishu_id) between 1 and 100),
  destination      text not null check (destination in ('favorite', 'share', 'faq', 'experience')),
  title            text not null default '' check (length(title) <= 5000),
  summary          text not null default '' check (length(summary) <= 300),
  content          text not null default '' check (length(content) <= 50000),
  -- 消息说的就是平台上已有的资源
  target_id        text references resource (id),
  status           text not null default 'pending' check (status in ('pending', 'confirmed', 'dismissed')),
  -- 确认后写成了什么
  resource_id      text references resource (id),
  qa_id            text references qa_entry (id),
  created_at       timestamptz not null default now(),
  decided_at       timestamptz,
  unique (agent_name, external_id),
  check ((status = 'pending') = (decided_at is null)),
  check (status = 'confirmed' or (resource_id is null and qa_id is null))
);
create index capture_pending_idx on capture (collector_id, created_at desc) where status = 'pending';
create index capture_resource_idx on capture (resource_id) where resource_id is not null;

-- 收录成常见问题的问答：谁确认的。空着就是 Agent 答的
alter table qa_entry add column collected_by text references member (id);
alter table qa_entry add column author_name text not null default '' check (length(author_name) <= 100);
