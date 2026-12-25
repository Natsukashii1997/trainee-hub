// 知识库自己跑（PRD v4.0 第 5.3 节）：AI 助手空下来时，平台自动给它派活，结果直接发布，不用人确认（常浩 2026-12-24 定）。
// 两种活：整理（飞书知识库里新增或改动的文档，见 wikiScan.ts；机器人写进来的问答 → 新建或更新页面）；自查（有新变化的页面 → 补漏、合并重复、修断链、拆太长的）。
// 没有人把关，所以由程序兜底：只能改给过全文的页面、版本对不上不写、正文突然缩水不收、手机号和密钥抹掉、每一版都留着能退回、能暂停。
import type pg from 'pg';
import { BAD_OUTPUT, closed, data, DATA_ONLY, obj, type Spec, str, strings } from './aiSpec.ts';
import type { Body } from './input.ts';
import { jsonOf } from './input.ts';
import { tx } from './resources.ts';
import { backedBy, drawnFrom, elsewhere, finder, freshIn, type Live, liveOf, type Mark, marksOf, quotes, show, speaksOf, stays, tells, type Trace, trace, units } from './wikiDiff.ts';

type Db = pg.Pool | pg.PoolClient;
export const MAX_CONTENT = 40000;
/** 一小时最多派几个活：一次扔进来很多原料时，不把 AI 额度一口气用光 */
export const WIKI_PER_HOUR = 30;
/** 没做成就记分，满了停下来等人看：结果不合格式记 8 分（三次就停），执行方故障、额度用完记 1 分（不是这份内容的错，多等等） */
const MAX_SCORE = 24;
const SCORE = `case when t.error like '%${BAD_OUTPUT}%' then 8 else 1 end`;
const WAIT = `case when t.error like '%${BAD_OUTPUT}%' then interval '10 minutes' else interval '1 hour' end`;
/** 更新后，旧正文至少要有这么多还在（汉字按相邻两个字、英文按整词算，不算标点和链接）；并掉的页面说法不同，放宽一些。
 *  2026-12-24 拿真 Claude 的产出量过：正常更新 0.80，只写改动部分的在 0.1 以下 */
const KEEP = 0.5;
const KEEP_MERGED = 0.4;
/** 用过的回答后来被标成「没用」：页面本来就会变短，只防被清空 */
const KEEP_CITED = 0.2;
/** 页面里一半以上出自已经删掉的原文 */
const MOSTLY_GONE = 0.5;
/** 这么多内容还有别的文档支持的页面，程序不撤 */
const ELSEWHERE = 0.2;
/** 剩下要保住的字太少时，按比例算没有意义 */
const FEW = 10;
/** 一次最多改几页 */
const MAX_PAGES = 3;
const FULL_PAGES = 5;
const FULL_CHARS = 30000;
/** 文档改了哪些行，最多给这么多字 */
const DIFF_CHARS = 8000;
/** 两次自查至少隔这么久；没变化的页面每 7 天拿原文再核对一次（常浩 2026-12-25 定） */
const TIDY_GAP = `interval '10 minutes'`;
const RECHECK = `interval '7 days'`;
/** 自查时最多给这么多字的原文 */
const REF_CHARS = 24000;
/** 没登记过、但页面里有话像是出自那里的，另外最多给这么多字 */
const NEAR_CHARS = 8000;
/** 有人改过的页面（TOUCHED）。该自查的（DUE）：有新变化的，和满 7 天没拿原文核对过的。有人改过的不拿原文核对，查勤了反而会照它把别的页面改回旧说法，30 天一次 */
const TOUCHED = (id: string) => `exists (select 1 from wiki_page_version v where v.page_id = ${id} and v.saved_by is not null)`;
const DUE = `p.status = 'published' and (p.version <> p.checked_version or coalesce(p.checked_at, p.created_at) < now() - case when ${TOUCHED('p.id')} then interval '30 days' else ${RECHECK} end)`;
/** 问答写进来先放一会儿：答完马上被标「没用」的不收 */
const QA_SETTLE = `interval '10 minutes'`;

/* ---------- 存一版 ---------- */

export type Action = 'create' | 'edit' | 'merge' | 'restore';
export interface Draft { title: string; topic: string; summary: string; content: string }
export async function keepVersion(c: pg.PoolClient, id: string, by: { action: Action; why?: string; change?: string; changedOn?: string; task?: string; member?: string }) {
  await c.query(
    `insert into wiki_page_version (page_id, version, title, topic, summary, content, action, why, change, changed_on, ai_task_id, saved_by)
     select id, version, title, topic, summary, content, $2, $3, $4, $5, $6, $7 from wiki_page where id = $1`, [id, by.action, by.why ?? '', by.change ?? '', by.changedOn || null, by.task ?? null, by.member ?? null]);
}

/* ---------- 给 AI 的材料 ---------- */

type Page = Draft & { id: string; version: number; asOf?: string | null };
const pairs = (s: string) => {
  const t = s.toLowerCase().replace(/\s+/g, '');
  return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2)));
};
/** 旧内容有哪些字词。只有链接的索引页连链接名一起算 */
function unitsOf(content: string) {
  const own = units(content.replace(/\[\[[^\]]*\]\]/g, ' '));
  return own.size < 10 ? units(content) : own;
}
const LINK = /\[\[([^[\]\n]{1,100})\]\]/g;
export const linkNames = (content: string) => [...new Set([...content.matchAll(LINK)].map(m => m[1].trim()))];

/** 最相关的几页给全文（还写着旧说法的 stale 按分数排最前，再是 first 里的），其余只给标题。草稿不给：结果会直接发布，草稿里的内容不能跟着漏出去 */
async function material(c: Db, about: string, first: string[], cited: string[] = [], stale: ReadonlyMap<string, number> = new Map()) {
  // 自动撤成草稿的，只在重新整理它用过的那份原料时给（cited）：依据改对了要能放回来
  const pages = (await c.query<Page>(
    `select id, title, topic, summary, content, version,
            (select to_char(max(coalesce(s.edited_at, s.created_at)) at time zone 'Asia/Shanghai', 'YYYY-MM-DD') from wiki_page_source ps join wiki_source s on s.id = ps.source_id where ps.page_id = wiki_page.id) as "asOf"
       from wiki_page where status = 'published' or (withdrawn and id = any($1)) order by updated_at desc limit 2000`, [cited])).rows;
  // 草稿和并掉的页面也占着标题，新页面不能重名
  const taken = (await c.query<{ title: string }>(`select title from wiki_page where status <> 'published' and not withdrawn`)).rows.map(r => r.title);
  // 其余撤下的只留标题：新内容正好同名就整页换掉它，不看也不留旧内容
  const vacant = (await c.query<{ id: string; title: string; version: number }>('select id, title, version from wiki_page where withdrawn and id <> all($1)', [cited])).rows;
  const words = pairs(about);
  const near = pages
    .map(p => { const own = [...pairs(p.title + p.topic + p.summary)]; return { p, score: stale.has(p.id) ? 3 + stale.get(p.id)! : first.includes(p.id) ? 2 : own.filter(x => words.has(x)).length / (own.length || 1) }; })
    .filter(x => x.score > 0).sort((a, z) => z.score - a.score);
  const full: Page[] = [];
  let left = FULL_CHARS;
  for (const { p } of near) {
    if (full.length === FULL_PAGES) break;
    if (p.content.length > left && full.length) continue;
    full.push(p);
    left -= p.content.length;
  }
  return { pages: full, titles: pages.map(p => p.title), taken, vacant };
}

