// v4 问答记录（PRD v4.0 第 5.3 节）：Agent 在飞书里答过的问题，能搜、能只看没用和没答上来的；管理者写处理结果。
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fmtDateTime } from '../lib/time';
import { fetchQa, type QaEntry, resolveQa } from './api';
import { Empty, Loaded, More } from './parts';
import { useAct, usePages, useV4 } from './session';
import { Band, PageHead, SearchBox, Segmented } from './shell';

const FILTERS = [['', '全部'], ['useless', '答得没用'], ['unanswered', '没答上来']] as const;

export default function Qa() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const filter = params.get('filter') ?? '';
  const load = usePages(offset => fetchQa(q, filter, offset), [q, filter]);
  const go = (next: { q: string; filter: string }) => setParams({ ...(next.q && { q: next.q }), ...(next.filter && { filter: next.filter }) });

  return (
    <>
      <PageHead
        title="问答记录"
        beside={<Segmented label="筛选" options={FILTERS} value={FILTERS.find(([v]) => v === filter)?.[0] ?? ''} onChange={v => go({ q, filter: v })} />}
        actions={<SearchBox label="搜索问题和答案" placeholder="搜索问题和答案" value={q} onSearch={v => go({ q: v, filter })} />}
        sub={<>
          <p className="v4-hint">大家问过、答过的问题，点开看答案。</p>
          {load.data && <p className="v4-count">共 {load.data.total} 条</p>}
        </>}
      />
      <Band>
        <Loaded load={load}>
          {({ rows, total }) => rows.length === 0
            ? q || filter
              ? <Empty action={<button type="button" className="v4-btn-s" onClick={() => setParams({})}>清空条件</button>}>没有符合条件的问答。</Empty>
              : <Empty>还没有问答记录。Agent 在飞书里答过的问题会出现在这里。</Empty>
            : (
              <div aria-busy={load.loading}>
                <QaList entries={rows} onChange={e => load.setRow(e.id, e)} />
                <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
              </div>
            )}
        </Loaded>
      </Band>
    </>
  );
}

export function QaList({ entries, onChange }: { entries: QaEntry[]; onChange?: (e: QaEntry) => void }) {
  const { me } = useV4();
  return (
    <ul className="v4-qa">
      {entries.map(e => (
        <li key={e.id}>
          <details>
            <summary>
              <svg className="v4-qa-mark" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4.5 2.5L8 6l-3.5 3.5" /></svg>
              <span className="v4-qa-q">{e.question}</span>
              {!e.answer && <span className="v4-badge draft">没答上来</span>}
              {e.feedback && <span className={`v4-badge${e.feedback === 'useless' ? ' draft' : ''}`}>{e.feedback === 'useful' ? '有用' : '没用'}</span>}
              {e.resolution && <span className="v4-badge">已处理</span>}
            </summary>
            <div className="v4-qa-body">
              {e.answer && <pre className="v4-pre">{e.answer}</pre>}
              {e.sources.length > 0 && (
                <p className="v4-qa-line">来源：{e.sources.map((s, i) => <a key={i} className="v4-link" href={s.url} target="_blank" rel="noreferrer">{s.title}</a>)}</p>
              )}
              {e.resolution && <p className="v4-alert">{e.resolution.text}<br /><span className="v4-hint">{e.resolution.by} 处理 · {fmtDateTime(e.resolution.at)}</span></p>}
              {me?.isAdmin && onChange && <Resolve entry={e} onChange={onChange} />}
            </div>
          </details>
          <p className="v4-hint">{(e.collected
            ? [`飞书收录：${e.collected.author}说的，${e.collected.by}确认`, `由 ${[e.agent, e.model].filter(Boolean).join('、')} 提取`, fmtDateTime(e.askedAt)]
            : [`${e.answer ? 'AI 回答' : '提问给'}：${e.agent}`, e.model, fmtDateTime(e.askedAt)]).filter(Boolean).join(' · ')}</p>
        </li>
      ))}
    </ul>
  );
}

function Resolve({ entry, onChange }: { entry: QaEntry; onChange: (e: QaEntry) => void }) {
  const { busy, act } = useAct();
  const saved = entry.resolution?.text ?? '';
  const [text, setText] = useState(saved);
  return (
    <form className="v4-help-note" aria-label="处理结果" onSubmit={e => { e.preventDefault(); void act(async () => { onChange(await resolveQa(entry.id, text.trim())); return '处理结果已保存'; }); }}>
      <input className="v4-input" aria-label="处理结果" placeholder="处理结果，比如已补进哪篇文档" maxLength={2000} value={text} onChange={e => setText(e.target.value)} />
      <button type="submit" className="v4-btn-s" disabled={busy || text.trim() === saved}>保存</button>
    </form>
  );
}
