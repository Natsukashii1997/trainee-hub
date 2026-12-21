// v4 分享页（PRD v4.0 第 4.2 节，issue #114）：按类型、用途标签、关键词找资源。条件都在地址里，能分享、能后退。
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchResources, TAGS } from './api';
import { Empty, Loaded, ResourceCard } from './parts';
import { useLoad } from './session';

const TYPES = [['', '全部'], ['prompt', 'Prompt'], ['skill', 'Skill']] as const;
/** 后端一次最多给这么多条（resourceRoutes.ts 的 list） */
const PAGE = 50;

export default function Share() {
  const [params, setParams] = useSearchParams();
  const type = params.get('type') ?? '';
  const tag = params.get('tag') ?? '';
  const q = params.get('q') ?? '';
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  const load = useLoad(() => fetchResources({ type, tag, q }), [type, tag, q]);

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
  const filtered = Boolean(type || tag || q);

  return (
    <>
      <h1 className="v4-h1">分享</h1>
      <form className="v4-find" role="search" onSubmit={search}>
        <input className="v4-input" type="search" aria-label="搜索标题和介绍" placeholder="搜索标题和介绍" maxLength={100} value={text} onChange={e => setText(e.target.value)} />
        <button type="submit" className="v4-btn-s primary">搜索</button>
      </form>
      <div className="v4-filter" role="group" aria-label="类型">
        {TYPES.map(([value, label]) => (
          <button key={value} type="button" className="v4-chip" aria-pressed={type === value} onClick={() => set('type', value)}>{label}</button>
        ))}
      </div>
      <div className="v4-filter" role="group" aria-label="用途标签">
        <button type="button" className="v4-chip" aria-pressed={!tag} onClick={() => set('tag', '')}>全部用途</button>
        {TAGS.map(t => (
          <button key={t} type="button" className="v4-chip" aria-pressed={tag === t} onClick={() => set('tag', t)}>{t}</button>
        ))}
      </div>
      <Loaded load={load}>
        {rows => rows.length === 0 ? (
          filtered
            ? <Empty action={<button type="button" className="v4-btn-s" onClick={() => setParams({})}>清空条件</button>}>没有符合条件的资源。</Empty>
            : <Empty action={<Link className="v4-btn-s primary" to="/v4/share/new">上传第一个</Link>}>还没有人分享。</Empty>
        ) : (
          <div aria-busy={load.loading}>
            <p className="v4-hint">{rows.length < PAGE ? `共 ${rows.length} 个` : `只显示最新的 ${PAGE} 个，用搜索或筛选缩小范围`}</p>
            <div className="v4-grid">
              {rows.map(r => (
                <ResourceCard key={r.id} resource={r}
                  onFavorite={on => load.setData(old => old.map(x => (x.id === r.id ? { ...x, favorited: on } : x)))} />
              ))}
            </div>
          </div>
        )}
      </Loaded>
    </>
  );
}
