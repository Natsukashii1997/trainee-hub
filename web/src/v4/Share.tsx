// v4 分享页（PRD v4.0 第 4.2 节，issue #114、#140）：按类型、用途标签、关键词找资源。条件都在地址里，能分享、能后退。
// 列表是交错瀑布流，按上架时间分组；搜索结果按相关度排，不分组。
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchResources, fetchTags, type ResourceSummary } from './api';
import { fmtSince } from '../lib/time';
import { paintsOf } from './cover';
import { Masonry } from './Masonry';
import { Empty, Loaded, More } from './parts';
import { useLoad, usePages } from './session';
import ShareCard from './ShareCard';

const TYPES = [['', '全部'], ['prompt', 'Prompt'], ['skill', 'Skill']] as const;

/** 一组至少放这么多，四列才铺得满、不留空洞 */
const GROUP_MIN = 8;
/**
 * 按上架时间分组（列表已经倒序）。前一组太少就把后面的并进来，名字跟着变宽：
 * 今天并进本周叫「本周」，再并进本月叫「本月」；跨了月的，第一组叫「最近」，后面的写起止（9 月 – 11 月），
 * 从本周、本月起头的叫「更早」。名字不会重复。
 */
export function groupsOf(rows: ResourceSummary[], now: string): { name: string; rows: ResourceSummary[] }[] {
  const groups: { name: string; rows: ResourceSummary[]; first: string; last: string }[] = [];
  for (const r of rows) {
    const since = fmtSince(r.publishedAt ?? r.updatedAt, now);
    const g = groups.at(-1);
    if (g && since === g.last) g.rows.push(r);
    else if (g && g.rows.length < GROUP_MIN) {
      g.rows.push(r);
      g.last = since;
      if (since === '本周' || since === '本月') g.name = since;
      else if (groups.length === 1) g.name = '最近';
      else g.name = /^本/.test(g.first) ? '更早' : `${since} – ${g.first}`;
    } else groups.push({ name: since, rows: [r], first: since, last: since });
  }
  return groups;
}

export default function Share() {
  const [params, setParams] = useSearchParams();
  const type = params.get('type') ?? '';
  const tag = params.get('tag') ?? '';
  const q = params.get('q') ?? '';
  const [text, setText] = useState(q);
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
    set('q', text.trim());
  };
  const rows = load.data?.rows ?? [];
  const paints = new Map(paintsOf(rows.map(r => (r.exampleImage ? null : r.id))).map((p, i) => [rows[i].id, p]));
  const filtered = Boolean(type || tag || q);

  return (
    <>
      <div className="v4-bar">
        <div>
          <h1 className="v4-bar-title">分享</h1>
          <p className="v4-hint">{load.data ? `共 ${load.data.total} 个` : '\u00a0'}</p>
        </div>
        <div className="v4-seg" role="group" aria-label="类型">
          {TYPES.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={type === value} onClick={() => set('type', value)}>{label}</button>
          ))}
        </div>
        <form className="v4-bar-find" role="search" onSubmit={search}>
          <button type="submit" aria-label="搜索">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M16 16l4.5 4.5" /></svg>
          </button>
          <input type="search" aria-label="搜索资源" placeholder="搜标题、正文、作者" maxLength={100} value={text} onChange={e => setText(e.target.value)} />
        </form>
      </div>
      <div className="v4-filter" role="group" aria-label="用途标签">
        <button type="button" className="v4-chip" aria-pressed={!tag} onClick={() => set('tag', '')}>全部用途</button>
        {tags.map(t => (
          <button key={t} type="button" className="v4-chip" aria-pressed={tag === t} onClick={() => set('tag', t)}>{t}</button>
        ))}
      </div>
      <Loaded load={load}>
        {({ rows, total }) => rows.length === 0 ? (
          filtered
            ? <Empty action={<button type="button" className="v4-btn-s" onClick={() => setParams({})}>清空条件</button>}>没有符合条件的资源。</Empty>
            : <Empty action={<Link className="v4-btn-s primary" to="/v4/share/new">上传第一个</Link>}>还没有人分享。</Empty>
        ) : (
          <div aria-busy={load.loading}>
            {(q ? [{ name: '', rows }] : groupsOf(rows, new Date().toISOString())).map((g, i, all) => (
              <section key={g.rows[0].id} className="v4-group" aria-label={g.name || '搜索结果'}>
                {g.name && (
                  <div className="v4-group-head">
                    <p className="v4-group-name">{g.name}</p>
                    {/* 最后一组后面可能还有没加载的，数不准就不写 */}
                    {(i < all.length - 1 || rows.length >= total) && <p className="v4-group-count">{g.rows.length} 个</p>}
                  </div>
                )}
                <Masonry>
                  {g.rows.map(r => <ShareCard key={r.id} resource={r} paint={paints.get(r.id)!} onFavorite={on => load.setRow(r.id, { favorited: on })} />)}
                </Masonry>
              </section>
            ))}
            <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
          </div>
        )}
      </Loaded>
    </>
  );
}
