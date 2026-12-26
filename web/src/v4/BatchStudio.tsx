// 批量上传 Prompt（issue #176）：贴一段带序号的文本，按序号拆开，AI 一次给每条起标题、归类，看过以后一起发布。
// 拆分在 splitPrompts.ts，只切不改字；AI 不能用时标题先用第一行，标签自己选。
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { type AiTrace, createPrompts, fetchAiTask, messageOf, type Paint, startAi, V4Error } from './api';
import { traceText } from './AiAssist';
import { markFresh } from './fresh';
import { useFold, useSwap } from './motion';
import { useAct, useV4 } from './session';
import { BATCH_READS, MAX_BATCH, roughTitle, type SplitWay, splitWays } from './splitPrompts';
import { AiProgressBar, MarkNote, Sparkle, StudioPreview, TagChips, toggledTags } from './studio';
import { type Idea, markBlanks, type Marked } from './variables';

const MAX_CONTENT = 50000;
/** 一批最多贴这么多字 */
const MAX_TEXT = 300_000;
const POLL_MS = 1000;
/** 整批一次做完，比单条久；后端最多等 4 分钟 */
const GIVE_UP_MS = 200_000;

interface Item {
  key: number;
  /** 正文前面去掉的原文，并到上一条时接回去 */
  lead: string;
  title: string; summary: string; content: string; tags: string[]; paint: Paint;
  /** 正文里的占位换成了空 */
  marked?: Marked;
  /** 人改过的，AI 的结果来了也不动。named：原文里写明的标题 */
  mine: { title?: boolean; summary?: boolean; content?: boolean; tags?: boolean; named?: boolean };
  /** 标签来自最近一次归类的第几条 */
  at?: number;
}
interface Ideas { items: (Idea & { title: string; nameLine: boolean })[] }
type Ai = { phase: 'idle' | 'scanning' | 'done' | 'failed'; problem: string; task: { id: string; trace: AiTrace } | null };

/** 一批里的底色 8 色轮着用，不跟用途走，免得同一类的堆成一片。两种深色隔开三张，在四列的分享页上不挨着 */
const BATCH_PAINTS: Paint[] = ['yellow', 'blue', 'violet', 'peach', 'green', 'ink', 'sky', 'white'];

let keys = 0;
const toItems = (way: SplitWay, startPaint: Paint = BATCH_PAINTS[0]): Item[] => {
  const offset = Math.max(0, BATCH_PAINTS.indexOf(startPaint));
  return way.parts.map((p, n) => ({
    key: ++keys, lead: p.lead, title: p.title || roughTitle(p.content), summary: '', content: p.content, tags: [], paint: BATCH_PAINTS[(offset + n) % BATCH_PAINTS.length], mine: p.title ? { named: true } : {},
  }));
};

/** 交给 AI 的正文：占位已经换过的给原来的 */
const plainOf = (i: Item) => (i.marked && i.content === i.marked.after ? i.marked.before : i.content);

