-- 0023 分享和上传页的真实数据（#158）。
-- 卡片底色：上传的人选的存下来；以前的为空，页面照旧按编号定。
-- 标签由 AI 归类的记着是哪次任务，之后人改过标签就清掉。
-- 一句话介绍改成选填：没写就空着，不替他编。
alter table resource
  add column paint text check (paint in ('blue', 'ink', 'sky', 'violet', 'green', 'yellow')),
  add column tags_ai_task_id text references ai_task (id),
  drop constraint resource_summary_check,
  add constraint resource_summary_check check (length(summary) <= 300);

-- Skill 可以不传 ZIP，只给 GitHub 仓库地址；一个版本只有一种来源。
alter table resource_version
  add column github_url text check (github_url ~ '^https://github\.com/[^/]+/[^/]+' and length(github_url) <= 500),
  add constraint resource_version_one_source check (github_url is null or package is null);

-- 取用方式多一种：去 GitHub 下载。卡片上要数每个资源的取用次数。
alter table resource_use drop constraint resource_use_method_check;
alter table resource_use add constraint resource_use_method_check check (method in ('copy', 'form', 'download', 'github'));
create index resource_use_resource_idx on resource_use (resource_id);

-- 新的 AI 功能：用途标签归类
alter table ai_setting drop constraint ai_setting_feature_check;
alter table ai_setting add constraint ai_setting_feature_check check (feature in ('default', 'skill_info', 'prompt_vars', 'classify'));
alter table ai_task drop constraint ai_task_feature_check;
alter table ai_task add constraint ai_task_feature_check check (feature in ('skill_info', 'prompt_vars', 'classify'));
insert into ai_setting (feature) values ('classify');
