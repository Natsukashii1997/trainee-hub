-- 成员档案中的日志链接只保存地址，不抓取文档正文。
alter table app_user add column log_url text;