/** 自查的这一页，依据的文档和问答现在怎么写：每晚的扫描漏掉的改动，靠它兜底。直接用过的几段在前，其余按像不像排。
 *  登记过的每一段都放得下才算给全了（whole），没给全的不能说「原文里没有了」。
 *  页面里有的话出处没登记过（自查把内容从别的页面挪过来、文档里的一节挪去了别的文档），到其余原文里找最像的那几节一起给；
 *  像不像分不清讲的是不是同一个东西，所以只要别处有像的，这几句（held）就不许删，由 check 把关。有人改过的页面不拿原文去盖，返回 null。另外找来的只给其中一节，path 是它所在的各级标题 */
interface Ref { id: string; title: string; content: string; place: string; on: string; path?: string; lines?: string[] }
async function refsOf(c: Db, page: { id: string; content: string }): Promise<{ refs: Ref[]; whole: boolean; keep: string[]; held: string[] } | null> {
  const { rows: all } = await c.query<Ref & { own: boolean; used: boolean }>(
    `with mine as (select s.id, s.doc_id from wiki_page_source ps join wiki_source s on s.id = ps.source_id where ps.page_id = $1)
     select o.id, o.title, o.content, o.place, to_char(coalesce(o.edited_at, o.created_at) at time zone 'Asia/Shanghai', 'YYYY-MM-DD') as "on",
            o.id in (select id from mine) as own, o.id in (select id from mine) or coalesce(o.doc_id in (select doc_id from mine where doc_id is not null), false) as used
       from wiki_source o where not ${coachSource('o')} and not ${dead('o')} and not ${TOUCHED('$1')} order by o.id`, [page.id]);
  const rows = all.filter(r => r.used);
  if (!rows.length) return null;
  const said = units(page.content);
  const near = rows.map(r => { const has = units(r.content); return { r, score: Number(r.own) + [...said].filter(u => has.has(u)).length / (said.size || 1) }; }).sort((a, z) => z.score - a.score);
  const refs: Ref[] = [];
  let left = REF_CHARS;
  for (const { r } of near) {
    if (r.content.length > left) continue;
    refs.push({ id: r.id, title: r.title, content: r.content, place: r.place, on: r.on });
    left -= r.content.length;
  }
  const more = elsewhere(page.content, finder(rows.map(r => r.content)), all.filter(r => !r.used));
  left = NEAR_CHARS;
  const whole = refs.length === rows.length;
  for (const { from: r, path, lines } of more) {
    const content = lines.join('\n');
    if (content.length > left) continue;
    refs.push({ id: r.id, title: r.title, content, place: r.place, on: r.on, path, lines });
    left -= content.length;
  }
  return refs.length ? { refs, whole, held: more.flatMap(m => m.said), keep: whole ? [...backedBy(page.content, finder(refs.map(r => r.content)))] : [] } : null;
}

/* ---------- 问什么、怎么验 ---------- */

const RULES = [
  '你独自维护一个知识 Wiki，结果会直接发布，没有人再检查，所以拿不准的不写。',
  '写法：一页只回答一个问题；content 用简体中文 Markdown，只用二级和三级标题、段落、列表、加粗、引用、代码，不用表格和图片；一页不超过 3000 字，超过就拆成几页；提到别的页面写成 [[页面标题]]，只链接确实存在或这次新建的页面。topic 是大类，2 到 8 个字，尽量沿用已有页面的；summary 一句话，不超过 100 字；why 用一句话说明为什么新建或改了什么。',
  '更新已有页面时，pageId 照抄它的编号，title 不变，content 给更新后的完整正文，没有被推翻的内容都要保留。新建的 pageId 给空字符串，title 不超过 30 字，不能和「已有标题」「占用的标题」重复。',
  '只写资料直接支持的内容，不补充资料以外的事实；推断单独写明「推断」。说法冲突时以依据日期晚的为准，正文只写最新的，不把旧值和新值并列；日期一样分不出新旧的，才两种都写上并写明各自的出处。方法、流程、经验、对外的价格和规则可以写；不要写进手机号、身份证号、住址、密钥、客户和员工的个人信息、没公开的经营数字（营收、成本、利润、工资）。',
  '价格、课时、比例、日期这类数字照抄资料，不换算，不写成大概。change 只在这次更新让页面里的事实变了时写，写清楚从什么变成什么，比如「价格从 2000 元改成 1000 元」，几处就用分号隔开，不超过 100 字；只是补充、换说法、改链接的，和新建的页面，都给空字符串。',
].join('\n');

