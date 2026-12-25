-- 在管理端固定网站成员、机器人密钥和同一飞书应用下负责人的 open_id 指纹。
-- 这些映射不通过网页或 Agent API 设置。没有绑定时拒绝写入和精选读取。
create table coach_binding (
  singleton boolean primary key default true check (singleton),
  key_id text not null unique references agent_key(id),
  owner_id text not null references member(id),
  reviewer_hash text not null check (reviewer_hash ~ '^[0-9a-f]{64}$')
);
create table coach_turn (
  qa_id text primary key references qa_entry(id),
  question_id text unique not null,
  owner_id text not null references member(id),
  asker_code text not null,
  asker_name text not null default '',
  conversation text not null,
  parent_id text not null default '',
  channel text not null check(channel in ('group','p2p')),
  delivery text not null default 'pending' check(delivery in ('pending','sent','uncertain','failed')),
  answered_at timestamptz,
  elapsed_ms integer,
  effort text not null default '',
  model_configured boolean not null default false,
  revision text not null default '',
  private boolean not null default true,
  recalled boolean not null default false,
  approved_at timestamptz,
  payload_hash text not null default '',
  approval_changed_at timestamptz,
  check(approved_at is null or (delivery='sent' and not recalled))
);
create index coach_turn_by_person on coach_turn(asker_code,qa_id);
create index coach_turn_by_thread on coach_turn(conversation,qa_id);
create index coach_turn_by_approval on coach_turn(approved_at desc) where approved_at is not null;
create table coach_card (
  message_id text primary key,
  qa_id text not null references coach_turn(qa_id),
  part integer not null check(part>=0),
  unique(qa_id,part)
);
-- 每张卡每种表情独立比较飞书事件时间，删除也是记录，避免晚来的旧事件复活。
create table coach_vote (
  message_id text not null references coach_card(message_id),
  emoji text not null check(emoji in ('THUMBSUP','HEART','Hundred','OK')),
  active boolean not null,
  action_at timestamptz not null,
  primary key(message_id,emoji)
);
create table coach_decision (
  qa_id text not null references coach_turn(qa_id),
  recorded_at timestamptz not null default clock_timestamp(),
  approved boolean not null,
  answer_hash text not null,
  reason text not null check(reason in ('reaction','recalled'))
);
create index coach_decision_history on coach_decision(qa_id,recorded_at);
-- 长问答不能因为旧长度约束永久卡在投递队列，旧 API 的请求长度规则保持原样。
alter table qa_entry drop constraint qa_entry_question_check, drop constraint qa_entry_answer_check;
alter table qa_entry add check (length(question) between 1 and 50000), add check (length(answer)<=120000);
