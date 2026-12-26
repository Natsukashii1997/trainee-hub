// v4 资源详情面板（920 × 606 统一双栏弹窗骨架，issue #190）：
// 左栏 56% 纯白无套框正文，右栏 44% 满铺海雾点阵使用示范/包信息舞台；
// 去掉「帮到我了」；编辑与下架仅所有者/管理者可见；版本记录与 AI 参与记录收进底栏版本弹层。
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { fmtCn, fmtFull, fmtYmd } from '../lib/time';
import {
  changeStatus, copyText, fetchResource, fetchVersion, hideDemo, regenerateDemo, type ResourceDetail, type ResourceVersion, sizeText,
} from './api';
import { traceText } from './AiAssist';
import { DEMO_HEADING, DemoStage, isRenderableDemo } from './demo/DemoStage';
import { FavoriteButton, keepFocus, Loaded, StatusBadge, TakeButton, TypeBadge, useLeave } from './parts';
import { useAct, useLoad } from './session';

const CloseIco = () => (
  <svg viewBox="0 0 16 16" width="15" height="15" fill="none" aria-hidden="true">
    <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);
const EditIco = () => (
  <svg viewBox="0 0 16 16" width="13.5" height="13.5" fill="none" aria-hidden="true">
    <path d="M11.3 2.5a1.5 1.5 0 0 1 2.1 2.1L5.8 12.2 2.8 13l.8-3 7.7-7.5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
  </svg>
);
const DotsIco = () => (
  <svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor" aria-hidden="true">
    <circle cx="3.5" cy="8" r="1.2" /><circle cx="8" cy="8" r="1.2" /><circle cx="12.5" cy="8" r="1.2" />
  </svg>
);
const ChevronIco = () => (
  <svg viewBox="0 0 12 12" width="11" height="11" fill="none" aria-hidden="true">
    <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 独立路由页（/v4/share/:id）：保留直链访问，呈现同一套 920 × 606 居中卡片面板 */
export default function Detail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const load = useLoad(() => fetchResource(id), [id]);
  return (
    <div className="v4-dm-standalone">
      <Loaded load={load} back>
        {r => <DetailPanel resource={r} onChange={load.setData} onClose={() => navigate('/v4/share')} />}
      </Loaded>
    </div>
  );
}

/** 分享页点击卡片展开的弹窗层（保留列表位置，支持 Esc 和点遮罩关闭） */
export function DetailModal({ id, onClose: onGone, onSync }: {
  id: string;
  onClose: () => void;
  onSync?: (r: ResourceDetail) => void;
}) {
  const load = useLoad(() => fetchResource(id), [id]);
  const latestRef = useRef<ResourceDetail | null>(null);
  latestRef.current = load.data;
  const { leaving, leave: onClose } = useLeave(onGone);
  const shell = useRef<HTMLDivElement>(null);

  // 打开时焦点进弹窗，关掉后还给原来的卡片
  useEffect(() => {
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    shell.current!.focus({ preventScroll: true });
    return () => { prev?.focus(); };
  }, []);

  const handleChange: Change = fn => {
    const cur = latestRef.current;
    if (!cur) return;
    const next = fn(cur);
    latestRef.current = next;
    load.setData(() => next);
    onSync?.(next);
  };

  return (
    <div className={`v4-dm-backdrop${leaving ? ' leaving' : ''}`} role="dialog" aria-modal="true" aria-label="资源详情" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="v4-dm-shell" ref={shell} tabIndex={-1} onKeyDown={e => keepFocus(e, shell.current!)}>
        {load.loading && !load.data ? (
          <div className="v4-dm-card v4-dm-loading">
            <p className="v4-state" role="status">正在加载…</p>
            <button type="button" className="v4-dm-close floating" aria-label="关闭" onClick={onClose}><CloseIco /></button>
          </div>
        ) : load.error ? (
          <div className="v4-dm-card v4-dm-loading">
            <p className="v4-state" role="alert">{load.error}</p>
            <button type="button" className="v4-dm-close floating" aria-label="关闭" onClick={onClose}><CloseIco /></button>
          </div>
        ) : load.data ? (
          <DetailPanel resource={load.data} onChange={handleChange} onClose={onClose} modal />
        ) : null}
      </div>
    </div>
  );
}

