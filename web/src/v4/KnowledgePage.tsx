// v4 知识库的一页：正文、来源、是不是 AI 整理的；管理者能改、能恢复旧版。
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { fmtDateTime, fmtFull } from '../lib/time';
import { AiTraces, traceText } from './AiAssist';
import { fetchKnowledgePage, fetchVersions, restoreVersion } from './api';
import { ACTION } from './KnowledgeEdit';
import { Markdown } from './Markdown';
import { Loaded } from './parts';
import { useAct, useLoad, useV4 } from './session';
import { Back, PageHead } from './shell';

export default function KnowledgePage() {
  const { me } = useV4();
  const { id = '' } = useParams();
  const load = useLoad(() => fetchKnowledgePage(id), [id]);
  return (
    <Loaded load={load}>
      {/* 这一页并进了别的页面：地址换成留下的那一页 */}
      {p => p.id !== id ? <Navigate replace to={`/v4/knowledge/${p.id}`} /> : (
        <>
          <PageHead back={<Back to="/v4/knowledge">返回知识库</Back>} title={p.title} actions={me?.isAdmin && <Link className="v4-btn-s" to={`/v4/knowledge/${p.id}/edit`}>编辑</Link>} />
          <article className="v4-detail">
            {p.summary && <p className="v4-lead">{p.summary}</p>}
            <div className="v4-byline"><p className="v4-hint">{[p.status === 'draft' && '草稿', p.topic, `${fmtFull(p.updatedAt)} 更新`].filter(Boolean).join(' · ')}</p></div>
            {p.changes.length > 0 && (
              <section className="v4-section v4-changes" aria-label="最近变化">
                <h2 className="v4-h2">最近变化</h2>
                <ul className="v4-sources">{p.changes.map((c, i) => <li key={i}>{fmtFull(c.on)}　{c.text}</li>)}</ul>
              </section>
            )}
            <Markdown text={p.content} links={p.links} />
            {p.sources.length > 0 && (
              <section className="v4-section" aria-label="来源">
                <h2 className="v4-h2">来源</h2>
                <ul className="v4-sources">
                  {p.sources.map((s, i) => <li key={s.id ?? i}>{s.url ? <a className="v4-link" href={s.url} target="_blank" rel="noreferrer">{s.title}</a> : s.title}</li>)}
                </ul>
              </section>
            )}
            {p.merged.length > 0 && <Merged pages={p.merged} reload={load.reload} />}
            {me?.isAdmin && <History key={p.version} id={p.id} current={p.version} reload={load.reload} />}
            <AiTraces lines={p.ai ? [`由 AI 整理：${traceText(p.ai)}，自动发布。`] : []} />
          </article>
        </>
      )}
    </Loaded>
  );
}

function Merged({ pages, reload }: { pages: { id: string; title: string; version: number }[]; reload: () => Promise<void> }) {
  const { busy, act } = useAct();
  return (
    <section className="v4-section" aria-label="并进来的页面">
      <h2 className="v4-h2">并进来的页面</h2>
      <ul className="v4-source-list">
        {pages.map(p => (
          <li key={p.id}>
            <div className="v4-section-head">
              <p>{p.title}</p>
              <button type="button" className="v4-btn-s" disabled={busy} aria-label={`恢复成单独一页「${p.title}」`} onClick={() => void act(async () => { await restoreVersion(p.id, p.version, p.version); await reload(); return `已恢复「${p.title}」`; })}>恢复成单独一页</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function History({ id, current, reload }: { id: string; current: number; reload: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="v4-section" aria-label="历史版本">
      <button type="button" className="v4-btn-s" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? '收起历史版本' : '历史版本'}</button>
      {open && <Versions id={id} current={current} reload={reload} />}
    </section>
  );
}
function Versions({ id, current, reload }: { id: string; current: number; reload: () => Promise<void> }) {
  const load = useLoad(() => fetchVersions(id), [id]);
  const { busy, act } = useAct();
  return (
    <Loaded load={load}>
      {rows => (
        <ul className="v4-source-list">
          {rows.map(v => (
            <li key={v.version}>
              <div className="v4-section-head">
                <div>
                  <p>第 {v.version} 版 · {ACTION[v.action]}{v.current && '（现在的）'}</p>
                  <p className="v4-hint">{[v.by ?? 'AI', fmtDateTime(v.at), v.why].filter(Boolean).join(' · ')}</p>
                </div>
                {!v.current && <button type="button" className="v4-btn-s" disabled={busy} aria-label={`恢复到第 ${v.version} 版`} onClick={() => void act(async () => { await restoreVersion(id, v.version, current); await reload(); return `已恢复到第 ${v.version} 版`; })}>恢复</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Loaded>
  );
}
