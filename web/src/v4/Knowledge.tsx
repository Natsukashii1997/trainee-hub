// v4 知识库列表：平台自己存的 Wiki 页面，按主题看，标题、摘要、正文都能搜。管理者另有「更新记录」，草稿也在那里。
import { Link, useSearchParams } from 'react-router-dom';
import { fmtFull } from '../lib/time';
import { fetchKnowledge, fetchTopics, type KnowledgeCard } from './api';
import { SwapGrid } from './motion';
import { Empty, Loaded, More } from './parts';
import { useLoad, usePages, useV4 } from './session';
import { Band, PageHead, SearchBox, Segmented } from './shell';

/** 「WIKI」只放 Wiki 页面，「全部」放所有知识。现在的知识都是 Wiki 页面，两边内容一样；以后有了别的知识再分开（常浩 2026-12-26，#198） */
const VIEWS = [['', '全部'], ['wiki', 'WIKI']] as const;
type Filter = { q: string; topic: string; view: string };

export default function Knowledge() {
  const { me } = useV4();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const topic = params.get('topic')?.trim() ?? '';
  const view = params.get('view') === 'wiki' ? 'wiki' : '';
  const topics = useLoad(fetchTopics, []);
  const load = usePages(offset => fetchKnowledge({ q, topic, status: '' }, offset), [q, topic]);
  const go = (next: Partial<Filter>) => setParams(Object.fromEntries(Object.entries({ q, topic, view, ...next }).filter(([, v]) => v)));

  const topicNames = topics.data ? topics.data.map(t => t.name) : [];
  const topicList = topic && !topicNames.includes(topic) ? [...topicNames, topic] : topicNames;

  return (
    <>
      <PageHead
        title="知识库"
        beside={<Segmented label="范围" options={VIEWS} value={view} onChange={v => go({ view: v })} />}
        actions={<>
          {me?.isAdmin && <Link className="v4-btn-s" to="/v4/knowledge/updates">更新记录</Link>}
          <SearchBox label="搜索知识库" placeholder="搜索标题和正文" value={q} onSearch={v => go({ q: v })} />
        </>}
        sub={<>
          {topics.error ? <button type="button" className="v4-link" onClick={() => void topics.reload()}>主题没取到，重试</button>
            : (
              <div className="v4-uses" role="group" aria-label="主题">
                <button type="button" aria-pressed={!topic} onClick={() => go({ topic: '' })}>全部主题</button>
                {topicList.map(name => (
                  <button key={name} type="button" aria-pressed={topic === name} onClick={() => go({ topic: name })}>{name}</button>
                ))}
              </div>
            )}
          {load.data && <p className="v4-count">共 {load.data.total} 页</p>}
        </>}
      />
      <Band>
        <Loaded load={load}>
          {({ rows, total }) => rows.length === 0
            ? q || topic
              ? <Empty action={<button type="button" className="v4-btn-s" onClick={() => go({ q: '', topic: '' })}>清空条件</button>}>没有符合条件的页面。</Empty>
              : <Empty>知识库里还没有页面。</Empty>
            : (
              <div aria-busy={load.loading} data-stale={load.stale || undefined}>
                <KnowledgeGrid cards={rows} />
                <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
              </div>
            )}
        </Loaded>
      </Band>
    </>
  );
}

/** 主题色点：从站内点阵与分享卡同源的六色里稳定取色，同一主题全站一致 */
const TOPIC_PAINTS = ['blue', 'yellow', 'violet', 'green', 'sky', 'peach'] as const;
export function topicPaint(topic?: string): string {
  const s = topic?.trim();
  if (!s) return 'gray';
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return TOPIC_PAINTS[h % TOPIC_PAINTS.length];
}

export const KnowledgeGrid = ({ cards }: { cards: KnowledgeCard[] }) => (
  <SwapGrid>
    {cards.map(c => (
      <article key={c.id} className="v4-card v4-doc" data-paint={topicPaint(c.topic)}>
        <div className="v4-doc-top">
          {c.topic ? (
            <span className="v4-kb-topic">
              <i className="v4-kb-dot" aria-hidden="true" />
              {c.topic}
            </span>
          ) : <span />}
          <svg className="v4-doc-arrow" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
            <path d="M4.5 11.5L11.5 4.5M6 4.5h5.5V10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <h2 className="v4-card-title"><Link to={`/v4/knowledge/${c.id}`}>{c.title}</Link></h2>
        {c.summary && <p className="v4-card-sum">{c.summary}</p>}
        <p className="v4-card-meta v4-card-foot">{`${fmtFull(c.updatedAt)} 更新`}</p>
      </article>
    ))}
  </SwapGrid>
);
