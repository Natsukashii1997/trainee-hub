// v4 分享页（PRD v4.0 第 4.2 节，issue #114、#140）：Dotway 灵感收藏瀑布流。
// 条件都在地址里，能分享、能后退；工具栏自带「我的收藏」筛选与「+ 上传分享」主入口。
import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchResources, fetchTags, type ResourcePage, type ResourceSummary } from './api';
import { paintsOf } from './cover';
import { Masonry } from './Masonry';
import { Empty, Loaded, More } from './parts';
import { useLoad, usePages } from './session';
import ShareCard from './ShareCard';

const TYPES = [['', '全部'], ['prompt', 'Prompt'], ['skill', 'Skill']] as const;

export default function Share() {
  const [params, setParams] = useSearchParams();
  const type = params.get('type') ?? '';
  const tag = params.get('tag') ?? '';
  const q = params.get('q') ?? '';
  const [text, setText] = useState(q);
  const onlyFav = params.get('fav') === '1';
  const segRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);

  useEffect(() => setText(q), [q]);
  const load = usePages<ResourceSummary, ResourcePage>(offset => fetchResources({ type, tag, q, fav: onlyFav ? '1' : '' }, offset), [type, tag, q, onlyFav ? '1' : '']);
  const tags = useLoad(fetchTags, []).data ?? (tag ? [tag] : []);

  const activeIdx = Math.max(0, TYPES.findIndex(([v]) => v === type));
  useLayoutEffect(() => {
    const btn = btnRefs.current[activeIdx];
    const seg = segRef.current;
    if (!btn || !seg) return;
    setThumb({ left: btn.offsetLeft, width: btn.offsetWidth });
  }, [activeIdx, load.data?.total]);

  const set = (key: string, value: string) => setParams(old => {
    const next = new URLSearchParams(old);
    if (value) next.set(key, value);
    else next.delete(key);
    return next;
  });

  const search = (e: FormEvent) => {
    e.preventDefault();
    set('q', text.trim());
  };

  const rows = load.data?.rows ?? [];
  const paints = new Map(paintsOf(rows).map((p, i) => [rows[i].id, p]));
  const filtered = Boolean(type || tag || q || onlyFav);

  // 只看收藏时取消收藏，这张当场拿掉
  const onFavorite = (id: string, on: boolean) => load.setData(old => {
    const gone = onlyFav && !on;
    return {
      favorites: old.favorites + (on ? 1 : -1), total: old.total - (gone ? 1 : 0),
      rows: gone ? old.rows.filter(r => r.id !== id) : old.rows.map(r => (r.id === id ? { ...r, favorited: on } : r)),
    };
  });

  const resetAll = () => {
    setText('');
    setParams({});
  };

  return (
    <div className="v4-share">
      <div className="v4-share-head">
        <div className="v4-share-inner">
          <div className="v4-share-toolbar">
            <div className="v4-share-left">
              <h1 className="v4-h1">分享</h1>
              <div className="v4-share-seg" ref={segRef} role="group" aria-label="类型">
                {thumb && (
                  <span
                    className="v4-seg-thumb"
                    style={{ width: thumb.width, transform: `translateX(${thumb.left}px)` }}
                    aria-hidden="true"
                  />
                )}
                {TYPES.map(([value, label], i) => (
                  <button
                    key={value}
                    ref={el => { btnRefs.current[i] = el; }}
                    type="button"
                    aria-pressed={type === value}
                    onClick={() => set('type', value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="v4-share-right">
              <button
                type="button"
                className="v4-share-fav"
                aria-pressed={onlyFav}
                onClick={() => set('fav', onlyFav ? '' : '1')}
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill={onlyFav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 3h12v18l-6-4.5L6 21z" />
                </svg>
                <span>我的收藏</span>
                {load.data && <span className="v4-share-fav-n">{load.data.favorites}</span>}
              </button>

              <form className="v4-share-search" role="search" onSubmit={search}>
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" />
                </svg>
                <input
                  type="search"
                  aria-label="搜索资源"
                  placeholder="搜索标题、内容、标签"
                  maxLength={100}
                  value={text}
                  onChange={e => setText(e.target.value)}
                />
                {(text || q) && (
                  <button
                    type="button"
                    className="v4-share-search-clear"
                    aria-label="清空搜索"
                    onClick={() => { setText(''); if (q) set('q', ''); }}
                  >
                    <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                )}
              </form>

              <Link className="v4-share-upload" to={type === 'skill' ? '/v4/share/new?type=skill' : '/v4/share/new'}>
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                <span>上传分享</span>
              </Link>
            </div>
          </div>

          <div className="v4-share-tags-bar">
            <div className="v4-share-uses" role="group" aria-label="用途标签">
              <button type="button" aria-pressed={!tag} onClick={() => set('tag', '')}>全部用途</button>
              {tags.map(t => (
                <button key={t} type="button" aria-pressed={tag === t} onClick={() => set('tag', t)}>{t}</button>
              ))}
            </div>
            {load.data && (
              <p className="v4-share-count">{onlyFav ? `${load.data.total} 篇已收藏` : `共 ${load.data.total} 个`}</p>
            )}
          </div>
        </div>
      </div>

      <div className="v4-share-gallery">
        <div className="v4-share-inner">
          <Loaded load={load}>
            {({ total }) => rows.length === 0 ? (
              filtered
                ? <Empty action={<button type="button" className="v4-btn-s" onClick={resetAll}>清空条件</button>}>没有符合条件的资源。</Empty>
                : <Empty action={<Link className="v4-btn-s primary" to="/v4/share/new">上传第一个</Link>}>还没有人分享。</Empty>
            ) : (
              <div className="v4-wall" aria-busy={load.loading}>
                <Masonry>
                  {rows.map(r => (
                    <ShareCard
                      key={r.id}
                      resource={r}
                      paint={paints.get(r.id)!}
                      onFavorite={on => onFavorite(r.id, on)}
                    />
                  ))}
                </Masonry>
                <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
              </div>
            )}
          </Loaded>
        </div>
      </div>
    </div>
  );
}
