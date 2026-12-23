// v4 发现页的 AI News（PRD v4.0 第 4.4 节）：aihot.news 的精选，由后端取数和缓存。
import { fmtDateTime } from '../lib/time';
import { fetchNews } from './api';
import { NewsDeck } from './NewsDeck';
import { Loaded } from './parts';
import { useLoad } from './session';

const ArrowUpRight = () => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
    <path d="M4.5 11.5L11.5 4.5M6 4.5h5.5V10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default function Discover() {
  const load = useLoad(fetchNews, []);
  const count = load.data?.selected.data?.length ?? 0;

  return (
    <div className="v4-news">
      <div className="v4-news-hero">
        <div className="v4-news-inner">
          <div className="v4-news-bar">
            <h1 className="v4-h1">AI News</h1>
            <div className="v4-news-source-bar">
              {count > 0 && (
                <>
                  <span>{`今日 ${count} 篇精选`}</span>
                  <span className="v4-news-source-sep" aria-hidden="true" />
                </>
              )}
              <a className="v4-news-source-link" href="https://aihot.news" target="_blank" rel="noreferrer">
                AIHOT
                <ArrowUpRight />
              </a>
            </div>
          </div>
        </div>
      </div>

      <Loaded load={load}>
        {/* 没更新成功时先给上次的内容并写明时间；一次都没取到过就说明白、给重试 */}
        {({ selected }) => selected.data === null ? (
          <div className="v4-news-inner">
            <div className="v4-state" role="alert">
              <p>暂时取不到 AIHOT 的内容。</p>
              <button type="button" className="v4-btn-s" onClick={() => void load.reload()}>重试</button>
            </div>
          </div>
        ) : (
          <>
            {selected.failed && selected.checkedAt && (
              <div className="v4-news-inner">
                <p className="v4-alert">没更新成功，现在显示的是 {fmtDateTime(selected.checkedAt)} 的内容。</p>
              </div>
            )}
            <NewsDeck items={selected.data} />
          </>
        )}
      </Loaded>
    </div>
  );
}
