// v4 知识库的写入，只给管理者：加原料，AI 自动整理成页面并发布；这里看进度、看 AI 改了什么、退回、暂停。也能直接写一页、改一页。
import { type ReactNode, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { fmtDateTime } from '../lib/time';
import { addWikiSource, fetchKnowledgePage, fetchWikiAuto, fetchWikiSources, type KnowledgePage, type PageInput, pauseWiki, restoreVersion, retryWikiSource, savePage, type WikiAction, type WikiAuto, type WikiSource } from './api';
import { Empty, Loaded } from './parts';
import { useAct, useLoad, useV4 } from './session';

const MAX = 40000;
const POLL_MS = 5000;

function AdminOnly({ children }: { children: ReactNode }) {
  const { me } = useV4();
  return me?.isAdmin ? children : <Empty action={<Link className="v4-btn-s" to="/v4/knowledge">去知识库</Link>}>只有管理者能改知识库。</Empty>;
}

export const AddSource = () => <AdminOnly><Sources /></AdminOnly>;

function Sources() {
  const load = useLoad(async () => {
    const [sources, auto] = await Promise.all([fetchWikiSources(), fetchWikiAuto()]);
    return { sources, auto };
  }, []);
  const { reload } = load;
  // 还有活没做完时隔几秒看一眼进度
  const { auto } = load.data ?? {};
  const moving = Boolean(auto && !auto.paused && !auto.problem && (auto.running || auto.waiting));
  useEffect(() => {
    if (!moving) return;
    const timer = window.setInterval(() => void reload(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [moving, reload]);
  const { busy, act } = useAct();
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [content, setContent] = useState('');
  const add = () => act(async () => {
    await addWikiSource({ title: title.trim(), url: url.trim(), content });
    setTitle(''); setUrl(''); setContent('');
    await reload();
    return '原料已存，AI 会自动整理';
  });
  const pick = (file: File | undefined) => file && act(async () => {
    const text = await file.text();
    if (text.length > MAX) throw new Error(`这个文件有 ${text.length} 字，最多 ${MAX} 字，请拆开再加`);
    setContent(text);
    if (!title) setTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 200));
  });
  return (
    <>
      <p className="v4-crumb"><Link to="/v4/knowledge">知识库</Link></p>
      <h1 className="v4-h1">加原料</h1>
      <p className="v4-hint">原料只有管理者看得到。AI 会自动把它整理成页面并发布，不用确认；改得不对可以在「最近变动」里退回。也可以<Link className="v4-link" to="/v4/knowledge/new">自己写一页</Link>。</p>
      <form className="v4-form" onSubmit={e => { e.preventDefault(); void add(); }}>
        <div className="v4-field"><label htmlFor="src-title">标题</label><input id="src-title" className="v4-input" maxLength={200} value={title} onChange={e => setTitle(e.target.value)} /></div>
        <div className="v4-field"><label htmlFor="src-url">原文地址（选填，填了会公开显示在来源里）</label><input id="src-url" className="v4-input" type="url" maxLength={2000} value={url} onChange={e => setUrl(e.target.value)} /></div>
        <div className="v4-field"><label htmlFor="src-content">原文</label><textarea id="src-content" className="v4-input" rows={12} maxLength={MAX} value={content} onChange={e => setContent(e.target.value)} /></div>
        <div className="v4-field"><label htmlFor="src-file">或选一个 .md、.txt 文件</label><input id="src-file" className="v4-input" type="file" accept=".md,.txt,text/plain,text/markdown" onChange={e => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></div>
        <div className="v4-row"><button type="submit" className="v4-btn-s primary" disabled={busy || !title.trim() || !content.trim()}>存为原料</button></div>
      </form>
      <Loaded load={load}>
        {({ sources, auto }) => (
          <>
            <Progress auto={auto} reload={reload} />
            <section className="v4-section" aria-label="已有原料">
              <h2 className="v4-h2">已有原料</h2>
              {sources.length === 0 ? <p className="v4-hint">还没有原料。</p> : <ul className="v4-source-list">{sources.map(s => <Source key={s.id} source={s} reload={reload} />)}</ul>}
            </section>
          </>
        )}
      </Loaded>
    </>
  );
}

const STATUS: Record<WikiSource['status'], string> = { waiting: '排队中', running: '整理中', done: '已整理', failed: '没整理成' };
function Source({ source: s, reload }: { source: WikiSource; reload: () => Promise<void> }) {
  const { busy, act } = useAct();
  return (
    <li>
      <div className="v4-section-head">
        <div>
          <p>{s.title}</p>
          <p className="v4-hint">{[STATUS[s.status], s.fromQa && '来自问答记录', fmtDateTime(s.createdAt), `${s.size} 字`].filter(Boolean).join(' · ')}</p>
          {s.note && <p className="v4-hint">{s.note}</p>}
          {s.pages.length > 0 && <p className="v4-hint">用在：{s.pages.map((p, i) => <span key={p.id}>{i > 0 && '、'}<Link className="v4-link" to={`/v4/knowledge/${p.id}`}>{p.title}</Link></span>)}</p>}
        </div>
        {s.status === 'failed' && <button type="button" className="v4-btn-s" disabled={busy} aria-label={`再试一次「${s.title}」`} onClick={() => void act(async () => { await retryWikiSource(s.id); await reload(); })}>再试一次</button>}
      </div>
    </li>
  );
}

function progressText(a: WikiAuto): string {
  const failed = a.failed > 0 ? `${a.failed} 份原料没整理成，在下面点「再试一次」。` : '';
  const left = [a.waiting > 0 && `${a.waiting} 份原料等着整理`, a.toCheck > 0 && `${a.toCheck} 页等着自查`].filter(Boolean).join('，');
  if (a.paused) return `已暂停${left ? `，${left}` : ''}。${failed}`;
  if (a.problem) return `${a.problem}，恢复后会接着做${left ? `：${left}` : ''}。${failed}`;
  if (a.restUntil && !a.running) return `连着三次没做成，歇到 ${fmtDateTime(a.restUntil)} 再接着做${left ? `：${left}` : ''}。${failed}`;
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
      {auto.stuck.map(p => <p key={p.id} className="v4-hint">自查没做成：<Link className="v4-link" to={`/v4/knowledge/${p.id}`}>{p.title}</Link>（{p.note}），这一页再有变化或满 30 天会重查。</p>)}
      <p className="v4-hint">AI 还会定期自查有变化的页面：合并重复的、修好断掉的链接、拆开太长的。机器人写进来的问答也会自动当成原料。</p>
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
      <p className="v4-crumb">{page ? <Link to={`/v4/knowledge/${page.id}`}>{page.title}</Link> : <Link to="/v4/knowledge">知识库</Link>}</p>
      <h1 className="v4-h1">{page ? '编辑页面' : '写一页'}</h1>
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
