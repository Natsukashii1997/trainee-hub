// 追问时间线（issue #188）：一个人的提问，或同一话题，从早到晚连着读。只按后端给的编号关联，不猜。
// 后端从新到旧一页 50 条，往前加载时插在上面，正在读的那条停在原地。打开时先停在点进来的那条上。
import { type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { type CoachRecord, fetchCoach } from './api';
import { answerLabel, CoachBadges, type TrailKind, TrailLinks } from './coachParts';
import { Empty, Loaded } from './parts';
import { useQaPages, useWake } from './qaPages';
import { Answer, askerOf, CHANNEL_TEXT, joined, timeOf } from './qaParts';
import { useV4 } from './session';

/** covered：上面又叠了一层，这一层留着不动，回来还在原处 */
export function Trail({ kind, from, covered, onOpen, onBack, onClose }: {
  kind: TrailKind; from: CoachRecord; covered: boolean; onOpen: (kind: TrailKind, r: CoachRecord) => void; onBack?: () => void; onClose: () => void;
}) {
  const { learnReview } = useV4();
  const filter = kind === 'asker' ? { asker: from.askerId } : { thread: from.threadId };
  const load = useQaPages((offset, signal) => fetchCoach('records', filter, offset, signal), JSON.stringify(filter), { onDenied: () => learnReview(false) });
  const { data } = load;
  const rows = useMemo(() => [...(data?.rows ?? [])].reverse(), [data]);
  const name = kind === 'thread' ? '同一话题' : from.askerName.trim() ? `${from.askerName.trim()}的提问` : '这个人的提问';

  const panel = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const items = useRef(new Map<string, HTMLLIElement>());
  /** 正在读的那条，和它在屏幕上的高度 */
  const reading = useRef<{ id: string; top: number } | null>(null);
  const mark = () => {
    const edge = box.current!.getBoundingClientRect().top;
    const now = rows.find(r => (items.current.get(r.id)?.getBoundingClientRect().bottom ?? 0) > edge);
    reading.current = now ? { id: now.id, top: items.current.get(now.id)!.getBoundingClientRect().top } : null;
  };
  const placed = useRef(false);
  useLayoutEffect(() => {
    const at = reading.current;
    const li = at && items.current.get(at.id);
    const source = items.current.get(from.id);
    if (!placed.current && source) {
      placed.current = true;
      box.current!.scrollTop += source.getBoundingClientRect().top - box.current!.getBoundingClientRect().top - 24;
    } else if (li) box.current!.scrollTop += li.getBoundingClientRect().top - at.top;
    mark();
    // 最后一页取完，按钮没了，焦点别掉到面板外面
    if (rows.length && document.activeElement === document.body) panel.current!.focus({ preventScroll: true });
  }, [rows]);
  // 点进来的那条不在最新一页里，接着往前取到有它为止；哪次没取到新的就停，留给人点
  const tried = useRef(0);
  useEffect(() => {
    if (!data || load.loading || placed.current || rows.length <= tried.current || rows.length >= data.total || rows[0].askedAt < from.askedAt) return;
    tried.current = rows.length;
    void load.more();
  });
  useWake(() => { mark(); void load.refresh(); });

  useEffect(() => { if (!covered) panel.current!.focus({ preventScroll: true }); }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); (onBack ?? onClose)(); }
    if (e.key !== 'Tab') return;
    // 焦点在面板里打转，不走到被盖住的页面上
    const stops = [...panel.current!.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), [tabindex="0"]')];
    const at = document.activeElement;
    const to = e.shiftKey ? (at === stops[0] || at === panel.current ? stops.at(-1) : undefined) : at === stops.at(-1) ? stops[0] : undefined;
    if (to) { e.preventDefault(); to.focus(); }
  };

  return (
    <section className="v4-trail" role="dialog" aria-modal="true" aria-label={name} ref={panel} tabIndex={-1} inert={covered} onKeyDown={onKeyDown}>
      <header className="v4-trail-head">
        {onBack && (
          <button type="button" className="v4-trail-btn" aria-label="返回上一条时间线" title="返回上一条时间线" onClick={onBack}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 18l-6-6 6-6" /></svg>
          </button>
        )}
        <h2 className="v4-h2">{name}</h2>
        {data && <p className="v4-count">{rows.length < data.total ? `已加载 ${rows.length} 条，共 ${data.total} 条` : `共 ${data.total} 条`}</p>}
        <button type="button" className="v4-trail-btn v4-trail-close" aria-label="关闭" title="关闭" onClick={onClose}>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>
      <div className="v4-trail-box" ref={box} onScroll={mark}>
        <Loaded load={load}>
          {({ total }) => rows.length === 0 ? <Empty>还没有问答记录。</Empty> : (
            <div aria-busy={load.loading}>
              {rows.length < total && (
                <div className="v4-more"><button type="button" className="v4-btn-s" disabled={load.moreBusy} onClick={() => { mark(); void load.more(); }}>加载更早的（还有 {total - rows.length} 条）</button></div>
              )}
              <ol className="v4-trail-list">
                {rows.map(r => (
                  <li key={r.id} className={r.id === from.id ? 'here' : undefined} aria-current={r.id === from.id || undefined} ref={el => { if (el) items.current.set(r.id, el); else items.current.delete(r.id); }}>
                    <p className="v4-trail-meta">
                      <span>{joined([kind === 'thread' && askerOf(r.askerName), timeOf(r.askedAt), CHANNEL_TEXT[r.channel]])}</span>
                      <TrailLinks record={r} only={kind === 'thread' ? 'asker' : 'thread'} onTrail={onOpen} />
                    </p>
                    {r.recalled ? <p className="v4-qa-none">这条问答已撤回</p> : (
                      <>
                        <h3 className="v4-qa-top"><span className="v4-qa-q">{r.question}</span><CoachBadges record={r} /></h3>
                        <Answer entry={r} label={answerLabel(r)} fold />
                      </>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </Loaded>
      </div>
    </section>
  );
}
