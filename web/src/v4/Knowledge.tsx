// v4 知识库列表：平台自己存的 Wiki 页面，按主题看，标题、摘要、正文都能搜。管理者另有草稿和「更新记录」。
import { Link, useSearchParams } from 'react-router-dom';
import { fmtFull } from '../lib/time';
import { fetchKnowledge, fetchTopics, type KnowledgeCard } from './api';
import { Empty, Loaded, More } from './parts';
import { useLoad, usePages, useV4 } from './session';
import { Band, PageHead, SearchBox, Segmented } from './shell';

const STATES = [['', '已发布'], ['draft', '草稿']] as const;
type Filter = { q: string; topic: string; status: string };

export default function Knowledge() {
  const { me } = useV4();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const topic = params.get('topic') ?? '';
  const status = me?.isAdmin && params.get('status') === 'draft' ? 'draft' : '';
  const topics = useLoad(fetchTopics, []);
  const load = usePages(offset => fetchKnowledge({ q, topic, status }, offset), [q, topic, status]);
  const go = (next: Partial<Filter>) => setParams(Object.fromEntries(Object.entries({ q, topic, status, ...next }).filter(([, v]) => v)));

  return (
    <>
      <PageHead
        title="知识库"
        beside={me?.isAdmin && <Segmented label="状态" options={STATES} value={status} onChange={v => go({ status: v, topic: '' })} />}
        actions={<>
          {me?.isAdmin && <Link className="v4-btn-s" to="/v4/knowledge/updates">更新记录</Link>}
          <SearchBox label="搜索知识库" placeholder="搜索标题和正文" value={q} onSearch={v => go({ q: v })} />
        </>}
        sub={<>
          {status ? <p className="v4-hint">草稿只有管理者看得到。</p>
            : topics.error ? <button type="button" className="v4-link" onClick={() => void topics.reload()}>主题没取到，重试</button>
              : topics.data?.length ? (
                <select className="v4-pick" aria-label="主题" value={topic} onChange={e => go({ topic: e.target.value })}>
                  <option value="">全部主题</option>
                  {topics.data.map(t => <option key={t.name} value={t.name}>{t.name}（{t.count}）</option>)}
                </select>
              ) : <span />}
          {load.data && <p className="v4-count">共 {load.data.total} 页</p>}
        </>}
      />
      <Band>
        <Loaded load={load}>
          {({ rows, total }) => rows.length === 0
            ? q || topic
              ? <Empty action={<button type="button" className="v4-btn-s" onClick={() => setParams(status ? { status } : {})}>清空条件</button>}>没有符合条件的页面。</Empty>
              : <Empty>{status ? '没有草稿。' : '知识库里还没有页面。'}</Empty>
            : (
              <div aria-busy={load.loading}>
                <KnowledgeGrid cards={rows} />
                <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
              </div>
            )}
        </Loaded>
      </Band>
    </>
  );
}

export const KnowledgeGrid = ({ cards }: { cards: KnowledgeCard[] }) => (
  <div className="v4-grid">
    {cards.map(c => (
      <article key={c.id} className="v4-card v4-doc">
        <h2 className="v4-card-title"><Link to={`/v4/knowledge/${c.id}`}>{c.title}</Link></h2>
        {c.summary && <p className="v4-card-sum">{c.summary}</p>}
        <p className="v4-card-meta v4-card-foot">{[c.topic, `${fmtFull(c.updatedAt)} 更新`].filter(Boolean).join(' · ')}</p>
      </article>
    ))}
  </div>
);
