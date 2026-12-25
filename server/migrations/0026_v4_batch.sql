-- 0026 新的 AI 功能：批量上传 Prompt 时给每条起标题、归用途标签（#176）
alter table ai_setting drop constraint ai_setting_feature_check;
alter table ai_setting add constraint ai_setting_feature_check check (feature in ('default', 'skill_info', 'prompt_vars', 'classify', 'batch', 'wiki'));
alter table ai_task drop constraint ai_task_feature_check;
alter table ai_task add constraint ai_task_feature_check check (feature in ('skill_info', 'prompt_vars', 'classify', 'batch', 'wiki'));
insert into ai_setting (feature) values ('batch');
