// v4 发现页的 GitHub 项目（PRD v4.0 第 4.4 节，issue #123）：涨星榜、热点、精选，点进去跳 GitHub。
// 数据由 scripts/export-projects.mjs 从 github-tidings 导出；它的网站 2026-12-21 下线了，所以不跳那边。
import { useSearchParams } from 'react-router-dom';
import { fmtDate } from '../lib/time';
import { type Board, type BoardId, fetchProjects, type Project } from './api';
import { Empty, Loaded } from './parts';
import { useLoad } from './session';

const TABS: [BoardId, string][] = [['d1', '近 1 天涨星'], ['d7', '近 7 天涨星'], ['d30', '近 30 天涨星'], ['hot', '热点'], ['picks', '精选']];
const NOTE: Record<BoardId, string> = {
  d1: '新增 Star 最多的项目', d7: '新增 Star 最多的项目', d30: '新增 Star 最多的项目',
  hot: 'Hacker News 和 V2EX 上讨论最多的项目，热度是点数加评论数', picks: '按用途分类挑出来的项目',
};
/** 12345 写成 1.2 万 */
const count = (n: number) => (n >= 10000 ? `${(n / 10000).toFixed(1)} 万` : n.toLocaleString('zh-CN'));

export default function Projects() {
  const [params, setParams] = useSearchParams();
  const load = useLoad(fetchProjects, []);
  return (
    <>
      <h1 className="v4-h1">GitHub Tidings</h1>
      <Loaded load={load}>
        {({ boards, failed }) => {
          const board = boards.find(b => b.id === params.get('tab')) ?? boards[0];
          if (!board) return <Empty>{failed ? '项目数据读不出来，请联系管理者。' : '还没有项目数据。'}</Empty>;
          return (
            <>
              <div className="v4-filter" role="group" aria-label="榜单">
                {TABS.filter(([id]) => boards.some(b => b.id === id)).map(([id, label]) => (
                  <button key={id} type="button" className="v4-chip" aria-pressed={id === board.id} onClick={() => setParams({ tab: id })}>{label}</button>
                ))}
              </div>
              {failed && <p className="v4-alert">最新的数据没读出来，现在显示的是上一次的。</p>}
              <p className="v4-hint">{NOTE[board.id]} · 数据到 {fmtDate(board.day)}</p>
              <Groups board={board} />
            </>
          );
        }}
      </Loaded>
    </>
  );
}

/** 精选按分类分段，其余一段到底 */
function Groups({ board }: { board: Board }) {
  const groups = [...new Set(board.items.map(p => p.group))];
  return groups.map(g => {
    const grid = <div className="v4-grid">{board.items.filter(p => p.group === g).map(p => <ProjectCard key={p.repo} project={p} />)}</div>;
    return g ? <section key={g} className="v4-section" aria-label={g}><h2 className="v4-h2">{g}</h2>{grid}</section> : <div key="all">{grid}</div>;
  });
}

function ProjectCard({ project: p }: { project: Project }) {
  const [owner, name] = p.repo.split('/');
  return (
    <article className="v4-card">
      <p className="v4-card-label">{owner}</p>
      <h3 className="v4-card-title v4-project-title"><a href={p.url} target="_blank" rel="noreferrer">{name}</a></h3>
      <p className="v4-card-text v4-project-intro">{p.intro || '没有简介。'}</p>
      <p className="v4-card-meta v4-project-meta">
        {[p.gain !== null && `+${count(p.gain)} Star`, p.heat !== null && `热度 ${count(p.heat)}`, p.stars !== null && `共 ${count(p.stars)} Star`, p.lang].filter(Boolean).join(' · ')}
        {p.ai && <><br />简介由 {p.ai.by} 写于 {fmtDate(p.ai.at)}</>}
      </p>
    </article>
  );
}