/** 把 AI 的结果写进一条：人改过的不动；第一行只是名字的，挪到标题里 */
function withIdea(item: Item, idea: Ideas['items'][number], at: number, taskId: string): Item {
  const next = { ...item };
  if (!item.mine.tags) {
    next.tags = idea.tags;
    next.at = at;
  }
  if (!item.mine.summary && idea.summary) next.summary = idea.summary;
  let content = plainOf(item).trim();
  const whole = content.length;
  if (!item.mine.title && !item.mine.named) {
    const [first, ...rest] = content.split('\n');
    const name = first.replace(/^[#\s]+|\*\*|[：:]\s*$/g, '').trim();
    const body = rest.join('\n').trim();
    if (idea.nameLine && !item.mine.content && body && name && name.length <= 40) {
      Object.assign(next, { title: name, lead: `${item.lead}${first}\n`, mine: { ...item.mine, named: true } });
      content = body;
    } else if (idea.title) next.title = idea.title;
  }
  if (item.mine.content) return next;
  const marked = markBlanks(content, idea, taskId, MAX_CONTENT, whole - content.length) ?? undefined;
  return { ...next, marked, content: marked?.after ?? content };
}

/** 太多、太长的说清楚，不替人截掉 */
function wayProblem(way: SplitWay | undefined): string {
  if (!way) return '';
  if (way.parts.length > MAX_BATCH) return `认出 ${way.parts.length} 条，一次最多 ${MAX_BATCH} 条，请分几次贴`;
  const long = way.parts.findIndex(p => p.content.length > MAX_CONTENT);
  return long >= 0 ? `第 ${long + 1} 条超过 ${MAX_CONTENT} 字，请先删短` : '';
}

export default function BatchStudio({ modes, text, onText, tags: allTags, tagsProblem, start }: {
  modes: ReactNode; text: string; onText: (t: string) => void; tags: string[]; tagsProblem?: ReactNode;
  /** 从「一条」那边点「拆开」过来的，直接拆 */
  start: boolean;
}) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [way, setWay] = useState(0);
  const [active, setActive] = useState(0);
  const [previewPaint, setPreviewPaint] = useState<Paint>(BATCH_PAINTS[0]);
  const [problem, setProblem] = useState('');
  const [ai, setAi] = useState<Ai>({ phase: 'idle', problem: '', task: null });
  const { busy, act } = useAct();
  const { say } = useV4();
  const navigate = useNavigate();
  const list = useRef<HTMLOListElement>(null);
  const pasted = useRef(false);
  const turn = useRef(0);
  const sent = useRef(false);
  useEffect(() => () => { turn.current++; }, []);

  const ways = useMemo(() => splitWays(text), [text]);
  const wrong = wayProblem(ways[0]);

  const ask = async (list: Item[]) => {
    const mine = ++turn.current;
    const alive = () => mine === turn.current;
    const fail = (why: string) => { if (alive()) setAi(a => ({ ...a, phase: 'failed', problem: why })); };
    setAi(a => ({ ...a, phase: 'scanning', problem: '' }));
    try {
      // 写明的、自己改过的标题告诉 AI；先顶上的第一行不算。正文每条平分着给开头
      const reads = Math.floor(BATCH_READS / list.length);
      const id = await startAi('batch', { items: list.map(i => ({ title: i.mine.title || i.mine.named ? i.title.trim() : '', content: plainOf(i).trim().slice(0, reads) })) });
      const until = Date.now() + GIVE_UP_MS;
      while (alive()) {
        try {
          const task = await fetchAiTask(id);
          if (!alive()) return;
          if (task.status === 'failed') return fail(task.error);
          if (task.status === 'done') {
            const ideas = (task.result as Ideas).items;
            const at = new Map(list.map((i, n) => [i.key, n]));
            setItems(cur => cur && cur.map(i => {
              const n = at.get(i.key);
              return n === undefined || !ideas[n] ? { ...i, at: undefined } : withIdea({ ...i, at: undefined }, ideas[n], n, id);
            }));
            setAi({ phase: 'done', problem: '', task: { id, trace: task.trace } });
            setProblem('');
            return;
          }
        } catch (e) {
          // 一时连不上就下一轮再看；登录过期、任务没了，再看也没用
          if (e instanceof V4Error && e.status >= 400 && e.status < 500) throw e;
        }
        if (Date.now() > until) return fail('AI 太久没有回应');
        await new Promise(done => window.setTimeout(done, POLL_MS));
      }
    } catch (e) {
      fail(messageOf(e));
    }
  };

  const open = (from: SplitWay[], n = 0) => {
    if (!from[n] || wayProblem(from[n])) return;
    const list = toItems(from[n], previewPaint);
    setItems(list);
    setWay(n);
    setActive(list[0].key);
    setProblem('');
    setAi({ phase: 'idle', problem: '', task: null });
    void ask(list);
  };
  const started = useRef(false);
  useEffect(() => {
    if (start && !started.current) open(ways);
    started.current = true;
  // 只在进来时看一次
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFold(list, items && (items.some(i => i.key === active) ? active : items[0].key));
  useSwap(list, { gather: true });

  if (!items) {
    const first = ways[0]?.parts[0];
    return (
      <div className="v4-studio-wrap">
        <div className="v4-studio-grid">
          <form className="v4-studio-form" onSubmit={e => e.preventDefault()} noValidate>
            <div className="v4-studio-field">
              <div className="v4-studio-field-head">
                <label className="v4-studio-label" htmlFor="v4-batch-text">Prompt 内容 <span className="v4-note-req">必填</span></label>
                {modes}
              </div>
              <div className="v4-prompt-canvas">
                <textarea
                  id="v4-batch-text" className="v4-batch-text" maxLength={MAX_TEXT} value={text}
                  placeholder={'1. 第一条 Prompt\n2. 第二条 Prompt\n3. ……'}
                  onPaste={() => { pasted.current = true; }}
                  onChange={e => {
                    const next = e.target.value;
                    onText(next);
                    if (pasted.current) open(splitWays(next));
                    pasted.current = false;
                  }}
                />
                <div className="v4-prompt-canvas-foot">
                  <span className="v4-var-detected">{ways[0] && !wrong ? `认出 ${ways[0].parts.length} 条` : ''}</span>
                  <span className="v4-char-count">{text.trim().length} 字</span>
                </div>
              </div>
              {text.trim() && !ways.length && <p className="v4-hint">没认出两条以上带序号的内容。每条另起一行、前面写上序号，像「1.」「2、」「（3）」「第 4 条」都行。</p>}
            </div>
            {wrong && <p className="v4-studio-error" role="alert">{wrong}</p>}
          </form>
          <StudioPreview
            stacked
            title={ways[0] && !wrong ? `批量预览 · 共 ${ways[0].parts.length} 条` : '卡片预览'}
            onPaint={setPreviewPaint}
            draft={{
              type: 'prompt', skillSource: 'zip', paint: previewPaint,
              title: first ? (first.title || roughTitle(first.content)) : '',
              summary: '',
              content: first ? first.content : '',
              zipName: '', zipSize: '', githubRepo: '', tags: [],
            }}
          />
        </div>
        <footer className="v4-studio-footer">
          <span className="v4-studio-footer-status">{ways[0] && !wrong ? `已识别 ${ways[0].parts.length} 条` : ''}</span>
          <div className="v4-studio-actions">
            <Link className="v4-btn-s" to="/v4/share">取消</Link>
            <button type="button" className="v4-studio-publish" disabled={!ways.length || Boolean(wrong)} onClick={() => open(ways)}>{ways[0] && !wrong ? `拆成 ${ways[0].parts.length} 条` : '拆开'}</button>
          </div>
        </footer>
      </div>
    );
  }

  const at = Math.max(0, items.findIndex(i => i.key === active));
  const now = items[at];
  const change = (key: number, next: Partial<Item>, touched: Item['mine'] = {}) => {
    setProblem('');
    setItems(cur => cur!.map(i => (i.key === key ? { ...i, ...next, mine: { ...i.mine, ...touched } } : i)));
  };
  const drop = (key: number) => {
    const n = items.findIndex(i => i.key === key);
    if (key === now.key) setActive((items[n + 1] ?? items[n - 1]).key);
    setItems(items.filter(i => i.key !== key));
    setProblem('');
  };
  const joinUp = (n: number) => {
    const [up, own] = [items[n - 1], items[n]];
    setItems(items.flatMap((i, x) => (x === n ? [] : x === n - 1 ? [{ ...up, content: `${up.content}\n${own.lead}${own.content}`, mine: { ...up.mine, content: true } }] : [i])));
    setActive(up.key);
    setProblem('');
  };

  const publish = () => {
    if (sent.current) return;
    const bad = items.findIndex(i => !i.title.trim() || !i.content.trim() || i.content.trim().length > MAX_CONTENT);
    if (bad >= 0) {
      const i = items[bad];
      setActive(i.key);
      return setProblem(`第 ${bad + 1} 条${!i.title.trim() ? '的标题还没填' : !i.content.trim() ? '的正文是空的，不要就去掉' : `超过 ${MAX_CONTENT} 字，请先删短`}`);
    }
    // 标签由 AI 归，也要人看过才上架：没归完先不发
    if (ai.phase === 'scanning') return setProblem('AI 正在归类，好了看一眼再发布');
    setProblem('');
    void act(async () => {
      const made = await createPrompts(items.map(i => ({
        title: i.title.trim(), summary: i.summary.trim(), tags: i.tags, original: false, paint: i.paint, content: i.content.trim(),
        ...(ai.task && i.at !== undefined && !i.mine.tags ? { tagsAt: i.at } : {}),
        ...(i.marked && i.content === i.marked.after ? { aiTaskId: i.marked.taskId } : {}),
      })), ai.task?.id ?? '');
      sent.current = true;
      markFresh(made);
      navigate('/v4/share', { replace: true });
      say(`已发布 ${items.length} 条，全员可见`);
    });
  };

  const untagged = items.filter(i => !i.tags.length).length;
  const aiText = ai.phase === 'scanning' ? `AI 正在处理 ${items.length} 条…`
    : ai.phase === 'failed' ? `${ai.problem.replace(/。?可以先自己填.*$/, '')}，标题先用了第一行，标签请自己选`
      : untagged ? `AI 已归类，还有 ${untagged} 条没有标签，请自己选` : 'AI 已归类';
  const scanning = ai.phase === 'scanning';
  return (
    <div className="v4-studio-wrap">
      <div className="v4-studio-grid">
        <form className="v4-studio-form" onSubmit={e => e.preventDefault()} noValidate>
          <div className="v4-studio-field">
            <div className="v4-studio-field-head v4-batch-head">
              <span className="v4-studio-label">已拆分条目 <span className="v4-note-opt">{items.length} 条</span></span>
              <div className="v4-batch-head-acts">
                {!scanning && (
                  <span className={`v4-ai-pill ${ai.phase === 'failed' ? 'idle' : ai.phase}`} role="status" title={ai.phase === 'done' && ai.task ? traceText(ai.task.trace) : undefined}><Sparkle /><span>{aiText}</span></span>
                )}
                {(ai.phase === 'done' || ai.phase === 'failed') && <button type="button" className="v4-btn-retag" disabled={busy} title="自己改过的不动" onClick={() => void ask(items)}>重新识别</button>}
                <button type="button" className="v4-btn-retag" disabled={busy} onClick={() => { turn.current++; setItems(null); }}>重新拆分</button>
              </div>
            </div>
            {scanning && (
              <div className="v4-batch-ai-bar is-scanning" role="status">
                <AiProgressBar />
                <span className="v4-ai-bar-status scanning">
                  <span className="v4-ai-spinner" aria-hidden="true" />
                  <span>{aiText}</span>
                  <span className="v4-pulse-dots" aria-hidden="true"><i /><i /><i /></span>
                </span>
              </div>
            )}
            {ways.length > 1 && (
              <div className="v4-batch-ways" role="group" aria-label="换个拆法">
                {ways.map((w, n) => <button key={n} type="button" className="v4-studio-tag" aria-pressed={n === way} disabled={busy || Boolean(wayProblem(w))} onClick={() => { if (n !== way) open(ways, n); }}>{w.label}</button>)}
              </div>
            )}
            {ways[way]?.before && <p className="v4-hint">第一个序号前面的「{ways[way].before.replace(/\s+/g, ' ').slice(0, 40)}{ways[way].before.length > 40 ? '…' : ''}」没有录进来。</p>}
            {tagsProblem}
            <ol ref={list} className="v4-batch-bookmarks" aria-label="拆好的 Prompt">
              {items.map((i, n) => {
                const on = i.key === now.key;
                const meta = [...i.tags, `${i.content.trim().length} 字`].join(' · ');
                const summaryScanning = scanning && !i.mine.summary && !i.summary.trim();
                return (
                  <li key={i.key} className={`v4-bm${on ? ' on' : ''}`} data-paint={i.paint} aria-label={`第 ${n + 1} 条`} onClick={() => { if (!on) setActive(i.key); }}>
                    <div className="v4-bm-head">
                      <button type="button" className="v4-bm-no" aria-expanded={on} aria-label={`看第 ${n + 1} 条`} onClick={() => setActive(i.key)}>
                        {String(n + 1).padStart(2, '0')}
                      </button>
                      <input type="text" className="v4-bm-title" aria-label={`第 ${n + 1} 条的标题`} maxLength={100} placeholder="标题还没填" value={i.title} onFocus={() => setActive(i.key)} onChange={e => change(i.key, { title: e.target.value }, { title: true })} />
                      <span className="v4-bm-meta">{meta}</span>
                      {items.length > 1 && (
                        <button type="button" className="v4-batch-drop" aria-label={`去掉第 ${n + 1} 条`} title="去掉这一条" disabled={busy} onClick={e => { e.stopPropagation(); drop(i.key); }}>
                          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                        </button>
                      )}
                    </div>
                    {on ? (
                      <div className="v4-bm-body">
                        <div className={`v4-input-shell v4-bm-input-shell${summaryScanning ? ' is-scanning' : ''}`}>
                          <input type="text" className="v4-bm-summary" aria-label={`第 ${n + 1} 条的介绍`} maxLength={300} placeholder="一句话介绍" value={i.summary} onChange={e => change(i.key, { summary: e.target.value }, { summary: true })} />
                          {summaryScanning && (
                            <div className="v4-shimmer-overlay" aria-hidden="true">
                              <span className="v4-shimmer-bar" style={{ width: '58%' }} />
                              <span className="v4-shimmer-label">AI 生成介绍中…</span>
                            </div>
                          )}
                        </div>
                        <textarea aria-label={`第 ${n + 1} 条的正文`} value={i.content} onChange={e => change(i.key, { content: e.target.value }, { content: true })} />
                        <MarkNote marked={i.marked} content={i.content} disabled={busy} onChange={content => change(i.key, { content }, { content: content !== i.marked!.after })} />
                        <div className={`v4-ai-tags-plain${scanning && !i.mine.tags ? ' is-scanning' : ''}`}>
                          <TagChips all={allTags} tags={i.tags} onToggle={t => change(i.key, { tags: toggledTags(i.tags, t) }, { tags: true })} />
                        </div>
                        {n > 0 && <button type="button" className="v4-btn-retag" disabled={busy} onClick={() => joinUp(n)}>并到第 {n} 条</button>}
                      </div>
                    ) : (
                      <button type="button" className="v4-bm-preview" tabIndex={-1} aria-hidden="true" onClick={() => setActive(i.key)}>
                        {summaryScanning ? (
                          <span className="v4-bm-shimmer-row">
                            <span className="v4-shimmer-bar" style={{ width: '48%' }} />
                            <span className="v4-shimmer-label">AI 生成中…</span>
                          </span>
                        ) : (
                          i.summary.trim() && <span className="v4-bm-sub">{i.summary.trim()}</span>
                        )}
                        <span className="v4-bm-excerpt">{i.content.replace(/\s+/g, ' ').slice(0, 160)}</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
          {problem && <p className="v4-studio-error" role="alert">{problem}</p>}
        </form>
        <StudioPreview title={`卡片预览 · ${at + 1} / ${items.length}`} onPaint={paint => change(now.key, { paint })}
          draft={{ type: 'prompt', skillSource: 'zip', paint: now.paint, title: now.title, summary: now.summary, content: now.content, zipName: '', zipSize: '', githubRepo: '', tags: now.tags, scanning }} />
      </div>
      <footer className="v4-studio-footer">
        <span className="v4-studio-footer-status">共 {items.length} 条</span>
        <div className="v4-studio-actions">
          <Link className="v4-btn-s" to="/v4/share">取消</Link>
          <button type="button" className="v4-studio-publish" disabled={busy} onClick={publish}>{busy ? '正在发布…' : `发布 ${items.length} 条`}</button>
        </div>
      </footer>
    </div>
  );
}
