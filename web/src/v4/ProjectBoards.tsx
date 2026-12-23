// GitHub Tidings 下面的两个榜（issue #144）：涨星榜切近 7 天、近 30 天；历史榜一个来源一行，写的是其中装得最多的那个 Skill。
import { type CSSProperties, type MouseEvent, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fmtDate } from '../lib/time';
import type { Board, Project } from './api';
import { Avatar, byline, count, isStill, plus, trendLine } from './projectParts';

/** 先露出这么多，其余的点一下再看 */
const FIRST = 10;
const SPANS = [['d7', 7], ['d30', 30]] as const;
/** 线画在 92×30 的框里，末尾的点不出框 */
const BOX = { left: 4, right: 88, top: 4, bottom: 26 };

export function ProjectBoards({ boards }: { boards: Board[] }) {
  const [params, setParams] = useSearchParams();
  const [span, days] = SPANS.find(([id]) => id === params.get('tab')) ?? SPANS[0];
  const skills = boards.find(b => b.id === 'skills');
  const most = Math.max(1, ...(skills?.items ?? []).map(p => p.installs ?? 0));
  const host = useRef<HTMLDivElement>(null);
  const seen = useSeen(host);
  return (
    <div ref={host} className={`v4-ranks${seen ? ' seen' : ''}`}>
      <Rank title="涨星榜" note="新增 Star" board={boards.find(b => b.id === span)}
        extra={(
          <div className="v4-rank-span" role="group" aria-label="涨星榜的时间">
            {SPANS.map(([id, n]) => <button key={id} type="button" aria-pressed={id === span} onClick={() => setParams({ tab: id }, { replace: true, preventScrollReset: true })}>近 {n} 天</button>)}
          </div>
        )}
        value={p => (p.gain === null ? '' : plus(p.gain))}
        line={p => {
          const trend = trendLine(p.daily, BOX);
          return trend && <Line under={trend.path} from={days < p.daily.length ? trend.x(p.daily.length - days) : 0} {...trend.end} />;
        }} />
      <Rank title="历史榜" note="Skill 累计安装" board={skills}
        value={p => (p.installs === null ? '' : count(p.installs))}
        line={p => {
          const cx = Number((BOX.left + ((p.installs ?? 0) / most) * (BOX.right - BOX.left)).toFixed(1));
          return <Line under={`M${BOX.left} 15H${BOX.right}`} over={`M${BOX.left} 15H${cx}`} cx={cx} cy={15} share />;
        }} />
    </div>
  );
}

