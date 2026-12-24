// v4 知识库列表：平台自己存的 Wiki 页面，按主题看，标题、摘要、正文都能搜。管理者另有草稿和「加原料」。
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fmtFull } from '../lib/time';
import { fetchKnowledge, fetchTopics, type KnowledgeCard } from './api';
import { Empty, Loaded, More } from './parts';
import { useLoad, usePages, useV4 } from './session';

type Filter = { q: string; topic: string; status: string };

export default function Knowledge() {
  const { me } = useV4();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const topic = params.get('topic') ?? '';
  const status = me?.isAdmin && params.get('status') === 'draft' ? 'draft' : '';
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  const topics = useLoad(fetchTopics, []);
  const load = usePages(offset => fetchKnowledge({ q, topic, status }, offset), [q, topic, status]);
  const go = (next: Partial<Filter>) => setParams(Object.fromEntries(Object.entries({ q, topic, status, ...next }).filter(([, v]) => v)));

  return (
    <>
      <div className="v4-section-head">
        <h1 className="v4-h1">知识库</h1>
        {me?.isAdmin && <Link className="v4-btn-s primary" to="/v4/knowledge/add">加原料</Link>}
      </div>
      <form className="v4-find" role="search" onSubmit={(e: FormEvent) => { e.preventDefault(); go({ q: text.trim() }); }}>
        <input className="v4-input" type="search" aria-label="搜索知识库" placeholder="搜索标题和正文" maxLength={100} value={text} onChange={e => setText(e.target.value)} />
        <button type="submit" className="v4-btn-s primary">搜索</button>
      </form>
      {me?.isAdmin && (
        <div className="v4-filter" role="group" aria-label="状态">
          <button type="button" className="v4-chip" aria-pressed={!status} onClick={() => go({ status: '', topic: '' })}>已发布</button>
          <button type="button" className="v4-chip" aria-pressed={status === 'draft'} onClick={() => go({ status: 'draft', topic: '' })}>草稿</button>
        </div>
      )}
      {topics.error && <button type="button" className="v4-btn-s" onClick={() => void topics.reload()}>主题没取到，重试</button>}
      {!status && !!topics.data?.length && (
        <select className="v4-input v4-topic" aria-label="主题" value={topic} onChange={e => go({ topic: e.target.value })}>
          <option value="">全部主题</option>
          {topics.data.map(t => <option key={t.name} value={t.name}>{t.name}（{t.count}）</option>)}
        </select>
      )}
      <Loaded load={load}>
        {({ rows, total }) => rows.length === 0
          ? q || topic
            ? <Empty action={<button type="button" className="v4-btn-s" onClick={() => setParams(status ? { status } : {})}>清空条件</button>}>没有符合条件的页面。</Empty>
            : <Empty>{status ? '没有草稿。' : '知识库里还没有页面。'}</Empty>
          : (
            <div aria-busy={load.loading}>
              <p className="v4-hint">共 {total} 页</p>
              <KnowledgeGrid cards={rows} />
              <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
            </div>
          )}
      </Loaded>
    </>
  );
}

export const KnowledgeGrid = ({ cards }: { cards: KnowledgeCard[] }) => (
  <div className="v4-grid">
    {cards.map(c => (
      <article key={c.id} className="v4-card">
        <h2 className="v4-card-title v4-doc-title"><Link to={`/v4/knowledge/${c.id}`}>{c.title}</Link></h2>
        {c.summary && <p className="v4-card-sum">{c.summary}</p>}
        <p className="v4-card-meta v4-card-foot">{[c.topic, `${fmtFull(c.updatedAt)} 更新`].filter(Boolean).join(' · ')}</p>
      </article>
    ))}
  </div>
);
