// v4 知识库的更新，只给管理者：每晚扫飞书知识库，AI 自动更新页面；这里看扫到了什么、AI 改了什么、退回、暂停。也能直接写一页、改一页。
import { type ReactNode, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { fmtDateTime } from '../lib/time';
import { fetchKnowledge, fetchKnowledgePage, fetchWikiAuto, fetchWikiScan, fetchWikiSources, type KnowledgePage, type PageInput, pauseWiki, restoreVersion, retryWikiSource, savePage, startWikiScan, type WikiAction, type WikiAuto, type WikiScan, type WikiSource } from './api';
import { Empty, Loaded, More } from './parts';
import { useAct, useLoad, usePages, useV4 } from './session';
import { Back, Band, PageHead } from './shell';

const MAX = 40000;
const POLL_MS = 5000;

function AdminOnly({ children }: { children: ReactNode }) {
  const { me } = useV4();
  return me?.isAdmin ? children : <Empty action={<Link className="v4-btn-s" to="/v4/knowledge">去知识库</Link>}>只有管理者能改知识库。</Empty>;
}

export const Updates = () => <AdminOnly><Feed /></AdminOnly>;

function Feed() {
  const load = useLoad(async () => {
    const [sources, auto, scan] = await Promise.all([fetchWikiSources(), fetchWikiAuto(), fetchWikiScan()]);
    return { sources, auto, scan };
  }, []);
  const { reload } = load;
  // 正在扫或还有活没做完时隔几秒看一眼进度
  const { auto, scan } = load.data ?? {};
  const moving = Boolean(scan?.running || (auto && !auto.paused && !auto.problem && (auto.running || auto.waiting)));
  useEffect(() => {
    if (!moving) return;
    const timer = window.setInterval(() => void reload(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [moving, reload]);
  return (
    <>
      <PageHead
        back={<Back to="/v4/knowledge">返回知识库</Back>}
        title="更新记录"
        actions={<Link className="v4-btn-s" to="/v4/knowledge/new">自己写一页</Link>}
        sub={<span />}
      />
      <Band panels>
        <Loaded load={load}>
          {({ sources, auto, scan }) => (
            <>
              <Scan scan={scan} reload={reload} />
              <Progress auto={auto} reload={reload} />
              <Drafts />
              <section className="v4-section" aria-label="来源">
                <h2 className="v4-h2">来源</h2>
                {sources.length === 0 ? <p className="v4-hint">还没有扫到文档。</p> : <ul className="v4-source-list">{sources.map(s => <Source key={s.id} source={s} reload={reload} />)}</ul>}
              </section>
            </>
          )}
        </Loaded>
      </Band>
    </>
  );
}

function scanText({ configured, running, last }: WikiScan): string {
  if (!configured) return '服务端没配飞书应用或知识库编号，扫不了。';
  if (running) return '正在扫，要几分钟。';
  if (!last) return '还没扫过。';
  const at = fmtDateTime(last.finishedAt);
  return last.ok ? `上次 ${at}，看了 ${last.docs} 篇，${last.changed ? `${last.changed} 篇有变化` : '没有变化'}。` : `上次 ${at} 没扫成：${last.message}。一小时后再试。`;
}
function Scan({ scan, reload }: { scan: WikiScan; reload: () => Promise<void> }) {
  const { busy, act } = useAct();
  return (
    <section className="v4-section" aria-label="扫描飞书知识库">
      <div className="v4-section-head">
        <h2 className="v4-h2">扫描飞书知识库</h2>
        <button type="button" className="v4-btn-s" disabled={busy || scan.running || !scan.configured} onClick={() => void act(async () => { await startWikiScan(); await reload(); })}>现在扫一遍</button>
      </div>
      <p>{scanText(scan)}</p>
      {scan.last?.ok && scan.last.message && <p className="v4-hint">{scan.last.message}</p>}
    </section>
  );
}

/** 草稿：自己存的，和依据没了被撤下来的。没有就不占地方 */
function Drafts() {
  const load = usePages(offset => fetchKnowledge({ q: '', topic: '', status: 'draft' }, offset), []);
  if (!load.data?.total && !load.error) return null;
  return (
    <section className="v4-section" aria-label="草稿">
      <h2 className="v4-h2">草稿</h2>
      <Loaded load={load}>
        {({ rows, total }) => (
          <>
            <ul className="v4-source-list">
              {rows.map(p => (
                <li key={p.id}>
                  <p><Link className="v4-link" to={`/v4/knowledge/${p.id}`}>{p.title}</Link></p>
                  <p className="v4-hint">{[p.topic, `${fmtDateTime(p.updatedAt)} 更新`].filter(Boolean).join(' · ')}</p>
                </li>
              ))}
            </ul>
            <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
          </>
        )}
      </Loaded>
    </section>
  );
}

const STATUS: Record<WikiSource['status'], string> = { waiting: '排队中', running: '整理中', done: '已整理', failed: '没整理成' };
function Source({ source: s, reload }: { source: WikiSource; reload: () => Promise<void> }) {
  const { busy, act } = useAct();
  return (
    <li>
      <div className="v4-section-head">
        <div>
          <p>{s.url ? <a className="v4-link" href={s.url} target="_blank" rel="noreferrer">{s.title}</a> : s.title}</p>
          <p className="v4-hint">{[STATUS[s.status], s.fromQa ? '来自 FAQ' : s.place, `${fmtDateTime(s.editedAt)} 修改`, `${s.size} 字`].filter(Boolean).join(' · ')}</p>
          {s.note && <p className="v4-hint">{s.note}</p>}
          {s.pages.length > 0 && <p className="v4-hint">用在：{s.pages.map((p, i) => <span key={p.id}>{i > 0 && '、'}<Link className="v4-link" to={`/v4/knowledge/${p.id}`}>{p.title}</Link></span>)}</p>}
        </div>
        {s.status === 'failed' && <button type="button" className="v4-btn-s" disabled={busy} aria-label={`再试一次「${s.title}」`} onClick={() => void act(async () => { await retryWikiSource(s.id); await reload(); })}>再试一次</button>}
      </div>
    </li>
  );
}

function progressText(a: WikiAuto): string {
  const failed = a.failed > 0 ? `${a.failed} 段内容没整理成，在下面点「再试一次」。` : '';
  const left = [a.waiting > 0 && `${a.waiting} 段内容等着整理`, a.toCheck > 0 && `${a.toCheck} 页等着自查`].filter(Boolean).join('，');
  if (a.paused) return `已暂停${left ? `，${left}` : ''}。${failed}`;
  if (a.problem) return `${a.problem}，恢复后会接着做${left ? `：${left}` : ''}。${failed}`;
  if (a.restUntil && left && !a.running) return `连着三次没做成，歇到 ${fmtDateTime(a.restUntil)} 再接着做：${left}。${failed}`;
  if (!a.running && !left && failed) return failed;
  return `${a.running ? '正在处理' : left ? '排队中' : '都处理完了'}${left ? `，${left}` : ''}。${failed}`;
}
export const ACTION: Record<WikiAction, string> = { create: '新建', edit: '更新', merge: '合并', restore: '恢复' };

function Progress({ auto, reload }: { auto: WikiAuto; reload: () => Promise<void> }) {
  const { busy, act } = useAct();
  return (
    <section className="v4-section" aria-label="自动整理">
      <div className="v4-section-head">
        <h2 className="v4-h2">自动整理</h2>
        <button type="button" className="v4-btn-s" disabled={busy} onClick={() => void act(async () => { await pauseWiki(!auto.paused); await reload(); return auto.paused ? '已继续' : '已暂停，正在做的那一份会做完'; })}>{auto.paused ? '继续' : '暂停'}</button>
      </div>
      <p>{progressText(auto)}</p>
      {auto.stuck.map(p => <p key={p.id} className="v4-hint">自查没做成：<Link className="v4-link" to={`/v4/knowledge/${p.id}`}>{p.title}</Link>（{p.note}）</p>)}
      {auto.log.length > 0 && (
        <>
          <h3 className="v4-h3">最近变动</h3>
          <ul className="v4-source-list">
            {auto.log.map(l => (
              <li key={`${l.pageId}-${l.version}`}>
                <div className="v4-section-head">
                  <div>
                    <p>{ACTION[l.action]}：<Link className="v4-link" to={`/v4/knowledge/${l.pageId}`}>{l.title}</Link>{l.into && ` 并进「${l.into}」`}</p>
                    <p className="v4-hint">{[l.by ?? 'AI', fmtDateTime(l.at), l.why].filter(Boolean).join(' · ')}</p>
                  </div>
                  {l.canUndo && <button type="button" className="v4-btn-s" disabled={busy} aria-label={`退回「${l.title}」的上一版`} onClick={() => void act(async () => { await restoreVersion(l.pageId, l.version - 1, l.version); await reload(); return '已退回上一版'; })}>退回上一版</button>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function EditPage() {
  const { id = '' } = useParams();
  const load = useLoad(() => fetchKnowledgePage(id), [id]);
  return <AdminOnly><Loaded load={load}>{p => <PageForm key={p.id} page={p} />}</Loaded></AdminOnly>;
}

export const NewPage = () => <AdminOnly><PageForm page={null} /></AdminOnly>;

/** page 为 null 是新建 */
function PageForm({ page }: { page: KnowledgePage | null }) {
  const navigate = useNavigate();
  const { busy, act } = useAct();
  const [form, setForm] = useState<Pick<PageInput, 'title' | 'topic' | 'summary' | 'content'>>({ title: page?.title ?? '', topic: page?.topic ?? '', summary: page?.summary ?? '', content: page?.content ?? '' });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [key]: e.target.value }));
  const save = (publish: boolean) => act(async () => {
    const saved = await savePage(page?.id ?? null, { ...form, publish, version: page?.version });
    navigate(`/v4/knowledge/${saved.id}`);
    return publish ? '已发布' : '已存草稿，其他人看不到';
  });
  return (
    <>
      <PageHead line back={page ? <Back to={`/v4/knowledge/${page.id}`}>返回页面</Back> : <Back to="/v4/knowledge">返回知识库</Back>} title={page ? '编辑页面' : '写一页'} />
      {/* 输入框里按回车不提交，免得没写完就发布 */}
      <form className="v4-form" onSubmit={e => e.preventDefault()}>
        <div className="v4-field"><label htmlFor="page-title">标题</label><input id="page-title" className="v4-input" maxLength={100} value={form.title} onChange={set('title')} /></div>
        <div className="v4-field"><label htmlFor="page-topic">主题</label><input id="page-topic" className="v4-input" maxLength={30} value={form.topic} onChange={set('topic')} /></div>
        <div className="v4-field"><label htmlFor="page-summary">摘要</label><input id="page-summary" className="v4-input" maxLength={200} value={form.summary} onChange={set('summary')} /></div>
        <div className="v4-field"><label htmlFor="page-content">正文（Markdown，用 [[标题]] 链接别的页面）</label><textarea id="page-content" className="v4-input" rows={20} maxLength={MAX} value={form.content} onChange={set('content')} /></div>
        <div className="v4-row">
          <button type="button" className="v4-btn-s primary" disabled={busy || !form.title.trim() || !form.content.trim()} onClick={() => void save(true)}>发布</button>
          <button type="button" className="v4-btn-s" disabled={busy || !form.title.trim() || !form.content.trim()} onClick={() => void save(false)}>{page?.status === 'published' ? '撤回成草稿' : '存草稿'}</button>
        </div>
      </form>
    </>
  );
}
