-- 多维表格项目一次性导入的来源扩展与幂等引用。
alter table event_log drop constraint event_log_source_check;
alter table event_log add constraint event_log_source_check check (source in ('web', 'bot', 'feishu', 'system', 'script', 'debug', 'import'));

create table import_ref (
  source            text not null,
  source_table      text not null,
  source_record_id  text not null,
  target_object_type text not null check (target_object_type in ('project', 'milestone')),
  target_object_id  text not null,
  imported_at       timestamptz not null default now(),
  unique (source, source_table, source_record_id)
);

create index import_ref_target on import_ref (target_object_type, target_object_id);
