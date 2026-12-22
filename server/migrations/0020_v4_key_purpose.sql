-- 0020 Agent 密钥分用途（#134）：飞书 Agent 的密钥不能取 AI 任务（里面有没发布的正文），AI 助手的密钥也不能写问答、收录。
-- 已有的密钥都算飞书 Agent 的；AI 助手要重新生成一把。
alter table agent_key add column purpose text not null default 'feishu' check (purpose in ('feishu', 'ai'));
