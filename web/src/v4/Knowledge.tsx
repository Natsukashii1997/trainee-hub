// v4 知识库（PRD v4.0 第 4.3、5.3 节，issue #127）：飞书知识库文档的卡片，按空间和主题看，能搜，点开跳飞书。
import { type FormEvent, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fmtFull } from '../lib/time';
import { fetchKnowledge, fetchKnowledgeSpaces, type KnowledgeCard } from './api';
import { Empty, Loaded, More } from './parts';
import { useLoad, usePages } from './session';

type Filter = { q: string; space: string; topic: string };

export default function Knowledge() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const space = params.get('space') ?? '';
  const topic = params.get('topic') ?? '';
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  const spaces = useLoad(fetchKnowledgeSpaces, []);
  const load = usePages(offset => fetchKnowledge({ q, space, topic }, offset), [q, space, topic]);
  const go = (next: Partial<Filter>) => setParams(Object.fromEntries(Object.entries({ q, space, topic, ...next }).filter(([, v]) => v)));
  // 只有一个空间时不用选空间，直接给它的主题
  const only = spaces.data?.length === 1 ? spaces.data[0] : undefined;
  const topics = (only ?? spaces.data?.find(s => s.id === space))?.topics ?? [];

  return (
    <>
      <h1 className="v4-h1">知识库</h1>
      <form className="v4-find" role="search" onSubmit={(e: FormEvent) => { e.preventDefault(); go({ q: text.trim() }); }}>
        <input className="v4-input" type="search" aria-label="搜索知识库" placeholder="搜索标题和摘要" maxLength={100} value={text} onChange={e => setText(e.target.value)} />
        <button type="submit" className="v4-btn-s primary">搜索</button>
      </form>
      {spaces.error && <button type="button" className="v4-btn-s" onClick={() => void spaces.reload()}>空间没取到，重试</button>}
      {!!spaces.data?.length && !only && (
        <div className="v4-filter" role="group" aria-label="空间">
          <button type="button" className="v4-chip" aria-pressed={!space} onClick={() => go({ space: '', topic: '' })}>全部空间</button>
          {spaces.data.map(s => <button key={s.id} type="button" className="v4-chip" aria-pressed={s.id === space} onClick={() => go({ space: s.id, topic: '' })}>{s.name}</button>)}
        </div>
      )}
      {topics.length > 0 && (
        <select className="v4-input v4-topic" aria-label="主题" value={topic} onChange={e => go({ topic: e.target.value })}>
          <option value="">全部主题</option>
          {topics.map(t => <option key={t.name} value={t.name}>{t.name}（{t.count}）</option>)}
        </select>
      )}
      <Loaded load={load}>
        {({ rows, total }) => rows.length === 0
          ? q || space || topic
            ? <Empty action={<button type="button" className="v4-btn-s" onClick={() => setParams({})}>清空条件</button>}>没有符合条件的文档。</Empty>
            : <Empty>知识库里还没有文档。</Empty>
          : (
            <div aria-busy={load.loading}>
              <p className="v4-hint">共 {total} 篇</p>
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
        <h2 className="v4-card-title v4-doc-title"><a href={c.url} target="_blank" rel="noreferrer">{c.title}</a></h2>
        {c.summary && <p className="v4-card-sum">{c.summary}</p>}
        <p className="v4-card-meta v4-card-foot">{[c.space, c.topic, c.editedAt && `${fmtFull(c.editedAt)} 更新`].filter(Boolean).join(' · ')}</p>
      </article>
    ))}
  </div>
);
