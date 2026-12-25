-- 0027 用途标签重新梳理成九类，每类带一句「放什么」，AI 归类时一起看（常浩 2026-12-25，#176）
alter table resource_tag add column about text not null default '' check (length(about) <= 200);

-- 管理者自己加过的标签排到九类后面
update resource_tag set sort = sort + 100;
insert into resource_tag (name, sort, about) values
  ('AI 协作', 1, '让 AI 更懂自己、更会干活：定规则和说明文件、分工给子代理、搭自动流程、调教提示词、管记忆'),
  ('思考与决策', 2, '动手之前想清楚：挖真实需求、找根因、推演影响、反驳方案、在几个方案里选；不限领域的思考方法都放这里'),
  ('编程与开发', 3, '写代码、改代码、看懂代码：架构、测试、排查 Bug、PR、性能'),
  ('产品与设计', 4, '做产品和界面：需求、原型、交互、视觉、命名'),
  ('调研与分析', 5, '从资料和数据里得出结论：查资料、比竞品、读论文、分析数据'),
  ('写作与表达', 6, '写给别人看的文字：文章、改写、润色、翻译、话术'),
  ('品牌与营销', 7, '让更多人知道、愿意买：品牌定位、卖点、推广、社群、客户沟通'),
  ('办公与效率', 8, '日常工作的固定活：周报、会议纪要、汇报、表格公式、日程'),
  ('学习与生活', 9, '学新东西和工作以外的事：读书、课程、旅行、兴趣')
on conflict (name) do update set sort = excluded.sort, about = excluded.about;

-- 资源上的旧名字换成对应的新名字；换完重复的只留一个，顺序不变
create temporary table tag_moved (old text primary key, new text not null) on commit drop;
insert into tag_moved values ('数据处理', '调研与分析'), ('销售与营销', '品牌与营销'), ('办公与自动化', '办公与效率'), ('日常与趣味', '学习与生活');
update resource r set tags = (
  select array_agg(x.t order by x.i) from (
    select coalesce(m.new, u.t) as t, min(u.i) as i from unnest(r.tags) with ordinality u (t, i) left join tag_moved m on m.old = u.t group by 1
  ) x)
 where r.tags && (select array_agg(old) from tag_moved);
delete from resource_tag where name in (select old from tag_moved);
