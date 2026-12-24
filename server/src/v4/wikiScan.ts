// 知识库的来源（PRD v4.0 第 5.3 节）：每晚扫一遍飞书知识库，新增、改动、删除的文档变成原料，由 wikiAuto.ts 派给 AI 更新页面（常浩 2026-12-24 定）。
// 读飞书用机械邪龙兽那一套（coach/kb.ts）：文档、文档里的表格、多维表格、电子表格都转成文字；没变的文档不重读。
// 长文档按标题切成几段，每段一份原料：改了一个产品的价格，只重新整理那一段。
import type pg from 'pg';
import { type Doc, type Index, type Source, statusOf, sync } from '../coach/kb.ts';
import { jsonOf } from './input.ts';
import { tx } from './resources.ts';
import { type WikiClient, WikiError } from './wiki.ts';
import { GONE, type Pending, WIKI_LOCK } from './wikiAuto.ts';
import { Bag, drawnFrom, finder, linesOf, type Mark, marksOf, placeLine, units, withoutPlace } from './wikiDiff.ts';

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

/** 按标题切成一节一节（key 是标题），重名的标题加编号，太长的再按行切。at 写明上级标题 */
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
      open(h[2].trim(), placeLine(trail));
      trail.push({ level: h[1].length, title: h[2].trim() });
    } else if (out.at(-1)!.text.length + line.length > PART_MAX) {
      open(trail.at(-1)?.title ?? '', placeLine(trail));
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
const headOf = (text: string) => linesOf(withoutPlace(text)).slice(0, 2).join('\n');
/** 上次的各段，这次分别从哪一节开始。一段只认一节：标题和第一行都一样的小节可能有很多，全认上就越切越碎。先认整节没变的，再认段首两行，最后只认标题 */
function cutsOf(sections: Section[], known: readonly Part[]): Set<Section> {
  const cuts = new Set<Section>();
  const byKey = new Map(sections.map(s => [s.key, s]));
  const byHead = Map.groupBy(sections, s => headOf(s.text));
  const left = new Set(known);
  const take = (find: (p: Part) => Section | undefined) => {
    for (const p of left) {
      const s = find(p);
      if (s && !cuts.has(s)) { cuts.add(s); left.delete(p); }
    }
  };
  const whole = (p: Part, s: Section) => `${p.text}\n`.startsWith(`${(s.at + s.text).trim()}\n`);
  const alike = (p: Part) => (byHead.get(headOf(p.text)) ?? []).filter(s => !cuts.has(s));
  take(p => { const s = byKey.get(p.key); return s && whole(p, s) ? s : undefined; });
  take(p => alike(p).find(s => whole(p, s)));
  take(p => alike(p).find(s => s.key === p.key));
  take(p => { const same = alike(p); return same.length === 1 ? same[0] : undefined; });
  take(p => byKey.get(p.key));
  return cuts;
}
function join(sections: Section[], size: number, cuts: ReadonlySet<Section>): Part[] {
  const parts: Part[] = [];
  for (const s of sections) {
    const last = parts.at(-1);
    if (last && !cuts.has(s) && last.text.length + s.text.length <= size) last.text += s.text;
    else parts.push({ key: s.key, text: s.at + s.text });
  }
  return parts.map(p => ({ ...p, text: p.text.trim() }));
}
/** 小节拼到差不多长再切。known 是上次的各段：照旧从那里切，前面加了字不会让后面几段跟着变。比从头切碎了一截的，就从头切 */
export function split(body: string, size: number, known: readonly Part[] = []): Part[] {
  const sections = sectionsOf(body);
  const plain = join(sections, size, new Set());
  const parts = known.length ? join(sections, size, cutsOf(sections, known)) : plain;
  return parts.length > plain.length * 1.25 + 1 ? plain : parts;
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

/** before 是上次整理完时的内容，空的是还没整理过；pending 是之后攒下的、还没整理的改动（wikiAuto.ts 的 Pending） */
type Row = { id: string; doc_id: string; part: string; title: string; url: string; place: string; content: string; before: string; pending: Partial<Pending> };
const isGone = (r: Row) => r.content.endsWith(GONE);
/** 作废前的原文 */
const textOf = (r: Row) => (isGone(r) ? r.content.slice(0, -GONE.length).trimEnd() : r.content);

/** 一篇文档怎么对到原料上。parts 每一段对上了哪几份（第一份沿用，其余并进来），was 是每一行上次的叫法（上级标题改了名，行的标识也跟着变）；gone 是没了的；removed、added 是和上次扫描比 */
interface Plan {
  docId: string; doc: Doc | null; had: Row[];
  parts: { p: Part; row: Row | null; merged: Row[]; added: Mark[]; was: Mark[] }[];
  gone: Row[];
  removed: Map<Row, Mark[]>;
}
function planOf(docId: string, doc: Doc | null, had: Row[]): Plan {
  if (!doc) return { docId, doc, had, parts: [], gone: had, removed: new Map(had.filter(r => !isGone(r)).map(r => [r, marksOf(r.content)])) };
  const old = new Set(had);
  const live = had.filter(r => !isGone(r));
  // 作废的段不当切口，不然同样的内容再扫一次又从那里切开；整篇放回来的，照撤下前那样切
  const pieces = split(clean(doc.body), doc.kind === 'bitable' ? RECORD_SIZE : PART_SIZE, (live.length ? live : had).map(r => ({ key: r.part, text: textOf(r) })));
  const stays = new Map(had.map(r => [r, survives(r, had)]));
  const match = new Map<Part, Row>();
  const pair = (same: (p: Part, r: Row) => boolean) => {
    for (const p of pieces) {
      const r = match.has(p) ? undefined : [...old].find(x => same(p, x));
      if (r) { match.set(p, r); old.delete(r); }
    }
  };
  // 先认内容，再认标题：重名的标题按出现的先后编号，前面插进一节就全错开了
  pair((p, r) => r.content === p.text);
  pair((p, r) => r.part === p.key && stays.get(r)!(p.text));
  pair((p, r) => stays.get(r)!(p.text));
  pair((p, r) => r.part === p.key);

  // 一字没变的段先放一边，其余的才比
  const same = new Set([...match].filter(([p, r]) => r.content === p.text).flat());
  // 整篇撤下又放回来的：和撤下前的原文比，不在了的也算改掉的，靠它写的页面放回来之前要先对照
  const back = had.length > 0 && !live.length;
  const [was, now] = [new Bag(live.filter(r => !same.has(r)).flatMap(r => marksOf(r.content))), new Bag(pieces.filter(p => !same.has(p)).flatMap(p => marksOf(p.text)))];
  const parts = pieces.map(p => ({ p, row: match.get(p) ?? null, merged: [] as Row[], added: same.has(p) ? [] : marksOf(p.text).filter(m => !was.take(m)), was: marksOf(p.text) }));
  const removed = new Map((back ? had : live).map(r => [r, same.has(r) ? [] : marksOf(textOf(r)).filter(m => !now.take(m))]));
  // 整篇放回来的不认改名：撤下前还没整理的新内容会被当成只是换了标题，不再给 AI 看
  if (!back) renamed(removed, parts);
  const gone: Row[] = [];
  // 整块原文都在里面的，比逐行看准：表格里一条记录的每一行可能别处都有，只是组合不同
  const inside = (p: Part, r: Row) => !isGone(r) && `\n${p.text}\n`.includes(`\n${withoutPlace(r.content).trim()}\n`);
  for (const r of old) {
    // 重新切过以后散在几段里、一行没少的，也不算没了，并到一样的行最多的那段
    const into = parts.find(x => inside(x.p, r)) ?? parts.find(x => stays.get(r)!(x.p.text)) ?? (isGone(r) || removed.get(r)?.length ? undefined : closest(r, parts));
    if (into) into.merged.push(r); else gone.push(r);
  }
  return { docId, doc, had, parts, gone, removed };
}

function closest(r: Row, parts: Plan['parts']) {
  const lines = linesOf(r.content);
  const same = (x: Plan['parts'][number]) => { const has = new Set(linesOf(x.p.text)); return lines.filter(l => has.has(l)).length; };
  return parts.map(x => ({ x, n: same(x) })).filter(y => y.n > 0).sort((a, z) => z.n - a.n)[0]?.x;
}

/** 标题改了名、一大半内容还在：里面没变的行不算改动，不然改一个大标题，下面全要重新整理 */
function renamed(removed: Map<Row, Mark[]>, parts: Plan['parts']) {
  const old = Map.groupBy([...removed.values()].flat(), m => m[0]);
  const fresh = Map.groupBy(parts.flatMap(x => x.added), m => m[0]);
  const kept = new Set([...removed.keys()].flatMap(r => marksOf(r.content)).map(m => m[0]));
  const now = new Set(parts.flatMap(x => marksOf(x.p.text)).map(m => m[0]));
  const at = new Map<string, string[]>();
  for (const [path, marks] of fresh) if (!kept.has(path)) for (const l of new Set(marks.map(m => m[1]))) at.set(l, [...(at.get(l) ?? []), path]);
  const [cutOld, cutNew]: [Mark[], Mark[]] = [[], []];
  for (const [path, marks] of old) {
    if (now.has(path)) continue;
    const count = new Map<string, Mark[]>();
    for (const m of marks) for (const q of at.get(m[1]) ?? []) count.set(q, [...(count.get(q) ?? []), m]);
    const [to, same] = [...count].sort((a, z) => z[1].length - a[1].length)[0] ?? ['', []];
    if (same.length * 2 < marks.length) continue;
    const have = new Bag(fresh.get(to)!);
    for (const m of same) if (have.take([to, m[1]])) { cutOld.push(m); cutNew.push([to, m[1]]); }
  }
  const names = Map.groupBy(cutNew.map((m, i) => ({ now: m.join('\n'), was: cutOld[i] })), x => x.now);
  for (const x of parts) x.was = x.was.map(m => names.get(m.join('\n'))?.shift()?.was ?? m);
  const [a, b] = [new Bag(cutOld), new Bag(cutNew)];
  for (const [r, marks] of removed) removed.set(r, marks.filter(m => !a.take(m)));
  for (const x of parts) x.added = x.added.filter(m => !b.take(m));
}

/** 从这篇删掉的一整节，别的文档里原样还有：不算删掉，把用过它的页面也记到那一篇。返回挪到了哪里 */
interface Move { plan: Plan; row: Row; docId: string; path: string; lines: string[]; whole: boolean }
function movedOf(plans: Plan[]): Move[] {
  const sections = plans.flatMap(plan => [...Map.groupBy(plan.parts.flatMap(x => marksOf(x.p.text)), m => m[0])].map(([path, marks]) => ({ docId: plan.docId, path, has: new Set(marks.map(m => m[1])) })));
  const at = new Map<string, typeof sections>();
  for (const s of sections) for (const l of s.has) { const list = at.get(l); if (list) list.push(s); else at.set(l, [s]); }
  const out: Move[] = [];
  for (const plan of plans) {
    const grew = new Set(plan.parts.flatMap(x => x.added).map(m => m[0]));
    for (const [row, marks] of plan.removed) {
      const found = new Set<string>();
      for (const [path, group] of Map.groupBy(marks, m => m[0])) {
        const lines = group.map(m => m[1]).filter(l => !l.startsWith('# '));
        // 这一节还在、只是改了说法的，不算挪走；只有一两个词的也不算，别处碰巧会有一样的
        if (grew.has(path) || units(lines.join('\n')).size < 12) continue;
        const to = (at.get(lines[0]) ?? []).find(s => s.docId !== plan.docId && lines.every(l => s.has.has(l)));
        if (!to) continue;
        found.add(path);
        out.push({ plan, row, docId: to.docId, path: to.path, lines, whole: false });
      }
      const rest = marks.filter(m => !found.has(m[0]));
      for (const m of out) if (m.row === row) m.whole = rest.length === 0;
      plan.removed.set(row, rest);
    }
  }
  return out;
}

/** 把扫到的内容对到原料上：有新说法、有删改的重新排队，没了的作废。was 是上次扫到的。返回有几篇文档有变化 */
async function takeDocs(c: pg.PoolClient, index: Index, was: Index | null, owner: string): Promise<{ docs: number; changed: number }> {
  // 收活时也在改原料和来源关系：排队来，拿到锁以后再读，读到的才是新的
  await c.query('select pg_advisory_xact_lock($1)', [WIKI_LOCK]);
  const { rows } = await c.query<Row>('select id, doc_id, part, title, url, place, content, before, pending from wiki_source where doc_id is not null order by id for update');
  const before = Map.groupBy(rows, r => r.doc_id);
  /** 每份原料被哪些页面用过 */
  const links = Map.groupBy((await c.query<{ source: string; page: string }>('select ps.source_id as source, ps.page_id as page from wiki_page_source ps join wiki_source s on s.id = ps.source_id where s.doc_id is not null')).rows, l => l.source);
  const alive = [...before].filter(([, old]) => !old.every(isGone)).map(([id]) => id);
  // 同一篇文档的快捷方式只收一次；写明已废止的不收
  const docs = new Map<string, Doc>();
  for (const d of index.docs) if (d.docToken && !isDead(d) && bodySize(d.body) >= (alive.includes(d.docToken) ? 1 : MIN_BODY) && !docs.has(d.docToken)) docs.set(d.docToken, d);
  const missing = alive.filter(id => !docs.has(id));
  // 一下子少了一大半，多半是权限或配置出了问题，不能当成都删了
  if (alive.length >= 10 && missing.length > alive.length / 2) throw new WikiError(`这次有 ${missing.length} 篇以前收过的文档读不到了，超过一半，先不动知识库。请检查应用的权限和知识库编号`);

  const plans = [...[...docs].map(([id, d]) => planOf(id, d, before.get(id) ?? [])), ...missing.map(id => planOf(id, null, before.get(id)!))];
  const changedDocs = plans.filter(x => x.parts.some(y => y.added.length) || [...x.removed.values()].some(m => m.length));
  const moves = movedOf(plans);
  const where = new Map<string, string>();
  for (const plan of plans) await write(c, plan, was, owner, links, where);
  await follow(c, moves, links, where);
  return { docs: docs.size, changed: changedDocs.length };
}

/** 一篇文档写进库。where 记下每一节在哪份原料里 */
async function write(c: pg.PoolClient, plan: Plan, was: Index | null, owner: string, links: ReadonlyMap<string, unknown[]>, where: Map<string, string>) {
  const { docId, doc: d, had, parts } = plan;
  const isNew = (r: Row) => r.before === '';
  // 攒着没整理的改动：改了又改回去的抵消；还没整理过的内容，AI 没看过，删了也不用告诉它
  const seen = had.filter(r => !isNew(r));
  const waitingAdded = new Bag(seen.flatMap(r => r.pending.added ?? []));
  const waitingRemoved = new Bag(had.flatMap(r => r.pending.removed ?? []));
  const unseen = new Bag(had.filter(isNew).flatMap(r => marksOf(r.content)));
  const removedNow = new Map([...plan.removed].map(([r, marks]) => {
    // 作废了还没整理的，删掉的行已经记着，不重复记
    const noted = new Bag(isGone(r) ? r.pending.removed : []);
    return [r, isNew(r) ? [] : marks.filter(m => !noted.take(m) && !waitingAdded.take(m))];
  }));
  const addedNow = new Map(parts.map(x => [x, x.added.filter(m => !waitingRemoved.take(m))]));
  // 每一行 AI 看过没有，先按自己那几段算：true 没看过，false 看过，null 原来不在这一段。很多小节都有同一句话，不能算到不相干的段上
  const own = new Map(parts.map(x => {
    const from = [...(x.row ? [x.row] : []), ...x.merged];
    const [all, todo] = [new Bag(from.flatMap(r => marksOf(textOf(r)))), new Bag(from.flatMap(r => (isNew(r) ? marksOf(r.content) : r.pending.added ?? [])))];
    return [x, x.was.map(m => (all.take(m) ? todo.take(m) && (waitingAdded.take(m) || unseen.take(m)) : null))];
  }));
  const removedOf = (r: Row) => [...(r.pending.removed ?? []).filter(m => waitingRemoved.take(m)), ...(removedNow.get(r) ?? [])];

  // 内容变了、文档的修改时间却没变（只改了嵌在里面的表格）：按今天算
  const last = was?.docs.find(x => x.docToken === docId);
  const editedAt = d && (last && last.editedAt === d.editedAt && last.body !== d.body ? new Date().toISOString() : d.editedAt);
  for (const x of parts) {
    const { p, row: r, merged } = x;
    const from = r ? [r, ...merged] : merged;
    const marks = marksOf(p.text);
    const paths = new Set(x.was.map(m => m[0]));
    // 从别的段切出来的，看原来那几段整理过没有
    const owners = from.length ? from : had.filter(y => !isGone(y) && marksOf(y.content).some(m => paths.has(m[0])));
    const fresh = from.length ? from.every(isNew) : x.added.length === marks.length || owners.some(isNew);
    const old = marks.filter((_, i) => own.get(x)![i] ?? (waitingAdded.take(x.was[i]) || (!fresh && unseen.take(x.was[i]))));
    const pending = { removed: from.flatMap(removedOf), added: fresh ? [] : [...old, ...addedNow.get(x)!] };
    const quiet = !fresh && !pending.removed.length && !pending.added.length;
    // 没给 AI 看过的一节归到了整理过的这一段：也要重新排队，不然再也不会给它看
    const noted = new Bag(r?.pending.added);
    const touched = pending.added.some(m => !noted.take(m)) || x.added.length > 0 || merged.length > 0 || (r !== null && (plan.removed.get(r)?.length ?? 0) > 0);
    const values = [clean(d!.title).slice(0, 200).toWellFormed() || '未命名', d!.url, clean(d!.path.join(' / ')).slice(0, 500).toWellFormed(), p.key, p.text, editedAt];
    let id = r?.id;
    if (!r) {
      id = (await c.query<{ id: string }>('insert into wiki_source (title, url, place, part, content, edited_at, doc_id, added_by, before, pending, status) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id',
        [...values, docId, owner, fresh ? '' : p.text, jsonOf(pending), quiet ? 'done' : 'waiting'])).rows[0].id;
    } else if (touched || r.content !== p.text || r.title !== values[0] || r.url !== d!.url || r.place !== values[2] || r.part !== p.key) {
      // 只改了名字、挪了目录、重新分段的不算新说法，日期和排队都不动。正在整理的先不打断：做完时发现有改动，会拿新的再来一次
      await c.query(
        `update wiki_source set title = $1, url = $2, place = $3, part = $4, content = $5, edited_at = case when $8 then $6 else edited_at end, pending = case when $8 then $9 else pending end, before = case when $11 and before = '' then content else before end,
                status = case when not $8 or status = 'running' then status when $10 then 'done' else 'waiting' end, score = case when $8 then 0 else score end, next_at = case when $8 then now() else next_at end, note = case when $8 then '' else note end
          where id = $7`, [...values, r.id, touched, jsonOf(pending), quiet, !fresh]);
    }
    for (const path of paths) where.set(`${docId}\n${path}`, id!);
    // 并进来的几段：用过它们的页面改记到这一段
    for (const y of merged) {
      await c.query('insert into wiki_page_source (page_id, source_id) select page_id, $2 from wiki_page_source where source_id = $1 on conflict do nothing', [y.id, id]);
      await remove(c, y);
    }
  }
  const used = had.some(r => links.has(r.id));
  for (const r of plan.gone) {
    const removed = removedOf(r);
    if (isGone(r)) {
      // 文档放回来了，这一段没有：靠它写的内容要再查一遍
      if (plan.removed.get(r)?.length && links.has(r.id)) await c.query(`update wiki_source set pending = $2, status = case when status = 'running' then status else 'waiting' end, score = 0, next_at = now(), note = '' where id = $1`, [r.id, jsonOf({ removed, added: [] })]);
      continue;
    }
    // 没有页面用过这篇文档，或 AI 还没看过这一段：直接去掉
    if (!used || (isNew(r) && !removed.length && !links.has(r.id))) { await remove(c, r); continue; }
    // 写明作废，再查哪些页面要改。段名让出来，免得占着
    await c.query(
      `update wiki_source set part = $3, content = left(content, 39000) || $2, before = case when before = '' then content else before end, pending = $4,
              status = case when status = 'running' then status else 'waiting' end, score = 0, next_at = now(), note = '' where id = $1`, [r.id, `\n\n${GONE}`, `已作废 ${r.id}`, jsonOf({ removed, added: [] })]);
  }
}
async function remove(c: pg.PoolClient, r: Row) {
  await c.query('delete from wiki_page_source where source_id = $1', [r.id]);
  await c.query('delete from wiki_source where id = $1', [r.id]);
}

/** 挪到别的文档里的内容：用过它的页面，把那一篇也记成来源。以后那边改了、删了才找得到这些页面 */
async function follow(c: pg.PoolClient, moves: Move[], links: ReadonlyMap<string, { page: string }[]>, where: ReadonlyMap<string, string>) {
  for (const m of moves) {
    const direct = new Set((links.get(m.row.id) ?? []).map(l => l.page));
    const { rows: pages } = await c.query<{ id: string; content: string }>('select id, content from wiki_page where id = any($1)', [[...new Set(m.plan.had.flatMap(r => links.get(r.id) ?? []).map(l => l.page))]]);
    const find = finder(m.lines);
    for (const p of pages) {
      if ((m.whole && direct.has(p.id)) || drawnFrom(p.content, find) >= 0.3) await c.query('insert into wiki_page_source (page_id, source_id) values ($1, $2) on conflict do nothing', [p.id, where.get(`${m.docId}\n${m.path}`)]);
    }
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
