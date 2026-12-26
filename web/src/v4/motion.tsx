// v4 共用的动效小件（issue #208）：列表换内容、书签灌满、数字滚一格、点阵加载。时长和曲线跟 pages.css 一致。
import { type ComponentProps, createElement, type CSSProperties, type HTMLAttributes, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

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
 * gather：去掉一条的场合，等它淡完剩下的再合拢。rows：表格行，上下换位也滑（别处只换位时不动）
 */
export function useSwap(box: RefObject<HTMLElement | null>, { gather = false, rows = false }: { gather?: boolean; rows?: boolean } = {}) {
  const last = useRef<Map<HTMLElement, Spot>>(new Map());
  useLayoutEffect(() => {
    const host = box.current;
    if (!host) { last.current.clear(); return; }
    const before = last.current;
    const now = last.current = spotsOf(host);
    if (!before.size || !canMove()) return;
    const gone = [...before].filter(([k]) => !now.has(k));
    const come = [...now.keys()].filter(k => !before.has(k));
    const order = [...now.keys()];
    const swapped = rows && order.length === before.size && [...before.keys()].some((k, i) => k !== order[i]);
    if (!gone.length && !come.length && !swapped) return;
    host.dataset.swapped = '1';

    if (gone.length && rows) fadeRows(host, gone);
    else if (gone.length) {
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
      if (was && (was.left !== at.left || was.top !== at.top)) k.animate([{ translate: `${was.left - at.left}px ${was.top - at.top}px` }, { translate: '0 0' }], { duration: 360, easing: EASE, delay: gather && gone.length && !come.length ? 100 : 0, fill: 'backwards' });
    }
    come.forEach((k, i) => k.animate(
      [{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }],
      { duration: 360, easing: EASE, delay: (gone.length ? 60 : 0) + Math.min(i * 24, 192), fill: 'backwards' },
    ));
  });
  // 展开收起只改高度、不重新渲染，位置要跟着记，下次才从对的地方滑
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return;
    const host = box.current;
    const watch = new ResizeObserver(() => { last.current = spotsOf(host); });
    watch.observe(host);
    return () => watch.disconnect();
  });
}

/** 表格行离开：表格里放不了绝对定位的行，另摆一张同样的空表盖在原处淡掉 */
function fadeRows(host: HTMLElement, gone: [HTMLElement, Spot][]) {
  const table = host.closest('table');
  if (!table?.parentElement) return;
  const widths = [...(kidsOf(host)[0]?.children ?? [])].map(c => (c as HTMLElement).offsetWidth);
  for (const [el, at] of gone) {
    const ghost = table.cloneNode(false) as HTMLElement;
    const body = document.createElement('tbody');
    const row = el.cloneNode(true) as HTMLElement;
    [...row.children].forEach((c, i) => { (c as HTMLElement).style.width = `${widths[i]}px`; });
    body.append(row);
    ghost.append(body);
    ghost.classList.add(GHOSTS);
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    Object.assign(ghost.style, { position: 'absolute', margin: '0', left: `${table.offsetLeft + at.left}px`, top: `${table.offsetTop + at.top}px`, width: `${at.width}px`, height: `${at.height}px` });
    table.parentElement.append(ghost);
    const drop = () => ghost.remove();
    ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out', fill: 'forwards' }).finished.then(drop, drop);
  }
}

/** 换内容时有过渡的容器；as 是标签名 */
export function Swap({ as = 'div', gather, rows, ...rest }: { as?: string; gather?: boolean; rows?: boolean } & HTMLAttributes<HTMLElement>) {
  const box = useRef<HTMLElement>(null);
  useSwap(box, { gather, rows });
  return createElement(as, { ...rest, ref: box });
}
/** 卡片网格，换内容时有过渡 */
export const SwapGrid = ({ children, gather }: { children: ReactNode; gather?: boolean }) => <Swap className="v4-grid" gather={gather}>{children}</Swap>;

/** 问答列表，换内容时有过渡。全部、精选、搜索共用 */
export const SwapList = ({ children }: { children: ReactNode }) => <Swap as="ul" className="v4-qa">{children}</Swap>;

/** 一列里只展开一条：换到另一条时，旧的收拢、新的展开，中途再换从当前高度接着走。
 * 去掉、并入时也管高度，位置交给 useSwap：放在它前面调用，它量到的就是动画起点的位置，两边接得上 */
export function useFold(box: RefObject<HTMLElement | null>, open: unknown) {
  /** heights：每条收放完该有的高度，正在动的也记终点 */
  const last = useRef<{ open: unknown; heights: Map<HTMLElement, number> }>({ open, heights: new Map() });
  const folding = (k: HTMLElement) => k.getAnimations?.().filter(a => a.id === 'fold') ?? [];
  const measure = (host: HTMLElement, old: Map<HTMLElement, number>) => new Map(kidsOf(host).map(k => [k, folding(k).length ? old.get(k) ?? k.offsetHeight : k.offsetHeight]));
  useLayoutEffect(() => {
    const host = box.current;
    const { open: was, heights: before } = last.current;
    if (!host) { last.current = { open, heights: new Map() }; return; }
    const kids = kidsOf(host);
    if (was === open || !canMove() || !before.size || !kids.every(k => before.has(k))) {
      last.current = { open, heights: measure(host, before) };
      return;
    }
    const from = kids.map(k => (folding(k).length ? k.offsetHeight : before.get(k)!));
    kids.forEach(k => folding(k).forEach(a => a.cancel()));
    const to = kids.map(k => k.offsetHeight);
    kids.forEach((k, i) => {
      if (Math.abs(from[i] - to[i]) < 2) return;
      k.animate([{ height: `${from[i]}px`, overflow: 'clip' }, { height: `${to[i]}px`, overflow: 'clip' }], { id: 'fold', duration: 280, easing: EASE });
      k.lastElementChild!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
    });
    last.current = { open, heights: new Map(kids.map((k, i) => [k, to[i]])) };
  });
  useEffect(() => {
    const host = box.current;
    if (!host || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => { last.current.heights = measure(host, last.current.heights); });
    watch.observe(host);
    return () => watch.disconnect();
  });
}

/** 小菜单、小弹层：从按钮那一角长出来，收起时淡回去；收的途中点不到。内容停在收起前的样子 */
export function Pop({ open, ...now }: { open: boolean } & ComponentProps<'div'>) {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  const last = useRef(now);
  if (open) last.current = now;
  useEffect(() => {
    if (open || !shown) return;
    const timer = window.setTimeout(() => setShown(false), canMove() ? POP_OUT_MS : 0);
    return () => window.clearTimeout(timer);
  }, [open, shown]);
  if (!open && (!shown || !canMove())) return null;
  const { className, ...rest } = last.current;
  return <div {...rest} className={`${className} v4-pop${open ? '' : ' leaving'}`} inert={!open} aria-hidden={!open || undefined} />;
}
/** 和 pages.css 的 v4-pop-out 一致 */
export const POP_OUT_MS = 150;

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
