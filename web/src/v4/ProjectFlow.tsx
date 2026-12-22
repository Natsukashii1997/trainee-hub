// GitHub Tidings 上面的卡片切换（issue #144）：中间一张正对，两侧后退、转角、变淡，自动往下放。效果照 coverflow23 看得见的样子自己写的。
// 两侧的卡有一截被挡住，所以只放头像和名字，摆在露出来的那块中间；转到中间才展开。
import { type CSSProperties, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Project } from './api';
import { phrases } from './newsKind';
import { Avatar, byline, count, PixelTrend, plus } from './projectParts';

/** 第 i 张离中间几张，左边是负的。两头接成一圈；不到 7 张不接，不然会看见卡片从一头飞到另一头 */
export function offset(i: number, at: number, n: number) {
  if (n < 7) return i - at;
  const d = (((i - at) % n) + n) % n;
  return d > n / 2 ? d - n : d;
}

/** 不给 onPlaying 就没有播放按钮 */
export function ProjectFlow({ items, paint, playing, onPlaying }: { items: Project[]; paint: string; playing: boolean; onPlaying?: (playing: boolean) => void }) {
  const n = items.length;
  const [at, setAt] = useState(0);
  const go = (to: number) => setAt(((to % n) + n) % n);
  const now = items[at];

  // 左右键换一张，焦点原来在卡片里的跟着走；正在打字、按着组合键时不管
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const from = e.target instanceof Element ? e.target : null;
      if (from?.closest('input, textarea, select, [contenteditable], header')) return;
      flushSync(() => go(at + step));
      from?.closest('.v4-flow-stage')?.querySelector<HTMLElement>('.on a')?.focus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <section className="v4-flow" data-paint={paint} aria-label="精选项目">
      <ol className="v4-flow-stage">
        {items.map((p, i) => {
          const d = offset(i, at, n);
          const on = d === 0;
          const owner = p.source.split('/')[0];
          return (
            <li key={p.source} className={`v4-flow-card${on ? ' on' : ''}`} aria-hidden={on ? undefined : true}
              style={{ '--d': d, '--a': Math.abs(d), '--s': Math.sign(d) } as CSSProperties} onClick={on ? undefined : () => go(i)}>
              <PixelTrend daily={p.daily} />
              <Avatar project={p} />
              <p className="v4-flow-name" aria-hidden="true">{p.name}<small>{owner}</small></p>
              <div className="v4-flow-info" inert={!on}>
                <h2><a href={p.url} target="_blank" rel="noreferrer" title={p.intro || undefined}>{p.name}</a></h2>
                <p className="v4-flow-by">{[owner, p.kind].filter(Boolean).join(' · ')}</p>
                <p className="v4-flow-line">{phrases(p.line || '还没有简介')}</p>
                {p.uses.length > 0 && <ul>{p.uses.map(u => <li key={u}>{u}</li>)}</ul>}
                <p className="v4-flow-num">
                  {p.stars !== null && <span><b>{count(p.stars)}</b> Star</span>}
                  {p.gain !== null && <span>{`近 ${p.daily.length} 天 ${plus(p.gain)}`}</span>}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="v4-flow-ctl">
        {n > 1 && (
          <div className="v4-flow-dots">
            {onPlaying && (
              <button type="button" className="v4-flow-play" aria-label={playing ? '暂停自动播放' : '自动播放'} onClick={() => onPlaying(!playing)}>
                <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d={playing ? 'M4 3h2.5v10H4zM9.5 3H12v10H9.5z' : 'M5 2.8v10.4L13 8z'} /></svg>
              </button>
            )}
            {items.map((p, i) => (
              <button key={p.source} type="button" aria-label={`第 ${i + 1} 个：${p.name}`} aria-current={i === at || undefined} onClick={() => go(i)}>
                {/* 外圈转满一圈就换下一张 */}
                {i === at && <svg className={playing ? 'run' : undefined} viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="9" pathLength="1" onAnimationEnd={() => go(at + 1)} /></svg>}
              </button>
            ))}
          </div>
        )}
        <p className="v4-hint">{byline(now)}</p>
        <p className="v4-hidden" aria-live={playing ? 'off' : 'polite'}>{`第 ${at + 1} 个，共 ${n} 个：${now.name}`}</p>
      </div>
    </section>
  );
}
