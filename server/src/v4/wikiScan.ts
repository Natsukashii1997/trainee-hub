// 知识库的来源（PRD v4.0 第 5.3 节）：每晚扫一遍飞书知识库，新增、改动、删除的文档变成原料，由 wikiAuto.ts 派给 AI 更新页面（常浩 2026-12-24 定）。
// 读飞书用机械邪龙兽那一套（coach/kb.ts）：文档、文档里的表格、多维表格、电子表格都转成文字；没变的文档不重读。
// 长文档按标题切成几段，每段一份原料：改了一个产品的价格，只重新整理那一段。
import type pg from 'pg';
import { type Doc, type Index, type Source, statusOf, sync } from '../coach/kb.ts';
import { jsonOf } from './input.ts';
import { tx } from './resources.ts';
import { type WikiClient, WikiError } from './wiki.ts';
import { GONE, WIKI_LOCK } from './wikiAuto.ts';
import { drawnFrom, finder, linesOf } from './wikiDiff.ts';

/** 每晚几点扫（北京时间） */
const SCAN_HOUR = 22;
const RETRY_MS = 3600_000;
const DAY_MS = 86400_000;
const BEIJING_MS = 8 * 3600_000;
/** 一段大约多少字。多维表格一条记录讲一件事，切细一些 */
const PART_SIZE = 6000;
const RECORD_SIZE = 1200;
/** 没有标题的长内容，到这么长就切开 */
const PART_MAX = 12000;
/** 文档开头写明整篇已废止。表格里某一条记录的状态不算 */
const isDead = (d: Doc) => d.kind === 'docx' && statusOf(d.body.slice(0, 1000)) === '已废止';
/** 除了标题还有多少字。整篇不到 MIN_BODY 的是目录页，只有一句「先看哪一篇」，不收（2026-12-24 看过：全库 26 篇，都是这种）。以前收过、现在改短的照收 */
const bodySize = (s: string) => linesOf(s).filter(l => !/^#{1,6} /.test(l)).join('').length;
const MIN_BODY = 80;

const NO_SHEET = '[内嵌电子表格，内容要打开原文看]';

export interface Part { key: string; text: string }
type Section = Part & { at: string };

/** 按标题切成一节一节（key 是标题），重名的标题加编号，太长的再按行切。at 是上级标题 */
function sectionsOf(body: string): Section[] {
  const out: Section[] = [];
  const trail: { level: number; title: string }[] = [];
  const used = new Set<string>();
  const open = (title: string, at: string) => {
    const name = title.slice(0, 180).toWellFormed();
    let key = name;
    for (let n = 2; used.has(key); n++) key = `${name} #${n}`;
    used.add(key);
    out.push({ key, at, text: '' });
  };
  open('', '');
  for (const line of body.split('\n').flatMap(l => l.match(new RegExp(`.{1,${PART_MAX}}`, 'gu')) ?? [''])) {
    const h = /^(#{1,6}) (.+)/.exec(line);
    if (h) {
      while (trail.length && trail.at(-1)!.level >= h[1].length) trail.pop();
      open(h[2].trim(), trail.map(t => t.title).join(' › '));
      trail.push({ level: h[1].length, title: h[2].trim() });
    } else if (out.at(-1)!.text.length + line.length > PART_MAX) {
      open(trail.at(-1)?.title ?? '', trail.map(t => t.title).join(' › '));
    }
    out.at(-1)!.text += `${line}\n`;
  }
  // 只有标题的一节（下面直接是小标题）跟下一节放在一起
  const kept: Section[] = [];
  let head: Section | null = null;
  for (const s of out.filter(x => x.text.trim())) {
    const joined: Section = head ? { key: s.key, at: head.at, text: head.text + s.text } : s;
    if (bodySize(s.text)) kept.push(joined);
    head = bodySize(s.text) ? null : joined;
  }
  return kept;
}

/** 一段开头的两行（标题和正文第一行）。重名的标题前面插进一节，编号会错开，靠它认出还是原来那一段 */
const headOf = (text: string) => linesOf(text.replace(/^（所在章节：.*）\n/, '')).slice(0, 2).join('\n');
/** 小节拼到差不多长再切。known 是上次的各段：照旧从那里切，前面加了字不会让后面几段跟着变 */
export function split(body: string, size: number, known: readonly Part[] = []): Part[] {
  const cuts = new Set(known.flatMap(p => [p.key, headOf(p.text)]));
  const parts: Part[] = [];
  for (const s of sectionsOf(body)) {
    const last = parts.at(-1);
    if (last && !cuts.has(s.key) && !cuts.has(headOf(s.text)) && last.text.length + s.text.length <= size) last.text += s.text;
    else parts.push({ key: s.key, text: `${s.at ? `（所在章节：${s.at}）\n` : ''}${s.text}` });
  }
  return parts.map(p => ({ ...p, text: p.text.trim() }));
}

/** 旧的这一段是不是还在新的里面：只看它独有的行，表格里各条记录写得很像，不能算数。没有独有的行，就要整段都在 */
function survives(r: Row, all: Row[]): (now: string) => boolean {
  const lines = linesOf(r.content);
  const others = new Set(all.filter(x => x !== r).flatMap(x => linesOf(x.content)));
  const own = lines.filter(l => !others.has(l));
  return now => {
    const has = new Set(linesOf(now));
    return own.length ? own.filter(l => has.has(l)).length / own.length >= 0.5 : lines.every(l => has.has(l));
  };
}
/** 库里存不了的字符：NUL 去掉，从中间截断的表情换成「�」 */
const clean = (s: string) => s.replaceAll('\0', '').toWellFormed();

/** before 是 AI 已经看过的内容 */
type Row = { id: string; doc_id: string; part: string; title: string; url: string; place: string; content: string; before: string };

/** 把扫到的内容对到原料上：有新说法、有删改的重新排队，没了的作废。was 是上次扫到的。返回有几篇文档有变化 */
async function takeDocs(c: pg.PoolClient, index: Index, was: Index | null, owner: string): Promise<{ docs: number; changed: number }> {
  // 收活时也在改原料和来源关系：排队来，拿到锁以后再读，读到的才是新的
  await c.query('select pg_advisory_xact_lock($1)', [WIKI_LOCK]);
  const { rows } = await c.query<Row>('select id, doc_id, part, title, url, place, content, before from wiki_source where doc_id is not null order by id for update');
  const before = Map.groupBy(rows, r => r.doc_id);
  const used = new Set((await c.query<{ id: string }>('select distinct s.doc_id as id from wiki_page_source ps join wiki_source s on s.id = ps.source_id where s.doc_id is not null')).rows.map(r => r.id));
  const alive = [...before].filter(([, old]) => old.some(r => !r.content.endsWith(GONE))).map(([id]) => id);
  // 同一篇文档的快捷方式只收一次；写明已废止的不收
  const docs = new Map<string, Doc>();
  for (const d of index.docs) if (d.docToken && !isDead(d) && bodySize(d.body) >= (alive.includes(d.docToken) ? 1 : MIN_BODY) && !docs.has(d.docToken)) docs.set(d.docToken, d);
  const missing = alive.filter(id => !docs.has(id));
  // 一下子少了一大半，多半是权限或配置出了问题，不能当成都删了
  if (alive.length >= 10 && missing.length > alive.length / 2) throw new WikiError(`这次有 ${missing.length} 篇以前收过的文档读不到了，超过一半，先不动知识库。请检查应用的权限和知识库编号`);

  let changed = 0;
  /** 各篇文档里没了的行 */
  const vanished = new Map<string, string[]>();
  const lose = (id: string, now: string) => {
    const has = new Set(linesOf(now));
    const lost = before.get(id)!.filter(r => !r.content.endsWith(GONE)).flatMap(r => linesOf(r.content)).filter(l => !has.has(l));
    if (lost.length) vanished.set(id, lost);
  };
  for (const [docId, d] of docs) {
    const had = before.get(docId) ?? [];
    const old = new Set(had);
    const parts = split(clean(d.body), d.kind === 'bitable' ? RECORD_SIZE : PART_SIZE, had.map(r => ({ key: r.part, text: r.content })));
    const stays = new Map(had.map(r => [r, survives(r, had)]));
    const match = new Map<Part, Row>();
    const pair = (same: (p: Part, r: Row) => boolean) => {
      for (const p of parts) {
        const r = match.has(p) ? undefined : [...old].find(x => same(p, x));
        if (r) { match.set(p, r); old.delete(r); }
      }
    };
    // 先认内容，再认标题：重名的标题按出现的先后编号，前面插进一节就全错开了
    pair((p, r) => r.content === p.text);
    pair((p, r) => r.part === p.key && stays.get(r)!(p.text));
    pair((p, r) => stays.get(r)!(p.text));
    pair((p, r) => r.part === p.key);

    const now = new Set(parts.flatMap(p => linesOf(p.text)));
    const known = new Set(had.filter(r => !r.content.endsWith(GONE)).flatMap(r => linesOf(r.before)));
    // 内容变了、文档的修改时间却没变（只改了嵌在里面的表格）：按今天算
    const last = was?.docs.find(x => x.docToken === docId);
    const editedAt = last && last.editedAt === d.editedAt && last.body !== d.body ? new Date().toISOString() : d.editedAt;
    // 并进来的几段，AI 看过的内容也并过来：里面改掉的说法不会漏
    const merged = new Map<Part, Row[]>();
    for (const r of old) {
      const into = parts.find(p => stays.get(r)!(p.text));
      if (into) merged.set(into, [...(merged.get(into) ?? []), r]);
    }
    let touched = false;
    for (const p of parts) {
      const r = match.get(p);
      const values = [clean(d.title).slice(0, 200).toWellFormed() || '未命名', d.url, clean(d.path.join(' / ')).slice(0, 500).toWellFormed(), p.key, p.text, editedAt];
      const lines = linesOf(p.text);
      const from = merged.get(p) ?? [];
      // 从别的段切出来的，AI 看过的那些行不算新的
      const seen = r ? [r.before, ...from.map(x => x.before)].filter(Boolean).join('\n') : lines.filter(l => known.has(l)).join('\n');
      const seenLines = linesOf(seen);
      const has = new Set(seenLines);
      const quiet = seenLines.length > 0 && !has.has(GONE) && lines.every(l => has.has(l)) && seenLines.every(l => now.has(l));
      let id = r?.id;
      if (!r) {
        id = (await c.query<{ id: string }>('insert into wiki_source (title, url, place, part, content, edited_at, doc_id, added_by, before, status) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id', [...values, docId, owner, seen, quiet ? 'done' : 'waiting'])).rows[0].id;
        touched ||= !quiet;
      } else {
        const same = r.content === p.text;
        touched ||= !same && !quiet;
        // 只改了名字、挪了目录、重新分段的不算新说法，日期不动。正在整理的先不打断：做完时发现内容变了，会拿新的再来一次
        if (!same || seen !== r.before || r.title !== values[0] || r.url !== d.url || r.place !== values[2] || r.part !== p.key) {
          await c.query(
            `update wiki_source set title = $1, url = $2, place = $3, part = $4, content = $5, before = $9, edited_at = case when $8 then edited_at else $6 end,
                    status = case when $8 or status = 'running' then status else 'waiting' end, score = case when $8 then score else 0 end, next_at = case when $8 then next_at else now() end, note = case when $8 then note else '' end
              where id = $7`, [...values, r.id, same || quiet, seen]);
        }
      }
      // 并进来的几段：用过它们的页面改记到这一段
      for (const x of from) {
        touched ||= !quiet;
        await c.query('insert into wiki_page_source (page_id, source_id) select page_id, $2 from wiki_page_source where source_id = $1 on conflict do nothing', [x.id, id]);
        await remove(c, x);
      }
    }
    for (const r of old) {
      if ([...merged.values()].flat().includes(r)) continue;
      touched ||= !r.content.endsWith(GONE);
      await drop(c, r, used.has(docId));
    }
    if (had.length) lose(docId, [...now].join('\n'));
    if (touched) changed++;
  }
  for (const id of missing) {
    for (const r of before.get(id)!) await drop(c, r, used.has(id));
    lose(id, '');
    changed++;
  }
  for (const [id, lines] of vanished) if (used.has(id)) await follow(c, id, lines);
  return { docs: docs.size, changed };
}

/** 没了的一段：这篇文档有页面用过，就写明作废，再查哪些页面要改；没有的直接删掉 */
async function drop(c: pg.PoolClient, r: Row, used: boolean) {
  if (!used) return void await remove(c, r);
  if (r.content.endsWith(GONE)) return void await c.query('update wiki_source set part = $2 where id = $1', [r.id, `已作废 ${r.id}`]);
  await c.query(
    `update wiki_source set part = $3, content = left(content, 39000) || $2, before = case when before = '' then content else before end,
            status = case when status = 'running' then status else 'waiting' end, score = 0, next_at = now(), note = '' where id = $1`, [r.id, `\n\n${GONE}`, `已作废 ${r.id}`]);
}
async function remove(c: pg.PoolClient, r: Row) {
  await c.query('delete from wiki_page_source where source_id = $1', [r.id]);
  await c.query('delete from wiki_source where id = $1', [r.id]);
}

/** 从这篇没了的内容，原样挪进了别的文档：主要靠它写的页面，把那一篇也记成来源。以后那边改了、删了才找得到这些页面 */
async function follow(c: pg.PoolClient, docId: string, lines: string[]) {
  const gone = new Set(lines);
  const { rows: others } = await c.query<{ id: string; content: string }>(`select id, content from wiki_source where doc_id <> $1 and right(content, ${GONE.length}) <> '${GONE}'`, [docId]);
  const targets = others.map(o => ({ id: o.id, lines: linesOf(o.content).filter(l => gone.has(l)) })).filter(t => t.lines.length);
  if (!targets.length) return;
  const { rows: pages } = await c.query<{ id: string; content: string }>(
    'select id, content from wiki_page where id in (select ps.page_id from wiki_page_source ps join wiki_source s on s.id = ps.source_id where s.doc_id = $1)', [docId]);
  for (const t of targets) {
    const find = finder(t.lines);
    for (const p of pages) if (drawnFrom(p.content, find) >= 0.3) await c.query('insert into wiki_page_source (page_id, source_id) values ($1, $2) on conflict do nothing', [p.id, t.id]);
  }
}

/** 应用没权限看的子目录跳过，其余照常收；最外层就看不到的，说明没被加进这个知识库，整次不扫。closed 记下跳过了哪几个，sheets 记下哪些是电子表格 */
function walker(wiki: WikiClient) {
  const titles = new Map<string, string>();
  const closed: string[] = [];
  const sheets = new Set<string>();
  const children = async (space: string, parent: string) => {
    try {
      const nodes = await wiki.children(space, parent);
      for (const n of nodes) {
        titles.set(n.token, n.title);
        if (n.kind === 'sheet') sheets.add(n.title);
      }
      return nodes;
    } catch (e) {
      if (!(e instanceof WikiError && e.denied)) throw e;
      if (!parent) throw new WikiError('飞书应用还没被加进这个知识库');
      closed.push(titles.get(parent) || '未命名');
      return [];
    }
  };
  return { wiki: { ...wiki, children }, closed, sheets };
}

/** 没读到的，分清是哪一种，写明是哪几篇 */
function messageOf(index: Index, closed: string[], sheets: ReadonlySet<string>): string {
  const { failed } = index;
  const nameOf = (f: string) => f.slice(0, f.lastIndexOf('：'));
  const names = (list: string[]) => list.map(nameOf).join('、');
  const locked = failed.filter(f => f.includes('99991672'));
  const deleted = failed.filter(f => f.includes('1770003'));
  // 文档里嵌的表格读不到时，正文里只留一句占位（coach/render.ts）
  const unread = index.docs.filter(d => d.body.includes(NO_SHEET));
  const rest = failed.filter(f => !locked.includes(f) && !deleted.includes(f));
  return [
    locked.length && `飞书应用没开读${locked.every(f => sheets.has(nameOf(f))) ? '电子表格' : '文档或表格'}的权限，这 ${locked.length} 篇没收：${names(locked)}`,
    closed.length && `应用没权限看这 ${closed.length} 个目录里面的，没收：${closed.join('、')}`,
    deleted.length && `${deleted.length} 篇的原文档已经删除，没有收：${names(deleted)}`,
    rest.length && `${rest.length} 篇没读到，下次再试：${names(rest)}`,
    unread.length && `${unread.length} 篇里嵌的电子表格没读到，多半是应用没开电子表格的权限：${unread.slice(0, 5).map(d => d.title).join('、')}${unread.length > 5 ? ' 等' : ''}`,
  ].filter(Boolean).join('；').slice(0, 500).toWellFormed();
}

/** 最近一次该扫的时间 */
export function lastDue(now: number): number {
  const today = Math.floor((now + BEIJING_MS) / DAY_MS) * DAY_MS - BEIJING_MS + SCAN_HOUR * 3600_000;
  return today <= now ? today : today - DAY_MS;
}

export interface ScanSource { wiki: WikiClient; source: Source; spaceId: string; skip: string[]; tenantKey: string }
export interface WikiScan {
  readonly configured: boolean;
  readonly running: boolean;
  /** 扫一遍；正在扫就等那一次 */
  scan(): Promise<void>;
  /** 每晚一次，失败隔 1 小时再试；从没扫过的马上扫。返回停止的办法 */
  schedule(): () => void;
}

export function createWikiScan(pool: pg.Pool, from: ScanSource | null): WikiScan {
  let job: Promise<void> | null = null;

  async function run({ wiki, source, spaceId, skip, tenantKey }: ScanSource) {
    try {
      const { rows: [owner] } = await pool.query<{ id: string }>('select id from member where tenant_key = $1 and is_admin and disabled_at is null order by id limit 1', [tenantKey]);
      if (!owner) throw new WikiError('还没有管理者登录过，先登录一次再扫');
      const { rows: [last] } = await pool.query<{ seen: Index | null }>('select seen from wiki_scan');
      const seen = walker(wiki);
      const index = await sync({ spaceId, skip, exclude: [], wiki: seen.wiki, source, old: last?.seen ?? null });
      await tx(pool, async c => {
        const { docs, changed } = await takeDocs(c, index, last?.seen ?? null, owner.id);
        await c.query(
          `insert into wiki_scan (finished_at, ok, message, docs, changed, seen) values (now(), true, $1, $2, $3, $4)
           on conflict (id) do update set finished_at = excluded.finished_at, ok = true, message = excluded.message, docs = excluded.docs, changed = excluded.changed, seen = excluded.seen`,
          [messageOf(index, seen.closed, seen.sheets), docs, changed, jsonOf({ ...index, docs: index.docs.map(d => ({ ...d, title: clean(d.title), path: d.path.map(clean), body: clean(d.body) })) })]);
      });
    } catch (e) {
      console.error(`飞书知识库没扫成：${(e as Error).message}`);
      // 上次扫到的内容留着
      await pool.query(
        `insert into wiki_scan (finished_at, ok, message) values (now(), false, $1) on conflict (id) do update set finished_at = excluded.finished_at, ok = false, message = excluded.message, changed = 0`,
        [e instanceof WikiError ? e.message.slice(0, 500) : '扫描出错，原因在后端日志里']);
    }
  }

  const self: WikiScan = {
    configured: from !== null,
    get running() { return job !== null; },
    scan() {
      if (!from) return Promise.resolve();
      job ??= run(from).finally(() => { job = null; });
      return job;
    },
    schedule() {
      if (!from) return () => {};
      const tick = async () => {
        const { rows: [last] } = await pool.query<{ finished_at: Date; ok: boolean }>('select finished_at, ok from wiki_scan');
        const at = last?.finished_at.getTime() ?? 0;
        if (last?.ok ? at < lastDue(Date.now()) : Date.now() - at >= RETRY_MS) await self.scan();
      };
      const safely = () => void tick().catch(e => console.error(`飞书知识库定时扫描出错：${(e as Error).message}`));
      safely();
      const timer = setInterval(safely, 10 * 60_000);
      return () => clearInterval(timer);
    },
  };
  return self;
}

export async function scanView(pool: pg.Pool, s: WikiScan) {
  const { rows } = await pool.query('select finished_at as "finishedAt", ok, message, docs, changed from wiki_scan');
  return { configured: s.configured, running: s.running, last: rows[0] ?? null };
}
