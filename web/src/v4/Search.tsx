// v4 全局搜索结果（PRD v4.0 第 5.5 节）：知识库、历史问答、工具三组。
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { searchAll } from './api';
import { KnowledgeGrid } from './Knowledge';
import { SwapGrid } from './motion';
import { Empty, Loaded, ResourceCard } from './parts';
import { QaList } from './Qa';
import { useReading, useWake } from './qaPages';
import { useLoad, useV4 } from './session';
import { Band, PageHead, SearchBox } from './shell';

export default function Search() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q')?.trim() ?? '';
  const load = useLoad(async () => ({ of: q, ...(q ? await searchAll(q) : { knowledge: [], knowledgeTotal: 0, tools: [], toolTotal: 0, qa: [], qaTotal: 0 }) }), [q]);
  // 同一个词重新取数时不算没准备好，不然取完会跳回原来的位置
  const { open, toggle } = useReading(useV4().placeOf(useLocation().key), load.data?.of === q);
  useWake(() => void load.reload());
  const more = (to: string, shown: number, total: number) => total > shown && <Link className="v4-link" to={`${to}?${new URLSearchParams({ q })}`}>看全部 {total} 条</Link>;

  return (
    <>
      <PageHead
        title="搜索"
        actions={<SearchBox wide label="搜索全部" placeholder="搜索知识、问答和工具" value={q} onSearch={v => setParams(v ? { q: v } : {})} />}
        sub={<>
          <span />
          {q && load.data && <p className="v4-count">共 {load.data.knowledgeTotal + load.data.qaTotal + load.data.toolTotal} 条</p>}
        </>}
      />
      <Band>
        {!q ? (
          <Empty>输入关键词后按回车，一次搜遍知识库、FAQ 和工具。</Empty>
        ) : (
          <Loaded load={load}>
            {({ knowledge, knowledgeTotal, tools, toolTotal, qa, qaTotal }) => (
              <div aria-busy={load.loading} data-stale={load.stale || undefined}>
                <section className="v4-section v4-search-group" aria-label="知识库">
                  <div className="v4-section-head">
                    <div className="v4-section-title-group"><h2 className="v4-h2">知识库</h2><span className="v4-count">{knowledgeTotal} 页</span></div>
                    {more('/v4/knowledge', knowledge.length, knowledgeTotal)}
                  </div>
                  {knowledge.length ? <KnowledgeGrid cards={knowledge} /> : <p className="v4-hint">没有相关的页面。</p>}
                </section>
                <section className="v4-section v4-search-group" aria-label="FAQ">
                  <div className="v4-section-head">
                    <div className="v4-section-title-group"><h2 className="v4-h2">FAQ</h2><span className="v4-count">{qaTotal} 条</span></div>
                    {more('/v4/knowledge/qa', qa.length, qaTotal)}
                  </div>
                  {qa.length ? <QaList entries={qa} open={open} onToggle={toggle} /> : <p className="v4-hint">没有相关的问答。</p>}
                </section>
                <section className="v4-section v4-search-group" aria-label="工具">
                  <div className="v4-section-head">
                    <div className="v4-section-title-group"><h2 className="v4-h2">工具</h2><span className="v4-count">{toolTotal} 个</span></div>
                    {more('/v4/share', tools.length, toolTotal)}
                  </div>
                  {tools.length ? (
                    <SwapGrid>
                      {tools.map(r => (
                        <ResourceCard key={r.id} resource={r} onFavorite={on => load.setData(old => ({ ...old, tools: old.tools.map(x => (x.id === r.id ? { ...x, favorited: on } : x)) }))} />
                      ))}
                    </SwapGrid>
                  ) : <p className="v4-hint">没有相关的 Prompt 或 Skill。</p>}
                </section>
              </div>
            )}
          </Loaded>
        )}
      </Band>
    </>
  );
}
