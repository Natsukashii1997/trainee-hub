// 机械邪龙兽的四张表：问答记录、未解决问题、知识与能力优化、标准评测（issue #160）。
// 存在本机的 SQLite 里，只有这台电脑的当前用户能读。提问人的飞书编号只留着补答用，不返回给别人。
import { chmodSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const KINDS = ['知识缺失', '口径冲突', '方法不足', '检索或工具错误', '待判断'] as const;
export type IssueStatus = '待确认' | '已确认' | '已关闭' | '已归并';
type Row = Record<string, string | number | null>;

export interface NewIssue { question: string; background: string; kind: string; checked: string[]; gap: string; ownerHint: string; chat: string; asker: string; messageId: string }
export interface Waiting { id: string; at: string; question: string; chat: string; asker: string; unionId: string; model: string; messageId: string; thread: string }
export interface NewAnswer { externalId: string; question: string; answer: string; state: string; sources: { title: string; url: string }[]; chat: string; asker: string; messageId?: string; thread?: string }

const SCHEMA = `
create table if not exists pending (id text primary key, at text not null, question text not null, chat text not null, asker text not null, union_id text not null, model text not null);
create table if not exists notices (key text primary key, at text not null);
create table if not exists meta (key text primary key, value text not null);
create table if not exists outbox (id integer primary key, path text not null, body text not null);
create table if not exists qa (
  id integer primary key, external_id text not null unique, at text not null, question text not null, answer text not null, state text not null,
  sources text not null default '[]', feedback text, chat text not null, asker text not null);
create table if not exists issues (
  id integer primary key, at text not null, question text not null, norm text not null, background text not null, kind text not null, checked text not null default '[]',
  gap text not null, owner_hint text not null, status text not null default '待确认', times integer not null default 1, merged_into integer references issues(id),
  answer text, scope text, sources text not null default '[]', confirmed_at text);
create table if not exists askers (
  issue_id integer not null references issues(id), chat text not null, asker text not null, message_id text not null, at text not null, replied_at text,
  primary key (issue_id, chat, asker));
create table if not exists improvements (
  id integer primary key, at text not null, cause text not null, suggestion text not null, issue_ids text not null default '[]', status text not null default '待审核');
create table if not exists evals (
  id integer primary key, at text not null, run text not null, case_id text not null, question text not null, expect text not null, answer text not null, passed integer not null, seconds real not null, note text not null default '');
`;

/** 后来加的列：触发的飞书消息、所在话题、机器人回的是哪几条、上次看到的表情是什么意思、他开口说的是有用还是没用 */
const ADDED: Record<string, string[]> = {
  pending: ["message_id text not null default ''", "thread text not null default ''"],
  qa: ["message_id text not null default ''", "thread text not null default ''", "replies text not null default '[]'", "reacted text not null default ''", "spoken text not null default ''"],
};

/** 比较两句话是不是一个意思用：去掉标点、空白、客套词 */
export const normalize = (s: string) => s.toLowerCase().normalize('NFKC').replace(/请问|一下|我想问|麻烦|怎么样|呢|吗|啊|的/g, '').replace(/[^\p{L}\p{N}]/gu, '');
export function similarity(a: string, b: string): number {
  const grams = (s: string) => new Set(Array.from({ length: Math.max(s.length - 1, 1) }, (_, i) => s.slice(i, i + 2)));
  const x = grams(a);
  const y = grams(b);
  const both = [...x].filter(g => y.has(g)).length;
  return both / (x.size + y.size - both);
}

export function openStore(home: string, now: () => Date = () => new Date()) {
  const file = home === ':memory:' ? home : join(home, 'coach.db');
  if (file !== home) mkdirSync(home, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  if (file !== home) chmodSync(file, 0o600);
  db.exec('pragma busy_timeout = 5000');
  db.exec(SCHEMA);
  for (const [table, columns] of Object.entries(ADDED)) {
    const has = new Set(db.prepare(`pragma table_info(${table})`).all().map(c => c.name));
    for (const c of columns.filter(x => !has.has(x.split(' ')[0]))) {
      db.exec(`alter table ${table} add column ${c}`);
      // 能点表情之前的反馈都是说的
      if (c.startsWith('spoken ')) db.exec("update qa set spoken = feedback where feedback is not null");
    }
  }
  const at = () => now().toISOString();
  const all = (sql: string, ...p: (string | number | null)[]) => db.prepare(sql).all(...p) as Row[];
  const one = (sql: string, ...p: (string | number | null)[]) => db.prepare(sql).get(...p) as Row | undefined;
  const run = (sql: string, ...p: (string | number | null)[]) => db.prepare(sql).run(...p);
  const issue = (id: number) => {
    const r = one('select * from issues where id = ?', id);
    if (!r) throw new Error(`没有 ${id} 号问题`);
    return r;
  };
  const alike = (norm: string, except = 0) => all("select id, question, norm, status from issues where id <> ? and status <> '已关闭'", except)
    .map(r => ({ id: r.id, question: r.question, status: r.status, like: similarity(norm, String(r.norm)) }))
    .filter(r => r.like >= 0.35).sort((a, b) => b.like - a.like).slice(0, 3)
    .map(r => ({ ...r, like: Math.round(r.like * 100) / 100 }));

  return {
    close: () => db.close(),

    /** 一字不差的重复直接并到原来那条、次数加一；只是相似的只提示「可能相关」，归并要负责人定（答疑规范 7.3） */
    addIssue(n: NewIssue) {
      const norm = normalize(n.question);
      const same = one("select id from issues where norm = ? and status in ('待确认', '已确认') order by id limit 1", norm);
      let id = Number(same?.id ?? 0);
      if (id) run('update issues set times = times + 1 where id = ?', id);
      else {
        id = Number(run('insert into issues (at, question, norm, background, kind, checked, gap, owner_hint) values (?,?,?,?,?,?,?,?)',
          at(), n.question, norm, n.background, n.kind, JSON.stringify(n.checked), n.gap, n.ownerHint).lastInsertRowid);
      }
      if (n.chat && n.asker) run('insert into askers (issue_id, chat, asker, message_id, at) values (?,?,?,?,?) on conflict do update set message_id = excluded.message_id, at = excluded.at, replied_at = null', id, n.chat, n.asker, n.messageId, at());
      const r = issue(id);
      return { id, repeated: Boolean(same), times: r.times, status: r.status, answer: r.answer, maybeRelated: alike(norm, id) };
    },
    /** 提问人看自己提过的 */
    mine: (asker: string) => all('select i.id, i.at, i.question, i.status, i.answer, i.scope, i.sources from issues i join askers a on a.issue_id = i.id where a.asker = ? group by i.id order by i.id desc limit 20', asker),
    /** 负责人看全部；不带提问人 */
    list: (status = '') => all(`select id, at, question, background, kind, checked, gap, owner_hint, status, times, answer, scope from issues ${status ? 'where status = ?' : ''} order by status = '待确认' desc, times desc, id desc limit 50`, ...(status ? [status] : []))
      .map(r => ({ ...r, maybeRelated: r.status === '待确认' ? alike(normalize(String(r.question)), Number(r.id)) : [] })),
    confirm(id: number, answer: string, scope: string, sources: string[]) {
      issue(id);
      run("update issues set status = '已确认', answer = ?, scope = ?, sources = ?, confirmed_at = ?, merged_into = null where id = ?", answer, scope, JSON.stringify(sources), at(), id);
      return issue(id);
    },
    closeIssue(id: number) {
      issue(id);
      run("update issues set status = '已关闭' where id = ?", id);
    },
    merge(id: number, into: number) {
      if (id === into) throw new Error('不能并到自己');
      const target = issue(into);
      if (target.status === '已归并' || target.status === '已关闭') throw new Error(`${into} 号${target.status}，不能往里并`);
      const from = issue(id);
      run('insert or ignore into askers (issue_id, chat, asker, message_id, at, replied_at) select ?, chat, asker, message_id, at, replied_at from askers where issue_id = ?', into, id);
      run('update issues set times = times + ? where id = ?', Number(from.times), into);
      run("update issues set status = '已归并', merged_into = ? where id = ?", into, id);
    },
    /** 确认过、还没补答的提问人 */
    waiting: (id: number) => all('select chat, asker, message_id from askers where issue_id = ? and replied_at is null', id),
    replied: (id: number, chat: string, asker: string) => { run('update askers set replied_at = ? where issue_id = ? and chat = ? and asker = ?', at(), id, chat, asker); },
    issue,
    /** 负责人确认过的答案，也参与检索（第三层：经审核的问答） */
    confirmed(terms: string[]) {
      return all("select id, question, answer, scope, sources, confirmed_at from issues where status = '已确认'")
        .map(r => ({ ...r, hit: terms.filter(t => `${r.question}${r.answer}`.toLowerCase().includes(t)).length })).filter(r => r.hit && r.hit >= terms.length / 2)
        .sort((a, b) => b.hit - a.hit).slice(0, 3).map(({ hit: _, ...r }) => r);
    },

    record(n: NewAnswer) {
      run(`insert into qa (external_id, at, question, answer, state, sources, chat, asker, message_id, thread) values (?,?,?,?,?,?,?,?,?,?)
        on conflict(external_id) do update set question = excluded.question, answer = excluded.answer, state = excluded.state, sources = excluded.sources`,
      n.externalId, at(), n.question, n.answer, n.state, JSON.stringify(n.sources), n.chat, n.asker, n.messageId ?? '', n.thread ?? '');
    },
    /** 网站上要补这一问时用 */
    answer(externalId: string) {
      const r = one('select * from qa where external_id = ?', externalId);
      return r && { externalId, question: String(r.question), answer: String(r.answer), sources: JSON.parse(String(r.sources)) as unknown, askerOpenId: String(r.asker), askedAt: String(r.at) };
    },
    answeredWith: (text: string) => Boolean(one('select 1 from qa where answer = ?', text)),
    /** 要记、但还没答完的 */
    expect(w: Waiting) {
      run('insert or replace into pending (id, at, question, chat, asker, union_id, model, message_id, thread) values (?,?,?,?,?,?,?,?,?)', w.id, w.at, w.question, w.chat, w.asker, w.unionId, w.model, w.messageId, w.thread);
    },
    /** 认出是哪条飞书消息时，这一问可能还在等答案，也可能已经收下了 */
    located(id: string, messageId: string, thread: string, unionId: string) {
      run('update pending set message_id = ?, thread = ?, union_id = ? where id = ?', messageId, thread, unionId, id);
      run('update qa set message_id = ?, thread = ? where external_id = ?', messageId, thread, id);
    },
    unanswered(): Waiting[] {
      return all('select * from pending order by at').map(r => ({ id: String(r.id), at: String(r.at), question: String(r.question), chat: String(r.chat), asker: String(r.asker), unionId: String(r.union_id), model: String(r.model), messageId: String(r.message_id), thread: String(r.thread) }));
    },
    answered(id: string) { run('delete from pending where id = ?', id); },
    /** 一天没等到答案就不要了；先收过一遍再清 */
    expire() { run('delete from pending where at < ?', new Date(now().getTime() - 86_400_000).toISOString()); },
    /** said 是他最近收到的那条回复：和最近一条记录对不上，说明那一条没进记录，不把反馈算到更早的头上 */
    feedback(chat: string, asker: string, useful: boolean, said: string) {
      const last = one('select id, external_id, answer from qa where chat = ? and asker = ? order by id desc limit 1', chat, asker);
      if (!last || last.answer !== said) throw new Error('刚才那条回答没有进问答记录，这次反馈没有记');
      const verdict = useful ? '有用' : '没用';
      run('update qa set feedback = ?, spoken = ? where id = ?', verdict, verdict, Number(last.id));
      return last;
    },

    /** 这个时间之后的、知道是哪条飞书消息的问答，新的在前 */
    reactable: (since: string) => all("select id, external_id, at, chat, thread, message_id, replies, reacted, feedback, spoken from qa where at >= ? and message_id <> '' order by id desc", since)
      .map(r => ({ id: Number(r.id), externalId: String(r.external_id), at: String(r.at), chat: String(r.chat), thread: String(r.thread), messageId: String(r.message_id), replies: JSON.parse(String(r.replies)) as string[], reacted: String(r.reacted), feedback: String(r.feedback ?? ''), spoken: String(r.spoken) })),
    repliedWith(id: number, replies: string[]) { run('update qa set replies = ? where id = ?', JSON.stringify(replies), id); },
    /** 表情变了：反馈跟着改，和要发给网站的一起存，中途退出也不会只做一半 */
    react(id: number, verdict: string, feedback: string, toSite: false | { externalId: string; feedback: string | null }) {
      db.exec('begin immediate');
      try {
        run('update qa set reacted = ?, feedback = ? where id = ?', verdict, feedback || null, id);
        if (toSite) run('insert into outbox (path, body) values (?,?)', '/qa/feedback', JSON.stringify(toSite));
        db.exec('commit');
      } catch (e) {
        db.exec('rollback');
        throw e;
      }
    },
    meta: (key: string) => String(one('select value from meta where key = ?', key)?.value ?? ''),
    setMeta(key: string, value: string) { run('insert or replace into meta (key, value) values (?,?)', key, value); },

    /** 待发给网站的：先记下，发成功才删 */
    queue(path: string, body: unknown) { run('insert into outbox (path, body) values (?,?)', path, JSON.stringify(body)); },
    outbox: () => all('select id, path, body from outbox order by id').map(r => ({ id: Number(r.id), path: String(r.path), body: JSON.parse(String(r.body)) as Row })),
    sent(id: number) { run('delete from outbox where id = ?', id); },
    /** 还有几条没发，最早一条是什么时候答的 */
    backlog() {
      const r = one("select count(*) as n, min(q.at) as since from outbox o left join qa q on q.external_id = json_extract(o.body, '$.externalId')");
      return { unsent: Number(r?.n), since: String(r?.since ?? '') };
    },
    noticed: (key: string) => Boolean(one('select 1 from notices where key = ?', key)),
    notice(key: string) { run('insert or ignore into notices (key, at) values (?,?)', key, at()); },

    addImprovement(cause: string, suggestion: string, issueIds: number[]) {
      return Number(run('insert into improvements (at, cause, suggestion, issue_ids) values (?,?,?,?)', at(), cause, suggestion, JSON.stringify(issueIds)).lastInsertRowid);
    },
    setImprovement(id: number, status: string) {
      if (!run('update improvements set status = ? where id = ?', status, id).changes) throw new Error(`没有 ${id} 号优化建议`);
    },
    review(days: number) {
      const since = new Date(now().getTime() - days * 86_400_000).toISOString();
      return {
        answers: all('select state, count(*) as n from qa where at >= ? group by state', since),
        useless: all("select question, answer, state from qa where at >= ? and feedback = '没用' order by id desc limit 20", since),
        issues: all('select kind, status, count(*) as n, sum(times) as times from issues where at >= ? group by kind, status', since),
        repeated: all('select id, question, kind, times, status from issues where times > 1 order by times desc limit 10'),
        improvements: all("select id, at, cause, suggestion, issue_ids, status from improvements where status in ('待审核', '已采纳') order by id desc limit 20"),
        lastEval: all('select case_id, question, passed, seconds, note from evals where run = (select run from evals order by id desc limit 1)'),
      };
    },
    addEval(run_: string, e: { id: string; question: string; expect: string; answer: string; passed: boolean; seconds: number; note: string }) {
      run('insert into evals (at, run, case_id, question, expect, answer, passed, seconds, note) values (?,?,?,?,?,?,?,?,?)', at(), run_, e.id, e.question, e.expect, e.answer, e.passed ? 1 : 0, e.seconds, e.note);
    },
  };
}
export type Store = ReturnType<typeof openStore>;
