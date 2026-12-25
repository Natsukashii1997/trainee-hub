// v4 分享页（PRD v4.0 第 4.2 节，issue #114、#140）：Dotway 灵感收藏瀑布流。
// 条件都在地址里，能分享、能后退；工具栏自带「我的收藏」筛选与「+ 上传分享」主入口。
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchResources, fetchTagUse, type ResourceDetail, type ResourcePage, type ResourceSummary, type ResourceType } from './api';
import { paintsOf } from './cover';
import { DetailModal } from './Detail';
import { Masonry } from './Masonry';
import { Empty, Loaded, More } from './parts';
import { useLoad, usePages } from './session';
import ShareCard from './ShareCard';
import { Band, PageHead, SearchBox, Segmented } from './shell';

const TYPES = [['', '全部'], ['prompt', 'Prompt'], ['skill', 'Skill']] as const;

export default function Share() {
  const [params, setParams] = useSearchParams();
  /** 清空条件时搜索框重来，没提交的字也清掉 */
  const [cleared, setCleared] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const type = params.get('type') ?? '';
  const tag = params.get('tag') ?? '';
  const q = params.get('q') ?? '';
  const onlyFav = params.get('fav') === '1';
  const load = usePages<ResourceSummary, ResourcePage>(offset => fetchResources({ type, tag, q, fav: onlyFav ? '1' : '' }, offset), [type, tag, q, onlyFav ? '1' : '']);
  // 只显示有内容的用途，跟着上面选的 Prompt / Skill 走；正选着的一直在
  const all = useLoad(fetchTagUse, []).data;
  const inUse = all ? all.used[type as ResourceType] ?? [...all.used.prompt, ...all.used.skill] : [];
  const tags = all ? all.tags.filter(t => t === tag || inUse.includes(t)) : tag ? [tag] : [];

  const set = (key: string, value: string) => setParams(old => {
    const next = new URLSearchParams(old);
    if (value) next.set(key, value);
    else next.delete(key);
    return next;
  });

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

  // 弹窗里收藏或下架后同步回列表
  const syncFromModal = (detail: ResourceDetail) => load.setData(old => {
    const prev = old.rows.find(r => r.id === detail.id);
    if (!prev) return old;
    const favDiff = prev.favorited === detail.favorited ? 0 : detail.favorited ? 1 : -1;
    const removed = detail.status !== 'published' || (onlyFav && !detail.favorited);
    return {
      favorites: old.favorites + favDiff,
      total: old.total - (removed ? 1 : 0),
      rows: removed ? old.rows.filter(r => r.id !== detail.id) : old.rows.map(r => (r.id === detail.id ? { ...r, favorited: detail.favorited, title: detail.title, summary: detail.summary, tags: detail.tags } : r)),
    };
  });

  return (
    <>
      <PageHead
        title="分享"
        beside={<Segmented label="类型" options={TYPES} value={TYPES.find(([v]) => v === type)?.[0] ?? ''} onChange={v => set('type', v)} />}
        actions={<>
          <button type="button" className="v4-btn-s v4-toggle" aria-pressed={onlyFav} onClick={() => set('fav', onlyFav ? '' : '1')}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill={onlyFav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 3h12v18l-6-4.5L6 21z" />
            </svg>
            <span>我的收藏</span>
            {load.data && <span className="v4-toggle-n">{load.data.favorites}</span>}
          </button>
          <SearchBox key={cleared} label="搜索资源" placeholder="搜索标题、内容、标签" value={q} onSearch={v => set('q', v)} />
          <Link className="v4-btn-s primary" to={type === 'skill' ? '/v4/share/new?type=skill' : '/v4/share/new'}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span>上传分享</span>
          </Link>
        </>}
        sub={<>
          <div className="v4-uses" role="group" aria-label="用途标签">
            <button type="button" aria-pressed={!tag} onClick={() => set('tag', '')}>全部用途</button>
            {tags.map(t => (
              <button key={t} type="button" aria-pressed={tag === t} onClick={() => set('tag', t)}>{t}</button>
            ))}
          </div>
          {load.data && <p className="v4-count">{onlyFav ? `${load.data.total} 篇已收藏` : `共 ${load.data.total} 个`}</p>}
        </>}
      />
      <Band>
        <Loaded load={load}>
          {({ total }) => rows.length === 0 ? (
            filtered
              ? <Empty action={<button type="button" className="v4-btn-s" onClick={() => { setParams({}); setCleared(n => n + 1); }}>清空条件</button>}>没有符合条件的资源。</Empty>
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
                    onOpen={item => setOpenId(item.id)}
                  />
                ))}
              </Masonry>
              <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
            </div>
          )}
        </Loaded>
      </Band>
      {openId && <DetailModal id={openId} onClose={() => setOpenId(null)} onSync={syncFromModal} />}
    </>
  );
}
