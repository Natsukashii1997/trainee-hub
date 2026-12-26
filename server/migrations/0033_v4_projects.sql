-- 0033 GitHub Tidings 的取数并进平台（issue #216）：取到一点存一点，下一次只补没有的。数据都是公开的。

-- 取来的原料和出好的榜，一种一个 kind，写法见 server/src/projects/store.ts
create table project_doc (
  kind       text not null check (length(kind) between 1 and 30),
  key        text not null check (length(key) between 1 and 300),
  body       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (kind, key)
);

-- 见过的仓库：GitHub 上的资料、README，和 AI 写的简介、归的精选分类
create table project_repo (
  id            bigint primary key,
  full_name     text not null check (length(full_name) between 3 and 200),
  owner_id      bigint,
  description   text not null default '' check (length(description) <= 1000),
  topics        text[] not null default '{}',
  stars         integer,
  updated_at    timestamptz not null default now(),
  -- 现在页面上看得到，要有简介
  listed        boolean not null default false,
  -- README 只留开头给 AI 看；readme_at 为空是还没读过
  readme        text not null default '' check (length(readme) <= 40000),
  readme_hash   text not null default '',
  readme_at     timestamptz,
  -- 简介：{ line, what, uses, type, by, at }；intro_hash 是按哪份 README 写的
  intro         jsonb,
  intro_hash    text not null default '',
  intro_tries   integer not null default 0,
  intro_next_at timestamptz not null default now(),
  intro_note    text not null default '' check (length(intro_note) <= 300),
  -- 精选分类：tags 为空是还没归过，空数组是归过、哪类都不是
  in_pool       boolean not null default false,
  tags          text[],
  tags_tries    integer not null default 0,
  tags_next_at  timestamptz not null default now()
);
create index project_repo_name_idx on project_repo (lower(full_name));
create index project_repo_intro_idx on project_repo (intro_next_at) where listed;
create index project_repo_tags_idx on project_repo (tags_next_at) where in_pool and tags is null;

-- 新的后台 AI 功能：给项目写中文简介、归精选分类
alter table ai_setting drop constraint ai_setting_feature_check;
alter table ai_setting add constraint ai_setting_feature_check
  check (feature in ('default', 'skill_info', 'prompt_vars', 'classify', 'batch', 'wiki', 'demo', 'projects'));
alter table ai_task drop constraint ai_task_feature_check;
alter table ai_task add constraint ai_task_feature_check
  check (feature in ('skill_info', 'prompt_vars', 'classify', 'batch', 'wiki', 'demo', 'projects'));
insert into ai_setting (feature) values ('projects') on conflict do nothing;
