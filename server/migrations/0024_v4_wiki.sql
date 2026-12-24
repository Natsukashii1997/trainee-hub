-- 0024 知识库改成自己存的 Wiki：每晚扫飞书知识库 → 变了的文档当原料 → AI 自动更新页面并发布 → AI 定期自查。每一版都留着，能退回。
-- 原来从飞书同步的 knowledge_card、knowledge_sync 不再读写，表和数据先留着。

-- 原料：飞书文档的一段，或一条问答；原文只有管理者看得到
create table wiki_source (
  id         text primary key default gen_random_uuid()::text,
  title      text not null check (length(title) between 1 and 200),
  -- 飞书文档的地址，显示在页面的「来源」里；问答没有
  url        text not null default '' check (url = '' or (url ~ '^https?://' and length(url) <= 2000)),
  content    text not null check (length(content) between 1 and 40000),
  added_by   text not null references member (id),
  -- 从飞书知识库来的：哪篇文档、哪一段（段首的标题）、在哪个目录下、文档什么时候改的
  doc_id     text,
  part       text not null default '',
  place      text not null default '' check (length(place) <= 500),
  edited_at  timestamptz,
  -- 上次整理完时的内容，空的是还没整理过
  before     text not null default '',
  -- 上次整理完以后，飞书里改掉和新加的行，还没整理的；和整理到哪几页了（wikiAuto.ts 的 Pending）
  pending    jsonb not null default '{}',
  -- 从问答记录来的：对应哪一条，问答改了原料跟着改
  qa_id      text unique references qa_entry (id),
  -- 回答被标成「没用」以后，用过它的页面处理到哪一步：没有处理结果时处理过（flagged）、按处理结果处理过（resolved）
  retracted  text not null default '' check (retracted in ('', 'flagged', 'resolved')),
  -- 自动整理到哪一步；没成功的隔一会儿再试，next_at 之前不动
  status     text not null default 'waiting' check (status in ('waiting', 'running', 'done', 'failed')),
  -- 没做成就加分，满 24 停下（wikiAuto.ts 的 MAX_SCORE）
  score      integer not null default 0,
  next_at    timestamptz not null default now(),
  task_id    text references ai_task (id),
  -- 上次建议的新标题和哪些已有页面重名：下次把那几页的全文一起给 AI
  wanted     text[] not null default '{}',
  note       text not null default '' check (length(note) <= 300),
  created_at timestamptz not null default now(),
  unique (doc_id, part) deferrable initially deferred,
  check (doc_id is null or qa_id is null)
);
create index wiki_source_created_idx on wiki_source (created_at desc);

create table wiki_page (
  id           text primary key default gen_random_uuid()::text,
  title        text not null check (length(title) between 1 and 100),
  topic        text not null default '' check (length(topic) <= 30),
  summary      text not null default '' check (length(summary) <= 200),
  content      text not null check (length(content) between 1 and 40000),
  status       text not null default 'draft' check (status in ('draft', 'published', 'merged')),
  -- 依据被标成「没用」、AI 自动撤成草稿的；依据又能用了会放回来
  withdrawn    boolean not null default false,
  -- 并进了哪一页：旧地址和 [[旧标题]] 都转到那一页
  merged_into  text references wiki_page (id),
  version      integer not null default 1,
  -- AI 自查到哪一版；和 version 不一样就是有新变化、还没查
  checked_version integer not null default 0,
  checked_at   timestamptz,
  -- 自查没做成的：记分和原因，check_at 之前不再查
  check_task   text references ai_task (id),
  check_score  integer not null default 0,
  check_at     timestamptz not null default now(),
  check_note   text not null default '' check (length(check_note) <= 300),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((status = 'merged') = (merged_into is not null)),
  check (not withdrawn or status = 'draft')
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
  action     text not null default 'edit' check (action in ('create', 'edit', 'merge', 'restore')),
  -- AI 写明为什么改
  why        text not null default '' check (length(why) <= 300),
  -- 页面里的事实变了什么，如「价格从 2000 元改成 1000 元」；所有人都看得到
  change     text not null default '' check (length(change) <= 300),
  -- 依据的飞书文档是哪天改的；没有就算存这一版的那天
  changed_on date,
  ai_task_id text references ai_task (id),
  -- 空的是 AI 自己存的
  saved_by   text references member (id),
  created_at timestamptz not null default now(),
  primary key (page_id, version),
  check (saved_by is not null or ai_task_id is not null)
);
create index wiki_page_version_created_idx on wiki_page_version (created_at desc);

create table wiki_page_source (
  page_id   text not null references wiki_page (id) on delete cascade,
  source_id text not null references wiki_source (id),
  primary key (page_id, source_id)
);

-- 每晚扫飞书知识库：只有一行，记着上次的结果；seen 是上次扫到的全文，没变的文档下次不重读
create table wiki_scan (
  id          boolean primary key default true check (id),
  finished_at timestamptz not null,
  ok          boolean not null,
  message     text not null default '' check (length(message) <= 500),
  docs        integer not null default 0,
  changed     integer not null default 0,
  seen        jsonb
);

-- 新的 AI 功能：把原料整理成页面
alter table ai_setting drop constraint ai_setting_feature_check;
alter table ai_setting add constraint ai_setting_feature_check check (feature in ('default', 'skill_info', 'prompt_vars', 'classify', 'wiki'));
alter table ai_task drop constraint ai_task_feature_check;
alter table ai_task add constraint ai_task_feature_check check (feature in ('skill_info', 'prompt_vars', 'classify', 'wiki'));
insert into ai_setting (feature) values ('wiki');
-- 知识库的自动整理可以暂停；其他功能是人点的，用不到
alter table ai_setting add column paused boolean not null default false;
