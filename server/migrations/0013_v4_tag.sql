-- 0013 v4.0 用途标签改成管理者可管（PRD v4.0 第 6 节，issue #123）：原来写死在 resource 的 check 里，现在从表里读。
-- 资源上仍直接存标签名（数组）；改名、并入时在同一个事务里一起改（server/src/v4/tags.ts）。
create table resource_tag (
  name       text primary key check (length(name) between 1 and 20 and name = btrim(name)),
  sort       integer not null,
  created_at timestamptz not null default now()
);
insert into resource_tag (name, sort)
select name, n from unnest(array['写作与表达', '调研与分析', '数据处理', '产品与设计', '编程与开发', '销售与营销', '办公与自动化', '日常与趣味']) with ordinality as t (name, n);

alter table resource drop constraint resource_tags_check;
alter table resource add constraint resource_tags_check check (cardinality(tags) <= 3);
