// v4 上传、改信息、发新版本（PRD v4.0 第 4.2 节，issue #114）。
// 必填项点按钮时统一检查，错误写在按钮上方；提交失败时填的内容都留着。
import { type DragEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  addVersion, changeStatus, createResource, editResource, fetchResource, fetchTags, type InfoInput, MAX_IMAGE_MB, MAX_PACKAGE_MB, MAX_TAGS, messageOf, packageProblem, readImage, readPackage,
  type ResourceDetail, type ResourceType, sizeText, TYPE_TEXT, type VersionInput,
} from './api';
import { AiAssist } from './AiAssist';
import { Loaded } from './parts';
import { useAct, useLoad, useV4 } from './session';
import { readDetails, readSkill, type SkillInfo, zipFolder } from './skillFile';
import { applyIdeas, type VariableIdea, variablesOf } from './variables';

type Info = InfoInput;
/** image：新选的截图；kept：沿用当前版本截图时的地址 */
type Draft = Omit<VersionInput, 'package' | 'exampleImage'> & { file: File | null; image: File | null; kept: string };
const NO_INFO: Info = { title: '', summary: '', tags: [], original: false };
const NO_DRAFT: Draft = { content: '', exampleInput: '', exampleOutput: '', changelog: '', file: null, image: null, kept: '' };

const infoProblem = (i: Info) => (!i.title.trim() ? '标题还没填' : !i.summary.trim() ? '一句话介绍还没填' : '');
/** publish：发布时 Prompt 要有效果样例，存草稿可以先空着（PRD v4.0 第 3 节） */
function draftProblem(type: ResourceType, d: Draft, publish: boolean): string {
  if (type === 'skill') return d.file ? packageProblem(d.file) ?? '' : 'Skill 的 ZIP 还没选';
  if (!d.content.trim()) return 'Prompt 正文还没填';
  return publish && !d.exampleOutput.trim() && !d.image && !d.kept ? '发布 Prompt 要有效果样例（输出的文字或截图）；还没有的话先存草稿' : '';
}
async function toVersion(type: ResourceType, { file, image, kept, ...rest }: Draft): Promise<VersionInput> {
  const shot = image ? { exampleImage: await readImage(image) } : kept ? { exampleImage: 'keep' } : {};
  return { ...rest, ...shot, ...(type === 'skill' && file ? { package: await readPackage(file) } : {}) };
}

export function NewResource() {
  const [params] = useSearchParams();
  const [type, setType] = useState<ResourceType>(params.get('type') === 'skill' ? 'skill' : 'prompt');
  const [info, setInfo] = useState(NO_INFO);
  const [draft, setDraft] = useState(NO_DRAFT);
  const [problem, setProblem] = useState('');
  const { busy, act } = useAct();
  const { say } = useV4();
  const navigate = useNavigate();
  /** 已经建好：跳到详情页前的那一下再点，也不会又建一份 */
  const created = useRef(false);
  /** 上次从 SKILL.md 自动填的：作者没改过的才会被下一个包覆盖 */
  const auto = useRef({ title: '', summary: '' });
  const fillFrom = (s: SkillInfo) => {
    const next = { title: s.name.slice(0, 100), summary: s.description.slice(0, 300) };
    const last = auto.current;
    auto.current = next;
    setInfo(i => ({
      ...i,
      title: !i.title.trim() || i.title === last.title ? next.title : i.title,
      summary: !i.summary.trim() || i.summary === last.summary ? next.summary : i.summary,
    }));
  };

  const save = (publish: boolean) => {
    if (created.current) return;
    const wrong = infoProblem(info) || draftProblem(type, draft, publish);
    setProblem(wrong);
    if (wrong) return;
    void act(async () => {
      const made = await createResource(type, info, await toVersion(type, draft));
      created.current = true;
      let done = publish ? '已发布，全员可见' : '已存成草稿，只有你和管理者能看到';
      if (publish) {
        // 资源已经建好了：上架失败也去详情页，不留在表单里，免得再点一次又建一份
        try {
          await changeStatus(made.id, 'publish');
        } catch (e) {
          done = `已存成草稿，但没上架成功：${messageOf(e)}`;
        }
      }
      navigate(`/v4/share/${made.id}`, { replace: true });
      say(done);
    });
  };

  return (
    <Form title="上传分享" problem={problem} actions={<>
      <button type="button" className="v4-btn-s primary" disabled={busy} onClick={() => save(true)}>{busy ? '正在上传…' : '上传并发布'}</button>
      <button type="button" className="v4-btn-s" disabled={busy} onClick={() => save(false)}>存草稿</button>
    </>}>
      <div className="v4-filter" role="group" aria-label="类型">
        {(['prompt', 'skill'] as const).map(t => (
          <button key={t} type="button" className="v4-chip" aria-pressed={type === t} onClick={() => { setType(t); setProblem(''); setDraft(({ aiTaskId: _, ...d }) => d); }}>{TYPE_TEXT[t]}</button>
        ))}
      </div>
      {/* Skill 先放包：标题和介绍能从包里读出来 */}
      {type === 'skill' && <PackagePicker file={draft.file} onPick={file => setDraft(d => ({ ...d, file }))} onRead={fillFrom} />}
      <InfoFields value={info} onChange={setInfo} />
      <VersionFields type={type} value={draft} onChange={setDraft} onTags={tags => setInfo(i => ({ ...i, tags }))} />
    </Form>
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
    const wrong = infoProblem(info);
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
      <InfoFields value={info} onChange={setInfo} ofOthers={r.collected?.ofOthers} />
    </Form>
  );
}

