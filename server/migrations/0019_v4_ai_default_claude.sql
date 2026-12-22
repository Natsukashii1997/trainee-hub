-- 0019 默认执行方改成 Claude（常浩 2026-12-22）。只改没人在管理页动过的初始值。
update ai_setting set executor = 'claude', updated_at = now() where feature = 'default' and updated_by is null;