const refs = (i: Body) => (Array.isArray(i.refs) ? i.refs : []).map(obj);
const marks = (v: unknown) => (Array.isArray(v) ? (v as Mark[]) : []);
export const WIKI_SPEC: Spec = {
  input: b => b,
  schema: closed({
    pages: { type: 'array', items: closed({ pageId: { type: 'string' }, title: { type: 'string' }, topic: { type: 'string' }, summary: { type: 'string' }, content: { type: 'string' }, why: { type: 'string' }, change: { type: 'string' } }) },
    merges: { type: 'array', items: closed({ from: { type: 'string' }, into: { type: 'string' }, why: { type: 'string' } }) },
    drops: { type: 'array', items: closed({ pageId: { type: 'string' }, why: { type: 'string' } }) },
    replaced: { type: 'array', items: closed({ was: { type: 'string' }, by: { type: 'string' } }) },
  }),
  prompt: i => [
    RULES,
    i.sourceId
      ? '这次的任务：根据「原料」新建或更新页面，最多 3 页，宁少勿滥；「已有页面」里有讲同一件事的，优先更新那一页；没有值得留下的就给空数组。原料是一条问答时，只留对别人也有用的，不写是谁问的；写明不能当依据的，不拿它写新内容，已有页面里只靠它支持的内容删掉。原料是文档时，以它现在的内容为准：「改掉或删掉的行」是作废的旧说法，【】里是它原来所在的标题，别的标题下写着一样的不受影响；已有页面里还留着的，换成新的或去掉；「还写着旧说法的页面」里列的要逐页处理。整页讲的东西都已经从文档里删掉的，不用改，把编号写进 drops，会撤成草稿；只删掉一部分的，改页面，不要撤。文档自己写明是草稿、待验证的，页面里也写明。merges、replaced 给空数组。'
      : '这次的任务：自查「已有页面」里的第一页，和其余几页对照着看。有问题才改，没有就给空数组，不要为改而改。看这几样：和别的页面讲同一件事的，合并：把两页的内容并进留下的那一页（放进 pages），并在 merges 里写明 from（并掉的编号）、into（留下的编号）；前后矛盾的；写得绕或重复的；太长该拆的；「失效链接」里的，改成对的页面或去掉方括号；和别的页面有关却没互相链接的。最多改动 3 页。不能凭自己的知识加新事实。'
        + (!refs(i).length ? 'drops、replaced 给空数组。' : '「原文依据」是第一页用过的文档和问答现在的内容，先逐句拿它核对第一页：价格、比例、日期、状态、规则、由谁负责这些和原文不一样的，都按原文现在的改，change 写明从什么变成什么；几份原文依据说法不同的，以最后修改晚的为准。原文依据是问答的，不写是谁问的。换了说法、意思一样的不算问题，不要动。核对出来的问题只改对不上的那几句，其余照抄，不重新排版；原文里有、这一页没讲的，不用补。'
          + (strings(i.held).length ? '「别处的原文」是按字面像不像从别的文档里找来的，可能是第一页某句话的出处，也可能讲的是别的产品、别的部门。原文依据里讲到的，一律以原文依据为准，别处的写得再新也不用。原文依据没讲到的，别处那一节的标题和所在章节写明和第一页讲的是同一个对象、同一件事，数字、规则不一样的，才按它改；对象不同或者看不出讲的是谁的，不拿它的任何内容改第一页，也不写进第一页。「要留着的句子」是第一页里在原文依据中没找到一样的、别处却有像的，逐句看：原文依据对同一件事有了新说法的，换成新说法，在 replaced 里写明 was（照抄第一页的原句）、by（照抄原文依据里取代它的那一句）；原文依据没讲这件事的，不能算已经删掉，不管别处讲的是谁都留着，去掉了整次不收。没有换掉的，replaced 给空数组。' : 'replaced 给空数组。')
          + (i.whole === true
            ? '原文已经给全：第一页里写着、原文依据里找不到、也不在「要留着的句子」里的规则和数据，是后来删掉的，去掉；整页讲的东西在原文依据和别处的原文里都没有了的，不用改，把编号写进 drops，会撤成草稿。'
            : '原文太长，只给了最相关的几段：这几段里没提到，不等于已经删掉，不要因为找不到就删。drops 给空数组。')),
    DATA_ONLY,
    ...(i.sourceId ? [data('原料标题', String(i.title)), ...(i.place || i.editedAt ? [data('原料信息', `所在目录：${str(i.place) || '最外层'}\n最后修改：${str(i.editedAt) || '不知道'}`)] : []), data('原料', String(i.content)),
      ...(marks(i.removed).length ? [data('改掉或删掉的行', show(marks(i.removed)).slice(0, DIFF_CHARS))] : []), ...(marks(i.added).length ? [data('新增或改过的行', show(marks(i.added)).slice(0, DIFF_CHARS))] : []),
      ...(strings(i.stale).length ? [data('还写着旧说法的页面', strings(i.stale).join('\n').slice(0, DIFF_CHARS))] : [])] : []),
    ...(Array.isArray(i.pages) ? i.pages : []).map(obj).map(p => data('已有页面', `编号：${str(p.id)}\n标题：${str(p.title)}\n主题：${str(p.topic)}\n摘要：${str(p.summary)}\n依据日期：${str(p.asOf) || '不知道'}\n正文：\n${str(p.content)}`)),
    ...refs(i).map(r => data(Array.isArray(r.lines) ? '别处的原文' : '原文依据', `标题：${str(r.title)}\n所在目录：${str(r.place) || '最外层'}\n${r.path ? `所在章节：${str(r.path)}\n` : ''}最后修改：${str(r.on)}\n内容：\n${str(r.content)}`)),
    ...(strings(i.held).length ? [data('要留着的句子', strings(i.held).join('\n'))] : []),
    ...(str(i.last).includes(BAD_OUTPUT) ? [data('上一次没收下的原因', str(i.last))] : []),
    ...(i.sourceId ? [] : [data('失效链接', strings(i.dead).join('\n') || '没有')]),
    data('已有标题', strings(i.titles).join('\n') || '还没有页面'),
    data('占用的标题', strings(i.taken).join('\n') || '没有'),
  ].join('\n\n'),
  check(out, input) {
    if (!Array.isArray(out.pages)) return null;
    const known = new Map((Array.isArray(input.pages) ? input.pages : []).map(obj).map(p => [str(p.id), p]));
    const taken = new Set([...strings(input.titles), ...strings(input.taken)].map(t => t.toLowerCase()));
    const vacant = new Map((Array.isArray(input.vacant) ? input.vacant : []).map(obj).map(p => [str(p.title).toLowerCase(), p]));
    const seen = new Set<string>();
    const clash: string[] = [];
    let dropped = 0;
    const pages = out.pages.map(obj).flatMap(p => {
      const old = known.get(str(p.pageId));
      // 更新时标题不许变，别的页面里的 [[标题]] 才不会断
      const title = old ? str(old.title) : hide(str(p.title).replace(/[[\]\n]/g, '')).slice(0, 100);
      const next = { title, topic: hide(str(p.topic)).slice(0, 30), summary: hide(str(p.summary)).slice(0, 200), content: hide(str(p.content)) };
      const key = title.toLowerCase();
      if (!old && taken.has(key)) clash.push(title);
      if (!title || !next.content || next.content.length > MAX_CONTENT || (!old && taken.has(key)) || seen.has(key)) { dropped++; return []; }
      seen.add(key);
      if (old && next.content === str(old.content) && next.summary === str(old.summary) && next.topic === str(old.topic)) return [];
      const spot = old ?? vacant.get(key);
      return [{ pageId: spot ? str(spot.id) : '', version: spot ? Number(spot.version) : null, replace: !old && Boolean(spot), ...next, why: hide(str(p.why)).slice(0, 300), change: old ? hide(str(p.change)).slice(0, 300) : '' }];
    });
    const kept = pages.slice(0, MAX_PAGES);
    const updated = new Set(kept.map(p => p.pageId).filter(Boolean));
    const gone = new Set<string>();
    // 只有自查时能合并；留下的那一页必须同时更新过，不然并掉的内容就没了
    const merges = (input.sourceId || !Array.isArray(out.merges) ? [] : out.merges).map(obj).flatMap(m => {
      const [from, into] = [str(m.from), str(m.into)];
      if (!known.has(from) || from === into || updated.has(from) || !updated.has(into) || gone.has(from)) return [];
      gone.add(from);
      return [{ from, version: Number(known.get(from)!.version), into, why: hide(str(m.why)).slice(0, 300) }];
    });
    dropped += pages.length - kept.length;
    // 自查是在搬动已有内容，有一页没收下就会丢东西：整次不收
    if (!input.sourceId && dropped) return null;
    // 旧内容丢了一大截，多半是 AI 只写了改动的部分：整次不收。拆到别的页面的算还在，那一页原来就有的字不算；整页只靠一条没用的回答时可以全改掉
    const all = new Set(kept.flatMap(p => [...units(p.content)]));
    const movedTo = (id: string) => new Set(kept.flatMap(p => {
      const had = p.pageId === id || !known.has(p.pageId) ? new Set() : units(str(known.get(p.pageId)!.content));
      return [...units(p.content)].filter(x => !had.has(x));
    }));
    const lost = (id: string, keep: number, after: ReadonlySet<string>) => {
      const page = known.get(id);
      // 用过这份文档的页面：只保原文里还在的，已经改掉的本来就该没（派活时算好的，见 usedPages）
      const old = Array.isArray(page?.keep) ? strings(page.keep) : [...unitsOf(str(page?.content))];
      const left = Array.isArray(page?.keep) && old.length < FEW ? 1 : old.filter(x => after.has(x)).length / (old.length || 1);
      console.log(`知识库整理${left < keep ? '没收下' : ''}：旧内容还剩 ${left.toFixed(2)}，至少要 ${keep}`);
      return left < keep;
    };
    const [sole, cited] = [strings(input.sole), strings(input.cited)];
    if ([...updated].some(id => known.has(id) && !sole.includes(id) && lost(id, cited.includes(id) ? KEEP_CITED : KEEP, movedTo(id))) || merges.some(m => lost(m.from, KEEP_MERGED, all))) return null;
    // 别处还有像的，不能算原文里删掉了：改过数字、换了说法、并到别的页面都行；原文依据自己改写了的，AI 要指出是哪一句取代的，对得上才放行
    if (strings(input.held).length) {
      const here = stays([...kept.map(p => p.content), ...[...known].filter(([id]) => !updated.has(id) && !gone.has(id)).map(([, p]) => str(p.content))], kept.map(p => freshIn(str(known.get(p.pageId)?.content), p.content)));
      const [source, page] = [finder(refs(input).filter(r => !Array.isArray(r.lines)).map(r => str(r.content))), finder(kept.map(p => p.content))];
      const replaced = finder((Array.isArray(out.replaced) ? out.replaced : []).map(obj).filter(r => quotes(str(r.by), source) && tells(str(r.by), page)).map(r => str(r.was)));
      const missing = strings(input.held).filter(s => !here(s) && replaced(units(s)).score < 0.8);
      console.log(`知识库核对${missing.length ? '没收下' : ''}：要留着的 ${strings(input.held).length} 句，少了 ${missing.length} 句`);
      if (missing.length) return { refuse: `去掉了别处还有的内容，又没写明被原文的哪一句取代：${missing.join('；')}`.slice(0, 200) };
    }
    // 自查只能撤核对的那一页：别的页面没给它们的原文
    const mayDrop = (id: string) => input.doc === true || id === input.focus;
    const drops = (Array.isArray(out.drops) ? out.drops : []).map(obj).filter(d => mayDrop(str(d.pageId))).flatMap(d => (known.has(str(d.pageId)) && !updated.has(str(d.pageId)) ? [{ id: str(d.pageId), why: hide(str(d.why)).slice(0, 200) }] : []));
    return { pages: kept, merges, clash, dropped, drops };
  },
};

