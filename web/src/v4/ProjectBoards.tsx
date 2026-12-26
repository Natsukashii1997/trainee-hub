// GitHub Tidings 下面的热门榜单：独立双卡数据舱，涨星榜（近 7 天 / 近 30 天趋势折线）+ 历史榜（Skill 累计安装占比条）。
import { type CSSProperties, type MouseEvent, type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fmtDate } from '../lib/time';
import type { Board, Project } from './api';
import { Avatar, count, isStill, plus, trendLine } from './projectParts';

/** 先露出这么多，其余的点一下再看 */
const FIRST = 10;
const SPANS = [['d7', 7], ['d30', 30]] as const;
/** 趋势线画在 76×26 的框里，末尾的点不出框 */
const BOX = { left: 3, right: 73, top: 4, bottom: 22 };

interface Tip { title: string; body: string; x: number; y: number }

export function ProjectBoards({ boards }: { boards: Board[] }) {
  const [params, setParams] = useSearchParams();
  const [span, days] = SPANS.find(([id]) => id === params.get('tab')) ?? SPANS[0];
  const gainBoard = boards.find(b => b.id === span);
  const skills = boards.find(b => b.id === 'skills');
  const most = Math.max(1, ...(skills?.items ?? []).map(p => p.installs ?? 0));
  const host = useRef<HTMLDivElement>(null);
  const seen = useSeen(host);
  const [tip, setTip] = useState<Tip | null>(null);
  const summaryParts = [
    gainBoard?.items.length ? `${gainBoard.items.length} 个项目` : '',
    skills?.items.length ? `${skills.items.length} 个 Skill` : '',
  ].filter(Boolean);

  return (
    <section className="v4-band v4-ranks-band" aria-label="热门榜单">
      <div className="v4-ranks-intro">
        <h2>热门榜单</h2>
        {summaryParts.length > 0 && <span className="v4-ranks-count">{summaryParts.join(' · ')}</span>}
      </div>
      <div ref={host} className={`v4-ranks${seen ? ' seen' : ''}`}>
        <Rank
          title="涨星榜"
          note="新增 Star"
          moreUnit="个项目"
          metricKind="gain"
          board={gainBoard}
          onTip={setTip}
          extra={(
            <div className="v4-rank-span" data-active={span} role="group" aria-label="涨星榜的时间">
              <span className="v4-mini-thumb" aria-hidden="true" />
              {SPANS.map(([id, n]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={id === span}
                  onClick={() => setParams({ tab: id }, { replace: true, preventScrollReset: true })}
                >
                  近 {n} 天
                </button>
              ))}
            </div>
          )}
          value={p => (p.gain === null ? '' : plus(p.gain))}
          line={p => {
            const trend = trendLine(p.daily, BOX);
            return trend && <Spark path={trend.path} from={days < p.daily.length ? trend.x(p.daily.length - days) : 0} {...trend.end} />;
          }}
        />
        <Rank
          title="历史榜"
          note="Skill 累计安装"
          moreUnit="个 Skill"
          metricKind="installs"
          board={skills}
          onTip={setTip}
          extra={skills?.items.length ? <span className="v4-rank-tag">{`TOP ${skills.items.length}`}</span> : undefined}
          value={p => (p.installs === null ? '' : count(p.installs))}
          line={(p, i) => {
            const pct = Math.max(8, Math.round(((p.installs ?? 0) / most) * 100));
            const opacity = Math.max(0.45, 1 - i * 0.045).toFixed(2);
            return (
              <span className="v4-rank-bar" aria-hidden="true">
                <span className="v4-rank-bar-track">
                  <span className="v4-rank-bar-fill" style={{ width: `${pct}%`, opacity }} />
                </span>
              </span>
            );
          }}
        />
      </div>
      {tip && (
        <div className="v4-rank-tip" role="tooltip" style={{ left: tip.x, top: tip.y }}>
          <div className="v4-rank-tip-head">{tip.title}</div>
          <div>{tip.body}</div>
        </div>
      )}
    </section>
  );
}

