// 交错瀑布流（issue #140）：四列等宽，按顺序把每张放进当前最短的一列。
// 子元素在 DOM 里保持原来的顺序（键盘和读屏按它走），用 CSS 变量定坐标、悬停上浮不打架；高度变了自动重排。
import { type ReactNode, useEffect, useLayoutEffect, useRef } from 'react';

export const COLUMNS = 4;
export const GAP = 16;

/** 每张放在第几列、离顶多高；一样矮时靠左 */
export function placeAll(heights: number[], columns = COLUMNS, gap = GAP): { at: { column: number; top: number }[]; height: number } {
  const bottoms = Array<number>(columns).fill(0);
  const at = heights.map(h => {
    const low = Math.min(...bottoms);
    const column = bottoms.findIndex(b => b - low < 1);
    const top = bottoms[column];
    bottoms[column] = top + h + gap;
    return { column, top };
  });
  return { at, height: Math.max(0, Math.max(...bottoms) - gap) };
}

function place(box: HTMLElement) {
  const kids = [...box.children] as HTMLElement[];
  const { at, height } = placeAll(kids.map(k => k.offsetHeight));
  kids.forEach((k, i) => {
    k.style.setProperty('--x', `calc(${at[i].column} * (100% + ${GAP}px))`);
    k.style.setProperty('--y', `${at[i].top}px`);
  });
  box.style.height = `${height}px`;
}

export function Masonry({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const watch = useRef<ResizeObserver | null>(null);
  useLayoutEffect(() => { place(box.current!); });
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    watch.current ??= new ResizeObserver(() => { if (box.current) place(box.current); });
    for (const k of box.current!.children) watch.current.observe(k);
  });
  useEffect(() => () => { watch.current?.disconnect(); watch.current = null; }, []);
  return <div ref={box} className="v4-masonry">{children}</div>;
}
