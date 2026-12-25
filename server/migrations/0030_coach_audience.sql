-- 只建立访问范围索引。历史正文、来源和版本均保留。迁移与旧接收端互斥，
-- 防止读取身份与更换视图之间有刚写入的未分类记录。
lock table coach_binding, coach_turn, coach_entry, qa_entry in access exclusive mode;
create table coach_owner_qa (
  qa_id text primary key,
  owner_id text not null references member(id)
);

-- 同一个人登录网站和向机器人提问时，两个应用的 open_id 可以不同。
-- 旧通道记录可能使用 union_id，也可能使用答疑应用的 open_id。
insert into coach_owner_qa (qa_id, owner_id)
  select e.id, b.owner_id from qa_entry e join coach_binding b on b.key_id=e.key_id
    join member m on m.id=b.owner_id
   where e.collected_by is null and (
     case when e.asker_open_id ~ '^ou_[A-Za-z0-9_-]+$'
          then encode(sha256(convert_to(e.asker_open_id,'UTF8')),'hex')=b.reviewer_hash
          when e.asker_open_id ~ '^on_[A-Za-z0-9_-]+$' and nullif(m.union_id,'') is not null
          then e.asker_open_id=m.union_id
          else true end);

-- 上一版仅存带租户的提问人摘要。用已绑定的本人指纹验证原有标识，
-- 只生成访问索引，不按姓名猜测。已有快照却找不到验证依据时整笔迁移中止。
do $scope$
declare
  pin record;
  code text;
begin
  for pin in select distinct t.owner_id,e.key_id,m.tenant_key,m.open_id,b.reviewer_hash
    from coach_turn t join coach_entry e on e.id=t.qa_id join member m on m.id=t.owner_id
    left join coach_binding b on b.owner_id=t.owner_id and b.key_id=e.key_id
  loop
    select encode(sha256(convert_to(pin.tenant_key||'|'||s.who,'UTF8')),'hex') into code
      from (select pin.open_id as who union all
        select asker_open_id from qa_entry where key_id=pin.key_id and collected_by is null) s
     where encode(sha256(convert_to(s.who,'UTF8')),'hex')=pin.reviewer_hash limit 1;
    if code is null then raise exception '无法验证存量问答的提问身份'; end if;
    insert into coach_owner_qa (qa_id,owner_id)
      select t.qa_id,t.owner_id from coach_turn t join coach_entry e on e.id=t.qa_id
       where t.owner_id=pin.owner_id and e.key_id=pin.key_id and t.asker_code=code;
  end loop;
end
$scope$;

-- 保留上一版本的读取入口，但只提供普通记录。联表视图禁止旧接收端写入未分级的快照。
alter table qa_entry rename to qa_entry_all;
-- 保留旧 Agent upsert 用来区分新增与重投的系统列。
create view qa_entry as select e.*, e.xmax from qa_entry_all e
  where not exists (select 1 from coach_owner_qa a where a.qa_id=e.id) with local check option;
alter table coach_turn rename to coach_turn_all;
create view coach_turn as
  select t.* from coach_turn_all t left join coach_owner_qa a on a.qa_id=t.qa_id where a.qa_id is null;

create view qa_audience as
  select q.*, a.owner_id as reader_id from (
    select * from qa_entry_all
    union all
    select e.* from coach_entry e join coach_turn_all t on t.qa_id=e.id
     where not t.private and not t.recalled
  ) q left join coach_owner_qa a on a.qa_id=q.id;
create or replace view visible_qa as select * from qa_audience where reader_id is null;

-- 旧知识整理有过以问答为原料的页面。按原料关系隔离整页及其所有版本，
-- 让旧版查询、搜索、管理员、AI 整理共用同一边界。原表仍可备份和恢复。
alter table wiki_source rename to wiki_source_all;
alter table wiki_page rename to wiki_page_all;
alter table wiki_page_version rename to wiki_page_version_all;
-- 固定迁移时的访问范围。之后普通文档改动或重新分段不能让旧版本失去隔离。
-- 原标题继续保留，普通文档可以独立创建同名页，标题冲突也不会暴露隔离页。
alter table wiki_page_all add column coach_restricted boolean not null default false;
update wiki_page_all set coach_restricted=true where id in (
  select ps.page_id from wiki_page_source ps
    join wiki_source_all s on s.id=ps.source_id join coach_owner_qa a on a.qa_id=s.qa_id);
drop index wiki_page_title_idx;
create unique index wiki_page_title_idx on wiki_page_all (lower(title), coach_restricted);
create view wiki_source as select s.* from wiki_source_all s
  where not exists (select 1 from coach_owner_qa a where a.qa_id=s.qa_id) with local check option;
create view wiki_page as select p.* from wiki_page_all p
  where not p.coach_restricted with local check option;
create view wiki_page_version as select v.* from wiki_page_version_all v
  where exists (select 1 from wiki_page p where p.id=v.page_id) with local check option;
