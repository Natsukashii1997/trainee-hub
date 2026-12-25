// v4 问答记录（PRD v4.0 第 5.3 节）：大家在飞书里问过、机器人答过的问题，能搜、能只看没用和没答上来的；管理者写处理结果。
// 能看到哪些由后端按身份定，这里收到什么显示什么（issue #188）。
import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { fetchQa, type QaEntry, resolveQa } from './api';
import { Empty, Loaded, More } from './parts';
import { useQaPages, useReading, useWake } from './qaPages';
import { Answer, askerOf, CHANNEL_TEXT, DELIVERY_TEXT, joined, missingOf, QaRow, timeOf } from './qaParts';
import { useAct, useV4 } from './session';
import { Band, PageHead, SearchBox, Segmented } from './shell';

const FILTERS = [['', '全部'], ['useless', '答得没用'], ['unanswered', '没答上来']] as const;

export default function Qa() {
  const { canReview, learnReview, placeOf } = useV4();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const filter = params.get('filter') ?? '';
  const place = placeOf(useLocation().key);
  const load = useQaPages((offset, signal) => fetchQa(q, filter, offset, signal), JSON.stringify([q, filter]), { pages: place.pages });
  const { open, toggle } = useReading(place, load.ready);
  const { data, ready, pages } = load;
  useEffect(() => { if (ready) place.pages = pages; }, [place, ready, pages]);
  useEffect(() => { if (data) learnReview(data.canReviewCoach); }, [data, learnReview]);
  useWake(() => void load.refresh());
  const go = (next: { q: string; filter: string }) => setParams({ ...(next.q && { q: next.q }), ...(next.filter && { filter: next.filter }) });

  return (
    <>
      <PageHead
        title="问答记录"
        beside={<Segmented label="筛选" options={FILTERS} value={FILTERS.find(([v]) => v === filter)?.[0] ?? ''} onChange={v => go({ q, filter: v })} />}
        actions={<>
          {canReview && <Link className="v4-btn-s" to="/v4/knowledge/featured">精选问答</Link>}
          <SearchBox label="搜索问题和答案" placeholder="搜索问题和答案" value={q} onSearch={v => go({ q: v, filter })} />
        </>}
        sub={<>
          <p className="v4-hint">管培生的群聊和私聊问答会实名收录，登录成员可查。</p>
          {data && <p className="v4-count">共 {data.total} 条</p>}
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
                <QaList entries={rows} open={open} onToggle={toggle} onChange={e => load.setRow(e.id, e)} />
                <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
              </div>
            )}
        </Loaded>
      </Band>
    </>
  );
}

export function QaList({ entries, open, onToggle, onChange }: { entries: QaEntry[]; open: ReadonlySet<string>; onToggle: (id: string) => void; onChange?: (e: QaEntry) => void }) {
  const { me } = useV4();
  return (
    <ul className="v4-qa">
      {entries.map(e => (
        <QaRow
          key={e.id} question={e.question} open={open.has(e.id)} onToggle={() => onToggle(e.id)}
          // 飞书收录的只知道原话是谁说的、谁确认的，都不是提问人
          meta={joined([askerOf(e.askerName), timeOf(e.askedAt), e.channel && CHANNEL_TEXT[e.channel], e.collected && `飞书收录：${e.collected.author}说的，${e.collected.by}确认`])}
          badges={<>
            {missingOf(e) && <span className="v4-badge draft">{missingOf(e)}</span>}
            {e.feedback && <span className={`v4-badge${e.feedback === 'useless' ? ' draft' : ''}`}>{e.feedback === 'useful' ? '有用' : '没用'}</span>}
            {e.resolution && <span className="v4-badge">已处理</span>}
          </>}
        >
          <Answer entry={e} label={joined(e.collected ? ['飞书原话', `由 ${e.agent} 提取`] : ['机器人原答', e.agent, e.delivery === 'sent' && `${DELIVERY_TEXT.sent} ${timeOf(e.answeredAt)}`.trim()])} />
          {e.resolution && (
            <div className="v4-alert">
              <p className="v4-qa-label">{joined(['人工补充', e.resolution.by, timeOf(e.resolution.at)])}</p>
              <p>{e.resolution.text}</p>
            </div>
          )}
          {me?.isAdmin && onChange && <Resolve entry={e} onChange={onChange} />}
        </QaRow>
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
