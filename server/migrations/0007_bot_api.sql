-- 0007 机器人接口最小版（亚古兽，issue #17；PRD v2.1 第 4.2、4.3、13、14、15.5 节）。
-- 编号取 0007，避开并行开放 PR 使用的 0005、0006。
-- 新增：bot_client（接入方与密钥，只存哈希）、qa_record（答疑记录，三组状态分开存）、
--       qa_answer（各版答案草稿与产出留痕，原答案不覆盖）、qa_receipt（送达与核对回执）。

-- 1. 机器人接入方与密钥：只存密钥的 SHA-256 哈希，不存明文；每个接入方同时最多一把未吊销密钥
create table bot_client (
  id             text primary key default gen_random_uuid()::text,
  client_key     text not null check (btrim(client_key) <> ''),
  name           text not null check (btrim(name) <> ''),
  key_hash       text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  scopes         text[] not null default '{}'
    check (scopes <@ array['context:read', 'qa:write', 'receipts:write']::text[]),
  member_ids     text[],                                    -- 可空：null 表示不限成员；非空表示仅限名单内成员
  issued_by      text not null references app_user (id),
  issued_at      timestamptz not null default now(),
  revoked_by     text references app_user (id),
  revoked_at     timestamptz,
  last_called_at timestamptz,
  check ((revoked_by is null) = (revoked_at is null)),
  check (member_ids is null or cardinality(member_ids) > 0)
);
create unique index bot_client_one_active on bot_client (client_key) where revoked_at is null;

-- 2. 答疑记录（PRD 4.3、13）：答案、归档、送达三组状态分开存、互不推导；来源段落 ID 为幂等键
create table qa_record (
  id                      text primary key default gen_random_uuid()::text,
  asker_id                text not null references app_user (id),
  question                text not null check (btrim(question) <> ''),
  source_url              text not null check (btrim(source_url) <> ''),
  source_block_id         text not null unique check (btrim(source_block_id) <> ''),
  related_type            text check (related_type in ('project', 'milestone', 'task')),
  related_id              text,
  answer_status           text not null default 'drafting'
    check (answer_status in ('drafting', 'pending_review', 'approved', 'needs_revision', 'rejected')),
  reviewed_by             text references app_user (id),
  reviewed_at             timestamptz,
  review_note             text,
  archive_status          text not null default 'unproposed'
    check (archive_status in ('unproposed', 'pending', 'archived', 'excluded')),
  topic                   text,
  delivery_status         text not null default 'unsent'
    check (delivery_status in ('unsent', 'sent_unverified', 'verified', 'failed')),
  delivered_at            timestamptz,
  delivery_verified_at    timestamptz,
  delivery_failure_reason text,
  delivery_external_ref   text,
  current_delivery_receipt_id text,
  created_by              text references app_user (id),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  check ((related_type is null) = (related_id is null)),
  check ((reviewed_by is null) = (reviewed_at is null)),
  check (delivery_status <> 'failed' or coalesce(btrim(delivery_failure_reason), '') <> '')
);
create index qa_record_asker on qa_record (asker_id, created_at);

-- 3. 答案各版本与产出留痕（PRD 15.5）：原答案不覆盖；执行方必填，数据库层兜底拦截缺执行方
create table qa_answer (
  id            text primary key default gen_random_uuid()::text,
  qa_id         text not null references qa_record (id) on delete cascade,
  version       integer not null check (version >= 1),
  content       text not null check (btrim(content) <> ''),
  executor      text not null check (btrim(executor) <> ''),
  access_mode   text not null check (access_mode in ('本机 CLI', '官方 API', '网页桥', 'Hermes 派单', 'MCP 开放', '人工')),
  model         text,
  generated_at  timestamptz not null,
  reviewed_by   text references app_user (id),
  reviewed_at   timestamptz,
  bot_client_id text references bot_client (id),
  created_by    text references app_user (id),
  created_at    timestamptz not null default now(),
  unique (qa_id, version),
  check ((reviewed_by is null) = (reviewed_at is null))
);
create index qa_answer_qa on qa_answer (qa_id, version);

-- 4. 送达与核对回执（PRD 4.2 C26、14）：记录每次写回，强制按 (qa_id, idempotency_key) 去重，核对/失败绑定发送尝试
create table qa_receipt (
  id                text primary key default gen_random_uuid()::text,
  qa_id             text not null references qa_record (id) on delete cascade,
  idempotency_key   text not null check (btrim(idempotency_key) <> ''),
  status            text not null check (status in ('sent_unverified', 'verified', 'failed')),
  target_receipt_id text references qa_receipt (id),
  external_ref      text,
  failure_reason    text,
  detail            text,
  reported_at       timestamptz not null default now(),
  bot_client_id     text references bot_client (id),
  created_by        text references app_user (id),
  created_at        timestamptz not null default now(),
  unique (qa_id, idempotency_key),
  check (status <> 'failed' or coalesce(btrim(failure_reason), '') <> '')
);
create index qa_receipt_qa on qa_receipt (qa_id, created_at);
alter table qa_record
  add constraint qa_record_current_delivery_receipt_fk
  foreign key (current_delivery_receipt_id) references qa_receipt (id);
