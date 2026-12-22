// AI News 精选的「速读」（issue #142，常浩 2026-12-22 选 C 版）：左边一次看一条，右边是最重要的几条，看完有终点；其余的在下面，一行一条。
import { useEffect, useRef, useState } from 'react';
import { fmtDateTime } from '../lib/time';
import type { NewsEvent, NewsItem } from './api';
import { kindOf, phrases } from './newsKind';

/** 上面先看这么多条 */
export const DECK = 10;
const Arrow = ({ back }: { back?: boolean }) => (
  <svg viewBox="0 0 20 20" width={back ? 18 : 14} height={back ? 18 : 14} fill="none" aria-hidden="true">
    <path d={back ? 'M12.5 4L6.5 10L12.5 16' : 'M7.5 4L13.5 10L7.5 16'} stroke="currentColor" strokeWidth={back ? 1.8 : 2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const byline = (n: NewsItem) => [n.source, n.publishedAt && fmtDateTime(n.publishedAt)].filter(Boolean).join(' · ');
const Original = ({ item }: { item: NewsItem }) => item.original
  ? <a className="v4-news-original" href={item.original} target="_blank" rel="noreferrer" aria-label={`看原文：${item.title}`}>看原文</a> : null;

export function NewsDeck({ items }: { items: NewsEvent[] }) {
  const top = items.slice(0, DECK);
  const rest = items.slice(DECK);
  const [at, setAt] = useState(0);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set([top[0].id]));
  const queue = useRef<HTMLOListElement>(null);
  const done = at === top.length;

  function go(to: number) {
    const next = Math.min(top.length, Math.max(0, to));
    setAt(next);
    if (next < top.length) setSeen(s => new Set(s).add(top[next].id));
    return next;
  }
  // 左右键翻页；正在打字、按着组合键时不管
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable], header')) return;
      const next = go(at + step);
      // 焦点在右边列表里就跟着走，免得框还停在上一条
      if (queue.current?.contains(document.activeElement)) queue.current.querySelectorAll('button')[next]?.focus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const n = top[at];
  const kind = n && kindOf(n.category);
  // 摘要的结尾常常就是推荐理由那一句，理由已经单独放在上面，不重复显示
  const summary = n && (n.reason ? n.summary.replace(n.reason, '').trim() : n.summary);
  return (
    <>
      <div className="v4-deck">
        <section className="v4-deck-card" data-paint={done ? 'ink' : kind.paint} aria-label="速读">
          <div className="v4-deck-body" aria-live="polite">
            {done ? (
              <>
                <h2>今天的重点看完了</h2>
                {rest.length > 0 && <p className="v4-deck-why">还想看的话，下面有另外 {rest.length} 条。</p>}
              </>
            ) : (
              <>
                <p>{kind.label}{n.story && ` · ${n.story.sources} 个来源在报`}</p>
                <h2><a href={n.aihot} target="_blank" rel="noreferrer">{phrases(n.title)}</a></h2>
                {n.reason && <p className="v4-deck-why">{n.reason}</p>}
                {summary && <p className="v4-deck-sum">{summary}</p>}
                <p className="v4-deck-meta">
                  {byline(n)}<Original item={n} />
                  {n.story && n.more > 0 && <a className="v4-news-original" href={n.story.url} target="_blank" rel="noreferrer">另外 {n.more} 条报道</a>}
                </p>
              </>
            )}
          </div>
          <div className="v4-deck-ctl">
            {/* 亮到当前这一条，当前的那格更长；看没看过由右边列表的深浅表示 */}
            <span className="v4-deck-dots" aria-hidden="true">{top.map((x, i) => <i key={x.id} className={i === at ? 'now' : i < at ? 'on' : undefined} />)}</span>
            <span className="v4-deck-pos">{done ? `${top.length} 条看完` : `${at + 1} / ${top.length}`}</span>
            <button type="button" className="v4-deck-prev" aria-label="上一条" disabled={at === 0} onClick={() => go(at - 1)}><Arrow back /></button>
            {!done && <button type="button" className="v4-deck-next" onClick={() => go(at + 1)}>{at === top.length - 1 ? '看完了' : '下一条'}<Arrow /></button>}
          </div>
        </section>
        <ol className="v4-deck-queue" ref={queue} aria-label="先看这几条">
          {top.map((x, i) => (
            <li key={x.id}>
              <button type="button" className={seen.has(x.id) ? 'seen' : undefined} aria-current={i === at || undefined} onClick={() => go(i)}>
                <i data-paint={kindOf(x.category).paint} aria-hidden="true" /><span>{phrases(x.title)}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      {rest.length > 0 && (
        <section aria-label="其余资讯">
          <h2 className="v4-news-more">其余 {rest.length} 条</h2>
          <ul className="v4-news-rest">
            {rest.map(x => {
              const { label, paint } = kindOf(x.category);
              return (
                <li key={x.id}>
                  <a href={x.aihot} target="_blank" rel="noreferrer" title={`${x.title}\n${byline(x)}`}>{x.title}</a>
                  <span className="v4-news-tag" data-paint={paint}>{label}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
