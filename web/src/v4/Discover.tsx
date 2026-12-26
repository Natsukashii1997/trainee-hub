// v4 发现页的 AI News（PRD v4.0 第 4.4 节）：aihot.news 的精选，由后端取数和缓存。
import { fmtDate, fmtDateTime } from '../lib/time';
import { fetchNews } from './api';
import { NewsDeck } from './NewsDeck';
import { Loaded } from './parts';
import { useLoad } from './session';
import { PageHead } from './shell';

const ArrowUpRight = () => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
    <path d="M4.5 11.5L11.5 4.5M6 4.5h5.5V10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const validDate = (v?: string | null) => (v && !Number.isNaN(Date.parse(v)) ? v : '');

export default function Discover() {
  const load = useLoad(fetchNews, []);
  const count = load.data?.selected.data?.length ?? 0;
  const updated = validDate(load.data?.selected.checkedAt) || validDate(load.data?.selected.data?.find(item => validDate(item.publishedAt))?.publishedAt);

  return (
    <div className="v4-news">
      <PageHead
        title="AI News"
        line
        beside={updated && (
          <span className="v4-date-pill">
            <i aria-hidden="true" />
            {fmtDate(updated)} 更新
          </span>
        )}
        actions={
          <div className="v4-news-source-bar">
            {count > 0 && (
              <>
                <span>{`${count} 篇精选`}</span>
                <span className="v4-news-source-sep" aria-hidden="true" />
              </>
            )}
            <a className="v4-news-source-link" href="https://aihot.news" target="_blank" rel="noreferrer">
              AIHOT
              <ArrowUpRight />
            </a>
          </div>
        }
      />

      <Loaded load={load}>
        {/* 没更新成功时先给上次的内容并写明时间；一次都没取到过就说明白、给重试 */}
        {({ selected }) => selected.data === null ? (
          <div className="v4-state" role="alert">
            <p>暂时取不到 AIHOT 的内容。</p>
            <button type="button" className="v4-btn-s" onClick={() => void load.reload()}>重试</button>
          </div>
        ) : (
          <>
            {selected.failed && validDate(selected.checkedAt) && (
              <p className="v4-alert">没更新成功，现在显示的是 {fmtDateTime(selected.checkedAt!)} 的内容。</p>
            )}
            <NewsDeck items={selected.data} />
          </>
        )}
      </Loaded>
    </div>
  );
}
