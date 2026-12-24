// v4 知识库的写入，只给管理者：加原料 → AI 建议新建或更新哪些页面 → 逐页确认，存草稿或发布；也能直接改一页。
import { type ReactNode, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { fmtDateTime } from '../lib/time';
import { AiAssist } from './AiAssist';
import { addWikiSource, fetchKnowledgePage, fetchWikiSources, type KnowledgePage, type PageInput, savePage, V4Error, type WikiSuggestion } from './api';
import { Markdown } from './Markdown';
import { Empty, Loaded } from './parts';
import { useAct, useLoad, useV4 } from './session';

const MAX = 40000;

function AdminOnly({ children }: { children: ReactNode }) {
  const { me } = useV4();
  return me?.isAdmin ? children : <Empty action={<Link className="v4-btn-s" to="/v4/knowledge">去知识库</Link>}>只有管理者能改知识库。</Empty>;
}

export const AddSource = () => <AdminOnly><Sources /></AdminOnly>;

function Sources() {
  const load = useLoad(fetchWikiSources, []);
  const { busy, act } = useAct();
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [content, setContent] = useState('');
  /** 正在整理哪一份 */
  const [open, setOpen] = useState('');
  /** 点开过的：收起只是藏起来，没处理完的建议还在 */
  const [seen, setSeen] = useState<string[]>([]);
  const show = (id: string) => { setOpen(id); if (id) setSeen(s => [...new Set([...s, id])]); };
  const add = () => act(async () => {
    const id = await addWikiSource({ title: title.trim(), url: url.trim(), content });
    setTitle(''); setUrl(''); setContent('');
    show(id);
    await load.reload();
    return '原料已存';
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
      <p className="v4-hint">原料只有管理者看得到。AI 按它建议新建或更新哪些页面，确认后才会存进知识库。也可以<Link className="v4-link" to="/v4/knowledge/new">自己写一页</Link>。</p>
      <form className="v4-form" onSubmit={e => { e.preventDefault(); void add(); }}>
        <div className="v4-field"><label htmlFor="src-title">标题</label><input id="src-title" className="v4-input" maxLength={200} value={title} onChange={e => setTitle(e.target.value)} /></div>
        <div className="v4-field"><label htmlFor="src-url">原文地址（选填，填了会公开显示在来源里）</label><input id="src-url" className="v4-input" type="url" maxLength={2000} value={url} onChange={e => setUrl(e.target.value)} /></div>
        <div className="v4-field"><label htmlFor="src-content">原文</label><textarea id="src-content" className="v4-input" rows={12} maxLength={MAX} value={content} onChange={e => setContent(e.target.value)} /></div>
        <div className="v4-field"><label htmlFor="src-file">或选一个 .md、.txt 文件</label><input id="src-file" className="v4-input" type="file" accept=".md,.txt,text/plain,text/markdown" onChange={e => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></div>
        <div className="v4-row"><button type="submit" className="v4-btn-s primary" disabled={busy || !title.trim() || !content.trim()}>存为原料</button></div>
      </form>
      <section className="v4-section" aria-label="已有原料">
        <h2 className="v4-h2">已有原料</h2>
        <Loaded load={load}>
          {rows => rows.length === 0 ? <p className="v4-hint">还没有原料。</p> : (
            <ul className="v4-source-list">
              {rows.map(s => (
                <li key={s.id}>
                  <div className="v4-section-head">
                    <div><p>{s.title}</p><p className="v4-hint">{fmtDateTime(s.createdAt)} · {s.size} 字 · {s.pages ? `用在 ${s.pages} 页` : '还没整理'}</p></div>
                    <button type="button" className="v4-btn-s" aria-expanded={open === s.id} aria-label={`整理「${s.title}」`} onClick={() => show(open === s.id ? '' : s.id)}>{open === s.id ? '收起' : '整理'}</button>
                  </div>
                  {seen.includes(s.id) && (
                    <div hidden={open !== s.id}><AiAssist<{ pages: WikiSuggestion[]; dropped: number }> feature="wiki" label="让 AI 整理成页面" input={async () => ({ sourceId: s.id })}>
                      {({ pages, dropped }, task) => (
                        <>
                          {pages.length === 0 && !dropped && <p>AI 认为这份原料里没有值得单独成页的内容。</p>}
                          {pages.map(p => <Suggestion key={p.title} page={p} sourceId={s.id} taskId={task.id} onSaved={load.reload} />)}
                          {dropped > 0 && <p className="v4-hint">另有 {dropped} 条建议不能用：和已有页面重名、内容为空或太长，或超过了 3 页。</p>}
                        </>
                      )}
                    </AiAssist></div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Loaded>
      </section>
    </>
  );
}

/** 一条建议：更新旧页时把现在的内容摆在旁边对照 */
function Suggestion({ page, sourceId, taskId, onSaved }: { page: WikiSuggestion; sourceId: string; taskId: string; onSaved: () => Promise<void> }) {
  const old = useLoad(async () => (page.pageId ? fetchKnowledgePage(page.pageId) : null), [page.pageId]);
  const { busy, act } = useAct();
  const [saved, setSaved] = useState<KnowledgePage | null>(null);
  const waiting = Boolean(page.pageId) && !old.data;
  const save = (publish: boolean) => act(async () => {
    const { pageId, version, why: _why, ...fields } = page;
    // 版本用 AI 依据的那一版：整理之后又被改过的，后端会拦下，不盖掉新内容
    try {
      setSaved(await savePage(pageId || null, { ...fields, publish, version: version ?? undefined, sourceIds: [sourceId], aiTaskId: taskId }));
    } catch (e) {
      if (pageId && e instanceof V4Error && e.status === 409) throw new Error('没存：整理之后这一页又被改过，或者标题和别的页面重名了。请重新点「让 AI 整理成页面」');
      throw e;
    }
    await onSaved();
    return publish ? '已发布' : '已存草稿';
  });
  return (
    <section className="v4-suggestion" aria-label={page.title}>
      <p className="v4-hint">{page.pageId ? '更新已有页面' : '新建页面'} · {page.topic || '没有主题'} · {page.why}</p>
      <h3 className="v4-h2">{page.title}</h3>
      <p>{page.summary}</p>
      {old.error && <p className="v4-alert" role="alert">{old.error}</p>}
      <Markdown text={page.content} />
      {old.data && <details><summary>现在的内容</summary><Markdown text={old.data.content} /></details>}
      {saved ? <p><Link className="v4-link" target="_blank" to={`/v4/knowledge/${saved.id}`}>{saved.status === 'published' ? '已发布，去看看' : '已存草稿，去看看'}</Link></p> : (
        <div className="v4-row">
          <button type="button" className="v4-btn-s primary" disabled={busy || waiting} onClick={() => void save(true)}>发布</button>
          {/* 更新已发布的页面时不给存草稿，不然那一页会从知识库里消失 */}
          {old.data?.status !== 'published' && <button type="button" className="v4-btn-s" disabled={busy || waiting} onClick={() => void save(false)}>存草稿</button>}
        </div>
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
