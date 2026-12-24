-- 知识库的文档以前会越切越碎（#170）。改好以后不等当晚，启动时先重扫一次，把切碎的并回去
update wiki_scan set finished_at = finished_at - interval '1 day' where ok;
