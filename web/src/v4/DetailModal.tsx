// 分享页的详情弹窗（issue #190、#208）：从点的那张卡片长出来，关掉缩回原位；中途关闭从当前大小接着缩。
// 一块底板负责变大小，弹窗内容固定在最终位置、只跟着露出来，文字不会被拉变形。
import { useEffect, useLayoutEffect, useRef } from 'react';
import { fetchResource, type ResourceDetail, type ResourceSummary } from './api';
import { type Change, CloseIco, DetailPanel } from './Detail';
import { canMove, EASE, Loading } from './motion';
import { keepFocus, TypeBadge } from './parts';
import { useLoad } from './session';

interface Box { left: number; top: number; width: number; height: number }
const boxOf = (el: HTMLElement): Box => { const { left, top, width, height } = el.getBoundingClientRect(); return { left, top, width, height }; };
const px = (b: Box) => ({ left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
const tileOf = (id: string) => [...document.querySelectorAll<HTMLElement>('.v4-masonry > .v4-tile')].find(t => t.dataset.id === id);
const inView = (b: Box) => b.top < window.innerHeight && b.top + b.height > 0;
/** 停掉这个元素上叫这个名字的动画 */
const stop = (el: HTMLElement | null, id: string) => el?.getAnimations().filter(a => a.id === id).forEach(a => a.cancel());

export function DetailModal({ resource: r, onClose: onGone, onSync }: { resource: ResourceSummary; onClose: () => void; onSync: (r: ResourceDetail) => void }) {
  const load = useLoad(() => fetchResource(r.id), [r.id]);
  const latest = useRef<ResourceDetail | null>(null);
  latest.current = load.data;
  const veil = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const clip = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  /** 变成弹窗的那张卡片：弹窗开着时原位留空 */
  const taken = useRef<HTMLElement | null>(null);
  const closing = useRef(false);

  const take = (tile: HTMLElement | null) => {
    if (taken.current) taken.current.style.visibility = '';
    taken.current = tile;
    if (tile) tile.style.visibility = 'hidden';
  };
  /** 从现在的不透明度接着变，中途改主意也不跳 */
  const fade = (el: HTMLElement, to: number, duration: number, delay = 0) => {
    const from = getComputedStyle(el).opacity;
    stop(el, 'fade');
    el.animate([{ opacity: from }, { opacity: to }], { id: 'fade', duration, delay, fill: 'both' });
  };
  /** 底板变大小，弹窗内容用同样的节奏跟着露出或收起 */
  const move = (from: Box, to: Box, duration: number, easing: string) => {
    const end = boxOf(shell.current!);
    const shown = (b: Box) => ({ clipPath: `inset(${b.top - end.top}px ${end.left + end.width - b.left - b.width}px ${end.top + end.height - b.top - b.height}px ${b.left - end.left}px round 22px)` });
    stop(plate.current, 'move');
    stop(shell.current, 'move');
    const timing = { id: 'move', duration, easing, fill: 'both' } as const;
    shell.current!.animate([shown(from), shown(to)], timing);
    return plate.current!.animate([px(from), px(to)], timing).finished;
  };

  // 打开时焦点进弹窗，关掉后还给原来的卡片
  useLayoutEffect(() => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    shell.current!.focus({ preventScroll: true });
    const tile = tileOf(r.id);
    if (tile && canMove()) {
      const from = boxOf(tile);
      // 底板先是卡片的样子：底色铺满，字留在左上角很快淡掉
      const tint = document.createElement('div');
      tint.className = `v4-tile${r.type === 'skill' ? ' is-skill' : ''}`;
      tint.dataset.paint = tile.dataset.paint;
      Object.assign(tint.style, { width: '100%', height: '100%' });
      const face = tile.cloneNode(true) as HTMLElement;
      face.classList.add('v4-dm-face');
      Object.assign(face.style, { width: `${from.width}px`, height: `${from.height}px` });
      clip.current!.replaceChildren(tint, face);
      take(tile);
      veil.current!.animate([{ opacity: 0 }, { opacity: 1 }], { id: 'fade', duration: 240, easing: 'ease-out', fill: 'both' });
      face.animate([{ opacity: 1 }, { opacity: 0 }], { id: 'fade', duration: 110, fill: 'both' });
      tint.animate([{ opacity: 1 }, { opacity: 0 }], { id: 'fade', duration: 240, delay: 50, easing: 'ease-in-out', fill: 'both' });
      shell.current!.animate([{ opacity: 0 }, { opacity: 1 }], { id: 'fade', duration: 200, delay: 110, fill: 'both' });
      move(from, boxOf(shell.current!), 420, EASE).then(() => {
        if (closing.current || !plate.current) return;
        // 长到位了：底板收起来，弹窗自己的阴影接上
        plate.current.style.visibility = 'hidden';
        stop(shell.current, 'move');
      }, () => {});
    }
    return () => { take(null); back?.focus({ preventScroll: true }); };
  }, []);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    const [tint, face] = [...clip.current!.children] as HTMLElement[];
    if (!canMove() || !tint) return onGone();
    fade(veil.current!, 0, 260);
    const tile = tileOf(r.id);
    if (!tile || !inView(boxOf(tile))) {
      // 卡片已经不在眼前了（刚取消收藏、刚下架）：原地淡掉
      plate.current!.style.visibility = 'hidden';
      shell.current!.animate([{}, { opacity: 0, transform: 'translateY(8px) scale(0.99)' }], { duration: 180, easing: 'ease-in', fill: 'both' }).finished.then(onGone, () => {});
      return;
    }
    const open = plate.current!.style.visibility === 'hidden';
    plate.current!.style.visibility = '';
    take(tile);
    fade(shell.current!, 0, 130);
    fade(tint, 1, 160, 30);
    fade(face, 1, 130, 170);
    move(boxOf(open ? shell.current! : plate.current!), boxOf(tile), 320, 'cubic-bezier(0.4, 0, 0.15, 1)').then(onGone, () => {});
  };

  // 正文到了以后由面板自己接 Esc：先关小菜单，再关弹窗
  useEffect(() => {
    if (load.data) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  });

  const change: Change = fn => {
    if (!latest.current) return;
    const next = fn(latest.current);
    latest.current = next;
    load.setData(() => next);
    onSync(next);
  };

  return (
    <div className="v4-dm-backdrop" role="dialog" aria-modal="true" aria-label="资源详情">
      <div className="v4-dm-veil" ref={veil} onClick={close} />
      <div className="v4-dm-plate" ref={plate} aria-hidden="true" inert><div ref={clip} /></div>
      <div className="v4-dm-shell" ref={shell} tabIndex={-1} onKeyDown={e => keepFocus(e, shell.current!)}>
        {load.data ? <DetailPanel resource={load.data} onChange={change} onClose={close} modal /> : (
          <article className="v4-dm-card">
            <header className="v4-dm-head">
              <div className="v4-dm-head-main">
                <div className="v4-dm-kicker">
                  <TypeBadge type={r.type} />
                  {r.original && <span className="v4-badge">原创</span>}
                  {r.tags.length > 0 && <span className="v4-dm-tags">{r.tags.join(' · ')}</span>}
                </div>
                <h1 className="v4-dm-title">{r.title}</h1>
                {r.summary && <p className="v4-dm-sub">{r.summary}</p>}
              </div>
              <div className="v4-dm-head-acts">
                <button type="button" className="v4-dm-close" aria-label="关闭" onClick={close}><CloseIco /></button>
              </div>
            </header>
            {load.error ? <p className="v4-dm-wait" role="alert">{load.error}</p> : <p className="v4-dm-wait" role="status"><Loading /></p>}
          </article>
        )}
      </div>
    </div>
  );
}
