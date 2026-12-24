// 知识库页面和飞书原文逐句对照：页面里的每句话出自现在的原文，还是出自已经改掉、删掉的旧说法。
// 一段原文常常挤着好几条记录，光知道「页面用过这一段」分不清谁靠谁，所以撤不撤、改没改干净都看这里（wikiAuto.ts）。

export const linesOf = (s: string) => s.split('\n').map(l => l.trim()).filter(Boolean);
/** 拿来比内容还在不在：汉字取相邻两个字，其余文字取整词，标点不算 */
export const units = (s: string) => new Set((s.toLowerCase().match(/\p{Script=Han}+|[^\p{Script=Han}\p{P}\p{S}\s]+/gu) ?? []).flatMap(w => (/^\p{Script=Han}{2,}$/u.test(w) ? Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2)) : [w])));

const clausesOf = (s: string) => s.split(/[\n。；;！!？?，]+|,(?!\d)/).map(t => ({ text: t.replace(/^[\s#>*-]+|[\s*]+$/g, ''), units: units(t) })).filter(c => c.units.size >= 2);

/** 在一批文字里找和这句最像的一句：score 是这句有多少在里面 */
export type Finder = (own: ReadonlySet<string>) => { score: number; hit: ReadonlySet<string> };
export function finder(texts: Iterable<string>): Finder {
  const at = new Map<string, number[]>();
  let n = 0;
  for (const line of new Set([...texts].flatMap(linesOf))) {
    for (const c of clausesOf(line)) {
      for (const u of c.units) at.set(u, [...(at.get(u) ?? []), n]);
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

/** 这一页有多少出自这批文字（几乎原样的才算） */
export function drawnFrom(page: string, from: Finder): number {
  const all = clausesOf(page);
  const size = (list: typeof all) => list.reduce((n, c) => n + c.units.size, 0);
  return size(all.filter(c => from(c.units).score >= 0.8)) / (size(all) || 1);
}

export interface Trace {
  /** 出自旧说法、现在的原文里已经没有的句子 */
  gone: string[];
  /** 这些句子占找得到出处的多少 */
  share: number;
  /** 改这一页时不能丢的：出处还在的，和找不到出处的（多半是换了说法）。大半都作废时，后者也多半跟着作废，不算 */
  keep: Set<string>;
}
/** 一句话有一半以上在原文里就算找到出处；新旧都找得到时看哪边更像，只差一点的算还在（多半是换了措辞），差的是数字的不算。
 *  cut 是原文只删没加：没有换措辞这回事，和旧的几乎一样、现在的差一点，就是另一条写得很像的记录 */
export function trace(page: string, removed: Finder, live: Finder, cut = false): Trace {
  const gone: string[] = [];
  const size = { gone: 0, live: 0 };
  const [kept, unknown] = [new Set<string>(), new Set<string>()];
  for (const c of clausesOf(page)) {
    const [was, is] = [removed(c.units), live(c.units)];
    const digits = [...was.hit].some(u => !is.hit.has(u) && /\d/.test(u));
    if (was.score >= 0.5 && was.score > is.score && (is.score < 0.8 || digits || (cut && was.score >= 0.9))) {
      gone.push(c.text);
      size.gone += c.units.size;
    } else {
      const known = is.score >= 0.5;
      if (known) size.live += c.units.size;
      for (const u of c.units) (known ? kept : unknown).add(u);
    }
  }
  const share = size.gone / (size.gone + size.live || 1);
  return { gone, share, keep: share < 0.5 ? new Set([...kept, ...unknown]) : kept };
}
