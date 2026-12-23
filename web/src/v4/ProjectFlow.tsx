// GitHub Tidings 上面的卡片切换（issue #144，常浩 2026-12-23 从三版里选的 A）：中间一张正对，两侧后退、转角、压暗，叠成一排，铺满窗口宽。
// 退多少、转多少照 coverflow23 看得见的样子自己写的；每张的底色和铺法来自它自己的封面（scripts/covers.mjs）。
import { type CSSProperties, Fragment, type MouseEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Project } from './api';
import { byline, count, plus, trendLine } from './projectParts';

/** 两侧各看得见几张 */
const SIDE = 3;

/** 一圈 total 张，第 i 张离中间几张，左边是负的 */
export function offset(i: number, at: number, total: number) {
  const d = (((i - at) % total) + total) % total;
  return d > total / 2 ? d - total : d;
}

/** 不给 onPlaying 就没有播放按钮 */
export function ProjectFlow({ items, playing, onPlaying }: { items: Project[]; playing: boolean; onPlaying?: (playing: boolean) => void }) {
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
  const dragged = useSteer(stage, go);
  /** 点两侧的卡。双击时第二下点到的是正转过来的另一张，不算 */
  const picked = useRef(-Infinity);
  const pick = (d: number, time: number) => {
    if (time - picked.current < 400) return;
    picked.current = time;
    go(d);
  };

  return (
    <section className="v4-flow" aria-label="精选项目">
      <ol ref={stage} className="v4-flow-stage" onDragStart={e => e.preventDefault()}
        onClickCapture={e => { if (dragged.current) { e.preventDefault(); e.stopPropagation(); } }}>
        {Array.from({ length: total }, (_, i) => {
          const d = away(i, at);
          return <Card key={i} project={items[i % n]} d={d} was={away(i, from)} onPick={d ? e => pick(d, e.timeStamp) : undefined} />;
        })}
      </ol>
      {n > 1 && (
        <div className="v4-flow-ctl">
          {onPlaying && (
            <button type="button" className="v4-flow-play" aria-label={playing ? '暂停自动播放' : '自动播放'} onClick={() => onPlaying(!playing)}>
              <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d={playing ? 'M4 3h2.5v10H4zM9.5 3H12v10H9.5z' : 'M5 2.8v10.4L13 8z'} /></svg>
            </button>
          )}
          {items.map((p, i) => (
            <button key={p.source} type="button" className="v4-flow-dot" aria-label={`第 ${i + 1} 个：${p.name}`} aria-current={i === index || undefined} onClick={() => go(away(i, at, n))}>
              {/* 外圈转满一圈就换下一张 */}
              {i === index && <svg className={playing ? 'run' : undefined} viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="9" /><circle cx="13" cy="13" r="9" pathLength="1" onAnimationEnd={() => go(1)} /></svg>}
            </button>
          ))}
        </div>
      )}
      <div className="v4-flow-about">
        <ul>{now.uses.map(u => <li key={u}>{u}</li>)}</ul>
        <p>
          <span>{byline(now)}</span>
          <a href={now.url} target="_blank" rel="noreferrer">
            打开项目
            <svg viewBox="0 0 6 10" width="6" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1 1l4 4-4 4" /></svg>
          </a>
        </p>
      </div>
      <p className="v4-hidden" aria-live={playing ? 'off' : 'polite'}>{`第 ${index + 1} 个，共 ${n} 个：${now.name}`}</p>
    </section>
  );
}

const TREND = { width: 352, height: 58 };
/** 名字最长 40 的字，放不下就缩：连字符、下划线后面可以换行，按最长的那一行算 */
function sizeOf(name: string) {
  const lines = name.split(/(?<=[-_])/).reduce<string[]>((rows, word) => ((rows.at(-1)! + word).length <= 16 ? [...rows.slice(0, -1), rows.at(-1)! + word] : [...rows, word]), ['']);
  return Math.min(40, TREND.width / Math.max(...lines.map(l => l.length)) / 0.55);
}

