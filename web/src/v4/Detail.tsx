// v4 资源详情（PRD v4.0 第 4.2、6 节，issue #114）：介绍、效果样例、正文或使用说明、版本记录；取用、收藏；上架、下架、恢复。
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fmtCn, fmtFull } from '../lib/time';
import { changeStatus, copyText, fetchResource, fetchVersion, removeHelp, type ResourceDetail, type ResourceVersion, setHelp, sizeText } from './api';
import { AiTraces, traceText } from './AiAssist';
import FillForm from './FillForm';
import { FavoriteButton, helpText, Loaded, StatusBadge, TakeButton, TypeBadge } from './parts';
import { useAct, useLoad } from './session';
import { Back, PageHead } from './shell';

export default function Detail() {
  const { id = '' } = useParams();
  const load = useLoad(() => fetchResource(id), [id]);
  return <Loaded load={load} back>{r => <DetailBody resource={r} onChange={load.setData} reload={load.reload} />}</Loaded>;
}

type Change = (change: (old: ResourceDetail) => ResourceDetail) => void;

function DetailBody({ resource: r, onChange, reload }: { resource: ResourceDetail; onChange: Change; reload: () => Promise<void> }) {
  const { busy, act } = useAct();
  /** 正在看的旧版本；null = 当前版本 */
  const [old, setOld] = useState<ResourceVersion | null>(null);
  const v = old ?? r.version;
  const confirmed = `${r.isOwner ? '你' : '上传的人'}确认后保存。`;
  const show = (no: number) => act(async () => { setOld(no === r.version.no ? null : await fetchVersion(r.id, no)); });

  return (
    <>
      <PageHead back={<Back to="/v4/share">返回分享</Back>} title={r.title} />
      <article className="v4-detail">
        {r.summary && <p className="v4-lead">{r.summary}</p>}
        <div className="v4-byline">
          <TypeBadge type={r.type} />
          {r.status !== 'published' && <StatusBadge status={r.status} />}
          {r.original && <span className="v4-badge">原创</span>}
          <p className="v4-hint">
            {[r.authorName, r.publishedAt ? `${fmtFull(r.publishedAt)} 上架` : '', ...r.tags].filter(Boolean).join(' · ')}
          </p>
        </div>
        {r.unpublished && (
          <p className="v4-alert">
            {r.unpublished.by} 在 {fmtCn(r.unpublished.at)}下架了它{r.unpublished.reason ? `，原因：${r.unpublished.reason}` : '，没写原因'}。其他成员现在看不到。{r.unpublished.byAuthor && !r.canManage ? '这是原作者撤下的，只有原作者能恢复。' : ''}
          </p>
        )}
        {r.collected && (
          <p className="v4-hint v4-collected">
            收录自<a className="v4-link" href={r.collected.messageUrl} target="_blank" rel="noreferrer">飞书原消息</a>，由 {[r.collected.agent, r.collected.model].filter(Boolean).join('、')} 提取，{r.collected.by} 确认于 {fmtFull(r.collected.at)}。
          </p>
        )}
        {r.status === 'draft' && <p className="v4-alert">这是草稿，其他成员看不到。</p>}

        <div className="v4-row">
          <TakeButton resource={r} primary={!r.fillable} />
          {r.status === 'published' && !r.isOwner && !r.byMe && <HelpButton resource={r} onChange={onChange} />}
          <FavoriteButton id={r.id} title={r.title} on={r.favorited} onChange={on => onChange(old => ({ ...old, favorited: on }))} />
          {r.isOwner && <Link className="v4-btn-s" to={`/v4/share/${r.id}/edit`}>改信息</Link>}
          {r.isOwner && <Link className="v4-btn-s" to={`/v4/share/${r.id}/version`}>发新版本</Link>}
          <StatusActions resource={r} onChange={onChange} />
        </div>

        {r.help.mine && r.status === 'published' && <HelpNote resource={r} onChange={onChange} />}

        {old && (
          <p className="v4-alert">
            正在看第 {old.no} 版，复制和下载拿到的是当前的第 {r.version.no} 版。{' '}
            <button type="button" className="v4-link" onClick={() => setOld(null)}>回到当前版本</button>
          </p>
        )}

        {/* 只给当前版本填表；换了版本表单重来 */}
        {r.fillable && !old && <FillForm key={r.version.no} resource={r} onOutdated={reload} />}

        {(v.exampleInput || v.exampleOutput || v.exampleImage) && (
          <section className="v4-section" aria-label="效果样例">
            <h2 className="v4-h2">效果样例</h2>
            {v.exampleInput && <><h3 className="v4-h3">输入</h3><pre className="v4-pre">{v.exampleInput}</pre></>}
            {(v.exampleOutput || v.exampleImage) && <h3 className="v4-h3">输出</h3>}
            {v.exampleImage && <a href={v.exampleImage} target="_blank" rel="noreferrer"><img className="v4-shot" src={v.exampleImage} alt="效果样例截图，点开看原图" /></a>}
            {v.exampleOutput && <pre className="v4-pre">{v.exampleOutput}</pre>}
          </section>
        )}

        {r.type === 'skill' && v.package && (
          <section className="v4-section" aria-label="文件包">
            <h2 className="v4-h2">文件包</h2>
            <p>{v.package.name}（{sizeText(v.package.size)}）</p>
            <p className="v4-hint">平台不检查包里的内容，用之前自己看一眼。</p>
            {v.package.files && v.package.files.length > 0 && (
              <details className="v4-package" open={v.package.files.length <= 12}>
                <summary>包里有 {v.package.files.length} 个文件</summary>
                <ul>{v.package.files.map(f => <li key={f}>{f}</li>)}</ul>
              </details>
            )}
          </section>
        )}

        {v.githubUrl && (
          <section className="v4-section" aria-label="GitHub 仓库">
            <h2 className="v4-h2">GitHub 仓库</h2>
            <p><a className="v4-link" href={v.githubUrl} target="_blank" rel="noreferrer">{v.githubUrl.replace('https://github.com/', '')}</a></p>
            <p className="v4-hint">平台只存地址，不检查仓库里的内容，用之前自己看一眼。</p>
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

        {(r.help.people > 0 || r.isOwner) && (
          <section className="v4-section" aria-label="帮到了谁">
            <h2 className="v4-h2">帮到了谁</h2>
            <p>{r.help.people === 0 ? '还没有人点「帮到我了」。' : `${r.help.week.people ? helpText(r.help.week) : '本周还没有人点'}，累计 ${r.help.people} 位。`}</p>
            <ul className="v4-notes">
              {r.help.notes.map((n, i) => <li key={i}><p>{n.note}</p><p className="v4-hint">{n.name} · {fmtCn(n.at)}</p></li>)}
            </ul>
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

        <AiTraces lines={[
          ...(r.tagsAi ? [`用途标签由 AI 归类：${traceText(r.tagsAi)}。${confirmed}`] : []),
          ...(v.ai ? [`${r.type === 'prompt' ? '变量由 AI 建议' : '使用说明由 AI 起草'}：${traceText(v.ai)}。${confirmed}`] : []),
        ]} />
      </article>
    </>
  );
}

/** 「帮到我了」（PRD v4.0 第 5.4 节）：点一下算一次，再点撤回 */
function HelpButton({ resource: r, onChange }: { resource: ResourceDetail; onChange: Change }) {
  const { busy, act } = useAct();
  const on = r.help.mine !== null;
  return (
    <button type="button" className={`v4-btn-s v4-fav${on ? ' on' : ''}`} disabled={busy} aria-pressed={on}
      onClick={() => void act(async () => {
        const next = on ? await removeHelp(r.id) : await setHelp(r.id, '');
        onChange(() => next);
        return on ? '已撤回' : '已记下，分享的人能看到';
      })}>帮到我了</button>
  );
}

function HelpNote({ resource: r, onChange }: { resource: ResourceDetail; onChange: Change }) {
  const { busy, act } = useAct();
  const saved = r.help.mine?.note ?? '';
  const [note, setNote] = useState(saved);
  return (
    <form className="v4-help-note" aria-label="留一句心得" onSubmit={e => {
      e.preventDefault();
      void act(async () => { const next = await setHelp(r.id, note.trim()); onChange(() => next); return '心得已保存'; });
    }}>
      <input className="v4-input" aria-label="心得（可不填）" placeholder="留一句心得（可不填）" maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
      <button type="submit" className="v4-btn-s" disabled={busy || note.trim() === saved}>保存心得</button>
    </form>
  );
}

/** 上架（所有者）、下架和恢复（所有者或管理者）；下架先展开一行，写原因再确认 */
function StatusActions({ resource: r, onChange }: { resource: ResourceDetail; onChange: Change }) {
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
