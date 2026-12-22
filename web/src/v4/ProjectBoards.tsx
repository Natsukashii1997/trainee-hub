// GitHub Tidings 下面的两个榜（issue #144）：涨星榜切近 7 天、近 30 天；历史榜一个来源一行，写的是其中装得最多的那个 Skill。
import { type CSSProperties, type ReactNode, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fmtDate } from '../lib/time';
import type { Board, Project } from './api';
import { Avatar, byline, count, plus } from './projectParts';

/** 先露出这么多，其余的点一下再看 */
const FIRST = 10;
const SPANS = [['d7', 7], ['d30', 30]] as const;
/** 历史榜的横条有几格 */
const CELLS = 15;

export function ProjectBoards({ boards }: { boards: Board[] }) {
  const [params, setParams] = useSearchParams();
  const [span, days] = SPANS.find(([id]) => id === params.get('tab')) ?? SPANS[0];
  const skills = boards.find(b => b.id === 'skills');
  const most = Math.max(1, ...(skills?.items ?? []).map(p => p.installs ?? 0));
  return (
    <div className="v4-ranks">
      <Rank key={span} title="涨星榜" note="按新增 Star 排" board={boards.find(b => b.id === span)}
        extra={(
          <div className="v4-rank-span" role="group" aria-label="涨星榜的时间">
            {SPANS.map(([id, n]) => <button key={id} type="button" aria-pressed={id === span} onClick={() => setParams({ tab: id }, { replace: true, preventScrollReset: true })}>近 {n} 天</button>)}
          </div>
        )}
        cells={p => (
          <>
            <Bars daily={p.daily} days={days} />
            <span className="v4-rank-num"><b>{p.gain !== null && plus(p.gain)}</b>{p.stars !== null && <small>共 {count(p.stars)}</small>}</span>
          </>
        )} />
      <Rank title="历史榜" note="按 Skill 累计安装量排" board={skills}
        cells={p => (
          <>
            <span className="v4-rank-share" style={{ '--cells': Math.max(1, Math.round(((p.installs ?? 0) / most) * CELLS)) } as CSSProperties} aria-hidden="true" />
            <span className="v4-rank-num"><b>{p.installs !== null && count(p.installs)}</b></span>
          </>
        )} />
    </div>
  );
}

/** 悬停时看的 */
const about = (p: Project) => [
  p.name === p.source.split('/').at(-1) ? p.source : `${p.name} · ${p.source}`,
  p.skills !== null && p.skills > 1 && `这个来源有 ${p.skills} 个 Skill 上榜，这里是装得最多的`,
  p.intro, byline(p),
].filter(Boolean).join('\n');

function Rank({ title, note, board, extra, cells }: { title: string; note: string; board?: Board; extra?: ReactNode; cells: (p: Project) => ReactNode }) {
  const [all, setAll] = useState(false);
  const items = board?.items ?? [];
  return (
    <section aria-label={title}>
      <header className="v4-rank-head">
        <h2>{title}</h2>
        <p className="v4-hint">{[note, board && `数据到 ${fmtDate(board.day)}`].filter(Boolean).join(' · ')}</p>
        {extra}
      </header>
      {items.length === 0 && <p className="v4-hint">还没有数据。</p>}
      <ol className="v4-rank-list">
        {(all ? items : items.slice(0, FIRST)).map((p, i) => (
          <li key={`${p.source}/${p.name}`}>
            <a className="v4-rank" href={p.url} target="_blank" rel="noreferrer" title={about(p)}>
              <span className="v4-rank-no">{i + 1}</span>
              <Avatar project={p} lazy />
              <span className="v4-rank-text">
                <span><b>{p.name}</b> <small>{p.source.split('/')[0]}</small></span>
                <span>{p.line}</span>
              </span>
              {cells(p)}
            </a>
          </li>
        ))}
      </ol>
      {items.length > FIRST && <button type="button" className="v4-rank-more" onClick={() => setAll(!all)}>{all ? '收起' : `看全部 ${items.length} 个`}</button>}
    </section>
  );
}

/** 近 30 天每日新增；榜单算的那几天是蓝的，之前的是灰的 */
function Bars({ daily, days }: { daily: Project['daily']; days: number }) {
  const top = Math.max(1, ...daily.map(n => n ?? 0));
  const bars = (from: number, to: number) => daily.slice(from, to).map((n, i) => {
    const h = n && n > 0 ? Math.max(1, Math.round((n / top) * 24)) : 0;
    return h ? `M${(from + i) * 3} ${24 - h}h2v${h}h-2z` : '';
  }).join('');
  const split = Math.max(0, daily.length - days);
  return <svg className="v4-rank-bars" viewBox="0 0 89 24" aria-hidden="true"><path d={bars(0, split)} /><path className="now" d={bars(split, daily.length)} /></svg>;
}
