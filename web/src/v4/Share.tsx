// v4 分享页（PRD v4.0 第 4.2 节，issue #114、#140）：按类型、用途标签、关键词找资源。条件都在地址里，能分享、能后退。
// 列表是一整片交错瀑布流，新上架的在前，不按时间分段、不显示日期；搜索结果按相关度排。
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchResources, fetchTags } from './api';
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
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => setText(q), [q]);
  const load = usePages(offset => fetchResources({ type, tag, q }, offset), [type, tag, q]);
  // 标签没取到不挡着看列表
  const tags = useLoad(fetchTags, []).data ?? (tag ? [tag] : []);

  const set = (key: string, value: string) => setParams(old => {
    const next = new URLSearchParams(old);
    if (value) next.set(key, value);
    else next.delete(key);
    return next;
  });
  const search = (e: FormEvent) => {
    e.preventDefault();
    if (!text && !q) box.current?.focus(); // 还没展开：点图标就是要输字
    else set('q', text.trim());
  };
  const rows = load.data?.rows ?? [];
  const paints = new Map(paintsOf(rows.map(r => (r.exampleImage ? null : r.id))).map((p, i) => [rows[i].id, p]));
  const filtered = Boolean(type || tag || q);

  return (
    <>
      <div className="v4-bar">
        {/* 顶栏已经标着在「分享」，页面上不再重复；类型直接当大标题 */}
        <h1 className="v4-hidden">分享</h1>
        <div className="v4-kinds" role="group" aria-label="类型">
          {TYPES.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={type === value} onClick={() => set('type', value)}>{label}</button>
          ))}
        </div>
        <p className="v4-bar-count">{load.data && `共 ${load.data.total} 个`}</p>
        <form className={`v4-bar-find${text || q ? ' open' : ''}`} role="search" onSubmit={search}>
          <input ref={box} type="search" aria-label="搜索资源" placeholder="搜标题、正文、作者" maxLength={100} value={text} onChange={e => setText(e.target.value)} />
          <button type="submit" aria-label="搜索" title="搜索">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M16 16l4.5 4.5" /></svg>
          </button>
        </form>
      </div>
      <div className="v4-uses" role="group" aria-label="用途标签">
        <button type="button" aria-pressed={!tag} onClick={() => set('tag', '')}>全部用途</button>
        {tags.map(t => (
          <button key={t} type="button" aria-pressed={tag === t} onClick={() => set('tag', t)}>{t}</button>
        ))}
      </div>
      <Loaded load={load}>
        {({ rows, total }) => rows.length === 0 ? (
          filtered
            ? <Empty action={<button type="button" className="v4-btn-s" onClick={() => setParams({})}>清空条件</button>}>没有符合条件的资源。</Empty>
            : <Empty action={<Link className="v4-btn-s primary" to="/v4/share/new">上传第一个</Link>}>还没有人分享。</Empty>
        ) : (
          <div className="v4-wall" aria-busy={load.loading}>
            <Masonry>
              {rows.map(r => <ShareCard key={r.id} resource={r} paint={paints.get(r.id)!} onFavorite={on => load.setRow(r.id, { favorited: on })} />)}
            </Masonry>
            <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
          </div>
        )}
      </Loaded>
    </>
  );
}