/** 原料里夹带的号码和密钥，提示词拦不住的在这里抹掉 */
const SECRETS = [/(?<!\d)(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?!\d)/g, /(?<!\d)\d{17}[\dXx](?![\dA-Za-z])/g, /\b(?:sk-[\w-]{16,}|gh[pousr]_\w{20,}|AKIA[0-9A-Z]{16}|th_agent_[\w-]{43})/g, /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g];
const hide = (s: string) => SECRETS.reduce((t, re) => t.replace(re, '（已隐去）'), s);

/* ---------- 派活：AI 助手来取任务时顺便看一眼 ---------- */

interface Plan { wanted: string; executor: string; backup: string | null; handover: string; problem: string }

/** 问答后来被标成「没用」时加在原料末尾：已经写进页面的要改回来 */
const FLAG = '反馈：这个回答被标成「没用」，不能当依据。';
/** 飞书里删掉、作废的文档，加在原料末尾（wikiScan.ts） */
export const GONE = '这份文档已经从知识库里删掉或作废，不能再当依据。';
/** 有处理结果的，原来的答案只用来找出要改掉的地方 */
const WRONG = '原来的答案被标成「没用」，是错的，以处理结果为准；已经写进页面的要改掉：';
/** 作废了的原料：文档删掉了，或回答没用又没有处理结果 */
// 历史问答保留溯源与版本，不能再进入整理、周核对或合并的依据。
const coachSource = (alias: string) => `exists (select 1 from qa_entry ce join coach_binding cb on cb.key_id=ce.key_id
  where ce.id=${alias}.qa_id and ce.collected_by is null)`;
export const dead = (alias: string) => `(right(${alias}.content, ${FLAG.length}) = '${FLAG}' or right(${alias}.content, ${GONE.length}) = '${GONE}')`;
/** 只靠这一份原料（其他的都作废了）、没有人改过的页面 */
const SOLE = `select ps.page_id as id from wiki_page_source ps join wiki_page p on p.id = ps.page_id and (p.status = 'published' or p.withdrawn)
  where ps.source_id = $1 and not exists (select 1 from wiki_page_source o join wiki_source os on os.id = o.source_id where o.page_id = ps.page_id and o.source_id <> $1 and not ${dead('os')})
    and not exists (select 1 from wiki_page_version v where v.page_id = ps.page_id and v.saved_by is not null)`;
/** 问答记录里有答案、没被标「没用」的，或管理者写了处理结果的，收成原料；收过的问答有变化就重新整理 */
const takeQa = (c: Db, tenant: string) => c.query(
  `insert into wiki_source (title, content, added_by, qa_id)
   select q.title, q.content, q.owner, q.id
     from (select e.id, m.id as owner, g.good, left(regexp_replace(e.question, '\\s+', ' ', 'g'), 200) as title,
                  concat_ws(E'\\n\\n', '问题：' || e.question, case when e.feedback = 'useless' and e.resolution <> '' then $3 else '答案：' end || nullif(e.answer, ''), '处理结果：' || nullif(e.resolution, ''), case when not g.good then $2 end) as content
             from qa_entry e join agent_key k on k.id = e.key_id join member m on m.id = coalesce(e.collected_by, k.created_by),
                  lateral (select e.resolution <> '' or (e.answer <> '' and e.feedback is distinct from 'useless') as good) g
            where m.tenant_key = $1 and e.updated_at < now() - ${QA_SETTLE}
              and not exists (select 1 from coach_turn t where t.qa_id=e.id)
              and not exists (select 1 from coach_binding b where b.key_id=k.id and e.collected_by is null)) q
     left join wiki_source s on s.qa_id = q.id
    where (s.id is null and q.good) or (s.content <> q.content and s.status <> 'running')
   on conflict (qa_id) do update set title = excluded.title, content = excluded.content, status = 'waiting', score = 0, next_at = now(), wanted = '{}', note = ''`, [tenant, FLAG, WRONG]);

/** 上次没做成的：隔一会儿再试，分数满了就停下，等人点「再试一次」或页面又有变化 */
async function settle(c: Db) {
  await c.query(
    `update wiki_source s set status = case when s.score + ${SCORE} >= ${MAX_SCORE} then 'failed' else 'waiting' end, score = s.score + ${SCORE}, next_at = now() + ${WAIT}, task_id = null,
            note = left(t.error || case when (${dead('s')} or strpos(s.content, '${WRONG}') > 0) and exists (select 1 from wiki_page_source ps where ps.source_id = s.id) then '。这份依据已经作废，但用过它的页面还没改' else '' end, 300)
       from ai_task t where t.id = s.task_id and s.status = 'running' and t.status = 'failed'`);
  await c.query(
    `update wiki_page p set checked_version = case when p.check_score + ${SCORE} >= ${MAX_SCORE} then p.checked_version else 0 end, check_score = p.check_score + ${SCORE}, check_at = now() + ${WAIT}, check_task = null, check_note = t.error
       from ai_task t where t.id = p.check_task and t.status = 'failed'`);
}

/** 一份文档原料攒着没整理的改动（wikiScan.ts 记的），和整理到哪了：shown 是给 AI 看过全文的页面，wrote 是改过的，behind 是上一次做完还剩几页写着旧说法 */
export interface Pending { removed: Mark[]; added: Mark[]; shown?: string[]; wrote?: string[]; behind?: number }

/** 用过这篇文档（不管哪一段）的页面，逐句对照：还写着多少旧说法。hand 是有人改过的；live 是还有没作废的依据；direct 是直接用过的那几段里还有没作废的；
 *  lost 是标题讲的东西已经从原文里消失；cut 是它讲的东西只删没加；elsewhere 是有多少内容别的文档、问答也支持；held 是以前自动撤下、依据又回来了、还没放回去的；named 是提到了这次改动所在的标题 */
