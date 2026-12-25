-- 旧后端会无条件展示 qa_entry 并把答案送入整理。新轮次只写独立表，
-- 回退代码时旧查询完全看不到新轮次。0028 未上线，不允许带着中间版轮次升级。
create table coach_entry (like qa_entry including defaults including constraints including indexes);
alter table coach_entry
  add foreign key (key_id) references agent_key(id),
  add foreign key (resolved_by) references member(id),
  add foreign key (collected_by) references member(id);
alter table coach_turn drop constraint coach_turn_qa_id_fkey,
  add foreign key (qa_id) references coach_entry(id);

-- 只在新版成员查询中合并，先在视图里排除私密、撤回和缺少配对记录的轮次。
create view visible_qa as
  select * from qa_entry
  union all
  select e.* from coach_entry e join coach_turn t on t.qa_id=e.id
   where not t.private and not t.recalled;