/** d 离中间几张，was 是换之前离中间几张；中间那张整张是链接，两侧的点一下转到中间 */
function Card({ project: p, d, was, onPick }: { project: Project; d: number; was: number; onPick?: (e: MouseEvent) => void }) {
  const id = useId();
  const on = d === 0;
  const { image, how, dark, bg, bg2, accent, ratio, whole, cut } = p.cover ?? { image: p.avatar, how: 'logo', dark: false, bg: '#eef3f8', bg2: '#eef3f8', accent: '#7fa3c7', ratio: 1, whole: false, cut: false };
  const owner = p.source.split('/')[0];
  const trend = trendLine(p.daily, { left: 0, right: TREND.width, top: 14, bottom: 54 });
  const x = Math.max(-SIDE - 1, Math.min(SIDE + 1, d));
  // 转到中间的那张，暗的一边还是来的那一侧，慢慢退掉
  const side = d || was;
  return (
    <li className={['v4-flow-card', on && 'on', Math.abs(d) > SIDE && 'off', dark && 'dark', whole && 'whole', cut && 'cut'].filter(Boolean).join(' ')} data-how={how} aria-hidden={on ? undefined : true} onClick={onPick}
      style={{ '--d': x, '--a': Math.abs(x), '--side': Math.sign(side), '--deep': Math.min(Math.abs(side), SIDE), '--bg': bg, '--bg2': bg2, '--accent': accent, '--ratio': ratio, '--size': `${sizeOf(p.name).toFixed(1)}px` } as CSSProperties}>
      <div className="v4-flow-art">{image ? <img src={image} alt="" onLoad={e => e.currentTarget.classList.add('in')} /> : <b>{owner[0].toUpperCase()}</b>}</div>
      <div className="v4-flow-body">
        <p className="v4-flow-by">{[owner, p.kind].filter(Boolean).join(' · ')}</p>
        <h2>{on ? <a href={p.url} target="_blank" rel="noreferrer" title={p.intro || undefined}><Name>{p.name}</Name></a> : <Name>{p.name}</Name>}</h2>
        <p className="v4-flow-line">{p.line || '还没有简介'}</p>
        {trend && (
          <svg className="v4-flow-trend" viewBox={`0 0 ${TREND.width} ${TREND.height}`} {...TREND} fill="none" aria-hidden="true">
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop stopColor="currentColor" stopOpacity="0.2" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient>
            <path d={`${trend.path}V${TREND.height}H0Z`} fill={`url(#${id})`} />
            <path d={trend.path} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <circle {...trend.end} r="4" fill="currentColor" />
          </svg>
        )}
        <p className="v4-flow-num">
          {p.stars !== null && <span>{count(p.stars)} Star</span>}
          {p.gain !== null && <span>{`近 ${p.daily.length} 天 ${plus(p.gain)}`}</span>}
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
  let way = 0, since = 0, slowest = 0; // 这一下已经往哪边换过（0 是还没换）、什么时候换的、换过以后最慢到多少
  return (x: number, time: number) => {
    const gap = Math.max(0, time - at);
    at = time;
    if (gap > 200) [slid, way] = [0, 0];
    if (x * way > 0) {
      slid = 0;
      // 页面一卡，几下会并成一下，或者攒在一起才到，间隔就不准了：算最慢往快里估，算又快起来往慢里估
      const size = Math.abs(x);
      const most = size / Math.min(gap, 16);
      slowest = time - since < 200 ? most : Math.min(slowest, most); // 刚换的时候手还在加速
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
    // 焦点原来在卡片里的跟着走；正在打字、按着组合键时不管
    function onKey(e: KeyboardEvent) {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const from = e.target instanceof Element ? e.target : null;
      if (from?.closest('input, textarea, select, [contenteditable], header')) return;
      const inside = el.contains(from); // 换完再问就晚了：原来那张的链接已经拿掉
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
      setTimeout(() => { dragged.current = false; }); // 那次点击紧跟着就来；在卡片外面松手的没有，留着会吞掉下一次回车
      go(moved < 0 ? 1 : -1);
    }
    function onWheel(e: WheelEvent) {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault(); // 不然浏览器当成前进后退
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
    // go 只往状态里加一步，不看当时是第几张，所以装一次就行
  }, []);
  return dragged;
}
