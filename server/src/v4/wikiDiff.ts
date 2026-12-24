// 知识库的对照：文档这次改了哪些行（wikiScan.ts），页面里哪些话出自已经改掉、删掉的旧说法（wikiAuto.ts）。
// 一行总是连着它所在的标题一起看：表格里几条记录的「价格：1000 元」长得一样，脱离标题就分不清是谁改了价。

export const linesOf = (s: string) => s.split('\n').map(l => l.trim()).filter(Boolean);
/** 拿来比内容还在不在：汉字取相邻两个字，其余文字取整词，标点不算 */
export const units = (s: string) => new Set((s.toLowerCase().match(/\p{Script=Han}+|[^\p{Script=Han}\p{P}\p{S}\s]+/gu) ?? []).flatMap(w => (/^\p{Script=Han}{2,}$/u.test(w) ? Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2)) : [w])));

/* ---------- 文档改了哪些行 ---------- */

const SEP = ' › ';
/** 从中间切开的一段，开头写明上级标题，带着几级 */
const PLACE = /^（所在章节：(.*)）$/;
export const placeLine = (trail: { level: number; title: string }[]) => (trail.length ? `（所在章节：${trail.map(t => `${'#'.repeat(t.level)} ${t.title.replaceAll('›', '>')}`).join(SEP)}）\n` : '');
/** 去掉开头写明上级标题的那一行 */
export const withoutPlace = (text: string) => text.replace(/^（所在章节：.*）\n/, '');

