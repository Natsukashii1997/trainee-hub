// v4 知识库的一页：左栏 760px 精排正文，右栏粘性目录、最近变化与参考来源；管理者能改、能恢复旧版。
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { fmtDateTime, fmtFull } from '../lib/time';
import { AiTraces, traceText } from './AiAssist';
import { fetchKnowledgePage, fetchVersions, type KnowledgePage as KnowledgePageData, restoreVersion } from './api';
import { topicPaint } from './Knowledge';
import { ACTION } from './KnowledgeEdit';
import { extractHeadings, type HeadingItem, Markdown } from './Markdown';
import { Loaded } from './parts';
import { useAct, useLoad, useV4 } from './session';
import { Back, PageHead } from './shell';

export default function KnowledgePage() {
  const { me } = useV4();
  const { id = '' } = useParams();
  const load = useLoad(() => fetchKnowledgePage(id), [id]);
  return (
    <Loaded load={load}>
      {/* 这一页并进了别的页面：地址换成留下的那一页 */}
      {p => p.id !== id ? <Navigate replace to={`/v4/knowledge/${p.id}`} /> : <ArticleView page={p} isAdmin={Boolean(me?.isAdmin)} reload={load.reload} />}
    </Loaded>
  );
}

function ArticleView({ page: p, isAdmin, reload }: { page: KnowledgePageData; isAdmin: boolean; reload: () => Promise<void> }) {
  const headings = useMemo(() => extractHeadings(p.content, 'kb'), [p.content]);
  const [activeId, setActiveId] = useState(headings[0]?.id ?? '');
  const [progress, setProgress] = useState(0);
  const hasRail = headings.length > 0 || p.changes.length > 0 || p.sources.length > 0;

  useEffect(() => {
    const updateProgress = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 40 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0);
    };
    updateProgress();
    window.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', updateProgress);
    return () => {
      window.removeEventListener('scroll', updateProgress);
      window.removeEventListener('resize', updateProgress);
    };
  }, [p.id, p.content]);

  useEffect(() => {
    setActiveId(headings[0]?.id ?? '');
    if (!headings.length || typeof IntersectionObserver === 'undefined') return;
    const els = headings.map(h => document.getElementById(h.id)).filter((el): el is HTMLElement => Boolean(el));
    if (!els.length) return;
    const seen = new Map<string, IntersectionObserverEntry>();
    const watch = new IntersectionObserver(entries => {
      for (const e of entries) seen.set(e.target.id, e);
      const visible = els.find(el => seen.get(el.id)?.isIntersecting);
      if (visible) { setActiveId(visible.id); return; }
      const passed = [...els].reverse().find(el => el.getBoundingClientRect().top <= 120);
      if (passed) setActiveId(passed.id);
    }, { rootMargin: '-24px 0px -65% 0px', threshold: 0 });
    for (const el of els) watch.observe(el);
    return () => watch.disconnect();
  }, [headings, p.id]);

  const jumpTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    setActiveId(id);
    const smooth = window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;
    el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  };

  return (
    <>
      <div className={`v4-read-progress${progress > 0 ? ' on' : ''}`} style={{ width: `${progress}%` }} aria-hidden="true" />
      <PageHead line back={<Back to="/v4/knowledge">返回知识库</Back>} title={p.title} actions={isAdmin && <Link className="v4-btn-s" to={`/v4/knowledge/${p.id}/edit`}>编辑</Link>} />
      <div className={`v4-kb-layout${hasRail ? '' : ' solo'}`}>
        <article className="v4-detail">
          {p.summary && <p className="v4-lead">{p.summary}</p>}
          <div className="v4-byline">
            <p className="v4-hint v4-kb-byline" data-paint={p.topic ? topicPaint(p.topic) : undefined}>
              {p.topic && <i className="v4-kb-dot" aria-hidden="true" />}
              {[p.status === 'draft' && '草稿', p.topic, `${fmtFull(p.updatedAt)} 更新`].filter(Boolean).join(' · ')}
            </p>
          </div>
          <Markdown text={p.content} links={p.links} anchorPrefix="kb" />
          {p.merged.length > 0 && <Merged pages={p.merged} reload={reload} />}
          {isAdmin && <History key={p.version} id={p.id} current={p.version} reload={reload} />}
          <AiTraces lines={p.ai ? [`由 AI 整理：${traceText(p.ai)}，自动发布。`] : []} />
        </article>

        {hasRail && (
          <aside className="v4-kb-rail" aria-label="目录与信息">
            {headings.length > 0 && <Toc headings={headings} activeId={activeId} onJump={jumpTo} />}
            {p.changes.length > 0 && (
              <section className="v4-kb-rail-card v4-changes" aria-label="最近变化">
                <h2 className="v4-kb-rail-title">最近变化</h2>
                <ul className="v4-changes-list">
                  {p.changes.map((c, i) => <li key={i}>{`${fmtFull(c.on)}\n${c.text}`}</li>)}
                </ul>
              </section>
            )}
            {p.sources.length > 0 && (
              <section className="v4-kb-rail-card" aria-label="来源">
                <h2 className="v4-kb-rail-title">来源</h2>
                <ul className="v4-rail-sources">
                  {p.sources.map((s, i) => (
                    <li key={s.id ?? i}>
                      {s.url ? (
                        <a className="v4-rail-src-link" href={s.url} target="_blank" rel="noreferrer">
                          <span>{s.title}</span>
                          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
                            <path d="M4.5 11.5L11.5 4.5M6 4.5h5.5V10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </a>
                      ) : <span className="v4-rail-src-text">{s.title}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        )}
      </div>
    </>
  );
}

function Toc({ headings, activeId, onJump }: { headings: HeadingItem[]; activeId: string; onJump: (id: string) => void }) {
  const listRef = useRef<HTMLOListElement>(null);
  const [slider, setSlider] = useState<{ top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const on = listRef.current?.querySelector<HTMLAnchorElement>('a[aria-current="location"]');
    setSlider(on ? { top: on.offsetTop + 3, height: Math.max(18, on.offsetHeight - 6) } : null);
  }, [activeId, headings]);
  return (
    <nav className="v4-kb-toc" aria-label="目录">
      <p className="v4-kb-rail-title">目录</p>
      <div className="v4-kb-toc-box">
        {slider && <span className="v4-toc-slider" style={{ transform: `translateY(${slider.top}px)`, height: `${slider.height}px` }} aria-hidden="true" />}
        <ol ref={listRef}>
          {headings.map(h => (
            <li key={h.id} className={h.level === 3 ? 'sub' : undefined}>
              <a
                href={`#${h.id}`}
                aria-current={activeId === h.id ? 'location' : undefined}
                onClick={e => { e.preventDefault(); onJump(h.id); }}
              >
                {h.text}
              </a>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
}

function Merged({ pages, reload }: { pages: { id: string; title: string; version: number }[]; reload: () => Promise<void> }) {
  const { busy, act } = useAct();
  return (
    <section className="v4-section" aria-label="并进来的页面">
      <h2 className="v4-h2">并进来的页面</h2>
      <ul className="v4-source-list">
        {pages.map(p => (
          <li key={p.id}>
            <div className="v4-section-head">
              <p>{p.title}</p>
              <button type="button" className="v4-btn-s" disabled={busy} aria-label={`恢复成单独一页「${p.title}」`} onClick={() => void act(async () => { await restoreVersion(p.id, p.version, p.version); await reload(); return `已恢复「${p.title}」`; })}>恢复成单独一页</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function History({ id, current, reload }: { id: string; current: number; reload: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="v4-section" aria-label="历史版本">
      <button type="button" className="v4-btn-s" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? '收起历史版本' : '历史版本'}</button>
      {open && <Versions id={id} current={current} reload={reload} />}
    </section>
  );
}
function Versions({ id, current, reload }: { id: string; current: number; reload: () => Promise<void> }) {
  const load = useLoad(() => fetchVersions(id), [id]);
  const { busy, act } = useAct();
  return (
    <Loaded load={load}>
      {rows => (
        <ul className="v4-source-list">
          {rows.map(v => (
            <li key={v.version}>
              <div className="v4-section-head">
                <div>
                  <p>第 {v.version} 版 · {ACTION[v.action]}{v.current && '（现在的）'}</p>
                  <p className="v4-hint">{[v.by ?? 'AI', fmtDateTime(v.at), v.why].filter(Boolean).join(' · ')}</p>
                </div>
                {!v.current && <button type="button" className="v4-btn-s" disabled={busy} aria-label={`恢复到第 ${v.version} 版`} onClick={() => void act(async () => { await restoreVersion(id, v.version, current); await reload(); return `已恢复到第 ${v.version} 版`; })}>恢复</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Loaded>
  );
}
