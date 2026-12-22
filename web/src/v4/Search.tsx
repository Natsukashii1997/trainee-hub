// v4 全局搜索结果（PRD v4.0 第 5.5 节）：企业知识、历史问答、团队工具三组。
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { searchAll } from './api';
import { KnowledgeGrid } from './Knowledge';
import { Loaded, ResourceCard } from './parts';
import { QaList } from './Qa';
import { useLoad } from './session';

export default function Search() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q')?.trim() ?? '';
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  const load = useLoad(async () => (q ? searchAll(q) : { knowledge: [], knowledgeTotal: 0, tools: [], toolTotal: 0, qa: [], qaTotal: 0 }), [q]);
  const more = (to: string, shown: number, total: number) => total > shown && <Link className="v4-link" to={`${to}?${new URLSearchParams({ q })}`}>看全部 {total} 条</Link>;

  return (
    <>
      <h1 className="v4-h1">搜索</h1>
      <form className="v4-find" role="search" onSubmit={(e: FormEvent) => { e.preventDefault(); const next = text.trim(); setParams(next ? { q: next } : {}); }}>
        <input className="v4-input" type="search" aria-label="搜索全部" placeholder="搜索知识、问答和工具" maxLength={100} value={text} onChange={e => setText(e.target.value)} />
        <button type="submit" className="v4-btn-s primary">搜索</button>
      </form>
      {q && (
        <Loaded load={load}>
          {({ knowledge, knowledgeTotal, tools, toolTotal, qa, qaTotal }) => (
            <div aria-busy={load.loading}>
              <section className="v4-section" aria-label="企业知识">
                <div className="v4-section-head"><h2 className="v4-h2">企业知识</h2>{more('/v4/knowledge', knowledge.length, knowledgeTotal)}</div>
                {knowledge.length ? <KnowledgeGrid cards={knowledge} /> : <p className="v4-hint">没有相关的文档。</p>}
              </section>
              <section className="v4-section" aria-label="历史问答">
                <div className="v4-section-head"><h2 className="v4-h2">历史问答</h2>{more('/v4/knowledge/qa', qa.length, qaTotal)}</div>
                {qa.length ? <QaList entries={qa} /> : <p className="v4-hint">没有相关的问答。</p>}
              </section>
              <section className="v4-section" aria-label="团队工具">
                <div className="v4-section-head"><h2 className="v4-h2">团队工具</h2>{more('/v4/share', tools.length, toolTotal)}</div>
                {tools.length ? (
                  <div className="v4-grid">
                    {tools.map(r => (
                      <ResourceCard key={r.id} resource={r} onFavorite={on => load.setData(old => ({ ...old, tools: old.tools.map(x => (x.id === r.id ? { ...x, favorited: on } : x)) }))} />
                    ))}
                  </div>
                ) : <p className="v4-hint">没有相关的 Prompt 或 Skill。</p>}
              </section>
            </div>
          )}
        </Loaded>
      )}
    </>
  );
}
