-- 0032 分享详情「使用示范」预置组件库与空闲生成管道（issue #202）。
-- 每个版本独立存一份校验后的精简结构化 JSON（demo_spec），浏览时零模型调用；
-- 用显式状态机 + 请求代次（demo_req_id）+ 退避重试防旧任务覆盖与无限重试；
-- 新上传的 ZIP Skill 可由浏览器附带一份限长脱敏纯文本（demo_context），示范定稿或跳过后立即清空。

alter table resource_version
  add column demo_spec jsonb,
  add column demo_status text not null default 'pending'
    check (demo_status in ('pending', 'ready', 'skipped', 'hidden', 'failed')),
  add column demo_ai_task_id text references ai_task (id),
  add column demo_req_id text,
  add column demo_attempts integer not null default 0 check (demo_attempts >= 0),
  add column demo_next_at timestamptz not null default now(),
  add column demo_context text check (demo_context is null or length(demo_context) <= 3000);

create index resource_version_demo_pending_idx
  on resource_version (demo_next_at)
  where demo_status = 'pending' and demo_req_id is null;

-- 新增后台 AI 功能：demo（使用示范），独立于成员交互队列和配额
alter table ai_setting drop constraint ai_setting_feature_check;
alter table ai_setting add constraint ai_setting_feature_check
  check (feature in ('default', 'skill_info', 'prompt_vars', 'classify', 'batch', 'wiki', 'demo'));

alter table ai_task drop constraint ai_task_feature_check;
alter table ai_task add constraint ai_task_feature_check
  check (feature in ('skill_info', 'prompt_vars', 'classify', 'batch', 'wiki', 'demo'));

insert into ai_setting (feature) values ('demo') on conflict do nothing;
