-- 0016 v4.0 知识库只同步配置里指定的一个空间（PRD v4.0 第 5.3 节，常浩 2026-12-22 定；issue #127）。
-- 不再按「全员可见」挑空间，这两个计数没用了。
alter table knowledge_sync drop column seen_spaces, drop column public_spaces;