interface Used { held: boolean; named: boolean; id: string; title: string; status: string; version: number; hand: boolean; live: boolean; direct: boolean; lost: boolean; cut: boolean; elsewhere: number; trace: Trace }
async function usedPages(c: Db, docId: string, removed: Mark[], added: Mark[]): Promise<Used[]> {
  const { rows: pages } = await c.query<{ id: string; title: string; content: string; status: string; version: number; hand: boolean; direct: boolean }>(
    `select p.id, p.title, p.content, p.status, p.version, exists (select 1 from wiki_page_version v where v.page_id = p.id and v.saved_by is not null) as hand,
            exists (select 1 from wiki_page_source ps join wiki_source s on s.id = ps.source_id where ps.page_id = p.id and not ${coachSource('s')} and not ${dead('s')}) as direct
       from wiki_page p where (p.status = 'published' or p.withdrawn) and p.id in (select ps.page_id from wiki_page_source ps join wiki_source s on s.id = ps.source_id where s.doc_id = $1) order by p.id`, [docId]);
  // 每页现在还能靠什么：它用过的文档（整篇，不只那一段）和问答，作废的不算
  const { rows: refs } = await c.query<{ page: string; id: string; own: boolean }>(
    `select distinct ps.page_id as page, o.id, o.doc_id is not distinct from $2 as own from wiki_page_source ps join wiki_source s on s.id = ps.source_id join wiki_source o on o.id = s.id or o.doc_id = s.doc_id
      where ps.page_id = any($1) and not ${coachSource('o')} and not ${dead('o')} order by 1, 2`, [pages.map(p => p.id), docId]);
  const texts = new Map((await c.query<{ id: string; title: string; content: string }>('select id, title, content from wiki_source where id = any($1)', [[...new Set(refs.map(x => x.id))]])).rows.map(x => [x.id, x]));
  const cache = new Map<string, Live>();
  const liveFrom = (ids: string[]) => {
    const key = ids.join();
    const live = cache.get(key) ?? liveOf(ids.map(id => texts.get(id)!));
    cache.set(key, live);
    return live;
  };
  return pages.map(p => {
    const mine = refs.filter(x => x.page === p.id);
    const live = liveFrom(mine.map(x => x.id));
    const others = mine.filter(x => !x.own).map(x => x.id);
    const names = (path: string) => speaksOf(`${p.title}\n${p.content}`, path);
    const cut = !added.some(([path]) => names(path));
    return {
      held: p.status !== 'published' && p.direct, named: !cut || removed.some(([path]) => names(path)), id: p.id, title: p.title, status: p.status, version: p.version, hand: p.hand, live: mine.length > 0, direct: p.direct, cut,
      lost: trace({ title: p.title, content: p.title }, removed, live, cut).share >= MOSTLY_GONE,
      elsewhere: others.length ? drawnFrom(p.content, liveFrom(others).all) : 0, trace: trace(p, removed, live, cut),
    };
  });
}

/** 连着三次都没做成，多半是额度用完了：歇到半小时后。点了再试一次、换了执行方就不等 */
async function restUntil(c: Db): Promise<Date | null> {
  const { rows } = await c.query<{ until: Date | null }>(
    `select case when count(*) = 3 and bool_and(status = 'failed') and max(finished_at) > now() - interval '30 minutes' and max(finished_at) > (select max(updated_at) from ai_setting where feature in ('wiki', 'default'))
                 then max(finished_at) + interval '30 minutes' end as until
       from (select status, finished_at from ai_task where feature = 'wiki' and finished_at is not null order by finished_at desc limit 3) t`);
  return rows[0].until;
}

export async function queueWiki(pool: pg.Pool, tenant: string, plan: Plan): Promise<void> {
  await tx(pool, async c => {
    // 同时来两个 AI 助手也只派一个；自己的活一次一个，页面才不会互相覆盖
    const { rows: [set] } = await c.query<{ paused: boolean }>(`select paused from ai_setting where feature = 'wiki' for update skip locked`);
    if (!set) return;
    // 正在扫描或收活，等下次来取
    if (!(await c.query<{ ok: boolean }>('select pg_try_advisory_xact_lock($1) as ok', [WIKI_LOCK])).rows[0].ok) return;
    await settle(c);
    if (set.paused || plan.problem) return;
    // 有人在等的任务先做
    if ((await c.query(`select 1 from ai_task where status = 'queued' or (feature = 'wiki' and status = 'running') limit 1`)).rowCount) return;
    const { rows: [n] } = await c.query<{ hour: number }>(`select count(*)::int as hour from ai_task where feature = 'wiki' and created_at > now() - interval '1 hour'`);
    if (n.hour >= WIKI_PER_HOUR) return;
    if (await restUntil(c)) return;
    await takeQa(c, tenant);
    const add = async (member: string, input: Body) =>
      (await c.query<{ id: string }>(`insert into ai_task (member_id, feature, wanted, executor, backup, handover, input) values ($1, 'wiki', $2, $3, $4, $5, $6) returning id`,
        [member, plan.wanted, plan.executor, plan.backup, plan.handover, jsonOf(input)])).rows[0].id;

    // 旧文档先整理，新文档后整理：说法不一样时，留下的是新的
    for (;;) {
      const { rows: [source] } = await c.query<{ id: string; title: string; content: string; added_by: string; qa_id: string | null; wanted: string[]; doc_id: string | null; place: string; before: string; pending: Partial<Pending>; edited: string | null }>(
        `select s.id, s.title, s.content, s.added_by, s.qa_id, s.wanted, s.doc_id, s.place, s.before, s.pending, to_char(s.edited_at at time zone 'Asia/Shanghai', 'YYYY-MM-DD') as edited from wiki_source s join member m on m.id = s.added_by
          where s.status = 'waiting' and not ${coachSource('s')} and s.next_at <= now() and m.tenant_key = $1 order by coalesce(s.edited_at, s.created_at), s.id limit 1`, [tenant]);
      if (!source) break;
      // 上次撞上的同名页面（并掉的算到并进的那一页），和以前用过这份原料的页面
      const { rows } = await c.query<{ id: string }>(
        'select coalesce(p.merged_into, p.id) as id from wiki_page p where lower(p.title) = any($1) or p.id in (select page_id from wiki_page_source where source_id = $2)',
        [source.wanted.map(t => t.toLowerCase()), source.id]);
      const used = (await c.query<{ id: string }>('select page_id as id from wiki_page_source where source_id = $1', [source.id])).rows.map(r => r.id);
      // 原来的答案不作数了：不管有没有处理结果，用过它的页面都要改
      const disowned = source.doc_id ? source.content.endsWith(GONE) : Boolean(source.qa_id) && (source.content.endsWith(FLAG) || source.content.includes(WRONG));
      const loose = disowned && !source.doc_id;
      const [removed, added] = [source.pending.removed ?? [], source.pending.added ?? []];
      // 改了又改回去的，没有要整理的
      if (source.doc_id && !disowned && source.before !== '' && !removed.length && !added.length && !source.wanted.length && !source.before.endsWith(GONE)) {
        await finish(c, source.id, [], true);
        continue;
      }
      const traced = source.doc_id ? await usedPages(c, source.doc_id, removed, added) : [];
      const isStale = (p: Used) => (p.status === 'published' || p.held) && p.trace.gone.length > 0;
      // 作废的这一段，没有哪一页还写着，用过它的页面也都还有别的依据：不用叫 AI
      if (source.doc_id && disowned && !traced.some(p => isStale(p) || (p.status === 'published' && !p.direct))) {
        await finish(c, source.id, ['已经从飞书里删掉，没有页面还写着它'], true, 'flagged');
        continue;
      }
      // 还写着旧说法的排最前，再是提到这次改动的；没给 AI 看过的优先，一次放不下的下一次轮到
      const shown = source.pending.shown ?? [];
      const stale = new Map(traced.flatMap((p): [string, number][] => {
        const seen = shown.includes(p.id);
        if (isStale(p) || (disowned && p.status === 'published' && !p.direct)) return [[p.id, p.trace.share + (seen ? 0 : 2)]];
        return p.named && (p.status === 'published' || p.held) ? [[p.id, seen ? -0.5 : 1.5]] : [];
      }));
      const given = await material(c, source.title + source.content, rows.map(r => r.id), [...used, ...traced.filter(p => p.held).map(p => p.id)], stale);
      const task = await add(source.added_by, {
        sourceId: source.id, title: source.title, content: source.content, again: source.wanted.length > 0, disowned,
        sole: loose ? (await c.query<{ id: string }>(SOLE, [source.id])).rows.map(r => r.id) : [], cited: loose ? used : [],
        doc: Boolean(source.doc_id), place: source.place, editedAt: source.edited ?? '', removed, added,
        stale: traced.filter(isStale).map(p => `《${p.title}》：${p.trace.gone.slice(0, 5).join('；')}`),
        ...given, pages: given.pages.map(p => { const t = traced.find(x => x.id === p.id); return t ? { ...p, keep: [...t.trace.keep] } : p; }),
      });
      await c.query(`update wiki_source set status = 'running', task_id = $2 where id = $1`, [source.id, task]);
      return;
    }

    const { rows: [page] } = await c.query<Page & { admin: string; note: string }>(
      `select p.id, p.title, p.topic, p.summary, p.content, p.version, p.check_note as note, (select m.id from member m where m.tenant_key = $1 and m.is_admin and m.disabled_at is null order by m.id limit 1) as admin
         from wiki_page p where ${DUE} and p.check_at <= now()
          and not exists (select 1 from wiki_page x where x.checked_at > now() - ${TIDY_GAP})
        order by p.version = p.checked_version, p.checked_at nulls first, p.updated_at, p.id limit 1`, [tenant]);
    if (!page?.admin) return;
    const given = await material(c, page.title + page.topic + page.summary + page.content, [page.id]);
    const exists = new Set((await c.query<{ t: string }>('select lower(title) as t from wiki_page')).rows.map(r => r.t));
    const from = await refsOf(c, page);
    // 手里有原文时，别的页面里有人改过的不给看全文：没看过的改不了，也并不掉
    const { rows: hands } = from ? await c.query<{ id: string }>(`select id from wiki_page where id = any($1) and ${TOUCHED('wiki_page.id')}`, [given.pages.map(p => p.id)]) : { rows: [] };
    const seen = given.pages.filter(p => !hands.some(h => h.id === p.id));
    const task = await add(page.admin, {
      focus: page.id, dead: linkNames(page.content).filter(t => !exists.has(t.toLowerCase())), ...given,
      // 原文给全了的，只保原文里还有的；没给全的照常，旧内容要留一半以上
      ...(from ? { refs: from.refs, whole: from.whole, held: from.held, last: page.note, pages: seen.map(p => (p.id === page.id && from.whole ? { ...p, keep: from.keep } : p)) } : {}),
    });
    // 先记成查过，没做成的由 settle 改回来。页面有了新变化就重新记分
    await c.query('update wiki_page set checked_version = version, checked_at = now(), check_task = $2, check_score = case when checked_version = 0 then check_score else 0 end where id = $1', [page.id, task]);
  });
}

