// v4 发现页的 GitHub Tidings（PRD v4.0 第 4.4 节，issue #123、#144）：上面按用途分类的精选 3D 卡片，下面涨星榜和历史榜。
// 数据由 scripts/export-projects.mjs 从 github-tidings 导出；点进去直达 GitHub 或 skills.sh。
import { useLayoutEffect, useRef, useState } from 'react';
import { fmtDate } from '../lib/time';
import { fetchProjects } from './api';
import { Empty, Loaded } from './parts';
import { ProjectBoards } from './ProjectBoards';
import { ProjectFlow } from './ProjectFlow';
import { useLoad } from './session';

export default function Projects() {
  const load = useLoad(fetchProjects, []);
  const picks = load.data?.boards.find(b => b.id === 'picks');
  /** 几个榜里最新的数据日期 */
  const latest = (load.data?.boards ?? []).reduce((day, b) => (b.day > day ? b.day : day), '');
  const groups = [...new Set(picks?.items.map(p => p.group))];
  const [chosen, setChosen] = useState('');
  const group = groups.includes(chosen) ? chosen : groups[0];
  const tabsRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const sync = () => {
      const active = tabsRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
      if (active) setThumb({ left: active.offsetLeft, width: active.offsetWidth });
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [group, groups.length]);

  return (
    <div className="v4-tidings">
      <div className="v4-tidings-hero">
        <div className="v4-tidings-inner">
          <div className="v4-tidings-head">
            <div className="v4-tidings-title">
              <h1 className="v4-h1">GitHub Tidings</h1>
              {latest && <p className="v4-hint">{fmtDate(latest)} 更新</p>}
            </div>
            {groups.length > 1 && (
              <div ref={tabsRef} className="v4-flow-groups" role="group" aria-label="精选分类">
                {thumb && (
                  <span
                    className="v4-seg-thumb"
                    style={{ transform: `translateX(${thumb.left}px)`, width: thumb.width }}
                    aria-hidden="true"
                  />
                )}
                {groups.map(g => (
                  <button key={g} type="button" aria-pressed={g === group} onClick={() => setChosen(g)}>{g}</button>
                ))}
              </div>
            )}
          </div>
        </div>
        <Loaded load={load}>
          {({ boards, failed }) => boards.length === 0 ? (
            <div className="v4-tidings-inner">
              <Empty>{failed ? '项目数据读不出来，请联系管理者。' : '还没有项目数据。'}</Empty>
            </div>
          ) : (
            <>
              {failed && (
                <div className="v4-tidings-inner">
                  <p className="v4-alert">最新的数据没读出来，现在显示的是上一次的。</p>
                </div>
              )}
              {picks && <ProjectFlow key={group} items={picks.items.filter(p => p.group === group)} />}
            </>
          )}
        </Loaded>
      </div>
      {load.data && load.data.boards.length > 0 && <ProjectBoards boards={load.data.boards} />}
    </div>
  );
}
