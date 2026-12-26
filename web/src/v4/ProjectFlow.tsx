// GitHub Tidings 上面的 3D Coverflow 卡片切换：单卡自洽（封面、类型、项目名、介绍、适用功能、星数），侧翼静谧退后，底部极简圆点。
import { type CSSProperties, Fragment, type MouseEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Project } from './api';
import { count, isStill, plus } from './projectParts';

/** 两侧各看得见几张 */
const SIDE = 3;
const AUTO_MS = 6500;

/** 一圈 total 张，第 i 张离中间几张，左边是负的 */
export function offset(i: number, at: number, total: number) {
  const d = (((i - at) % total) + total) % total;
  return d > total / 2 ? d - total : d;
}

export function ProjectFlow({ items }: { items: Project[] }) {
  const n = items.length;
  // 首尾相接时一圈放两三份：换得最远时露出来的几张，也是从两头看不见的地方滑进来的。太少的不接，免得同一张露出两次
  const ring = n > 5;
  const total = ring ? n * Math.ceil((SIDE * 4 + 1) / n) : n;
  const away = (i: number, at: number, size = total) => (ring ? offset(i, at, size) : i - at);
  /** at 是中间那张，首尾相接时一直往上加；from 是上一张 */
  const [{ at, from }, move] = useState({ at: 0, from: 0 });
  const go = (step: number) => move(old => ({ at: ring ? old.at + step : (old.at + step + n) % n, from: old.at }));
  const index = ((at % n) + n) % n;
  const now = items[index];
  const stage = useRef<HTMLOListElement>(null);
  const paused = useRef(false);
  const dragged = useSteer(stage, go);
  const [still] = useState(isStill);

  // 自动轮播：减少动态效果、只有一张、悬停或聚焦在舞台内、或页面切走时不自动换
  useEffect(() => {
    if (n <= 1 || still) return;
    const id = window.setInterval(() => {
      if (!paused.current && !document.hidden) go(1);
    }, AUTO_MS);
    return () => window.clearInterval(id);
  }, [n, still, at]);

  /** 点两侧的卡。双击时第二下点到的是正转过来的另一张，不算 */
  const picked = useRef(-Infinity);
  const pick = (d: number, time: number) => {
    if (time - picked.current < 400) return;
    picked.current = time;
    go(d);
  };

  const activeAccent = now?.cover?.accent ?? '#0070e0';

  return (
    <section className="v4-flow" aria-label="精选项目">
      <div className="v4-flow-viewport">
        <div className="v4-flow-glow" style={{ '--active-accent': activeAccent } as CSSProperties} aria-hidden="true" />
        <ol
          ref={stage}
          className="v4-flow-stage"
          onDragStart={e => e.preventDefault()}
          onMouseEnter={() => { paused.current = true; }}
          onMouseLeave={() => { paused.current = false; }}
          onFocus={() => { paused.current = true; }}
          onBlur={e => {
            if (!stage.current?.contains(e.relatedTarget as Node | null)) paused.current = false;
          }}
          onClickCapture={e => { if (dragged.current) { e.preventDefault(); e.stopPropagation(); } }}
        >
          {Array.from({ length: total }, (_, i) => {
            const d = away(i, at);
            return <Card key={i} project={items[i % n]} d={d} was={away(i, from)} onPick={d ? e => pick(d, e.timeStamp) : undefined} />;
          })}
        </ol>
      </div>
      {n > 1 && (
        <div className="v4-flow-ctl">
          <button type="button" className="v4-flow-nav" aria-label="上一个项目" onClick={() => go(-1)}>
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 3.5L5.5 8 10 12.5" /></svg>
          </button>
          <div className="v4-flow-dots">
            {items.map((p, i) => (
              <button
                key={p.source}
                type="button"
                className="v4-flow-dot"
                aria-label={`第 ${i + 1} 个：${p.name}`}
                aria-current={i === index || undefined}
                onClick={() => go(away(i, at, n))}
              />
            ))}
          </div>
          <button type="button" className="v4-flow-nav" aria-label="下一个项目" onClick={() => go(1)}>
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3.5L10.5 8 6 12.5" /></svg>
          </button>
        </div>
      )}
      <p className="v4-hidden" aria-live={still ? 'polite' : 'off'}>{`第 ${index + 1} 个，共 ${n} 个：${now.name}`}</p>
    </section>
  );
}

/** 名字最大 26px，放不下按连字符、下划线断行缩放 */
function sizeOf(name: string) {
  const lines = name.split(/(?<=[-_])/).reduce<string[]>((rows, word) => ((rows.at(-1)! + word).length <= 16 ? [...rows.slice(0, -1), rows.at(-1)! + word] : [...rows, word]), ['']);
  return Math.min(26, Math.max(19, 280 / Math.max(...lines.map(l => l.length), 1) / 0.57));
}

function angleOf(d: number) {
  if (d === 0) return '0deg';
  const sign = -Math.sign(d);
  const a = Math.abs(d);
  const deg = a === 1 ? 26 : a === 2 ? 31 : 35;
  return `${sign * deg}deg`;
}