/* ---------- 收活：和任务结果同一个事务里写进页面 ---------- */

/** 扫描和收活共用的锁 */
export const WIKI_LOCK = 5_320_003;
type Result = { pages: (Draft & { pageId: string; version: number | null; replace: boolean; why: string; change: string })[]; merges: { from: string; version: number; into: string; why: string }[]; clash: string[]; drops: { id: string; why: string }[] };

export async function applyWiki(c: pg.PoolClient, task: string, input: Body, result: Body): Promise<void> {
  // 每晚的扫描也要动原料和来源关系：排队来，免得互相等
  await c.query('select pg_advisory_xact_lock($1)', [WIKI_LOCK]);
  const { pages, merges, clash, drops } = result as unknown as Result;
  const sourceId = str(input.sourceId);
  const later = (note: string, wanted: string[] = []) => sourceId
    ? c.query(`update wiki_source set status = 'waiting', next_at = now(), task_id = null, wanted = $2, note = $3 where id = $1`, [sourceId, wanted, note])
    // 这一页自己刚被改过或恢复过的，按它现在的状态来，不强行再查
    : c.query('update wiki_page set checked_version = case when version = $2 then 0 else checked_version end, check_task = null where id = $1', [str(input.focus), Number(obj((input.pages as unknown[])[0]).version)]);
  if (sourceId) {
    // 整理期间飞书里又改了：这次的作废，拿新的再来。原料已经删掉的，结果直接丢掉
    const { rows: [src] } = await c.query<{ content: string; pending: Partial<Pending> }>(`select content, pending from wiki_source s where id = $1 and not ${coachSource('s')} for update`, [sourceId]);
    if (!src) return;
    const same = (a: Mark[] | undefined, b: unknown) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
    if (src.content !== input.content || (input.doc === true && !(same(src.pending.removed, input.removed) && same(src.pending.added, input.added)))) return void await later('整理期间文档有改动，重新整理');
  }
  // 核对期间原文又变了：拿新的再核对一次
  if (!sourceId && refs(input).length) {
    const { rows } = await c.query<{ id: string; content: string }>(`select id, content from wiki_source s where id = any($1) and not ${coachSource('s')} and not ${dead('s')}`, [refs(input).map(r => str(r.id))]);
    const now = new Map(rows.map(r => [r.id, r.content]));
    const same = (r: Body) => { const text = now.get(str(r.id)); return Array.isArray(r.lines) ? strings(r.lines).every(l => marksOf(text ?? '').some(m => m[1] === l)) : text === r.content; };
    if (!refs(input).every(same)) return void await later('');
  }
  // 想新建的页面其实已经有了，只是这次没给它看全文：带上那几页再来一次
  if (sourceId && clash.length && input.again !== true) return void await later('已有同名页面，带上它重新整理', clash);
  const expected = new Map<string, number | null>([...pages.filter(p => p.pageId).map(p => [p.pageId, p.version] as const), ...merges.map(m => [m.from, m.version] as const)]);
  const { rows: now } = await c.query<{ id: string; version: number }>(`select id, version from wiki_page where id = any($1) and (status = 'published' or withdrawn) order by id for update`, [[...expected.keys()]]);
  const twins = await c.query('select 1 from wiki_page where lower(title) = any($1)', [pages.filter(p => !p.pageId).map(p => p.title.toLowerCase())]);
  // 整理期间页面被人改过：不盖掉，拿最新的再整理一次
  if (now.length !== expected.size || now.some(p => p.version !== expected.get(p.id)) || twins.rowCount) return void await later('整理期间页面有改动，重新整理');

  const tidy = !sourceId;
  if (tidy) await c.query(`update wiki_page set check_task = null, check_score = 0, check_note = '' where id = $1`, [str(input.focus)]);
  const written: string[] = [];
  for (const p of pages) {
    const values = [p.title, p.topic, p.summary, p.content];
    // 自查自己改过的不用再查，不然会没完没了
    const { rows: [saved] } = p.pageId
      ? await c.query<{ id: string }>(`update wiki_page set title = $1, topic = $2, summary = $3, content = $4, status = 'published', withdrawn = false, version = version + 1, updated_at = now(), checked_version = case when $6 then version + 1 else checked_version end where id = $5 returning id`, [...values, p.pageId, tidy])
      : await c.query<{ id: string }>(`insert into wiki_page (title, topic, summary, content, status, checked_version) values ($1, $2, $3, $4, 'published', case when $5 then 1 else 0 end) returning id`, [...values, tidy]);
    written.push(saved.id);
    // 整页换掉撤下的那一页：旧的来源不再是它的依据，旧内容的变化记录也不再显示
    if (p.replace) {
      await c.query('delete from wiki_page_source where page_id = $1', [saved.id]);
      await c.query(`update wiki_page_version set change = '' where page_id = $1`, [saved.id]);
    }
    await keepVersion(c, saved.id, { action: p.pageId ? 'edit' : 'create', why: p.why, change: p.replace ? '' : p.change, changedOn: changedOn(input, p), task });
    if (sourceId) await c.query('insert into wiki_page_source (page_id, source_id) values ($1, $2) on conflict do nothing', [saved.id, sourceId]);
    else if (!p.pageId || p.replace) await copySources(c, str(input.focus), saved.id);
    else await bringSources(c, input, saved.id, p.content);
  }
  for (const m of merges) {
    await c.query(`update wiki_page set status = 'merged', merged_into = $2, version = version + 1, updated_at = now() where id = $1`, [m.from, m.into]);
    await c.query('update wiki_page set merged_into = $2 where merged_into = $1', [m.from, m.into]);
    await keepVersion(c, m.from, { action: 'merge', why: m.why, task });
    await copySources(c, m.from, m.into);
  }
  if (!sourceId) {
    // AI 说整页讲的东西原文里都没有了，程序对照也找不到一半：撤成草稿
    const { rows } = await c.query<{ id: string; version: number; content: string }>(`select id, version, content from wiki_page where id = any($1) and status = 'published'`, [drops.map(d => d.id)]);
    for (const p of rows) {
      const from = await refsOf(c, p);
      if (from?.whole && drawnFrom(p.content, finder([...from.refs.map(r => r.content), ...from.held])) < 0.5) await pull(c, task, [p], ABSENT);
    }
    return;
  }
  if (input.doc === true) return void await settleDoc(c, task, sourceId, input, { written, drops, clash });
  const { rows: [{ retracted: before, seen }] } = await c.query<{ retracted: string; seen: string }>('select retracted, before as seen from wiki_source where id = $1', [sourceId]);
  const retracted = !input.disowned ? '' : str(input.content).endsWith(FLAG) ? 'flagged' : 'resolved';
  // 先写了处理结果、后来才标「没用」的：页面写的时候已经按处理结果来了
  const sameRuling = retracted === 'resolved' && ruling(seen) !== '' && ruling(seen) === ruling(str(input.content));
  // 只在刚作废、或者处理结果被清空的那一次撤：其余时候 AI 没改，多半是早就改对了，只写明让管理者看一眼
  const undone = retracted ? await withdraw(c, task, sourceId, written, !sameRuling && (!before || (before === 'resolved' && retracted === 'flagged'))) : '';
  const back = input.disowned ? 0 : await putBack(c, task, (await c.query<{ id: string }>('select page_id as id from wiki_page_source where source_id = $1', [sourceId])).rows.map(p => p.id));
  await finish(c, sourceId, [undone, clashNote(clash)], pages.length + back > 0, retracted);
}
const ruling = (s: string) => (s.includes('处理结果：') ? s.slice(s.lastIndexOf('处理结果：')) : '');
const clashNote = (clash: string[]) => (clash.length ? `想新建的页面和已有的重名，没有写：${clash.join('、')}` : '');
const finish = (c: pg.PoolClient, sourceId: string, notes: string[], did: boolean, retracted = '') =>
  c.query(`update wiki_source set status = 'done', task_id = null, wanted = '{}', score = 0, note = $2, retracted = $3, before = content, pending = '{}' where id = $1`,
    [sourceId, (notes.filter(Boolean).join('；') || (did ? '' : '没有值得留下的新内容')).slice(0, 300), retracted]);