/** 灰线打底，蓝线叠在上面、从 from 往右才露出来，末尾一个点。涨星榜是近 30 天每日新增，蓝的是榜单算的那几天；历史榜是和第一名比有多少 */
function Line({ under, over = under, from = 0, cx, cy, share }: { under: string; over?: string; from?: number; cx: number; cy: number; share?: boolean }) {
  return (
    <span className={`v4-rank-line${share ? ' share' : ''}`} style={{ '--from': `${from.toFixed(1)}px` } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 92 30"><path d={under} /></svg>
      <svg viewBox="0 0 92 30"><path d={over} /><circle cx={cx} cy={cy} r="2.5" /></svg>
    </span>
  );
}

/** 悬停时看的 */
const about = (p: Project) => [
  p.name === p.source.split('/').at(-1) ? p.source : `${p.name} · ${p.source}`,
  p.stars !== null && `共 ${count(p.stars)} Star`,
  p.skills !== null && p.skills > 1 && `这个来源有 ${p.skills} 个 Skill 上榜，这里是装得最多的`,
  p.line, p.intro !== p.line && p.intro, byline(p),
].filter(Boolean).join('\n');

function Rank({ title, note, board, extra, value, line }: { title: string; note: string; board?: Board; extra?: ReactNode; value: (p: Project) => string; line: (p: Project) => ReactNode }) {
  // 记的是展开了哪个榜：切到另一个榜就收起来
  const [open, setOpen] = useState<string>();
  const items = board?.items ?? [];
  const all = open === board?.id;
  const list = useRef<HTMLOListElement>(null);
  useShuffle(list, board?.id);
  // 点完「看全部」「收起」，鼠标底下换成了某一行，或者又是这个按钮：双击时第二下不算
  const toggled = useRef(-Infinity);
  const again = (e: MouseEvent) => e.timeStamp - toggled.current < 400;
  function toggle(e: MouseEvent) {
    if (again(e)) return;
    toggled.current = e.timeStamp;
    setOpen(all ? undefined : board?.id);
  }
  return (
    <section aria-label={title}>
      <header className="v4-rank-head">
        <h2>{title}</h2>
        <p className="v4-hint">{[note, board && `数据到 ${fmtDate(board.day)}`, items.some(p => p.ai) && '简介由 AI 写'].filter(Boolean).join(' · ')}</p>
        {extra}
      </header>
      {items.length === 0 && <p className="v4-hint v4-rank-none">还没有数据。</p>}
      <ol ref={list} className="v4-rank-list" onClickCapture={e => { if (again(e)) e.preventDefault(); }}>
        {(all ? items : items.slice(0, FIRST)).map((p, i) => {
          const key = `${p.source}/${p.name}`;
          const [number, unit] = value(p).split(' ');
          return (
            <li key={key} data-key={key} style={{ '--i': i } as CSSProperties}>
              <a className="v4-rank" href={p.url} target="_blank" rel="noreferrer" title={about(p)}>
                <span className="v4-rank-no">{i + 1}</span>
                <Avatar project={p} />
                <span className="v4-rank-text">
                  <span><b>{p.name}</b> <small>{p.source.split('/')[0]}</small></span>
                  {p.line && <span>{p.line}</span>}
                </span>
                {line(p) || <span />}
                <b className="v4-rank-num">{number}{unit && <small>{unit}</small>}</b>
              </a>
            </li>
          );
        })}
      </ol>
      {items.length > FIRST && <button type="button" className="v4-rank-more" aria-expanded={all} onClick={toggle}>{all ? '收起' : `看全部 ${items.length} 个`}</button>}
    </section>
  );
}

/** 第一次滚到眼前才开始画线 */
function useSeen(host: RefObject<HTMLElement | null>) {
  const [seen, setSeen] = useState(() => isStill() || !('IntersectionObserver' in window));
  useEffect(() => {
    if (seen) return;
    const watch = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) setSeen(true); }, { threshold: 0.15 });
    watch.observe(host.current!);
    return () => watch.disconnect();
  }, [seen, host]);
  return seen;
}

/** 换近 7 天、近 30 天时：两边都在榜上的，从原来的名次滑到新名次，蓝线跟着变长变短；新进来的淡入 */
function useShuffle(list: RefObject<HTMLOListElement | null>, id: string | undefined) {
  const last = useRef<{ id?: string; spots: Map<string, { top: number; from: string }> }>({ spots: new Map() });
  useLayoutEffect(() => {
    const rows = [...list.current!.children].map(li => {
      const [row, line] = [li.querySelector<HTMLElement>('.v4-rank')!, li.querySelector<HTMLElement>('.v4-rank-line')];
      return { key: (li as HTMLElement).dataset.key!, row, line, top: (li as HTMLElement).offsetTop, from: line?.style.getPropertyValue('--from') ?? '0px' };
    });
    const before = last.current;
    last.current = { id, spots: new Map(rows.map(r => [r.key, r])) };
    if (!before.id || before.id === id || isStill()) return;
    const time = { duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
    for (const { key, row, line, top, from } of rows) {
      const was = before.spots.get(key);
      if (!was) {
        row.animate([{ opacity: 0 }, { opacity: 1 }], { ...time, delay: 120, fill: 'backwards' });
        continue;
      }
      // 滑动时垫上底色、往上走的压在上面，经过别的行时字不叠在一起
      const solid = { background: 'var(--v4-bg)', zIndex: was.top > top ? 2 : 1 };
      if (was.top !== top) row.animate([{ ...solid, transform: `translateY(${was.top - top}px)` }, { ...solid, transform: 'none' }], time);
      if (was.from !== from) line?.lastElementChild!.animate([was.from, from].map(x => ({ clipPath: `inset(-2px -2px -2px ${x})` })), time);
    }
  });
}
