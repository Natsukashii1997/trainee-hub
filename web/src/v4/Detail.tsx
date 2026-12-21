// v4 资源详情（PRD v4.0 第 4.2、6 节，issue #114）：介绍、效果样例、正文或使用说明、版本记录；取用、收藏；上架、下架、恢复。
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fmtCn, fmtFull } from '../lib/time';
import { changeStatus, copyText, fetchResource, fetchVersion, type ResourceDetail, type ResourceVersion, sizeText } from './api';
import { FavoriteButton, Loaded, StatusBadge, TakeButton, TypeBadge } from './parts';
import { useAct, useLoad } from './session';

export default function Detail() {
  const { id = '' } = useParams();
  const load = useLoad(() => fetchResource(id), [id]);
  return <Loaded load={load} back>{r => <DetailBody resource={r} onChange={load.setData} />}</Loaded>;
}

function DetailBody({ resource: r, onChange }: { resource: ResourceDetail; onChange: (change: (old: ResourceDetail) => ResourceDetail) => void }) {
  const { busy, act } = useAct();
  /** 正在看的旧版本；null = 当前版本 */
  const [old, setOld] = useState<ResourceVersion | null>(null);
  const v = old ?? r.version;
  const show = (no: number) => act(async () => { setOld(no === r.version.no ? null : await fetchVersion(r.id, no)); });

  return (
    <article className="v4-detail">
      <p className="v4-crumb"><Link to="/v4/share">分享</Link></p>
      <div className="v4-card-top">
        <TypeBadge type={r.type} />
        {r.status !== 'published' && <StatusBadge status={r.status} />}
        {r.original && <span className="v4-badge">原创</span>}
      </div>
      <h1 className="v4-h1">{r.title}</h1>
      <p className="v4-lead">{r.summary}</p>
      <p className="v4-hint">
        {[r.authorName, r.publishedAt ? `${fmtFull(r.publishedAt)} 上架` : '', ...r.tags].filter(Boolean).join(' · ')}
      </p>
      {r.unpublished && (
        <p className="v4-alert">
          {r.unpublished.by} 在 {fmtCn(r.unpublished.at)}下架了它{r.unpublished.reason ? `，原因：${r.unpublished.reason}` : '，没写原因'}。其他成员现在看不到。
        </p>
      )}
      {r.status === 'draft' && <p className="v4-alert">这是草稿，其他成员看不到。</p>}

      <div className="v4-row">
        <TakeButton resource={r} primary />
        <FavoriteButton id={r.id} title={r.title} on={r.favorited} onChange={on => onChange(old => ({ ...old, favorited: on }))} />
        {r.isOwner && <Link className="v4-btn-s" to={`/v4/share/${r.id}/edit`}>改信息</Link>}
        {r.isOwner && <Link className="v4-btn-s" to={`/v4/share/${r.id}/version`}>发新版本</Link>}
        <StatusActions resource={r} onChange={onChange} />
      </div>

      {old && (
        <p className="v4-alert">
          正在看第 {old.no} 版，复制和下载拿到的是当前的第 {r.version.no} 版。{' '}
          <button type="button" className="v4-link" onClick={() => setOld(null)}>回到当前版本</button>
        </p>
      )}

      {(v.exampleInput || v.exampleOutput) && (
        <section className="v4-section" aria-label="效果样例">
          <h2 className="v4-h2">效果样例</h2>
          {v.exampleInput && <><h3 className="v4-h3">输入</h3><pre className="v4-pre">{v.exampleInput}</pre></>}
          {v.exampleOutput && <><h3 className="v4-h3">输出</h3><pre className="v4-pre">{v.exampleOutput}</pre></>}
        </section>
      )}

      {r.type === 'skill' && v.package && (
        <section className="v4-section" aria-label="文件包">
          <h2 className="v4-h2">文件包</h2>
          <p>{v.package.name}（{sizeText(v.package.size)}）</p>
          <p className="v4-hint">平台不检查包里的内容，用之前自己看一眼。</p>
        </section>
      )}

      {v.content && (
        <section className="v4-section" aria-label={r.type === 'prompt' ? '正文' : '使用说明'}>
          <div className="v4-section-head">
            <h2 className="v4-h2">{r.type === 'prompt' ? '正文' : '使用说明'}</h2>
            {r.type === 'skill' && (
              <button type="button" className="v4-btn-s" onClick={() => void act(async () => { await copyText(v.content); return '已复制使用说明'; })}>复制使用说明</button>
            )}
          </div>
          <pre className="v4-pre">{v.content}</pre>
        </section>
      )}

      <section className="v4-section" aria-label="版本记录">
        <h2 className="v4-h2">版本记录</h2>
        <ul className="v4-versions">
          {r.versions.map(x => (
            <li key={x.no}>
              <button type="button" className="v4-link" disabled={busy} aria-current={x.no === v.no ? 'true' : undefined} onClick={() => void show(x.no)}>第 {x.no} 版</button>
              <span className="v4-hint">{fmtFull(x.createdAt)}</span>
              <span>{x.changelog || (x.no === 1 ? '首次上传' : '没写更新说明')}</span>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}

/** 上架（所有者）、下架和恢复（所有者或管理者）；下架先展开一行，写原因再确认 */
function StatusActions({ resource: r, onChange }: { resource: ResourceDetail; onChange: (change: (old: ResourceDetail) => ResourceDetail) => void }) {
  const { busy, act } = useAct();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const change = (action: 'publish' | 'unpublish' | 'restore', done: string) => act(async () => {
    const next = await changeStatus(r.id, action, reason.trim());
    onChange(() => next);
    setAsking(false);
    setReason('');
    return done;
  });
  if (r.status === 'draft') return r.isOwner ? <button type="button" className="v4-btn-s" disabled={busy} onClick={() => void change('publish', '已上架，全员可见')}>上架</button> : null;
  if (!r.canManage) return null;
  if (r.status === 'unpublished') return <button type="button" className="v4-btn-s" disabled={busy} onClick={() => void change('restore', '已恢复上架')}>恢复上架</button>;
  if (!asking) return <button type="button" className="v4-btn-s danger" onClick={() => setAsking(true)}>下架</button>;
  return (
    <form className="v4-confirm" aria-label="确认下架" onSubmit={e => { e.preventDefault(); void change('unpublish', '已下架，可以随时恢复'); }}>
      <input className="v4-input" aria-label="下架原因（可不填）" placeholder="下架原因（可不填）" maxLength={500} autoFocus value={reason} onChange={e => setReason(e.target.value)} />
      <button type="submit" className="v4-btn-s danger" disabled={busy}>确认下架</button>
      <button type="button" className="v4-btn-s" onClick={() => setAsking(false)}>取消</button>
    </form>
  );
}