/** 文档整理完，逐页查有没有改干净。还写着旧说法的再来一次，一次放不下、改不完的接着排，没有进展就停下写明。
 *  撤成草稿的只有四种，有人改过的页面都不撤：依据全没了；AI 说整页讲的东西都删了，程序也对得上；
 *  给 AI 看过、它一直没改，而这一页大半出自删掉的内容（只删没加，别的文档也不支持）；直接用过的那几段都作废了，剩下的原文里也找不到出处 */
async function settleDoc(c: pg.PoolClient, task: string, sourceId: string, input: Body, did: { written: string[]; drops: Result['drops']; clash: string[] }) {
  const { rows: [src] } = await c.query<{ docId: string; content: string; pending: Partial<Pending> }>('select doc_id as "docId", content, pending from wiki_source where id = $1', [sourceId]);
  const [removed, added] = [marks(input.removed), marks(input.added)];
  // 撤下的页面放回来之前先对照，这篇文档别的段还没整理的改动也算上：还写着旧说法的先不放
  const { rows: others } = await c.query<{ pending: Partial<Pending> }>('select pending from wiki_source where doc_id = $1 and id <> $2', [src.docId, sourceId]);
  const undone = await usedPages(c, src.docId, [...removed, ...others.flatMap(o => o.pending.removed ?? [])], added);
  const back = await putBack(c, task, undone.filter(p => p.held && !p.trace.gone.length).map(p => p.id));
  const given = (Array.isArray(input.pages) ? input.pages : []).map(p => str(obj(p).id));
  const shown = [...new Set([...(src.pending.shown ?? []), ...given, ...did.written])];
  const wrote = [...new Set([...(src.pending.wrote ?? []), ...did.written])];
  // 给 AI 看过、它觉得不用改的页面，内容和这份文档说的一样：也记成来源，另一份删了它还有依据
  if (!input.disowned) await support(c, sourceId, src.content, given);

  const all = await usedPages(c, src.docId, removed, added);
  const pages = removed.length || input.disowned ? all.filter(p => p.status === 'published') : [];
  const held = all.filter(p => p.held && p.trace.gone.length > 0);
  const orphans = pages.filter(p => !p.hand && !p.live);
  const dropped = pages.filter(p => !p.hand && p.live && p.elsewhere < ELSEWHERE && did.drops.some(d => d.id === p.id) && (p.trace.share >= MOSTLY_GONE || p.trace.support < 0.5));
  await pull(c, task, orphans, '唯一的依据已经从飞书知识库里删掉或作废，撤成草稿');
  await pull(c, task, dropped, GUTTED);
  // 给 AI 看过、它一直没改的。这次 3 页都用满了，可能是没轮到，先不算
  const refuses = (p: Used) => !p.hand && shown.includes(p.id) && !wrote.includes(p.id) && p.elsewhere < ELSEWHERE
    && ((p.cut && p.trace.gone.length > 0 && (p.trace.share >= MOSTLY_GONE || p.lost)) || (input.disowned === true && !p.direct && p.trace.support < 0.5));
  const rest = pages.filter(p => !orphans.includes(p) && !dropped.includes(p));
  let refused = did.written.length < MAX_PAGES ? rest.filter(refuses) : [];
  const behind = [...rest.filter(p => !refused.includes(p) && p.trace.gone.length > 0), ...held];
  // 还没给 AI 看过的接着给；这次一页新的都没给到，就不再等它，免得原地打转
  const fresh = given.some(id => !src.pending.shown?.includes(id));
  const unseen = fresh ? all.filter(p => p.named && !shown.includes(p.id) && (p.status === 'published' || p.held)) : [];
  const more = unseen.length > 0 || (behind.length > 0 && (src.pending.behind === undefined || behind.length < src.pending.behind || (fresh && behind.some(p => !shown.includes(p.id)))));
  if (!more) refused = rest.filter(refuses);
  await pull(c, task, refused, GUTTED);
  if (more) {
    await c.query(`update wiki_source set status = 'waiting', next_at = now(), task_id = null, pending = $2, note = $3 where id = $1`,
      [sourceId, jsonOf({ removed, added, shown, wrote, behind: behind.length || undefined } satisfies Pending), (behind.length ? `还有页面写着旧说法，再整理一次：${titlesOf(behind)}` : `还有页面讲到这次的改动，接着整理：${titlesOf(unseen)}`).slice(0, 300)]);
    return;
  }
  // 一直没改好的不放回来，断开来源，不然下次有改动又会把它放回来
  await c.query('delete from wiki_page_source where page_id = any($1)', [held.map(p => p.id)]);
  const out = [...orphans, ...dropped, ...refused];
  const left = rest.filter(p => !refused.includes(p) && (p.trace.gone.length > 0 || !p.live));
  await finish(c, sourceId, [out.length ? `撤成草稿：${titlesOf(out)}` : '', left.length ? `还写着已经改掉的说法，请看一眼：${titlesOf(left)}` : '', held.length ? `以前撤下的还写着已经改掉的说法，没有放回来：${titlesOf(held)}` : '', clashNote(did.clash)], did.written.length + back > 0, input.disowned ? 'flagged' : '');
}
const GUTTED = '这一页讲的内容已经从飞书文档里删掉，撤成草稿';
const ABSENT = '拿原文核对，这一页讲的内容已经找不到了，撤成草稿';
const titlesOf = (list: Used[]) => list.map(p => p.title).join('、');
/** 撤成草稿。对照以后又被人改过的不动 */
async function pull(c: pg.PoolClient, task: string, pages: { id: string; version: number }[], why: string) {
  for (const p of pages) {
    const { rowCount } = await c.query(`update wiki_page set status = 'draft', withdrawn = true, version = version + 1, updated_at = now() where id = $1 and version = $2 and status = 'published'`, [p.id, p.version]);
    if (!rowCount) continue;
    await keepVersion(c, p.id, { action: 'edit', why, task });
    // 文档还在，只是这部分没了：断开来源，不然文档下次有改动会把它放回来。内容又写回来时，同名新页面会换掉它
    if (why === GUTTED || why === ABSENT) await c.query('delete from wiki_page_source where page_id = $1', [p.id]);
  }
}
/** 这几页里，一大半内容这份原料也支持的，记成来源 */
async function support(c: pg.PoolClient, sourceId: string, content: string, ids: string[]) {
  const { rows } = await c.query<{ id: string; content: string }>(`select id, content from wiki_page where id = any($1) and status = 'published' and not exists (select 1 from wiki_page_source where page_id = wiki_page.id and source_id = $2)`, [ids, sourceId]);
  const find = finder([content]);
  for (const p of rows) if (drawnFrom(p.content, find) >= 0.5) await c.query('insert into wiki_page_source (page_id, source_id) values ($1, $2) on conflict do nothing', [p.id, sourceId]);
}