/** 灰线打底，蓝线 + 柔光面积渐变叠在上面、从 from 往右露出来，末尾一个点 */
function Spark({ path, from, cx, cy }: { path: string; from: number; cx: number; cy: number }) {
  const id = useId();
  return (
    <span className="v4-rank-line" style={{ '--from': `${from.toFixed(1)}px` } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 76 26"><path d={path} /></svg>
      <svg viewBox="0 0 76 26">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#0070e0" stopOpacity="0.2" />
            <stop offset="1" stopColor="#0070e0" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path className="v4-rank-area" d={`${path}V24H0Z`} fill={`url(#${id})`} />
        <path d={path} />
        <circle cx={cx} cy={cy} r="2.3" />
      </svg>
    </span>
  );
}

function tipInfoOf(p: Project) {
  const title = p.name === p.source.split('/').at(-1)
    ? `${p.source}${p.stars !== null ? ` · ${count(p.stars)} Star` : ''}`
    : `${p.name} · ${p.source}`;
  const body = p.intro || p.line;
  return body ? { title, body } : null;
}

function tipPos(e: MouseEvent) {
  const pad = 16;
  const w = 310;
  const h = 96;
  let x = e.clientX + 16;
  let y = e.clientY + 14;
  if (x + w + pad > window.innerWidth) x = e.clientX - w - 16;
  if (y + h + pad > window.innerHeight) y = e.clientY - h - 14;
  return { x, y };
}

function Rank({
  title, note, moreUnit, metricKind, board, extra, value, line, onTip,
}: {
  title: string;
  note: string;
  moreUnit: string;
  metricKind: 'gain' | 'installs';
  board?: Board;
  extra?: ReactNode;
  value: (p: Project) => string;
  line: (p: Project, index: number) => ReactNode;
  onTip: (tip: Tip | null) => void;
}) {
  const [open, setOpen] = useState<string>();
  const items = board?.items ?? [];
  const all = open === board?.id;
  const list = useRef<HTMLOListElement>(null);
  useShuffle(list, board?.id);
  const toggled = useRef(-Infinity);
  const again = (e: MouseEvent) => e.timeStamp - toggled.current < 400;
  function toggle(e: MouseEvent) {
    if (again(e)) return;
    toggled.current = e.timeStamp;
    setOpen(all ? undefined : board?.id);
  }
  return (
    <section className="v4-board-card" aria-label={title}>
      <header className="v4-rank-head">
        <div className="v4-rank-title">
          <h3>{title}</h3>
          <p>{note}</p>
          {board?.late && <p className="v4-rank-late">数据停在 {fmtDate(board.day)}</p>}
        </div>
        {extra}
      </header>
      {items.length === 0 && <p className="v4-hint v4-rank-none">还没有数据。</p>}
      <ol ref={list} className="v4-rank-list" onClickCapture={e => { if (again(e)) e.preventDefault(); }}>
        {(all ? items : items.slice(0, FIRST)).map((p, i) => {
          const key = `${p.source}/${p.name}`;
          const [number, unit] = value(p).split(' ');
          const owner = p.source.split('/')[0];
          const topCls = i === 0 ? 'top-1' : i === 1 ? 'top-2' : i === 2 ? 'top-3' : '';
          const tipInfo = tipInfoOf(p);
          return (
            <li key={key} data-key={key} className={topCls || undefined} style={{ '--i': i } as CSSProperties}>
              <a
                className="v4-rank"
                href={p.url}
                target="_blank"
                rel="noreferrer"
                onMouseEnter={e => { if (tipInfo) onTip({ ...tipInfo, ...tipPos(e) }); }}
                onMouseMove={e => { if (tipInfo) onTip({ ...tipInfo, ...tipPos(e) }); }}
                onMouseLeave={() => onTip(null)}
              >
                <span className="v4-rank-no">{i + 1}</span>
                <Avatar project={p} />
                <span className="v4-rank-text">
                  <span className="v4-rank-name-row"><b>{p.name}</b><small>/ {owner}</small></span>
                  {p.line && <span className="v4-rank-desc">{p.line}</span>}
                </span>
                {line(p, i) || <span />}
                <b className={`v4-rank-num ${metricKind}`}>{number}{unit && <small>{unit}</small>}</b>
              </a>
            </li>
          );
        })}
      </ol>
      {items.length > FIRST && (
        <button type="button" className="v4-rank-more" aria-expanded={all} onClick={toggle}>
          <span>{all ? '收起' : `查看全部 ${items.length} ${moreUnit}`}</span>
          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
        </button>
      )}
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
    const time = { duration: 480, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
    for (const { key, row, line, top, from } of rows) {
      const was = before.spots.get(key);
      if (!was) {
        row.animate([{ opacity: 0 }, { opacity: 1 }], { ...time, delay: 100, fill: 'backwards' });
        continue;
      }
      const solid = { background: 'var(--v4-surface)', zIndex: was.top > top ? 2 : 1 };
      if (was.top !== top) row.animate([{ ...solid, transform: `translateY(${was.top - top}px)` }, { ...solid, transform: 'none' }], time);
      if (was.from !== from) line?.lastElementChild!.animate([was.from, from].map(x => ({ clipPath: `inset(-2px -2px -2px ${x})` })), time);
    }
  });
}
