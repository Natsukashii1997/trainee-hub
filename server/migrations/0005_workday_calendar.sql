-- 工作日日历（issue #21，PRD 第 13 节、下篇 R2）：法定假期与调休例外。
-- 默认周一到周五是工作日、周末休息，本表只存例外；同一天只有一条（date 主键）。
create table workday_calendar (
  date       date primary key,
  is_workday boolean not null,
  name       text not null check (btrim(name) <> ''),
  is_sample  boolean not null default false,
  updated_by text references app_user (id),
  updated_at timestamptz not null default now()
);
