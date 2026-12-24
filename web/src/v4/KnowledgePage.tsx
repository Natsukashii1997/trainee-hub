// v4 知识库的一页：正文、来源、是不是 AI 整理的；管理者能改。
import { Link, useParams } from 'react-router-dom';
import { fmtFull } from '../lib/time';
import { traceText } from './AiAssist';
import { fetchKnowledgePage } from './api';
import { Markdown } from './Markdown';
import { Loaded } from './parts';
import { useLoad, useV4 } from './session';

export default function KnowledgePage() {
  const { me } = useV4();
  const { id = '' } = useParams();
  const load = useLoad(() => fetchKnowledgePage(id), [id]);
  return (
    <Loaded load={load}>
      {p => (
        <article className="v4-detail">
          <p className="v4-crumb"><Link to="/v4/knowledge">知识库</Link></p>
          <div className="v4-section-head">
            <h1 className="v4-h1">{p.title}</h1>
            {me?.isAdmin && <Link className="v4-btn-s" to={`/v4/knowledge/${p.id}/edit`}>编辑</Link>}
          </div>
          {p.summary && <p className="v4-lead">{p.summary}</p>}
          <p className="v4-hint">{[p.status === 'draft' && '草稿', p.topic, `${fmtFull(p.updatedAt)} 更新`].filter(Boolean).join(' · ')}</p>
          <Markdown text={p.content} links={p.links} />
          {p.sources.length > 0 && (
            <section className="v4-section" aria-label="来源">
              <h2 className="v4-h2">来源</h2>
              <ul className="v4-sources">
                {p.sources.map((s, i) => <li key={s.id ?? i}>{s.url ? <a className="v4-link" href={s.url} target="_blank" rel="noreferrer">{s.title}</a> : s.title}</li>)}
              </ul>
            </section>
          )}
          {p.ai && <p className="v4-hint">由 AI 整理：{traceText(p.ai)}，确认后发布。</p>}
        </article>
      )}
    </Loaded>
  );
}
