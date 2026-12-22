// v4 发现页的 AI News（PRD v4.0 第 4.4 节，issue #117、#142）：aihot.news 的精选，由后端取数和缓存。
import { fmtDateTime } from '../lib/time';
import { fetchNews } from './api';
import { DECK, NewsDeck } from './NewsDeck';
import { Loaded } from './parts';
import { useLoad } from './session';

export default function Discover() {
  const load = useLoad(fetchNews, []);
  const count = load.data?.selected.data?.length;
  return (
    <>
      <div className="v4-news-bar">
        <h1 className="v4-h1">AI News</h1>
        <p className="v4-hint">{count ? `今天先看这 ${Math.min(DECK, count)} 条，` : ''}内容来自 <a className="v4-link" href="https://aihot.news" target="_blank" rel="noreferrer">AIHOT</a></p>
      </div>
      <Loaded load={load}>
        {/* 没更新成功时先给上次的内容并写明时间；一次都没取到过就说明白、给重试 */}
        {({ selected }) => selected.data === null ? (
          <div className="v4-state" role="alert">
            <p>暂时取不到 AIHOT 的内容。</p>
            <button type="button" className="v4-btn-s" onClick={() => void load.reload()}>重试</button>
          </div>
        ) : (
          <>
            {selected.failed && selected.checkedAt && <p className="v4-alert">没更新成功，现在显示的是 {fmtDateTime(selected.checkedAt)} 的内容。</p>}
            <NewsDeck items={selected.data} />
          </>
        )}
      </Loaded>
    </>
  );
}
