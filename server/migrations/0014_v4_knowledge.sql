-- 0014 v4.0 飞书知识库卡片（PRD v4.0 第 3、5.3 节；issue #127）。
-- 只存标题、一句摘要、链接、空间、主题，正文留在飞书。只收全员可见的空间（server/src/v4/knowledge.ts）。

create table knowledge_card (
  node_token text primary key check (length(node_token) between 1 and 200),
  space_id   text not null check (length(space_id) between 1 and 100),
  space_name text not null check (length(space_name) between 1 and 200),
  title      text not null check (length(title) between 1 and 500),
  url        text not null check (url ~ '^https://' and length(url) <= 2000),
  summary    text not null default '' check (length(summary) <= 200),
  -- 上级节点的标题；在空间最外层的留空
  topic      text not null default '' check (length(topic) <= 500),
  kind       text not null check (length(kind) between 1 and 50),
  edited_at  timestamptz,
  -- 摘要是按文档哪次编辑写的；没读到摘要就是空，下次再试
  summary_of timestamptz,
  synced_at  timestamptz not null default now()
);
create index knowledge_card_space_idx on knowledge_card (space_id, topic);

-- 最近一次同步的结果，只有一行
create table knowledge_sync (
  id            boolean primary key default true check (id),
  finished_at   timestamptz not null,
  ok            boolean not null,
  message       text not null default '' check (length(message) <= 500),
  -- 应用看得到几个空间、其中几个全员可见
  seen_spaces   integer not null default 0,
  public_spaces integer not null default 0
);