type Change = (change: (old: ResourceDetail) => ResourceDetail) => void;

function DetailPanel({ resource: r, onChange, onClose, modal = false }: {
  resource: ResourceDetail; onChange: Change; onClose: () => void; modal?: boolean;
}) {
  const { busy, act } = useAct();
  const [old, setOld] = useState<ResourceVersion | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [verOpen, setVerOpen] = useState(false);
  const [askingUnpub, setAskingUnpub] = useState(false);
  const [reason, setReason] = useState('');
  const moreRef = useRef<HTMLDivElement>(null);
  const verRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (moreOpen) { setMoreOpen(false); setAskingUnpub(false); return; }
      if (verOpen) { setVerOpen(false); return; }
      if (modal) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, moreOpen, verOpen, onClose]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (moreOpen && moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
        setAskingUnpub(false);
      }
      if (verOpen && verRef.current && !verRef.current.contains(e.target as Node)) setVerOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [moreOpen, verOpen]);

  const v = old ?? r.version;
  const confirmed = `${r.isOwner ? '你' : '上传的人'}确认后保存。`;
  const showVersion = (no: number) => act(async () => {
    setOld(no === r.version.no ? null : await fetchVersion(r.id, no));
    setVerOpen(false);
  });

  const doStatus = (action: 'publish' | 'unpublish' | 'restore', done: string) => act(async () => {
    const next = await changeStatus(r.id, action, reason.trim());
    onChange(() => next);
    setAskingUnpub(false);
    setMoreOpen(false);
    setReason('');
    return done;
  });

  const hasMoreActions = r.isOwner || (r.canManage && r.status !== 'draft');
  const hasManualDemo = Boolean(v.exampleInput || v.exampleOutput || v.exampleImage);
  const autoDemo = !hasManualDemo && isRenderableDemo(v.demoSpec) ? v.demoSpec : null;
  const hasDemo = hasManualDemo || Boolean(autoDemo);
  const canEditDemo = !old && r.status === 'published' && !hasManualDemo && Boolean(r.canEditDemo ?? r.isOwner);
  const canTriggerDemo = canEditDemo && Boolean(v.canGenerateDemo ?? Boolean(v.content.trim()));
  const aiLines = [
    ...(r.tagsAi ? [`用途标签由 AI 归类：${traceText(r.tagsAi)}。${confirmed}`] : []),
    ...(v.ai ? [`${r.type === 'prompt' ? '变量由 AI 建议' : '使用说明由 AI 起草'}：${traceText(v.ai)}。${confirmed}`] : []),
    ...(autoDemo && v.demoAi ? [`模拟示例由 AI 自动生成：${traceText(v.demoAi)}。`] : []),
  ];
  const charCount = v.content.trim().length;
  const metaText = [r.authorName, r.publishedAt ? fmtYmd(r.publishedAt) : ''].filter(Boolean).join(' · ');
  const rightHeading = hasManualDemo
    ? '使用示范'
    : autoDemo
      ? DEMO_HEADING[autoDemo.kind]
      : r.type === 'skill' && (v.package || v.githubUrl)
        ? (v.githubUrl ? 'GitHub 仓库' : '文件包')
        : '模拟示例';

  const doRegenDemo = () => act(async () => {
    const next = await regenerateDemo(r.id);
    onChange(() => next);
    return '已加入后台生成队列，稍候刷新查看';
  });

  const doHideDemo = () => act(async () => {
    const next = await hideDemo(r.id);
    onChange(() => next);
    return '已隐藏模拟示例';
  });

  return (
    <article className="v4-dm-card">
      {/* 顶栏：左侧类型+标签/标题/简介，右侧仅作者或管理员见编辑与更多，最右关闭 */}
      <header className="v4-dm-head">
        <div className="v4-dm-head-main">
          <div className="v4-dm-kicker">
            <TypeBadge type={r.type} />
            {r.status !== 'published' && <StatusBadge status={r.status} />}
            {r.original && <span className="v4-badge">原创</span>}
            {r.tags.length > 0 && <span className="v4-dm-tags">{r.tags.join(' · ')}</span>}
          </div>
          <h1 className="v4-dm-title">{r.title}</h1>
          {r.summary && <p className="v4-dm-sub">{r.summary}</p>}
        </div>

        <div className="v4-dm-head-acts">
          {r.isOwner && (
            <Link className="v4-dm-edit-btn" to={`/v4/share/${r.id}/edit`}>
              <EditIco />
              <span>编辑</span>
            </Link>
          )}
          {hasMoreActions && (
            <div className="v4-dm-pop-wrap" ref={moreRef}>
              <button
                type="button"
                className="v4-dm-icon-btn"
                aria-label="更多操作"
                aria-expanded={moreOpen}
                onClick={() => { setMoreOpen(o => !o); setAskingUnpub(false); }}
              >
                <DotsIco />
              </button>
              {moreOpen && !askingUnpub && (
                <div className="v4-dm-popover right" role="menu">
                  {r.isOwner && (
                    <Link className="v4-dm-pop-item" to={`/v4/share/${r.id}/edit`} role="menuitem">改信息</Link>
                  )}
                  {r.isOwner && (
                    <Link className="v4-dm-pop-item" to={`/v4/share/${r.id}/version`} role="menuitem">发新版本</Link>
                  )}
                  {r.status === 'draft' && r.isOwner && (
                    <button type="button" className="v4-dm-pop-item" role="menuitem" disabled={busy} onClick={() => void doStatus('publish', '已上架，全员可见')}>上架</button>
                  )}
                  {r.status === 'unpublished' && r.canManage && (
                    <button type="button" className="v4-dm-pop-item" role="menuitem" disabled={busy} onClick={() => void doStatus('restore', '已恢复上架')}>恢复上架</button>
                  )}
                  {r.status === 'published' && r.canManage && (
                    <button type="button" className="v4-dm-pop-item danger" role="menuitem" onClick={() => setAskingUnpub(true)}>下架</button>
                  )}
                </div>
              )}
              {moreOpen && askingUnpub && (
                <div className="v4-dm-popover right" role="dialog" aria-label="确认下架">
                  <form
                    className="v4-dm-unpub-form"
                    aria-label="确认下架"
                    onSubmit={e => { e.preventDefault(); void doStatus('unpublish', '已下架，可以随时恢复'); }}
                  >
                    <input
                      className="v4-input"
                      aria-label="下架原因（可不填）"
                      placeholder="下架原因（可不填）"
                      maxLength={500}
                      autoFocus
                      value={reason}
                      onChange={e => setReason(e.target.value)}
                    />
                    <div className="v4-dm-unpub-btns">
                      <button type="submit" className="v4-btn-s danger" disabled={busy}>确认下架</button>
                      <button type="button" className="v4-btn-s" onClick={() => setAskingUnpub(false)}>取消</button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}
          {hasMoreActions && <span className="v4-dm-vsep" aria-hidden="true" />}
          <button type="button" className="v4-dm-close" aria-label="关闭" onClick={onClose}>
            <CloseIco />
          </button>
        </div>
      </header>

      {/* 中段双栏：左 56% 纯白无框正文，右 44% 满铺海雾点阵使用示范舞台 */}
      <div className="v4-dm-body">
        <section className="v4-dm-left" aria-label={r.type === 'prompt' ? '正文' : '使用说明'}>
          <div className="v4-dm-col-head">
            <span className="v4-dm-col-label">{r.type === 'prompt' ? '正文' : '使用说明'}</span>
            <div className="v4-dm-col-right">
              {charCount > 0 && <span className="v4-dm-count">{charCount} 字</span>}
              {r.type === 'skill' && v.content && (
                <button type="button" className="v4-btn-retag" onClick={() => void act(async () => { await copyText(v.content); return '已复制使用说明'; })}>复制使用说明</button>
              )}
            </div>
          </div>

          {r.unpublished && (
            <p className="v4-dm-banner">
              {r.unpublished.by} 在 {fmtCn(r.unpublished.at)}下架了它{r.unpublished.reason ? `，原因：${r.unpublished.reason}` : '，没写原因'}。其他成员现在看不到。{r.unpublished.byAuthor && !r.canManage ? '这是原作者撤下的，只有原作者能恢复。' : ''}
            </p>
          )}
          {r.status === 'draft' && <p className="v4-dm-banner">这是草稿，其他成员看不到。</p>}
          {old && (
            <p className="v4-dm-banner">
              正在看第 {old.no} 版，复制和下载拿到的是当前的第 {r.version.no} 版。{' '}
              <button type="button" className="v4-link" onClick={() => setOld(null)}>回到当前版本</button>
            </p>
          )}
          {r.collected && (
            <p className="v4-dm-collected">
              收录自<a className="v4-link" href={r.collected.messageUrl} target="_blank" rel="noreferrer">飞书原消息</a>，由 {[r.collected.agent, r.collected.model].filter(Boolean).join('、')} 提取，{r.collected.by} 确认于 {fmtFull(r.collected.at)}。
            </p>
          )}

          {v.content ? (
            <pre className="v4-dm-content">{renderBodyWithVars(v.content)}</pre>
          ) : (
            <p className="v4-dm-empty-text">{r.type === 'skill' ? '暂无使用说明。' : '暂无正文内容。'}</p>
          )}
        </section>

        <aside className="v4-dm-right" aria-label={rightHeading}>
          <div className="v4-dm-col-head">
            <span className="v4-dm-col-label">{rightHeading}</span>
            <div className="v4-dm-demo-acts">
              {autoDemo && <span className="v4-dm-demo-badge">AI 生成</span>}
              {autoDemo && canTriggerDemo && (
                <button type="button" className="v4-dm-demo-act" disabled={busy} onClick={() => void doRegenDemo()}>
                  {v.demoRunning ? '生成中…' : '重新生成'}
                </button>
              )}
              {autoDemo && canEditDemo && (
                <button type="button" className="v4-dm-demo-act" disabled={busy} onClick={() => void doHideDemo()}>
                  隐藏示范
                </button>
              )}
            </div>
          </div>

          {hasManualDemo ? (
            <div className="v4-dm-demo-stack">
              {v.exampleInput && (
                <div className="v4-dm-bubble-user">{v.exampleInput}</div>
              )}
              {(v.exampleOutput || v.exampleImage) && (
                <div className="v4-dm-bubble-ai">
                  {v.exampleImage && (
                    <a href={v.exampleImage} target="_blank" rel="noreferrer">
                      <img className="v4-dm-demo-img" src={v.exampleImage} alt="效果样例截图，点开看原图" />
                    </a>
                  )}
                  {v.exampleOutput && <pre className="v4-dm-demo-out">{v.exampleOutput}</pre>}
                </div>
              )}
            </div>
          ) : autoDemo ? (
            <DemoStage spec={autoDemo} />
          ) : r.type === 'skill' && (v.package || v.githubUrl) ? (
            <div className="v4-dm-pkg-card">
              {v.githubUrl && (
                <section className="v4-dm-pkg-block" aria-label="GitHub 仓库">
                  <p className="v4-dm-pkg-name">
                    <a className="v4-link" href={v.githubUrl} target="_blank" rel="noreferrer">{v.githubUrl.replace('https://github.com/', '')}</a>
                  </p>
                  <p className="v4-dm-pkg-note">平台只存地址，不检查仓库里的内容，用之前自己看一眼。</p>
                </section>
              )}
              {v.package && (
                <section className="v4-dm-pkg-block" aria-label="文件包">
                  <p className="v4-dm-pkg-name">{v.package.name}（{sizeText(v.package.size)}）</p>
                  <p className="v4-dm-pkg-note">平台不检查包里的内容，用之前自己看一眼。</p>
                  {v.package.files && v.package.files.length > 0 && (
                    <details className="v4-package" open={v.package.files.length <= 12}>
                      <summary>包里有 {v.package.files.length} 个文件</summary>
                      <ul>{v.package.files.map(f => <li key={f}>{f}</li>)}</ul>
                    </details>
                  )}
                </section>
              )}
              {canTriggerDemo && (
                <button type="button" className="v4-dm-demo-gen" disabled={busy} onClick={() => void doRegenDemo()}>
                  {v.demoRunning ? '后台生成中…' : '✦ 生成模拟示例'}
                </button>
              )}
            </div>
          ) : (
            <div className="v4-dm-demo-empty">
              <p>{v.demoStatus === 'hidden' ? '模拟示例已隐藏' : '暂无使用示范'}</p>
              {canTriggerDemo && (
                <button type="button" className="v4-dm-demo-gen" disabled={busy} onClick={() => void doRegenDemo()}>
                  {v.demoRunning ? '后台生成中…' : v.demoStatus === 'hidden' ? '重新生成模拟示例' : '✦ 生成模拟示例'}
                </button>
              )}
            </div>
          )}

          {/* 当 Skill 既有使用示范又有文件包/仓库时，底部附上紧凑来源（文件清单默认折叠，避免挤占示范舞台） */}
          {hasDemo && r.type === 'skill' && (v.package || v.githubUrl) && (
            <div className="v4-dm-pkg-mini">
              {v.githubUrl && <a className="v4-link" href={v.githubUrl} target="_blank" rel="noreferrer">{v.githubUrl.replace('https://github.com/', '')} ↗</a>}
              {v.package && (
                <div>
                  <span>{v.package.name}（{sizeText(v.package.size)}）</span>
                  {v.package.files && v.package.files.length > 0 && (
                    <details className="v4-package">
                      <summary>包里有 {v.package.files.length} 个文件</summary>
                      <ul>{v.package.files.map(f => <li key={f}>{f}</li>)}</ul>
                    </details>
                  )}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* 底栏：左下安静元信息 + 版本弹层，右下收藏与主动作按钮 */}
      <footer className="v4-dm-foot">
        <div className="v4-dm-foot-left">
          {metaText && <span className="v4-dm-meta">{metaText}</span>}
          <div className="v4-dm-pop-wrap" ref={verRef}>
            <button
              type="button"
              className="v4-dm-ver-btn"
              aria-expanded={verOpen}
              aria-label="版本记录"
              onClick={() => setVerOpen(o => !o)}
            >
              <span>版本 v{v.no}</span>
              <ChevronIco />
            </button>
            {verOpen && (
              <div className="v4-dm-popover up" aria-label="版本记录">
                <ul className="v4-dm-ver-list">
                  {r.versions.map(x => (
                    <li key={x.no}>
                      <button
                        type="button"
                        className={`v4-dm-ver-item${x.no === v.no ? ' on' : ''}`}
                        disabled={busy}
                        aria-current={x.no === v.no ? 'true' : undefined}
                        onClick={() => void showVersion(x.no)}
                      >
                        <div className="v4-dm-ver-row">
                          <strong>第 {x.no} 版</strong>
                          <span>{fmtFull(x.createdAt)}</span>
                        </div>
                        <p>{x.changelog || (x.no === 1 ? '首次上传' : '没写更新说明')}</p>
                      </button>
                    </li>
                  ))}
                </ul>
                {aiLines.length > 0 && (
                  <div className="v4-dm-ai-trace">
                    {aiLines.map((line, i) => <p key={i}>{line}</p>)}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="v4-dm-foot-right">
          <FavoriteButton id={r.id} title={r.title} on={r.favorited} onChange={on => onChange(cur => ({ ...cur, favorited: on }))} />
          <TakeButton resource={r} primary />
        </div>
      </footer>
    </article>
  );
}

function renderBodyWithVars(text: string): ReactNode {
  const parts = text.split(/(\{\{[^}]+\}\})/g);
  if (parts.length === 1) return text;
  return parts.map((p, i) =>
    p.startsWith('{{') && p.endsWith('}}')
      ? <span key={i} className="v4-dm-var">{p}</span>
      : <span key={i}>{p}</span>,
  );
}
