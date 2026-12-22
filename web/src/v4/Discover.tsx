// v4 发现页的 AI News（PRD v4.0 第 4.4 节，issue #117、#142）：aihot.news 的精选和最新日报，由后端取数和缓存。
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fmtCn, fmtDateTime } from '../lib/time';
import { type Feed, fetchNews, type NewsItem } from './api';
import { DECK, NewsDeck } from './NewsDeck';
import { Loaded } from './parts';
import { useLoad } from './session';

export default function Discover() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'daily' ? 'daily' : 'selected';
  const load = useLoad(fetchNews, []);
  const count = tab === 'selected' ? load.data?.selected.data?.length : 0;
  return (
    <>
      <div className="v4-news-bar">
        <h1 className="v4-h1">AI News</h1>
        <p className="v4-hint">{count ? `今天先看这 ${Math.min(DECK, count)} 条，` : ''}内容来自 <a className="v4-link" href="https://aihot.news" target="_blank" rel="noreferrer">AIHOT</a></p>
        <div className="v4-news-tabs" role="group" aria-label="分类">
          {([['selected', '精选'], ['daily', '日报']] as const).map(([t, label]) => (
            <button key={t} type="button" aria-pressed={t === tab} onClick={() => setParams(t === 'daily' ? { tab: t } : {})}>{label}</button>
          ))}
        </div>
      </div>
      <Loaded load={load}>
        {({ selected, daily }) => tab === 'selected' ? (
          <FeedBody feed={selected} reload={load.reload}>{items => <NewsDeck items={items} />}</FeedBody>
        ) : (
          <FeedBody feed={daily} reload={load.reload}>
            {d => (
              <>
                <h2 className="v4-h2 v4-news-date"><a href={d.aihot} target="_blank" rel="noreferrer">{fmtCn(d.date)}的日报</a></h2>
                {d.lead && <div className="v4-alert"><p className="v4-news-lead">{d.lead.title}</p><p>{d.lead.text}</p></div>}
                {d.sections.map(s => (
                  <section key={s.label} className="v4-section" aria-label={s.label}><h2 className="v4-h2">{s.label}</h2><NewsList items={s.items} /></section>
                ))}
              </>
            )}
          </FeedBody>
        )}
      </Loaded>
    </>
  );
}

/** 没更新成功时先给上次的内容并写明时间；一次都没取到过就说明白、给重试 */
function FeedBody<T>({ feed, reload, children }: { feed: Feed<T>; reload: () => Promise<void>; children: (data: T) => ReactNode }) {
  if (feed.data === null) {
    return (
      <div className="v4-state" role="alert">
        <p>暂时取不到 AIHOT 的内容。</p>
        <button type="button" className="v4-btn-s" onClick={() => void reload()}>重试</button>
      </div>
    );
  }
  return (
    <>
      {feed.failed && feed.checkedAt && <p className="v4-alert">没更新成功，现在显示的是 {fmtDateTime(feed.checkedAt)} 的内容。</p>}
      {children(feed.data)}
    </>
  );
}

function NewsList({ items }: { items: NewsItem[] }) {
  return (
    <ul className="v4-news">
      {items.map(n => (
        <li key={n.id}>
          <h3 className="v4-news-title"><a href={n.aihot} target="_blank" rel="noreferrer">{n.title}</a></h3>
          {n.summary && <p>{n.summary}</p>}
          <p className="v4-hint">
            {[n.source, n.publishedAt && fmtDateTime(n.publishedAt)].filter(Boolean).join(' · ')}
            {n.original && <a className="v4-link v4-news-original" href={n.original} target="_blank" rel="noreferrer" aria-label={`看原文：${n.title}`}>看原文</a>}
          </p>
        </li>
      ))}
    </ul>
  );
}