/** d 离中间几张，was 是换之前离中间几张；中间那张整张是链接，两侧的点一下转到中间 */
function Card({ project: p, d, was, onPick }: { project: Project; d: number; was: number; onPick?: (e: MouseEvent) => void }) {
  const on = d === 0;
  const { image, how, dark, bg, bg2, accent, ratio, whole, cut } = p.cover ?? { image: p.avatar, how: 'logo', dark: false, bg: '#eef3f8', bg2: '#e4edf7', accent: '#0070e0', ratio: 1, whole: false, cut: false };
  const owner = p.source.split('/')[0];
  const x = Math.max(-SIDE - 1, Math.min(SIDE + 1, d));
  const a = Math.abs(x);
  const side = d || was;
  const style = {
    '--d': x,
    '--a': a,
    '--side': Math.sign(side),
    '--rot': angleOf(x),
    '--br': on ? '1' : Math.max(0.91, 1 - a * 0.03).toFixed(2),
    '--sat': on ? '1' : Math.max(0.42, 0.86 - a * 0.14).toFixed(2),
    '--bg': bg,
    '--bg2': bg2,
    '--accent': accent,
    '--ratio': ratio,
    '--size': `${sizeOf(p.name).toFixed(1)}px`,
  } as CSSProperties;

  return (
    <li
      className={['v4-flow-card', on && 'on', Math.abs(d) > SIDE && 'off', dark && 'dark', whole && 'whole', cut && 'cut'].filter(Boolean).join(' ')}
      data-how={how}
      aria-hidden={on ? undefined : true}
      onClick={onPick}
      style={style}
    >
      <div className="v4-flow-arcs" aria-hidden="true">
        <svg viewBox="0 0 260 260" fill="none">
          <circle cx="200" cy="60" r="76" stroke="currentColor" strokeWidth="1" />
          <circle cx="200" cy="60" r="132" stroke="currentColor" strokeWidth="0.9" opacity="0.65" />
          <circle cx="200" cy="60" r="192" stroke="currentColor" strokeWidth="0.8" opacity="0.35" />
        </svg>
      </div>
      <div className="v4-flow-art">
        {image ? <img src={image} alt="" onLoad={e => e.currentTarget.classList.add('in')} /> : <b>{owner[0].toUpperCase()}</b>}
      </div>
      <div className="v4-flow-top">
        {p.kind ? (
          <span className="v4-flow-kind">
            <i aria-hidden="true" />
            {p.kind}
          </span>
        ) : <span />}
        <span className="v4-flow-ext" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 11L11 5M6.5 5H11v4.5" /></svg>
        </span>
      </div>
      {!on && (
        <div className="v4-flow-wing" aria-hidden="true">
          <span className="v4-flow-wing-owner">{owner}</span>
          <span className="v4-flow-wing-name">{p.name}</span>
        </div>
      )}
      <div className="v4-flow-body">
        <p className="v4-flow-by">{owner}</p>
        <h2>{on ? <a href={p.url} target="_blank" rel="noreferrer" title={p.intro || undefined}><Name>{p.name}</Name></a> : <Name>{p.name}</Name>}</h2>
        <p className="v4-flow-line">{p.line || p.intro || '还没有简介'}</p>
        {p.uses.length > 0 && (
          <ul className="v4-flow-uses">
            {p.uses.map(u => <li key={u}>{u}</li>)}
          </ul>
        )}
        <p className="v4-flow-num">
          {p.stars !== null && (
            <span className="v4-flow-stars">
              <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M8 1.6l1.95 3.95 4.35.63-3.15 3.07.74 4.33L8 11.53 4.11 13.58l.74-4.33L1.7 6.18l4.35-.63z" /></svg>
              {count(p.stars)} Star
            </span>
          )}
          {p.gain !== null && <span className="v4-flow-gain">{`近 ${p.daily.length} 天 ${plus(p.gain)}`}</span>}
        </p>
      </div>
    </li>
  );
}

/** 连字符、下划线后面可以换行 */
const Name = ({ children }: { children: string }) => children.split(/(?<=[-_])/).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>);

/**
 * 把触控板连着来的一串横向滚动认成一下一下的横划，返回往哪边换，0 是不换。
 * 松手后的惯性还要滚一秒多，都算同一下；惯性只会越来越慢，所以停过一会儿、掉头、或者又明显快起来，才是手又划了一下
 */
function swipes() {
  let at = 0, slid = 0;
  let way = 0, since = 0, slowest = 0;
  return (x: number, time: number) => {
    const gap = Math.max(0, time - at);
    at = time;
    if (gap > 200) [slid, way] = [0, 0];
    if (x * way > 0) {
      slid = 0;
      const size = Math.abs(x);
      const most = size / Math.min(gap, 16);
      slowest = time - since < 200 ? most : Math.min(slowest, most);
      if (size / Math.max(gap, 16) <= slowest * 2.5) return 0;
      way = 0;
    }
    slid += x;
    if (Math.abs(slid) < 40) return 0;
    [way, since, slid, slowest] = [Math.sign(slid), time, 0, Infinity];
    return way;
  };
}

/** 左右键、拖动、触控板横划都能换。返回的是「刚拖过」：松手那一下不算点击 */
function useSteer(stage: RefObject<HTMLElement | null>, go: (step: number) => void) {
  const dragged = useRef(false);
  useEffect(() => {
    const el = stage.current!;
    const swipe = swipes();
    let start: number | null = null;
    function onKey(e: KeyboardEvent) {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const from = e.target instanceof Element ? e.target : null;
      if (from?.closest('input, textarea, select, [contenteditable], header')) return;
      const inside = el.contains(from);
      flushSync(() => go(step));
      if (inside) el.querySelector<HTMLElement>('.on a')?.focus();
    }
    function onDown(e: PointerEvent) {
      start = e.button === 0 ? e.clientX : null;
      dragged.current = false;
    }
    function onUp(e: PointerEvent) {
      const moved = start === null ? 0 : e.clientX - start;
      start = null;
      if (Math.abs(moved) < 48) return;
      dragged.current = true;
      setTimeout(() => { dragged.current = false; });
      go(moved < 0 ? 1 : -1);
    }
    function onWheel(e: WheelEvent) {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      const step = swipe(e.deltaX, e.timeStamp);
      if (step) go(step);
    }
    window.addEventListener('keydown', onKey);
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKey);
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      el.removeEventListener('wheel', onWheel);
    };
  }, []);
  return dragged;
}
