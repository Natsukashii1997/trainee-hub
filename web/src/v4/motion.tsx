// v4 共用的动效小件（issue #208）：列表换内容、书签灌满、数字滚一格、点阵加载。时长和曲线跟 pages.css 一致。
import { type CSSProperties, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** 和 v4.css 的 --v4-ease 是同一条 */
export const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** 能不能放动画：系统设了减少动态效果、浏览器不支持时都不放，直接到结果 */
export const canMove = () => 'animate' in Element.prototype && (window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches ?? false);

interface Spot { left: number; top: number; width: number; height: number }
const GHOSTS = 'v4-ghosts';
/** 列表里真正的内容，不算正在淡出的那一层 */
const kidsOf = (host: HTMLElement) => ([...host.children] as HTMLElement[]).filter(k => !k.classList.contains(GHOSTS));
const spotsOf = (host: HTMLElement) => new Map(kidsOf(host).map(k => [k, { left: k.offsetLeft, top: k.offsetTop, width: k.offsetWidth, height: k.offsetHeight } satisfies Spot]));

/**
 * 列表换内容：离开的原地淡出，留下的滑到新位置，新来的错开浮出来。第一次出现不管。
 * 分享页的卡片墙不用这个：它有自己的入场（Masonry.tsx），常浩 2026-12-26 定了不改
 */
export function useSwap(box: RefObject<HTMLElement | null>) {
  const last = useRef<Map<HTMLElement, Spot>>(new Map());
  useLayoutEffect(() => {
    const host = box.current!;
    const before = last.current;
    const now = last.current = spotsOf(host);
    if (!before.size || !canMove()) return;
    const gone = [...before].filter(([k]) => !now.has(k));
    const come = [...now.keys()].filter(k => !before.has(k));
    if (!gone.length && !come.length) return;

    if (gone.length) {
      // 离开的已经不归 React 管，照原样复制一层放在下面淡掉，不占位、点不到、读屏读不到
      const layer = host.cloneNode(false) as HTMLElement;
      layer.removeAttribute('style');
      layer.classList.add(GHOSTS);
      layer.setAttribute('aria-hidden', 'true');
      layer.inert = true;
      for (const [el, at] of gone) {
        const ghost = el.cloneNode(true) as HTMLElement;
        Object.assign(ghost.style, { position: 'absolute', margin: '0', left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px` });
        layer.append(ghost);
      }
      host.append(layer);
      const drop = () => layer.remove();
      layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out', fill: 'forwards' }).finished.then(drop, drop);
    }
    for (const [k, at] of now) {
      const was = before.get(k);
      if (was && (was.left !== at.left || was.top !== at.top)) k.animate([{ translate: `${was.left - at.left}px ${was.top - at.top}px` }, { translate: '0 0' }], { duration: 360, easing: EASE });
    }
    come.forEach((k, i) => k.animate(
      [{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }],
      { duration: 360, easing: EASE, delay: (gone.length ? 60 : 0) + Math.min(i * 24, 192), fill: 'backwards' },
    ));
  });
  // 展开收起只改高度、不重新渲染，位置要跟着记，下次才从对的地方滑
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const host = box.current!;
    const watch = new ResizeObserver(() => { last.current = spotsOf(host); });
    watch.observe(host);
    return () => watch.disconnect();
  }, [box]);
}

/** 卡片网格，换内容时有过渡 */
export function SwapGrid({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useSwap(box);
  return <div className="v4-grid" ref={box}>{children}</div>;
}

/** 问答列表，换内容时有过渡。全部、精选、搜索共用 */
export function SwapList({ children }: { children: ReactNode }) {
  const box = useRef<HTMLUListElement>(null);
  useSwap(box);
  return <ul className="v4-qa" ref={box}>{children}</ul>;
}

/** 书签图标：收藏时从下往上灌满，取消时退下去。第一次出现不放 */
export function Bookmark({ on, size = 14, line = 1.8 }: { on: boolean; size?: number; line?: number }) {
  const [last, setLast] = useState({ on, turn: 0 });
  if (last.on !== on) setLast({ on, turn: last.turn + 1 });
  return (
    <svg className={`v4-bk${on ? ' on' : ''}${last.turn ? ' moved' : ''}`} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={line} strokeLinejoin="round" aria-hidden="true">
      <path className="v4-bk-fill" d="M6 3h12v18l-6-4.5L6 21z" fill="currentColor" stroke="none" />
      <path d="M6 3h12v18l-6-4.5L6 21z" />
    </svg>
  );
}

/** 数字变了滚一格：变大往上，变小往下。第一次出现不放 */
export function Roll({ value }: { value: number }) {
  const [last, setLast] = useState({ value, was: value, turn: 0 });
  if (last.value !== value) setLast({ value, was: last.value, turn: last.turn + 1 });
  if (!last.turn || !canMove()) return <>{value}</>;
  return (
    <span key={last.turn} className={`v4-roll${last.value < last.was ? ' down' : ''}`}>
      <span className="out" aria-hidden="true">{last.was}</span>
      <span className="in">{last.value}</span>
    </span>
  );
}

/** 正在加载：5×5 点阵，四种颜色从左上往右下荡开。读屏和减少动态效果时是文字 */
export const Loading = () => (
  <>
    <span className="v4-ripple" aria-hidden="true">
      {Array.from({ length: 25 }, (_, i) => <i key={i} style={{ '--at': `${((i % 5) + Math.floor(i / 5)) * 90 - 1600}ms` } as CSSProperties} />)}
    </span>
    <span className="v4-ripple-text">正在加载…</span>
  </>
);
