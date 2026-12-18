-- 0009 v4.0 资源库（PRD v4.0 第 2、3、4.1、4.2、6 节；issue #107）。
-- 资源分 prompt / skill 两种（片段不进这一版，PRD 第 3 节）；状态只有草稿、已上架、已下架三种，下架不退回草稿。
-- 用途标签只能取 PRD 第 2 节的八个。版本只增不改；取用记录每次都存，「我的常用」在查询时去重。

create table resource (
  id                 text primary key default gen_random_uuid()::text,
  type               text not null check (type in ('prompt', 'skill')),
  title              text not null check (length(title) between 1 and 100),
  summary            text not null check (length(summary) between 1 and 300),
  tags               text[] not null default '{}' check (
    cardinality(tags) <= 3 and tags <@ array['写作与表达', '调研与分析', '数据处理', '产品与设计', '编程与开发', '销售与营销', '办公与自动化', '日常与趣味']::text[]
  ),
  -- 署名：通常是所有者本人；收录别人的内容时写原作者（PRD 5.6）
  author_name        text not null check (length(author_name) between 1 and 100),
  owner_id           text not null references member (id),
  original           boolean not null default false,
  status             text not null default 'draft' check (status in ('draft', 'published', 'unpublished')),
  current_version_id text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  published_at       timestamptz,
  unpublished_at     timestamptz,
  check ((status = 'draft') = (published_at is null)),
  check ((status = 'unpublished') = (unpublished_at is not null))
);
create index resource_published_idx on resource (published_at desc) where status = 'published';
create index resource_owner_idx on resource (owner_id);

create table resource_version (
  id             text primary key default gen_random_uuid()::text,
  resource_id    text not null references resource (id),
  no             integer not null check (no >= 1),
  content        text not null check (length(content) between 1 and 50000),
  -- 效果样例：输出必填才能上架（在发布时检查），输入可空
  example_input  text not null default '' check (length(example_input) <= 5000),
  example_output text not null default '' check (length(example_output) <= 20000),
  changelog      text not null default '' check (length(changelog) <= 500),
  created_by     text not null references member (id),
  created_at     timestamptz not null default now(),
  unique (resource_id, no),
  -- 给下面两处联合外键用：版本只能被自己所属的资源引用
  unique (resource_id, id)
);

-- 当前版本必须是这个资源自己的版本（联合外键；current_version_id 为空时不检查）。
-- 延迟到提交时检查：新建资源和它的第一个版本在同一个事务里互相引用。
alter table resource add constraint resource_current_version_fk
  foreign key (id, current_version_id) references resource_version (resource_id, id) deferrable initially deferred;

create table resource_favorite (
  member_id   text not null references member (id),
  resource_id text not null references resource (id),
  created_at  timestamptz not null default now(),
  primary key (member_id, resource_id)
);

create table resource_use (
  id          text primary key default gen_random_uuid()::text,
  member_id   text not null references member (id),
  resource_id text not null references resource (id),
  version_id  text not null,
  method      text not null check (method in ('copy', 'form', 'download')),
  created_at  timestamptz not null default now(),
  foreign key (resource_id, version_id) references resource_version (resource_id, id)
);
create index resource_use_member_idx on resource_use (member_id, created_at desc);

-- 留痕：谁在什么时候对资源做了什么（下架原因也记在这里）
create table resource_event (
  id          text primary key default gen_random_uuid()::text,
  resource_id text not null references resource (id),
  actor_id    text not null references member (id),
  action      text not null check (action in ('create', 'edit', 'new_version', 'publish', 'unpublish', 'restore')),
  reason      text not null default '' check (length(reason) <= 500),
  created_at  timestamptz not null default now()
);
create index resource_event_resource_idx on resource_event (resource_id, created_at);
