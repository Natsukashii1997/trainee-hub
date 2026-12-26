// v4 发现页的 GitHub Tidings（PRD v4.0 第 4.4 节，issue #123、#144）：上面按用途分类的精选 3D 卡片，下面涨星榜和历史榜。
// 数据由 scripts/export-projects.mjs 从 github-tidings 导出；点进去直达 GitHub 或 skills.sh。
import { useState } from 'react';
import { fmtDate } from '../lib/time';
import { fetchProjects } from './api';
import { Empty, Loaded } from './parts';
import { ProjectBoards } from './ProjectBoards';
import { ProjectFlow } from './ProjectFlow';
import { useLoad } from './session';
import { PageHead, Segmented } from './shell';

export default function Projects() {
  const load = useLoad(fetchProjects, []);
  const picks = load.data?.boards.find(b => b.id === 'picks');
  /** 几个榜里最新的数据日期 */
  const latest = (load.data?.boards ?? []).reduce((day, b) => (b.day > day ? b.day : day), '');
  const groups = [...new Set(picks?.items.map(p => p.group))];
  const [chosen, setChosen] = useState('');
  const group = groups.includes(chosen) ? chosen : groups[0];

  return (
    <div className="v4-tidings">
      <PageHead
        title="GitHub Tidings"
        line
        beside={latest && (
          <span className="v4-date-pill v4-tidings-date">
            <i aria-hidden="true" />
            {fmtDate(latest)} 更新
          </span>
        )}
        actions={groups.length > 1 && <Segmented label="精选分类" options={groups.map(g => [g, g] as const)} value={group} onChange={setChosen} />}
      />
      <div className="v4-tidings-hero">
        <Loaded load={load}>
          {({ boards, failed }) => boards.length === 0 ? (
            <Empty>{failed ? '项目数据读不出来，请联系管理者。' : '还没有项目数据。'}</Empty>
          ) : (
            <>
              {failed && (
                <p className="v4-alert">最新的数据没读出来，现在显示的是上一次的。</p>
              )}
              {picks?.late && <p className="v4-alert">精选的数据停在 {fmtDate(picks.day)}，补上后会自动更新。</p>}
              {picks && <ProjectFlow key={group} items={picks.items.filter(p => p.group === group)} />}
            </>
          )}
        </Loaded>
      </div>
      {load.data && load.data.boards.length > 0 && <ProjectBoards boards={load.data.boards} />}
    </div>
  );
}