export function NewVersion() {
  return <OwnerOnly>{r => <NewVersionForm resource={r} />}</OwnerOnly>;
}
function NewVersionForm({ resource: r }: { resource: ResourceDetail }) {
  const { content, exampleInput, exampleOutput } = r.version;
  const [draft, setDraft] = useState<Draft>({ ...NO_DRAFT, content, exampleInput, exampleOutput, kept: r.version.exampleImage ?? '' });
  const [problem, setProblem] = useState('');
  const { busy, act } = useAct();
  const navigate = useNavigate();
  const save = () => {
    // 已上架的发新版本会直接对全员生效，所以样例要求和发布时一样
    const wrong = draftProblem(r.type, draft, r.status === 'published');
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
      {r.type === 'skill' && <PackagePicker file={draft.file} onPick={file => setDraft(d => ({ ...d, file }))} />}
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
export function InfoFields({ value, onChange, ofOthers }: { value: Info; onChange: (v: Info) => void; ofOthers?: boolean }) {
  const load = useLoad(fetchTags, []);
  // 取到之前先显示已经选上的
  const tags = load.data ?? value.tags;
  const toggle = (t: string) => onChange({ ...value, tags: value.tags.includes(t) ? value.tags.filter(x => x !== t) : [...value.tags, t] });
  return (
    <>
      <Field label="标题" required>
        {id => <input id={id} className="v4-input" maxLength={100} value={value.title} onChange={e => onChange({ ...value, title: e.target.value })} />}
      </Field>
      <Field label="一句话介绍" required hint="说清它帮人做成什么">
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

/** onTags：能一起改标签时才给，AI 建议的标签写回信息里 */
function VersionFields({ type, value, onChange, onTags }: { type: ResourceType; value: Draft; onChange: (v: Draft) => void; onTags?: (tags: string[]) => void }) {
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
      ) : (
        <AiAssist<{ usage: string; tags: string[] }> key="ai-s" feature="skill_info" label="让 AI 起草使用说明和标签" disabled={!value.file}
          input={async () => ({ ...(await readDetails(value.file!)), files: (await readSkill(value.file!)).files })}>
          {({ usage, tags }, task, close) => (
            <>
              <p className="v4-ai-usage">{usage}</p>
              {onTags && tags.length > 0 && <p className="v4-hint">标签：{tags.join('、')}</p>}
              <div className="v4-row">
                <button type="button" className="v4-btn-s primary" onClick={() => { onChange({ ...value, content: usage, aiTaskId: task.id }); if (tags.length) onTags?.(tags); close(); }}>{value.content.trim() ? '替换现在的使用说明' : '用这份'}</button>
                <button type="button" className="v4-btn-s" onClick={close}>不用</button>
              </div>
            </>
          )}
        </AiAssist>
      )}
      <Field label="效果样例：输入" hint="可以不填">{area('exampleInput', 3, 5000)}</Field>
      <Field label="效果样例：输出" hint={type === 'prompt' ? '文字和截图至少有一样才能发布，别人先看效果再决定用不用' : '可以不填'}>{area('exampleOutput', 6, 20000)}</Field>
      <ShotPicker image={value.image} kept={value.kept} onChange={(image, kept) => onChange({ ...value, image, kept })} />
    </>
  );
}

/** AI 建议的变量：逐条勾选，勾上的才换 */
function VariableIdeas({ ideas, content, onUse, close }: { ideas: VariableIdea[]; content: string; onUse: (content: string) => void; close: () => void }) {
  const [off, setOff] = useState<string[]>([]);
  // 提交后作者又改了正文，找不到原文的就不列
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

/** 效果样例的截图：选图或直接粘贴；发新版本时默认沿用上一版的 */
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

/** 放 Skill：拖文件夹或 ZIP，点选只能选 ZIP。放好后读一遍包里的信息；读不出来只提醒，不拦上传 */
function PackagePicker({ file, onPick, onRead }: { file: File | null; onPick: (f: File | null) => void; onRead?: (s: SkillInfo) => void }) {
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState('');
  const [found, setFound] = useState<SkillInfo | null>(null);
  const [unread, setUnread] = useState('');
  const [needs, setNeeds] = useState<string[]>([]);
  /** 连着放两次时，只认最后一次；离开页面后也不再认 */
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