/** 回答被标成「没用」、AI 又没改到的页面：该撤的时候（now），只靠它的撤成草稿；其余的写明，让管理者看一眼。written 是这次写过的页面，新建的也算 */
async function withdraw(c: pg.PoolClient, task: string, sourceId: string, written: string[], now: boolean): Promise<string> {
  const { rows: gone } = !now ? { rows: [] } : await c.query<{ id: string; title: string; version: number }>(
    `select id, title, version from wiki_page where status = 'published' and id in (${SOLE}) and id <> all($2) for update`, [sourceId, written]);
  await pull(c, task, gone, '唯一的依据被标成「没用」，撤成草稿');
  const { rows: left } = await c.query<{ title: string }>(
    `select p.title from wiki_page_source ps join wiki_page p on p.id = ps.page_id where ps.source_id = $1 and p.status = 'published' and p.id <> all($2)`, [sourceId, written]);
  return [gone.length && `撤成草稿：${gone.map(p => p.title).join('、')}`, left.length && `${now ? '还用着这条回答、AI 没有改' : '用过这条回答、这次没有改，请看一眼'}：${left.map(p => p.title).join('、')}`].filter(Boolean).join('；');
}
/** 依据又能用了（比如改回「有用」）：之前自动撤下、这次 AI 没有改写的，原样放回来。返回放回了几页 */
async function putBack(c: pg.PoolClient, task: string, ids: string[]): Promise<number> {
  const { rows } = await c.query<{ id: string }>(
    `update wiki_page set status = 'published', withdrawn = false, version = version + 1, updated_at = now() where withdrawn and id = any($1) returning id`, [ids]);
  for (const p of rows) await keepVersion(c, p.id, { action: 'edit', why: '依据又能用了，重新发布', task });
  return rows.length;
}
/** 自查把内容从别的页面挪过来的：出处也跟过来，以后那份文档改了、删了才找得到这一页 */
async function bringSources(c: pg.PoolClient, input: Body, id: string, content: string) {
  const given = (input.pages as unknown[]).map(obj);
  // 只多了几个链接的不算挪了内容
  const plain = (s: string) => s.replace(LINK, '');
  const fresh = freshIn(plain(str(given.find(p => p.id === id)?.content)), plain(content));
  const { rows } = await c.query<{ id: string; content: string }>(
    `select distinct s.id, s.content from wiki_page_source ps join wiki_source s on s.id = ps.source_id
      where ps.page_id = any($1) and not ${coachSource('s')} and not ${dead('s')} and not exists (select 1 from wiki_page_source x where x.page_id = $2 and x.source_id = s.id)`, [given.map(p => str(p.id)), id]);
  for (const s of rows) if (drawnFrom(fresh, finder([s.content])) >= 0.3) await c.query('insert into wiki_page_source (page_id, source_id) values ($1, $2) on conflict do nothing', [id, s.id]);
}
/** 变化记哪天：拿几份原文核对的，取新写的话出自的那一份；看不出来的取最晚的 */
function changedOn(input: Body, p: { pageId: string; content: string }): string {
  const fresh = freshIn(str((input.pages as unknown[]).map(obj).find(x => x.id === p.pageId)?.content), p.content);
  const [best] = refs(input).map(r => ({ on: str(r.on), share: fresh ? drawnFrom(fresh, finder([str(r.content)])) : 0 })).sort((a, z) => z.share - a.share || z.on.localeCompare(a.on));
  return best?.on ?? str(input.editedAt);
}
const copySources = (c: pg.PoolClient, from: string, to: string) =>
  c.query('insert into wiki_page_source (page_id, source_id) select $2, source_id from wiki_page_source where page_id = $1 on conflict do nothing', [from, to]);

/* ---------- 管理者看进度、暂停、重试 ---------- */

export async function autoView(pool: pg.Pool, problem: string) {
  const [count, log, stuck, rest] = await Promise.all([
    pool.query<{ paused: boolean; waiting: number; running: boolean; toCheck: number; failed: number }>(
      `select (select paused from ai_setting where feature = 'wiki') as paused,
              (select count(*)::int from wiki_source where status in ('waiting', 'running')) as waiting,
              exists (select 1 from ai_task where feature = 'wiki' and status in ('queued', 'running')) as running,
              (select count(*)::int from wiki_page p where ${DUE}) as "toCheck",
              (select count(*)::int from wiki_source where status = 'failed') as failed`),
    pool.query(
      `select v.page_id as "pageId", v.version, v.title, v.action, coalesce(nullif(v.change, ''), v.why) as why, v.created_at as at, m.name as by, v.version = p.version and v.version > 1 as "canUndo", t.title as into
         from wiki_page_version v join wiki_page p on p.id = v.page_id left join member m on m.id = v.saved_by left join wiki_page t on t.id = p.merged_into and v.action = 'merge'
        order by v.created_at desc, v.page_id, v.version desc limit 20`),
    pool.query(`select id, title, check_note as note from wiki_page where status = 'published' and check_score >= ${MAX_SCORE} order by updated_at desc limit 20`),
    restUntil(pool),
  ]);
  return { ...count.rows[0], problem, log: log.rows, stuck: stuck.rows, restUntil: rest };
}