/** 一行，连同它在哪一级标题下 */
export type Mark = readonly [path: string, line: string];
export function marksOf(text: string): Mark[] {
  let trail: { level: number; title: string }[] = [];
  return linesOf(text).flatMap((line, i): Mark[] => {
    const at = i === 0 ? PLACE.exec(line) : null;
    if (at) {
      trail = at[1].split(SEP).map(t => /^(#*) ?(.*)$/.exec(t)!).map(m => ({ level: m[1].length, title: m[2] }));
      return [];
    }
    const h = /^(#{1,6}) (.+)/.exec(line);
    if (h) trail = [...trail.filter(t => t.level < h[1].length), { level: h[1].length, title: h[2].trim().replaceAll('›', '>') }];
    // 标题只改了级别的不算改动
    return [[trail.map(t => t.title).join(SEP), h ? `# ${h[2].trim()}` : line]];
  });
}
/** 一堆行，同样的出现几次就算几次。take 拿走一个，没有就是 false */
export class Bag {
  private readonly left = new Map<string, number>();
  constructor(marks: Iterable<Mark> = []) { for (const m of marks) this.left.set(m.join('\n'), (this.left.get(m.join('\n')) ?? 0) + 1); }
  take(m: Mark): boolean {
    const n = this.left.get(m.join('\n')) ?? 0;
    if (n > 0) this.left.set(m.join('\n'), n - 1);
    return n > 0;
  }
}
/** 写给 AI 看的：同一个标题下的放在一起 */
export function show(marks: readonly Mark[]): string {
  let at: string | null = null;
  return marks.map(([path, line]) => {
    const head = path !== at && path ? `【${path}】\n` : '';
    at = path;
    return head + line;
  }).join('\n');
}

/* ---------- 页面里的话出自哪里 ---------- */

const clausesOf = (s: string) => s.split(/[\n。；;！!？?，]+|,(?!\d)/).map(t => ({ text: t.replace(/^[\s#>*-]+|[\s*]+$/g, ''), units: units(t) })).filter(c => c.units.size >= 2);

/** 在一批文字里找和这句最像的一句：score 是这句有多少在里面 */
export type Finder = (own: ReadonlySet<string>) => { score: number; hit: ReadonlySet<string> };
export function finder(texts: Iterable<string>): Finder {
  const at = new Map<string, number[]>();
  let n = 0;
  for (const line of new Set([...texts].flatMap(linesOf))) {
    for (const c of clausesOf(line)) {
      for (const u of c.units) {
        const list = at.get(u);
        if (list) list.push(n); else at.set(u, [n]);
      }
      n++;
    }
  }
  return own => {
    const count = new Map<number, number>();
    for (const u of own) for (const i of at.get(u) ?? []) count.set(i, (count.get(i) ?? 0) + 1);
    let [best, most] = [-1, 0];
    for (const [i, k] of count) if (k > most) [best, most] = [i, k];
    return { score: most / (own.size || 1), hit: new Set([...own].filter(u => at.get(u)?.includes(best))) };
  };
}
/** 这一页有多少出自这批文字 */
export function drawnFrom(page: string, from: Finder): number {
  const all = clausesOf(page);
  const size = (list: typeof all) => list.reduce((n, c) => n + c.units.size, 0);
  return size(all.filter(c => from(c.units).score >= 0.5)) / (size(all) || 1);
}
/** 这一页的话里，在这批文字里找得到出处的那些字词 */
export const backedBy = (page: string, from: Finder) => new Set(clausesOf(page).filter(c => from(c.units).score >= 0.5).flatMap(c => [...c.units]));
/** 这次新写上的话 */
export const freshIn = (was: string, now: string) => { const had = new Set(clausesOf(was).map(c => c.text)); return clausesOf(now).filter(c => !had.has(c.text)).map(c => c.text).join('\n'); };

/** 这句话还在：原样是某一页里的一句，或者在新写的话里有一半以上像（改了数字、换了说法）。旁边别的条目写得像、前面多了别的名字的都不算 */
export function stays(pages: string[], fresh: string[]): (line: string) => boolean {
  const keyOf = (own: ReadonlySet<string>) => [...own].join('\n');
  const same = new Set(pages.flatMap(clausesOf).map(c => keyOf(c.units)));
  const near = finder(fresh);
  return line => { const own = units(line); return same.has(keyOf(own)) || near(own).score >= 0.5; };
}
/** 这几句真的写在这批文字里，允许漏掉几个字 */
export const quotes = (text: string, from: Finder) => { const all = clausesOf(text); return all.length > 0 && all.every(c => from(c.units).score >= 0.8); };
/** 这一页写上了这几句里的哪怕一句 */
export const tells = (text: string, from: Finder) => clausesOf(text).some(c => from(c.units).score >= 0.5);

/** 这一页里在 known 找不到出处的话，别的原文里哪一节最像。比 known 里的都像、又有三成以上像就算：换过说法的也要找得到。每句只取最像的一节。
 *  像不等于讲的是同一个东西（每门课都有「费用」），path 是它在哪几级标题下，要一起给 AI 看；said 是这一页里像它的那几句 */
export function elsewhere<T extends { content: string }>(page: string, known: Finder, others: readonly T[]): { from: T; path: string; lines: string[]; said: string[] }[] {
  const lost = clausesOf(page).map(c => ({ text: c.text, own: c.units, score: known(c.units).score, at: null as { from: T; path: string } | null })).filter(c => c.score < 0.5);
  for (const c of lost) c.score = Math.max(c.score, 0.3 - Number.EPSILON);
  if (!lost.length) return [];
  for (const from of others) {
    const has = units(from.content);
    const maybe = lost.filter(c => [...c.own].filter(u => has.has(u)).length / c.own.size > c.score);
    if (!maybe.length) continue;
    for (const [path, marks] of Map.groupBy(marksOf(from.content), m => m[0])) {
      const find = finder(marks.map(m => m[1]));
      for (const c of maybe) { const { score } = find(c.own); if (score > c.score) [c.score, c.at] = [score, { from, path }]; }
    }
  }
  const found = new Map<string, { from: T; path: string; said: string[] }>();
  for (const { at, text } of lost) {
    if (!at) continue;
    const key = `${others.indexOf(at.from)}\n${at.path}`;
    found.set(key, { ...at, said: [...(found.get(key)?.said ?? []), text] });
  }
  return [...found.values()].map(({ from, path, said }) => ({ from, path, said, lines: marksOf(from.content).filter(m => m[0] === path).map(m => m[1]) }));
}

const mentions = (have: ReadonlySet<string>, name: string) => {
  const own = [...units(name)];
  return own.length > 0 && own.filter(u => have.has(u)).length / own.length >= 0.8;
};
/** 这一页提没提到这个标题讲的东西。没有标题的算提到 */
export const speaksOf = (page: string, path: string) => path === '' || mentions(units(page), path.split(SEP).at(-1)!);

/** 现在的原文。about 只看提到这几个名字的小节：问「甲的价格」时，别的记录写着一样的价格不算数 */
export interface Live { all: Finder; about(names: string[]): { find: Finder; has: ReadonlySet<string> } }
export function liveOf(sources: { title: string; content: string }[]): Live {
  const sections = sources.flatMap(s => [...Map.groupBy(marksOf(s.content), m => m[0])].map(([path, marks]) => ({ lines: marks.map(m => m[1]), has: units([s.title, path, ...marks.map(m => m[1])].join('\n')) })));
  const cache = new Map<string, { find: Finder; has: ReadonlySet<string> }>();
  return {
    all: finder(sections.flatMap(s => s.lines)),
    about(names) {
      const key = names.join('\n');
      const lines = () => sections.filter(s => names.every(n => mentions(s.has, n))).flatMap(s => s.lines);
      const found = cache.get(key) ?? { find: finder(lines()), has: units(lines().join('\n')) };
      cache.set(key, found);
      return found;
    },
  };
}

export interface Trace {
  /** 出自旧说法、现在的原文里已经没有的句子 */
  gone: string[];
  /** 这些句子占找得到出处的多少 */
  share: number;
  /** 整页有多少在现在的原文里找得到出处 */
  support: number;
  /** 改这一页时不能丢的：出处还在的，和找不到出处的（多半是换了说法）。大半都作废时，后者也多半跟着作废，不算 */
  keep: Set<string>;
}
/** 一句话有一半以上在原文里就算找到出处；新旧都找得到时看哪边更像，只差一点的算还在（多半是换了措辞），差的是数字的不算。
 *  页面标题、小标题或这句话里提到了某条记录，就只跟讲这条记录的原文比，记录的名字本身不算；写着这条记录已经改掉的数字的，不管别的字像不像都算旧说法。
 *  cut 是这一页讲的东西只删没加：没有换措辞这回事，和旧的几乎一样、现在的差一点，就是另一条写得很像的记录 */
export function trace(page: { title: string; content: string }, removed: readonly Mark[], live: Live, cut = false): Trace {
  const old = finder(removed.map(m => m[1]));
  const byPath = [...Map.groupBy(removed, m => m[0])].filter(([path]) => path).map(([path, marks]) => ({ names: path.split(SEP), find: finder(marks.map(m => m[1])), numbers: [...units(marks.map(m => m[1]).join('\n'))].filter(u => /\d{2}/.test(u)) }));
  const gone: string[] = [];
  const size = { gone: 0, live: 0, unknown: 0 };
  const [kept, unknown] = [new Set<string>(), new Set<string>()];
  let head = '';
  for (const line of linesOf(page.content)) {
    if (/^#{1,6} /.test(line)) head = line;
    for (const c of clausesOf(line)) {
      const here = units(`${page.title}\n${head}\n${c.text}`);
      let [was, is] = [old(c.units), live.all(c.units)];
      const own = byPath.map(p => {
        const names = p.names.filter(n => mentions(here, n));
        const called = units(names.join('\n'));
        const rest = new Set([...c.units].filter(u => !called.has(u)));
        const said = rest.size ? rest : c.units;
        return { names, said, was: p.find(said), old: names.length > 0 && p.numbers.some(u => said.has(u) && !live.about(names).has.has(u)) };
      }).filter(p => p.names.length && (p.old || p.was.score >= 0.5)).sort((a, z) => Number(z.old) - Number(a.old) || z.was.score - a.was.score || z.names.length - a.names.length)[0];
      if (own) [was, is] = [own.was, live.about(own.names).find(own.said)];
      const digits = [...was.hit].some(u => !is.hit.has(u) && /\d/.test(u));
      if (own?.old || (was.score >= 0.5 && was.score > is.score && (is.score < 0.8 || digits || (cut && was.score >= 0.9)))) {
        gone.push(c.text);
        size.gone += c.units.size;
      } else {
        const known = is.score >= 0.5;
        size[known ? 'live' : 'unknown'] += c.units.size;
        for (const u of c.units) (known ? kept : unknown).add(u);
      }
    }
  }
  const share = size.gone / (size.gone + size.live || 1);
  return { gone, share, support: size.live / (size.gone + size.live + size.unknown || 1), keep: share < 0.5 ? new Set([...kept, ...unknown]) : kept };
}
