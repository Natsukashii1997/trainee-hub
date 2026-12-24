// v4 上传创作台、改信息、发新版本（PRD v4.0 第 4.2 节，issue #114）。
// 上传页采用「左极简投递 · 右 1:1 实时卡片预览」双栏创作台：内容先行、标题必填、一句话介绍选填、用途标签 AI 自动归类。
import { type DragEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  addVersion, changeStatus, createResource, editResource, fetchResource, fetchTags, type InfoInput, MAX_IMAGE_MB, MAX_PACKAGE_MB, MAX_TAGS, messageOf, type Paint, packageProblem, readImage, readPackage,
  type ResourceDetail, type ResourceType, sizeText, type VersionInput,
} from './api';
import { AiAssist, traceText } from './AiAssist';
import { PAINT_META, parseGithubUrl, smartPaintFor } from './cover';
import { Loaded } from './parts';
import { useAct, useLoad, useV4 } from './session';
import { ShareCardPreview } from './ShareCard';
import { readDetails, readSkill, type SkillInfo, zipFolder } from './skillFile';
import { useAutoTags } from './useAutoTags';
import { applyIdeas, type VariableIdea, variablesOf } from './variables';

type Info = InfoInput;
/** image：新选的截图；kept：沿用当前版本截图时的地址 */
type Draft = Omit<VersionInput, 'package' | 'exampleImage'> & { file: File | null; image: File | null; kept: string };
const NO_DRAFT: Draft = { content: '', exampleInput: '', exampleOutput: '', changelog: '', file: null, image: null, kept: '' };

/** needSummary：从飞书收录的，介绍必填；自己上传的选填 */
const infoProblem = (i: Info, needSummary: boolean) => (!i.title.trim() ? '标题还没填' : needSummary && !i.summary.trim() ? '一句话介绍还没填' : '');
const WAIT_TAGS = 'AI 正在归类，几秒就好；看过标签再点发布，也可以直接自己选';
const BAD_REPO = '请输入有效的 GitHub 仓库地址（如 https://github.com/owner/repo）';
/** 放在 GitHub 上的 Skill 发新版本只改地址，用 ZIP 的换文件包 */
function draftProblem(type: ResourceType, d: Draft): string {
  if (type === 'prompt') return d.content.trim() ? '' : 'Prompt 正文还没填';
  if (d.githubUrl !== undefined) return parseGithubUrl(d.githubUrl) ? '' : BAD_REPO;
  return d.file ? packageProblem(d.file) ?? '' : 'Skill 的 ZIP 还没选';
}
/** 归类只看开头，后端也只读这么多 */
const CLASSIFY_READS = 8000;
async function toVersion(type: ResourceType, { file, image, kept, ...rest }: Draft): Promise<VersionInput> {
  const shot = image ? { exampleImage: await readImage(image) } : kept ? { exampleImage: 'keep' } : {};
  return { ...rest, ...shot, ...(type === 'skill' && file ? { package: await readPackage(file) } : {}) };
}

const STUDIO_TYPES = [['prompt', 'Prompt'], ['skill', 'Skill']] as const;

