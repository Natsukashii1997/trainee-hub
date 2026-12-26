// AI News 精选：上半区循环叠层速读牌组 + 磁吸滑轨目录；下半区通透双栏编辑部条列与分类快筛。
import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fmtDate } from '../lib/time';
import type { NewsEvent } from './api';
import { categoryKey, cleanSource, fullSource, kindOf, Phrases, pureSummary, splitHeadline } from './newsKind';

/** 上半区速读牌组条数 */
export const DECK = 10;

const GLOW_MAP: Record<string, string> = {
  blue: '#0070e0',
  yellow: '#dfa412',
  violet: '#935cf2',
  green: '#58b432',
  sky: '#0096f6',
  peach: '#d96b34',
  gray: '#7d92a6',
};

const Arrow = ({ back }: { back?: boolean }) => (
  <svg viewBox="0 0 20 20" width={back ? 17 : 14} height={back ? 17 : 14} fill="none" aria-hidden="true">
    <path
      d={back ? 'M12.5 4.5L7 10l5.5 5.5' : 'M7.5 4.5L13 10l-5.5 5.5'}
      stroke="currentColor"
      strokeWidth={back ? 1.8 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const ArrowUpRight = () => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
    <path d="M4.5 11.5L11.5 4.5M6 4.5h5.5V10" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

interface DepartingCard {
  item: NewsEvent;
  index: number;
  dir: 1 | -1;
  gen: number;
}

interface CardContentProps {
  item: NewsEvent;
  index: number;
  total: number;
  interactive: boolean;
  onJump: (i: number) => void;
  onStep: (step: 1 | -1) => void;
}

/** 卡片高度固定：标题加摘要放不下时先换小一号字，还放不下就把摘要收成几行，不能盖住下面的「看原文」和按钮 */
function fitBody(body: HTMLElement) {
  const sum = body.querySelector<HTMLElement>('.v4-deck-sum');
  const meta = body.querySelector<HTMLElement>('.v4-deck-meta');
  if (!meta) return;
  // 用 offsetTop 量，不用 scrollHeight：后者会把入场动画的位移也算成超出
  const overflow = () => meta.offsetTop + meta.offsetHeight - body.offsetTop - body.offsetHeight;
  body.classList.remove('tight');
  sum?.style.removeProperty('-webkit-line-clamp');
  if (overflow() <= 0) return;
  body.classList.add('tight');
  const over = overflow();
  if (!sum || over <= 0) return;
  const line = parseFloat(getComputedStyle(sum).lineHeight);
  sum.style.setProperty('-webkit-line-clamp', String(Math.max(1, Math.floor((sum.offsetHeight - over) / line + 0.01))));
}

const safeDate = (iso: string | null) => (iso && !Number.isNaN(Date.parse(iso)) ? fmtDate(iso) : '');

function DeckCardInner({ item, index, total, interactive, onJump, onStep }: CardContentProps) {
  const kind = kindOf(item.category);
  const head = splitHeadline(item.title);
  const body = pureSummary(item);
  const src = cleanSource(item.source);
  const ts = safeDate(item.publishedAt);
  const num = String(index + 1).padStart(2, '0');
  const totalStr = String(total).padStart(2, '0');

  const bodyRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const fit = () => { if (bodyRef.current) fitBody(bodyRef.current); };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [item]);

  return (
    <>
      <div className="v4-deck-art" aria-hidden="true">
        <svg className="v4-deck-arc" viewBox="0 0 300 300" fill="none">
          <circle cx="240" cy="60" r="90" stroke="currentColor" strokeWidth="1" />
          <circle cx="240" cy="60" r="152" stroke="currentColor" strokeWidth="0.9" opacity="0.65" />
          <circle cx="240" cy="60" r="218" stroke="currentColor" strokeWidth="0.8" opacity="0.35" />
        </svg>
        <span className="v4-deck-ghost-num">{num}</span>
      </div>

      <div className="v4-deck-top v4-stagger-1">
        <span className="v4-deck-cat-pill">
          <span className="v4-deck-cat-dot" aria-hidden="true" />
          {kind.label}
        </span>
        <span className="v4-deck-pos">
          <b>{num}</b>
          {` / ${totalStr}`}
        </span>
      </div>

      <div className="v4-deck-body" ref={bodyRef}>
        <h2 className="v4-deck-title v4-stagger-2">
          <a href={item.aihot} target="_blank" rel="noreferrer" tabIndex={interactive ? undefined : -1}>
            {head.before && <span className="v4-deck-title-soft"><Phrases>{head.before}</Phrases></span>}
            <strong className="v4-deck-title-key"><Phrases>{head.key}</Phrases></strong>
            {head.after && <span className="v4-deck-title-soft"><Phrases>{head.after}</Phrases></span>}
          </a>
        </h2>
        {body && <p className="v4-deck-sum v4-stagger-3">{body}</p>}
        <div className="v4-deck-meta v4-stagger-4">
          <span className="v4-deck-meta-left" translate="no">
            {src && <span title={fullSource(item.source)}>{src}</span>}
            {src && ts && <span aria-hidden="true">·</span>}
            {ts && <time className="v4-deck-meta-time" dateTime={item.publishedAt ?? undefined}>{ts}</time>}
          </span>
          {item.original && (
            <a
              className="v4-deck-original"
              href={item.original}
              target="_blank"
              rel="noreferrer"
              aria-label={`看原文：${item.title}`}
              tabIndex={interactive ? undefined : -1}
            >
              看原文
              <ArrowUpRight />
            </a>
          )}
        </div>
      </div>

      <div className="v4-deck-ctl">
        <div className="v4-deck-dots" aria-label="速读进度">
          {Array.from({ length: total }, (_, i) => {
            const cls = i === index ? 'active' : i < index ? 'passed' : '';
            return (
              <button
                key={i}
                type="button"
                className={`v4-deck-dot-btn ${cls}`.trim()}
                aria-label={`第 ${i + 1} 条`}
                aria-current={i === index ? 'step' : undefined}
                tabIndex={interactive ? undefined : -1}
                onClick={() => onJump(i)}
              >
                <span className="v4-deck-dot-bar" />
              </button>
            );
          })}
        </div>
        <div className="v4-deck-btns">
          <button
            type="button"
            className="v4-deck-prev"
            aria-label="上一条"
            disabled={total <= 1}
            tabIndex={interactive ? undefined : -1}
            onClick={() => onStep(-1)}
          >
            <Arrow back />
          </button>
          <button
            type="button"
            className="v4-deck-next"
            disabled={total <= 1}
            tabIndex={interactive ? undefined : -1}
            onClick={() => onStep(1)}
          >
            下一条
            <Arrow />
          </button>
        </div>
      </div>
    </>
  );
}

export function NewsDeck({ items }: { items: NewsEvent[] }) {
  const top = useMemo(() => items.slice(0, DECK), [items]);
  const rest = useMemo(() => items.slice(DECK), [items]);
  const total = top.length;

  const [at, setAt] = useState(0);
  const [motion, setMotion] = useState<{ dir: -1 | 0 | 1; gen: number }>({ dir: 0, gen: 0 });
  const [departing, setDeparting] = useState<DepartingCard | null>(null);
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set(top[0] ? [top[0].id] : []));
  const [activeFilter, setActiveFilter] = useState('all');
  const [filterGen, setFilterGen] = useState(0);

  const queueRef = useRef<HTMLOListElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLDivElement>(null);
  const filterThumbRef = useRef<HTMLSpanElement>(null);
  const exitTimerRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLElement>(null);
  /** 翻页前焦点在主卡的哪个按钮上：主卡每次都重建，建好后还给新卡上的同一个 */
  const refocusRef = useRef('');
  const railInitRef = useRef(true);
  const filterInitRef = useRef(true);

  const wrap = useCallback((i: number) => (total > 0 ? ((i % total) + total) % total : 0), [total]);

  const go = useCallback((to: number, explicitDir?: 1 | -1) => {
    if (total <= 1) return 0;
    const nextIdx = wrap(to);
    if (nextIdx === at) return at;
    const dir: 1 | -1 = explicitDir ?? (nextIdx > at ? 1 : -1);
    const prevItem = top[at];
    const nextGen = motion.gen + 1;

    if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
    if (prevItem) {
      setDeparting({ item: prevItem, index: at, dir, gen: nextGen });
      exitTimerRef.current = window.setTimeout(() => {
        setDeparting(cur => (cur?.gen === nextGen ? null : cur));
        exitTimerRef.current = null;
      }, 280);
    }

    const focused = document.activeElement;
    refocusRef.current = !focused || !stageRef.current?.contains(focused) ? ''
      : ['.v4-deck-prev', '.v4-deck-next', '.v4-deck-original', '.v4-deck-title a'].find(c => focused.matches(c)) ?? '.v4-deck-dot-btn.active';
    setAt(nextIdx);
    setMotion({ dir, gen: nextGen });
    setSeen(s => new Set(s).add(top[nextIdx].id));
    return nextIdx;
  }, [at, motion.gen, top, total, wrap]);

  useEffect(() => () => {
    if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
  }, []);

  useLayoutEffect(() => {
    if (refocusRef.current) stageRef.current?.querySelector<HTMLElement>(`.v4-deck-active ${refocusRef.current}`)?.focus({ preventScroll: true });
    refocusRef.current = '';
  }, [motion.gen]);

  // 左右键循环翻页；正在打字或按着组合键时不管
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const step: 1 | -1 | 0 = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable], header')) return;
      const i = go(at + step, step);
      if (queueRef.current?.contains(document.activeElement)) {
        queueRef.current.querySelectorAll<HTMLButtonElement>('button')[i]?.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [at, go]);

  // 同步右侧磁吸高亮滑轨
  const syncRail = useCallback((instant: boolean) => {
    const rail = railRef.current;
    const list = queueRef.current;
    if (!rail || !list) return;
    const activeBtn = list.querySelectorAll<HTMLButtonElement>('button')[at];
    if (!activeBtn) return;
    if (instant) rail.style.transition = 'none';
    rail.style.transform = `translateY(${activeBtn.offsetTop}px)`;
    rail.style.height = `${activeBtn.offsetHeight}px`;
    if (instant) {
      rail.getBoundingClientRect();
      rail.style.transition = '';
    }
  }, [at]);

  useLayoutEffect(() => {
    syncRail(railInitRef.current);
    railInitRef.current = false;
  }, [syncRail, top]);

  // 下半区分类统计
  const filterOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of rest) {
      const key = categoryKey(item.category);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const sorted = [...counts.entries()].sort((a, b) => kindOf(a[0]).order - kindOf(b[0]).order);
    return [
      { key: 'all', label: '全部', count: rest.length, paint: null as string | null },
      ...sorted.map(([key, count]) => ({ key, label: kindOf(key).label, count, paint: kindOf(key).paint })),
    ];
  }, [rest]);

  const filteredRest = useMemo(
    () => (activeFilter === 'all' ? rest : rest.filter(x => categoryKey(x.category) === activeFilter)),
    [activeFilter, rest],
  );

  // 同步分类筛选滑动胶囊
  const syncFilterThumb = useCallback((instant: boolean) => {
    const wrapEl = filterRef.current;
    const thumb = filterThumbRef.current;
    if (!wrapEl || !thumb) return;
    const activeBtn = wrapEl.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!activeBtn) return;
    if (instant) thumb.style.transition = 'none';
    thumb.style.width = `${activeBtn.offsetWidth}px`;
    thumb.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
    if (instant) {
      thumb.getBoundingClientRect();
      thumb.style.transition = '';
    }
  }, []);

  useLayoutEffect(() => {
    syncFilterThumb(filterInitRef.current);
    filterInitRef.current = false;
  }, [activeFilter, filterOptions, syncFilterThumb]);

  useEffect(() => {
    const onResize = () => {
      syncRail(true);
      syncFilterThumb(true);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [syncFilterThumb, syncRail]);

  if (total === 0) return null;

  const current = top[at];
  const currentPaint = kindOf(current.category).paint;
  const glowColor = GLOW_MAP[currentPaint] ?? '#0070e0';
  const activeAnimCls = motion.dir > 0
    ? 'v4-deck-active v4-deck-enter-fwd v4-deck-entering'
    : motion.dir < 0
      ? 'v4-deck-active v4-deck-enter-bwd v4-deck-entering'
      : 'v4-deck-active';

  return (
    <>
      <div className="v4-news-hero-deck">
        <div className="v4-deck">
          <div className="v4-deck-stage-wrap">
            <div
              className="v4-deck-glow"
              style={{ '--active-glow': glowColor } as CSSProperties}
              aria-hidden="true"
            />
            <section className="v4-deck-stage" aria-label="速读" ref={stageRef}>
              {total > 2 && (
                <div
                  className="v4-deck-card v4-deck-next-2"
                  data-paint={kindOf(top[wrap(at + 2)].category).paint}
                  aria-hidden="true"
                />
              )}
              {total > 1 && (
                <div
                  className="v4-deck-card v4-deck-next-1"
                  data-paint={kindOf(top[wrap(at + 1)].category).paint}
                  aria-hidden="true"
                />
              )}

              <article
                key={`${current.id}-${motion.gen}`}
                className={`v4-deck-card ${activeAnimCls}`}
                data-paint={currentPaint}
                aria-live="polite"
              >
                <DeckCardInner
                  item={current}
                  index={at}
                  total={total}
                  interactive
                  onJump={i => go(i)}
                  onStep={step => go(at + step, step)}
                />
              </article>

              {departing && (
                <article
                  key={`exit-${departing.gen}`}
                  className={`v4-deck-card ${departing.dir > 0 ? 'v4-deck-exit-fwd' : 'v4-deck-exit-bwd'}`}
                  data-paint={kindOf(departing.item.category).paint}
                  aria-hidden="true"
                >
                  <DeckCardInner
                    item={departing.item}
                    index={departing.index}
                    total={total}
                    interactive={false}
                    onJump={() => {}}
                    onStep={() => {}}
                  />
                </article>
              )}
            </section>
          </div>

          <div className="v4-deck-queue-wrap">
            <div className="v4-deck-queue-inner">
              <div className="v4-deck-rail" ref={railRef} aria-hidden="true" />
              <ol className="v4-deck-queue" ref={queueRef} aria-label="先看这几条">
                {top.map((x, i) => {
                  const isCur = i === at;
                  const paint = kindOf(x.category).paint;
                  return (
                    <li key={x.id}>
                      <button
                        type="button"
                        className={seen.has(x.id) && !isCur ? 'seen' : undefined}
                        data-paint={paint}
                        aria-current={isCur || undefined}
                        title={x.title}
                        onClick={() => go(i)}
                      >
                        <i aria-hidden="true" />
                        <span>{x.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </div>
      </div>

      {rest.length > 0 && (
        <section className="v4-band v4-archive-band" aria-label="更多资讯">
          <div className="v4-archive-head">
            <div className="v4-archive-title-group">
              <h2 className="v4-archive-h2">更多资讯</h2>
              <span className="v4-archive-count">{`${filteredRest.length} 条`}</span>
            </div>

            {filterOptions.length > 2 && (
              <div className="v4-archive-filter" ref={filterRef} role="group" aria-label="按类别筛选">
                <span className="v4-archive-filter-thumb" ref={filterThumbRef} aria-hidden="true" />
                {filterOptions.map(opt => (
                  <button
                    key={opt.key}
                    type="button"
                    data-paint={opt.paint ?? undefined}
                    aria-pressed={activeFilter === opt.key}
                    onClick={() => {
                      if (opt.key === activeFilter) return;
                      setActiveFilter(opt.key);
                      setFilterGen(g => g + 1);
                    }}
                  >
                    {opt.paint && <span className="v4-archive-filter-dot" aria-hidden="true" />}
                    <span>{opt.label}</span>
                    <span className="v4-archive-filter-n">{opt.count}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <ul className="v4-ed-grid" key={filterGen}>
            {filteredRest.map((x, idx) => {
              const k = kindOf(x.category);
              const body = pureSummary(x);
              const src = cleanSource(x.source);
              const ts = safeDate(x.publishedAt);
              const animDelay = filterGen > 0 ? Math.min(idx * 16, 110) : 0;

              return (
                <li
                  key={x.id}
                  className={filterGen > 0 ? 'v4-ed-cell anim-in' : 'v4-ed-cell'}
                  style={filterGen > 0 ? { animationDelay: `${animDelay}ms` } : undefined}
                >
                  <article className="v4-ed-item" data-paint={k.paint}>
                    <div className="v4-ed-meta-row">
                      <div className="v4-ed-meta-left">
                        <span className="v4-ed-cat">
                          <span className="v4-ed-cat-dot" aria-hidden="true" />
                          {k.label}
                        </span>
                        {src && (
                          <>
                            <span className="v4-ed-sep" aria-hidden="true">·</span>
                            <span className="v4-ed-source" translate="no">{src}</span>
                          </>
                        )}
                        {ts && (
                          <>
                            <span className="v4-ed-sep" aria-hidden="true">·</span>
                            <time className="v4-ed-time" dateTime={x.publishedAt ?? undefined}>{ts}</time>
                          </>
                        )}
                      </div>
                      {x.original && (
                        <a
                          className="v4-ed-orig"
                          href={x.original}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`看原文：${x.title}`}
                        >
                          看原文
                          <ArrowUpRight />
                        </a>
                      )}
                    </div>
                    <h3 className="v4-ed-title">
                      <a href={x.aihot} target="_blank" rel="noreferrer" title={fullSource(x.source)}><Phrases>{x.title}</Phrases></a>
                    </h3>
                    {body && <p className="v4-ed-summary">{body}</p>}
                  </article>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
