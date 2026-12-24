-- 0024 知识库改成自己存的 Wiki：原料 → AI 整理成页面 → 管理者确认后发布。
-- 原来从飞书同步的 knowledge_card、knowledge_sync 不再读写，表和数据先留着。

-- 原料：原文照存，不改；只有管理者看得到
create table wiki_source (
  id         text primary key default gen_random_uuid()::text,
  title      text not null check (length(title) between 1 and 200),
  -- 原文的公开地址，可以没有；填了才会显示在页面的「来源」里
  url        text not null default '' check (url = '' or (url ~ '^https?://' and length(url) <= 2000)),
  content    text not null check (length(content) between 1 and 40000),
  added_by   text not null references member (id),
  created_at timestamptz not null default now()
);
create index wiki_source_created_idx on wiki_source (created_at desc);

create table wiki_page (
  id           text primary key default gen_random_uuid()::text,
  title        text not null check (length(title) between 1 and 100),
  topic        text not null default '' check (length(topic) <= 30),
  summary      text not null default '' check (length(summary) <= 200),
  content      text not null check (length(content) between 1 and 40000),
  status       text not null default 'draft' check (status in ('draft', 'published')),
  version      integer not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
-- 页面之间用 [[标题]] 互相链接，所以标题不能重复
create unique index wiki_page_title_idx on wiki_page (lower(title));

-- 每存一次留一版，AI 改坏了能找回；用了哪次 AI 建议也记在这里
create table wiki_page_version (
  page_id    text not null references wiki_page (id) on delete cascade,
  version    integer not null,
  title      text not null,
  topic      text not null,
  summary    text not null,
  content    text not null,
  ai_task_id text references ai_task (id),
  saved_by   text not null references member (id),
  created_at timestamptz not null default now(),
  primary key (page_id, version)
);

create table wiki_page_source (
  page_id   text not null references wiki_page (id) on delete cascade,
  source_id text not null references wiki_source (id),
  primary key (page_id, source_id)
);

-- 新的 AI 功能：把原料整理成页面
alter table ai_setting drop constraint ai_setting_feature_check;
alter table ai_setting add constraint ai_setting_feature_check check (feature in ('default', 'skill_info', 'prompt_vars', 'classify', 'wiki'));
alter table ai_task drop constraint ai_task_feature_check;
alter table ai_task add constraint ai_task_feature_check check (feature in ('skill_info', 'prompt_vars', 'classify', 'wiki'));
insert into ai_setting (feature) values ('wiki');