export function NewResource() {
  const [params] = useSearchParams();
  const [type, setType] = useState<ResourceType>(params.get('type') === 'skill' ? 'skill' : 'prompt');
  const [skillSource, setSkillSource] = useState<'zip' | 'github'>('zip');
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [zipInfo, setZipInfo] = useState<SkillInfo | null>(null);
  const [zipUnread, setZipUnread] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [githubUrl, setGithubUrl] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [manualTags, setManualTags] = useState(false);
  const [paint, setPaint] = useState<Paint>(type === 'skill' ? 'sky' : 'yellow');
  const [manualPaint, setManualPaint] = useState(false);
  const [problem, setProblem] = useState('');

  const { busy, act } = useAct();
  const { say } = useV4();
  const navigate = useNavigate();
  const tagsLoad = useLoad(fetchTags, []);
  const availableTags = tagsLoad.data ?? [];

  const created = useRef(false);
  const autoFill = useRef({ title: '', summary: '' });
  const zipTurn = useRef(0);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const segRef = useRef<HTMLDivElement>(null);
  const segBtns = useRef<(HTMLButtonElement | null)[]>([]);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);

  useEffect(() => () => { zipTurn.current++; }, []);

  const activeTypeIdx = type === 'skill' ? 1 : 0;
  useLayoutEffect(() => {
    const btn = segBtns.current[activeTypeIdx];
    const seg = segRef.current;
    if (!btn || !seg) return;
    setThumb({ left: btn.offsetLeft, width: btn.offsetWidth });
  }, [activeTypeIdx]);

  const parsedGh = parseGithubUrl(githubUrl);
  const vars = type === 'prompt' ? variablesOf(content) : [];

  // 有内容可归类时给出它的特征；标题、介绍改了也重新归一次。手动选过标签就不再自动归，除非点「重新识别」
  const source = type === 'prompt' ? content.trim() : skillSource === 'github' ? parsedGh?.url ?? '' : file ? `${file.name} ${file.size} ${file.lastModified}` : '';
  const ai = useAutoTags({
    signature: source && availableTags.length ? JSON.stringify([type, skillSource, source, title.trim(), summary.trim()]) : '',
    off: manualTags,
    input: async () => {
      const about = { type, title: title.trim(), summary: summary.trim() };
      if (type === 'prompt') return { ...about, content: content.trim().slice(0, CLASSIFY_READS) };
      if (skillSource === 'github') return { ...about, repo: parsedGh!.display };
      // 包里读不出 SKILL.md 也能归，只是只看得到文件名
      const skill = await readDetails(file!).then(d => d.skill, () => '');
      return { ...about, content: skill.slice(0, CLASSIFY_READS), files: zipInfo?.files ?? [file!.name] };
    },
    onTags: next => {
      setTags(next);
      if (!manualPaint) setPaint(smartPaintFor(next, type));
    },
  });
  // 归完了，「正在归类」那句就不留着
  useEffect(() => { if (ai.phase !== 'scanning') setProblem(p => (p === WAIT_TAGS ? '' : p)); }, [ai.phase]);
  const chosen = tags.join('、');
  const aiText = manualTags ? (chosen ? `已选标签：${chosen}` : '还没选标签')
    : ai.phase === 'scanning' ? 'AI 正在识别归类…'
      : ai.phase === 'failed' ? `${ai.problem.replace(/。?可以先自己填.*$/, '')}，${chosen ? `先沿用：${chosen}` : '请自己选标签'}`
        : ai.phase === 'done' ? (chosen ? `AI 已自动归类：${chosen}` : 'AI 没看出用途，请自己选标签')
          : '输入内容后由 AI 自动识别归类';
  const aiLook = manualTags ? 'done' : ai.phase === 'failed' ? 'idle' : ai.phase;

  const switchType = (next: ResourceType) => {
    setType(next);
    setProblem('');
    if (!manualPaint) setPaint(smartPaintFor(manualTags ? tags : [], next));
  };

  const pickZip = async (get: () => Promise<File>) => {
    const mine = ++zipTurn.current;
    setProblem('');
    setZipInfo(null);
    setZipUnread('');
    setFile(null);
    let picked: File;
    try {
      picked = await get();
      const wrong = packageProblem(picked);
      if (wrong) throw new Error(wrong);
    } catch (e) {
      if (mine === zipTurn.current) setProblem(messageOf(e));
      return;
    }
    if (mine !== zipTurn.current) return;
    setFile(picked);
    try {
      const info = await readSkill(picked);
      if (mine !== zipTurn.current) return;
      setZipInfo(info);
      const next = { title: info.name.slice(0, 100), summary: info.description.slice(0, 300) };
      const last = autoFill.current;
      autoFill.current = next;
      setTitle(cur => (!cur.trim() || cur === last.title ? next.title : cur));
      setSummary(cur => (!cur.trim() || cur === last.summary ? next.summary : cur));
    } catch (e) {
      if (mine === zipTurn.current) {
        setZipUnread(messageOf(e));
        const fallbackName = picked.name.replace(/\.zip$/i, '');
        setTitle(cur => (cur.trim() ? cur : fallbackName));
      }
    }
  };

  const onDropZip = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const entry = e.dataTransfer.items?.[0]?.webkitGetAsEntry?.();
    const dropped = e.dataTransfer.files[0];
    if (entry?.isDirectory) void pickZip(() => zipFolder(entry as FileSystemDirectoryEntry, MAX_PACKAGE_MB * 1024 * 1024));
    else if (dropped) void pickZip(async () => dropped);
  };

  const toggleTag = (t: string) => {
    setManualTags(true);
    setProblem('');
    setTags(cur => {
      if (cur.includes(t)) return cur.filter(x => x !== t);
      if (cur.length >= MAX_TAGS) return cur;
      return [...cur, t];
    });
  };

  const publish = () => {
    if (created.current) return;
    if (type === 'prompt' && !content.trim()) { setProblem('请先粘贴 Prompt 内容'); return; }
    if (type === 'skill') {
      if (skillSource === 'zip') {
        if (!file) { setProblem('请先上传 Skill 的 .zip 压缩包'); return; }
        const wrongPkg = packageProblem(file);
        if (wrongPkg) { setProblem(wrongPkg); return; }
      } else if (!parsedGh) {
        setProblem(BAD_REPO);
        return;
      }
    }
    if (!title.trim()) { setProblem('标题还没填'); return; }

    // 标签由 AI 归，也要人看过才上架：没归完先不发
    if (!manualTags && ai.phase === 'scanning') { setProblem(WAIT_TAGS); return; }

    setProblem('');
    void act(async () => {
      const version: VersionInput = {
        content: type === 'prompt' ? content.trim() : '', exampleInput: '', exampleOutput: '', changelog: '',
        ...(type === 'prompt' ? {} : skillSource === 'github' ? { githubUrl: parsedGh!.url } : { package: await readPackage(file!) }),
      };
      const made = await createResource(type, {
        title: title.trim(), summary: summary.trim(), tags, original: false, paint,
        ...(!manualTags && ai.result ? { tagsTaskId: ai.result.taskId } : {}),
      }, version);
      created.current = true;
      let done = '已发布，全员可见';
      try {
        await changeStatus(made.id, 'publish');
      } catch (e) {
        done = `已存成草稿，但没上架成功：${messageOf(e)}`;
      }
      navigate(`/v4/share/${made.id}`, { replace: true });
      say(done);
    });
  };

  const currentPaintName = PAINT_META.find(p => p.id === paint)?.name ?? '';

  return (
    <div className="v4-studio">
      <div className="v4-studio-inner">
        <div className="v4-studio-top">
          <div className="v4-studio-top-left">
            <Link className="v4-studio-back" to="/v4/share">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 18l-6-6 6-6" />
              </svg>
              <span>返回分享</span>
            </Link>
            <h1 className="v4-h1">上传分享</h1>
          </div>

          <div className="v4-share-seg" ref={segRef} role="group" aria-label="类型">
            {thumb && (
              <span
                className="v4-seg-thumb"
                style={{ width: thumb.width, transform: `translateX(${thumb.left}px)` }}
                aria-hidden="true"
              />
            )}
            {STUDIO_TYPES.map(([val, label], i) => (
              <button
                key={val}
                ref={el => { segBtns.current[i] = el; }}
                type="button"
                aria-pressed={type === val}
                onClick={() => switchType(val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="v4-studio-grid">
          <form className="v4-studio-form" onSubmit={e => e.preventDefault()} noValidate>
            {type === 'prompt' ? (
              <div className="v4-studio-field">
                <label className="v4-studio-label" htmlFor="v4-studio-prompt">
                  Prompt 内容 <span className="v4-note-req">必填</span>
                </label>
                <div className="v4-prompt-canvas">
                  <textarea
                    id="v4-studio-prompt"
                    maxLength={50000}
                    placeholder="直接把好用的 Prompt 粘贴到这里…"
                    value={content}
                    onChange={e => { setContent(e.target.value); setProblem(''); }}
                  />
                  <div className="v4-prompt-canvas-foot">
                    {vars.length > 0 && (
                      <span className="v4-var-detected">
                        已识别 {vars.length} 个变量：{vars.slice(0, 3).map(v => v.name).join('、')}{vars.length > 3 ? '…' : ''}
                      </span>
                    )}
                    <span className="v4-char-count">{content.trim().length} 字</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="v4-studio-field">
                <div className="v4-studio-field-head">
                  <span className="v4-studio-label">
                    Skill 来源 <span className="v4-note-req">必填</span>
                  </span>
                  <div className="v4-source-tabs" role="group" aria-label="Skill 来源方式">
                    <button type="button" aria-pressed={skillSource === 'zip'} onClick={() => { setSkillSource('zip'); setProblem(''); }}>
                      <svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" />
                      </svg>
                      <span>上传 ZIP 包</span>
                    </button>
                    <button type="button" aria-pressed={skillSource === 'github'} onClick={() => { setSkillSource('github'); setProblem(''); }}>
                      <svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="currentColor" aria-hidden="true">
                        <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.15-1.11-1.46-1.11-1.46-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.56 9.56 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2z" />
                      </svg>
                      <span>GitHub 地址</span>
                    </button>
                  </div>
                </div>

                {skillSource === 'zip' ? (
                  <>
                    {!file ? (
                      <label
                        className={`v4-studio-drop${dragOver ? ' over' : ''}`}
                        onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                        onDragLeave={() => setDragOver(false)}
                        onDrop={onDropZip}
                      >
                        <input
                          ref={zipInputRef}
                          type="file"
                          accept=".zip,application/zip"
                          aria-label="选择 Skill 的 ZIP"
                          onChange={e => { const f = e.target.files?.[0]; if (f) void pickZip(async () => f); e.target.value = ''; }}
                        />
                        <span className="v4-studio-drop-ico" aria-hidden="true">
                          <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                            <path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" />
                          </svg>
                        </span>
                        <p className="v4-studio-drop-title">将 <strong>.zip 压缩包</strong> 拖到这里，或点击选择文件</p>
                        <p className="v4-studio-drop-sub">支持拖拽上传，最大 {MAX_PACKAGE_MB} MB</p>
                      </label>
                    ) : (
                      <div className="v4-zip-receipt">
                        <div className="v4-zip-receipt-top">
                          <span className="v4-zip-receipt-ico" aria-hidden="true">
                            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                              <path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" />
                            </svg>
                          </span>
                          <div className="v4-zip-receipt-info">
                            <p className="v4-zip-receipt-name">{file.name}</p>
                            <p className="v4-zip-receipt-meta">
                              {sizeText(file.size)}{zipInfo ? ` · 包含 ${zipInfo.files.length} 个文件` : ' · 已准备就绪'}
                            </p>
                          </div>
                          <label className="v4-btn-s v4-zip-replace">
                            更换文件
                            <input
                              type="file"
                              accept=".zip,application/zip"
                              aria-label="选择 Skill 的 ZIP"
                              onChange={e => { const f = e.target.files?.[0]; if (f) void pickZip(async () => f); e.target.value = ''; }}
                            />
                          </label>
                        </div>
                        {zipInfo && zipInfo.files.length > 0 && (
                          <div className="v4-zip-chips">
                            {zipInfo.files.slice(0, 6).map(f => <span key={f} className="v4-zip-chip">{f}</span>)}
                            {zipInfo.files.length > 6 && <span className="v4-zip-chip">+{zipInfo.files.length - 6}</span>}
                          </div>
                        )}
                        {zipUnread && <p className="v4-hint">没读出包里的信息（{zipUnread}），不影响上传，标题请自己填。</p>}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="v4-gh-panel">
                    <div className="v4-gh-input-wrap">
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                        <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.15-1.11-1.46-1.11-1.46-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.56 9.56 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2z" />
                      </svg>
                      <input
                        type="url"
                        aria-label="GitHub 仓库地址"
                        placeholder="https://github.com/owner/repo"
                        value={githubUrl}
                        onChange={e => {
                          const v = e.target.value;
                          setGithubUrl(v);
                          setProblem('');
                          const g = parseGithubUrl(v);
                          if (!g) return;
                          // 仓库名是一个字一个字敲出来的，标题没手改过就一直跟着
                          const last = autoFill.current.title;
                          autoFill.current = { title: g.repo, summary: '' };
                          setTitle(cur => (!cur.trim() || cur === last ? g.repo : cur));
                        }}
                      />
                    </div>
                    {parsedGh && (
                      <div className="v4-gh-parsed">
                        <span>已识别仓库：<code>{parsedGh.display}</code></span>
                        <a href={parsedGh.url} target="_blank" rel="noreferrer">点击直达 GitHub 下载 ↗</a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="v4-studio-field">
              <label className="v4-studio-label" htmlFor="v4-studio-title">
                标题 <span className="v4-note-req">必填</span>
              </label>
              <input
                id="v4-studio-title"
                type="text"
                className="v4-studio-input"
                maxLength={100}
                placeholder="给它起个一眼能看懂的名字"
                value={title}
                onChange={e => { setTitle(e.target.value); setProblem(''); }}
              />
            </div>

            <div className="v4-studio-field">
              <label className="v4-studio-label" htmlFor="v4-studio-summary">
                一句话介绍 <span className="v4-note-opt">选填</span>
              </label>
              <input
                id="v4-studio-summary"
                type="text"
                className="v4-studio-input"
                maxLength={300}
                placeholder="说说它能帮你解决什么问题，留空也可以"
                value={summary}
                onChange={e => setSummary(e.target.value)}
              />
            </div>

            <div className="v4-studio-field">
              <span className="v4-studio-label">
                用途标签 <span className="v4-note-opt">AI 自动识别归类</span>
              </span>
              <div className="v4-ai-tag-box">
                <div className="v4-ai-status-row">
                  <span className={`v4-ai-pill ${aiLook}`} role="status" title={!manualTags && ai.phase === 'done' && ai.result ? traceText(ai.result.trace) : undefined}>
                    <svg className="v4-ai-sparkle" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" />
                    </svg>
                    <span>{aiText}</span>
                  </span>
                  {source && (manualTags || ai.phase === 'done' || ai.phase === 'failed') && (
                    <button
                      type="button"
                      className="v4-btn-retag"
                      onClick={() => { setManualTags(false); ai.again(); }}
                    >
                      重新识别
                    </button>
                  )}
                </div>

                {tagsLoad.error && (
                  <button type="button" className="v4-btn-s" onClick={() => void tagsLoad.reload()}>标签没取到，重试</button>
                )}

                <div className="v4-ai-tags-list" role="group" aria-label="用途标签">
                  {availableTags.map(t => {
                    const on = tags.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        className="v4-studio-tag"
                        aria-pressed={on}
                        disabled={!on && tags.length >= MAX_TAGS}
                        onClick={() => toggleTag(t)}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {problem && <p className="v4-studio-error" role="alert">{problem}</p>}

            <div className="v4-studio-actions">
              <button type="button" className="v4-studio-publish" disabled={busy} onClick={publish}>
                <span>{busy ? '正在发布…' : '发布分享'}</span>
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </button>
              <Link className="v4-btn-s" to="/v4/share">取消</Link>
            </div>
          </form>

          <aside className="v4-studio-preview" aria-label="卡片实时预览">
            <div className="v4-preview-head">
              <span>卡片预览</span>
              <span>{currentPaintName}</span>
            </div>
            <div className="v4-preview-stage">
              <div className="v4-preview-glow" aria-hidden="true" />
              <ShareCardPreview
                draft={{
                  type,
                  skillSource,
                  paint,
                  title,
                  summary,
                  content,
                  zipName: file?.name ?? '',
                  zipSize: file ? sizeText(file.size) : '',
                  githubRepo: parsedGh?.display ?? '',
                  tags,
                }}
              />
            </div>
            <div className="v4-swatch-row" role="group" aria-label="选择卡片底色">
              {PAINT_META.map(p => (
                <button
                  key={p.id}
                  type="button"
                  className="v4-swatch"
                  style={{ background: p.dot }}
                  title={p.name}
                  aria-label={`色卡：${p.name}`}
                  aria-pressed={paint === p.id}
                  onClick={() => { setPaint(p.id); setManualPaint(true); }}
                />
              ))}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

export function EditInfo() {
  return <OwnerOnly>{r => <EditInfoForm resource={r} />}</OwnerOnly>;
}
function EditInfoForm({ resource: r }: { resource: ResourceDetail }) {
  const [info, setInfo] = useState<Info>({ title: r.title, summary: r.summary, tags: r.tags, original: r.original });
  const [problem, setProblem] = useState('');
  const { busy, act } = useAct();
  const navigate = useNavigate();
  const save = () => {
    const wrong = infoProblem(info, Boolean(r.collected));
    setProblem(wrong);
    if (wrong) return;
    void act(async () => {
      await editResource(r.id, info);
      navigate(`/v4/share/${r.id}`, { replace: true });
      return '信息已更新';
    });
  };
  return (
    <Form title={`改信息：${r.title}`} problem={problem} actions={<>
      <button type="button" className="v4-btn-s primary" disabled={busy} onClick={save}>保存</button>
      <Link className="v4-btn-s" to={`/v4/share/${r.id}`}>取消</Link>
    </>}>
      <InfoFields value={info} onChange={setInfo} ofOthers={r.collected?.ofOthers} needSummary={Boolean(r.collected)} />
    </Form>
  );
}

export function NewVersion() {
  return <OwnerOnly>{r => <NewVersionForm resource={r} />}</OwnerOnly>;
}
function NewVersionForm({ resource: r }: { resource: ResourceDetail }) {
  const { content, exampleInput, exampleOutput } = r.version;
  const [draft, setDraft] = useState<Draft>({ ...NO_DRAFT, content, exampleInput, exampleOutput, kept: r.version.exampleImage ?? '', ...(r.version.githubUrl ? { githubUrl: r.version.githubUrl } : {}) });
  const [problem, setProblem] = useState('');
  const { busy, act } = useAct();
  const navigate = useNavigate();
  const save = () => {
    // 从飞书收录的，上架过就一直要有样例（下架的能直接恢复，也算）
    const wrong = draftProblem(r.type, draft)
      || (r.collected && r.type === 'prompt' && r.status !== 'draft' && !draft.exampleOutput.trim() && !draft.image && !draft.kept ? '收录的内容要有效果样例（输出的文字或截图）' : '');
    setProblem(wrong);
    if (wrong) return;
    void act(async () => {
      const { version } = await addVersion(r.id, await toVersion(r.type, draft));
      navigate(`/v4/share/${r.id}`, { replace: true });
      return `第 ${version.no} 版已保存`;
    });
  };
  return (
    <Form title={`发新版本：${r.title}`} problem={problem} actions={<>
      <button type="button" className="v4-btn-s primary" disabled={busy} onClick={save}>{busy ? '正在保存…' : '保存新版本'}</button>
      <Link className="v4-btn-s" to={`/v4/share/${r.id}`}>取消</Link>
    </>}>
      <p className="v4-hint">现在是第 {r.version.no} 版。{r.status === 'published' ? '保存后全员拿到的就是新版本，' : ''}旧版本会保留。</p>
      {draft.githubUrl !== undefined && (
        <Field label="GitHub 仓库地址" required>
          {id => <input id={id} type="url" className="v4-input" maxLength={500} value={draft.githubUrl} onChange={e => setDraft({ ...draft, githubUrl: e.target.value })} />}
        </Field>
      )}
      {r.type === 'skill' && draft.githubUrl === undefined && <PackagePicker file={draft.file} onPick={file => setDraft(d => ({ ...d, file }))} />}
      <VersionFields type={r.type} value={draft} onChange={setDraft} />
      <Field label="更新说明" hint="改了什么，方便别人判断要不要换新版">
        {id => <input id={id} className="v4-input" maxLength={500} value={draft.changelog} onChange={e => setDraft({ ...draft, changelog: e.target.value })} />}
      </Field>
    </Form>
  );
}

function OwnerOnly({ children }: { children: (r: ResourceDetail) => ReactNode }) {
  const { id = '' } = useParams();
  const load = useLoad(() => fetchResource(id), [id]);
  return (
    <Loaded load={load}>
      {r => r.isOwner ? children(r) : (
        <div className="v4-state"><p>只有上传的人能改。</p><Link className="v4-btn-s" to={`/v4/share/${id}`}>回详情</Link></div>
      )}
    </Loaded>
  );
}

function Form({ title, problem, actions, children }: { title: string; problem: string; actions: ReactNode; children: ReactNode }) {
  return (
    <form className="v4-form" onSubmit={e => e.preventDefault()}>
      <h1 className="v4-h1">{title}</h1>
      {children}
      {problem && <p className="v4-alert" role="alert">{problem}</p>}
      <div className="v4-row">{actions}</div>
    </form>
  );
}

export function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: (id: string) => ReactNode }) {
  const id = `v4-f-${label}`;
  return (
    <div className="v4-field">
      <label htmlFor={id}>{label}{required && <span className="v4-required">必填</span>}</label>
      {hint && <p className="v4-hint">{hint}</p>}
      {children(id)}
    </div>
  );
}

/** ofOthers：收录的别人的内容，不问是不是原创 */
export function InfoFields({ value, onChange, ofOthers, needSummary }: { value: Info; onChange: (v: Info) => void; ofOthers?: boolean; needSummary?: boolean }) {
  const load = useLoad(fetchTags, []);
  const tags = load.data ?? value.tags;
  const toggle = (t: string) => onChange({ ...value, tags: value.tags.includes(t) ? value.tags.filter(x => x !== t) : [...value.tags, t] });
  return (
    <>
      <Field label="标题" required>
        {id => <input id={id} className="v4-input" maxLength={100} value={value.title} onChange={e => onChange({ ...value, title: e.target.value })} />}
      </Field>
      <Field label="一句话介绍" required={needSummary} hint={needSummary ? '说清它帮人做成什么' : '可以不填；说清它帮人做成什么'}>
        {id => <input id={id} className="v4-input" maxLength={300} value={value.summary} onChange={e => onChange({ ...value, summary: e.target.value })} />}
      </Field>
      <div className="v4-field" role="group" aria-label="用途标签">
        <span className="v4-label">用途标签</span>
        <p className="v4-hint">最多选 {MAX_TAGS} 个</p>
        <div className="v4-filter">
          {load.error && <button type="button" className="v4-btn-s" onClick={() => void load.reload()}>标签没取到，重试</button>}
          {tags.map(t => {
            const on = value.tags.includes(t);
            return <button key={t} type="button" className="v4-chip" aria-pressed={on} disabled={!on && value.tags.length >= MAX_TAGS} onClick={() => toggle(t)}>{t}</button>;
          })}
        </div>
      </div>
      {!ofOthers && (
        <label className="v4-check">
          <input type="checkbox" checked={value.original} onChange={e => onChange({ ...value, original: e.target.checked })} />
          这是我原创的
        </label>
      )}
    </>
  );
}

function VersionFields({ type, value, onChange }: { type: ResourceType; value: Draft; onChange: (v: Draft) => void }) {
  const vars = variablesOf(value.content);
  const area = (key: 'content' | 'exampleInput' | 'exampleOutput', rows: number, max: number) => (id: string) => (
    <textarea id={id} className="v4-input" rows={rows} maxLength={max} value={value[key]} onChange={e => onChange({ ...value, [key]: e.target.value })} />
  );
  return (
    <>
      {type === 'prompt'
        ? <Field key="p" label="Prompt 正文" required hint="每次要换的地方写成 {{名称}}，别人用的时候就是一张表单。要填多行写 {{名称 | textarea}}，下拉写 {{名称 | select:选项一,选项二}}，日期写 {{名称 | date}}，必填在后面加 :required">{area('content', 12, 50000)}</Field>
        : <Field key="s" label="使用说明" hint="怎么安装、怎么触发，可以不填">{area('content', 6, 50000)}</Field>}
      {type === 'prompt' && vars.length > 0 && (
        <p className="v4-hint v4-vars">表单里会有：{vars.map(v => `${v.name}${v.required ? '（必填）' : ''}`).join('、')}</p>
      )}
      {type === 'prompt' ? (
        <AiAssist<{ variables: VariableIdea[] }> key="ai-p" feature="prompt_vars" label="让 AI 找出该变成空格的地方" disabled={!value.content.trim()} input={async () => ({ content: value.content })}>
          {({ variables }, task, close) => <VariableIdeas ideas={variables} content={value.content} close={close} onUse={content => { onChange({ ...value, content, aiTaskId: task.id }); close(); }} />}
        </AiAssist>
      ) : value.githubUrl === undefined && (
        <AiAssist<{ usage: string }> key="ai-s" feature="skill_info" label="让 AI 起草使用说明" disabled={!value.file}
          input={async () => ({ ...(await readDetails(value.file!)), files: (await readSkill(value.file!)).files })}>
          {({ usage }, task, close) => (
            <>
              <p className="v4-ai-usage">{usage}</p>
              <div className="v4-row">
                <button type="button" className="v4-btn-s primary" onClick={() => { onChange({ ...value, content: usage, aiTaskId: task.id }); close(); }}>{value.content.trim() ? '替换现在的使用说明' : '用这份'}</button>
                <button type="button" className="v4-btn-s" onClick={close}>不用</button>
              </div>
            </>
          )}
        </AiAssist>
      )}
      <Field label="效果样例：输入" hint="可以不填">{area('exampleInput', 3, 5000)}</Field>
      <Field label="效果样例：输出" hint="可以不填；有的话别人先看效果再决定用不用">{area('exampleOutput', 6, 20000)}</Field>
      <ShotPicker image={value.image} kept={value.kept} onChange={(image, kept) => onChange({ ...value, image, kept })} />
    </>
  );
}

function VariableIdeas({ ideas, content, onUse, close }: { ideas: VariableIdea[]; content: string; onUse: (content: string) => void; close: () => void }) {
  const [off, setOff] = useState<string[]>([]);
  const usable = ideas.filter(i => content.includes(i.text));
  if (!usable.length) return <><p>没找到适合变成空格的地方。</p><div className="v4-row"><button type="button" className="v4-btn-s" onClick={close}>知道了</button></div></>;
  const chosen = usable.filter(i => !off.includes(i.text));
  return (
    <>
      <ul className="v4-ai-ideas">
        {usable.map(i => (
          <li key={i.text}>
            <label>
              <input type="checkbox" checked={!off.includes(i.text)} onChange={e => setOff(old => (e.target.checked ? old.filter(x => x !== i.text) : [...old, i.text]))} />
              <span>「{i.text}」换成空格「{i.name}」{i.required && '（必填）'}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="v4-row">
        <button type="button" className="v4-btn-s primary" disabled={!chosen.length} onClick={() => onUse(applyIdeas(content, chosen))}>换掉勾选的</button>
        <button type="button" className="v4-btn-s" onClick={close}>不用</button>
      </div>
    </>
  );
}

function ShotPicker({ image, kept, onChange }: { image: File | null; kept: string; onChange: (image: File | null, kept: string) => void }) {
  const [problem, setProblem] = useState('');
  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (!image) return setPreview('');
    const href = URL.createObjectURL(image);
    setPreview(href);
    return () => URL.revokeObjectURL(href);
  }, [image]);
  const pick = async (file: File) => {
    setProblem('');
    try {
      await readImage(file);
      onChange(file, '');
    } catch (e) {
      setProblem(messageOf(e));
    }
  };
  const shown = preview || kept;
  return (
    <div className="v4-field" onPaste={e => { const f = [...e.clipboardData.files].find(x => x.type.startsWith('image/')); if (f) { e.preventDefault(); void pick(f); } }}>
      <span className="v4-label">效果样例：截图</span>
      <p className="v4-hint">可以不传。PNG、JPEG、WebP，最大 {MAX_IMAGE_MB} MB</p>
      <div className="v4-shot-pick">
        {shown && <img className="v4-shot" src={shown} alt="选好的截图" />}
        {shown && <button type="button" className="v4-btn-s" onClick={() => onChange(null, '')}>去掉截图</button>}
        {!shown && (
          <label className="v4-drop">
            <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="选择效果样例截图" onChange={e => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = ''; }} />
            <span>点击选一张，也可以点到这里后粘贴</span>
          </label>
        )}
      </div>
      {problem && <p className="v4-alert" role="alert">{problem}</p>}
    </div>
  );
}

function PackagePicker({ file, onPick, onRead }: { file: File | null; onPick: (f: File | null) => void; onRead?: (s: SkillInfo) => void }) {
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState('');
  const [found, setFound] = useState<SkillInfo | null>(null);
  const [unread, setUnread] = useState('');
  const [needs, setNeeds] = useState<string[]>([]);
  const turn = useRef(0);
  useEffect(() => () => { turn.current++; }, []);

  const pick = async (get: () => Promise<File>) => {
    const mine = ++turn.current;
    setProblem('');
    setFound(null);
    setUnread('');
    setNeeds([]);
    onPick(null);
    let f: File;
    try {
      f = await get();
      const wrong = packageProblem(f);
      if (wrong) throw new Error(wrong);
    } catch (e) {
      if (mine === turn.current) setProblem(messageOf(e));
      return;
    }
    if (mine !== turn.current) return;
    onPick(f);
    try {
      const info = await readSkill(f);
      if (mine !== turn.current) return;
      setFound(info);
      onRead?.(info);
      const details = await readDetails(f);
      if (mine === turn.current) setNeeds(details.needs);
    } catch (e) {
      if (mine === turn.current) setUnread(messageOf(e));
    }
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const entry = e.dataTransfer.items?.[0]?.webkitGetAsEntry?.();
    const dropped = e.dataTransfer.files[0];
    if (entry?.isDirectory) void pick(() => zipFolder(entry as FileSystemDirectoryEntry, MAX_PACKAGE_MB * 1024 * 1024));
    else if (dropped) void pick(async () => dropped);
  };
  return (
    <div className="v4-field">
      <span className="v4-label">Skill 文件包<span className="v4-required">必填</span></span>
      <label className={`v4-drop${over ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
        <input type="file" accept=".zip,application/zip" aria-label="选择 Skill 的 ZIP" onChange={e => { const f = e.target.files?.[0]; if (f) void pick(async () => f); e.target.value = ''; }} />
        {file ? <span>{file.name}（{sizeText(file.size)}），拖新的进来或点这里换一个</span> : <span>把 Skill 文件夹或 ZIP 拖到这里，也可以点击选 ZIP。最大 {MAX_PACKAGE_MB} MB</span>}
      </label>
      {problem && <p className="v4-alert" role="alert">{problem}</p>}
      {unread && <p className="v4-alert">没读出包里的信息（{unread}），不影响上传，标题和介绍请自己填。</p>}
      {found && (
        <details className="v4-package">
          <summary>包里有 {found.files.length} 个文件{found.tools.length > 0 && `，声明要用的工具：${found.tools.join('、')}`}</summary>
          <ul>{found.files.map(f => <li key={f}>{f}</li>)}</ul>
        </details>
      )}
      {needs.length > 0 && <p className="v4-hint">脚本里用到：{needs.join('、')}。使用说明里最好写一句要先装好。</p>}
      {found && onRead && found.description.length > 300 && <p className="v4-hint">介绍超过 300 字，只填了前面一段，记得改短。</p>}
    </div>
  );
}
