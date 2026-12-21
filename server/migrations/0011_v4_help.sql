-- 0011 v4.0「帮到我了」（PRD v4.0 第 5.4 节）：同一个人对同一个资源只算一次，可以留一句心得；作者给自己点由应用层拦。
create table resource_help (
  member_id   text not null references member (id),
  resource_id text not null references resource (id),
  note        text not null default '' check (length(note) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (member_id, resource_id)
);
create index resource_help_resource_idx on resource_help (resource_id, created_at desc);
