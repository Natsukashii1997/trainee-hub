// v4 发现页的 GitHub Tidings（PRD v4.0 第 4.4 节，issue #123、#144）：上面按用途分类的精选项目，下面涨星榜和历史榜。
// 数据由 scripts/export-projects.mjs 从 github-tidings 导出；它的网站 2026-12-21 下线了，所以点进去去 GitHub 和 skills.sh。
import { useState } from 'react';
import { fmtDate } from '../lib/time';
import { fetchProjects } from './api';
import { Empty, Loaded } from './parts';
import { ProjectBoards } from './ProjectBoards';
import { ProjectFlow } from './ProjectFlow';
import { useLoad } from './session';

/** 一个分类一种颜色，按先后排；颜色在 pages.css 的 [data-paint] */
const PAINTS = ['sky', 'violet', 'green', 'yellow', 'blue'];

export default function Projects() {
  const load = useLoad(fetchProjects, []);
  const picks = load.data?.boards.find(b => b.id === 'picks');
  const groups = [...new Set(picks?.items.map(p => p.group))];
  const [chosen, setChosen] = useState('');
  const group = groups.includes(chosen) ? chosen : groups[0];
  // 系统设了减少动态效果时动画全关（app.css），外圈走不动，所以不自动往下放，也不给播放按钮
  const [still] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  const [playing, setPlaying] = useState(!still);
  return (
    <>
      <div className="v4-news-bar">
        <h1 className="v4-h1">GitHub Tidings</h1>
        {picks && <p className="v4-hint">数据到 {fmtDate(picks.day)}</p>}
        {groups.length > 1 && (
          <div className="v4-flow-groups" role="group" aria-label="精选分类">
            {groups.map(g => <button key={g} type="button" aria-pressed={g === group} onClick={() => setChosen(g)}>{g}</button>)}
          </div>
        )}
      </div>
      <Loaded load={load}>
        {({ boards, failed }) => boards.length === 0 ? <Empty>{failed ? '项目数据读不出来，请联系管理者。' : '还没有项目数据。'}</Empty> : (
          <>
            {failed && <p className="v4-alert">最新的数据没读出来，现在显示的是上一次的。</p>}
            {picks && <ProjectFlow key={group} items={picks.items.filter(p => p.group === group)} paint={PAINTS[groups.indexOf(group) % PAINTS.length]} playing={playing} onPlaying={still ? undefined : setPlaying} />}
            <ProjectBoards boards={boards} />
          </>
        )}
      </Loaded>
    </>
  );
}
