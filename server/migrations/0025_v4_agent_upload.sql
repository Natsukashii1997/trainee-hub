-- 0025 在飞书里直接上传 Prompt（#166）。
-- 本人在对话里说「上传这个 Prompt」，Agent 直接替他上架，不经过「待确认」。留在收录表里，好查是哪条消息、谁提取的，同一条也不会传两遍。
-- 规则和本人在网站上传一样：介绍、效果样例选填；从飞书收录别人的仍按原来的严。
alter table capture add column direct boolean not null default false;
alter table capture add constraint capture_direct_done check (not direct or (status = 'confirmed' and resource_id is not null));
