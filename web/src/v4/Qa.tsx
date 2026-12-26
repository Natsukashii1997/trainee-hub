// v4 FAQ（PRD v4.0 第 5.3 节）：「全部」是所有问答；「精选」是带教负责人在飞书点过认可的回答，只有他本人能看，其他人没有这个切换。
// 能看到哪些由后端按身份定，这里收到什么显示什么（issue #188、#198）。
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchQa, type QaEntry, resolveQa } from './api';
import { type OpenTrail, type TrailFrom, type TrailKind, TrailLinks } from './coachParts';
import { FeaturedList } from './Featured';
import { SwapList } from './motion';
import { Empty, Loaded, More, useLeave } from './parts';
import { useQaPages, useReading, useWake } from './qaPages';
import { Answer, askerOf, CHANNEL_TEXT, DELIVERY_TEXT, joined, missingOf, QaRow, timeOf } from './qaParts';
import { useAct, useLoad, useV4 } from './session';
import { Band, PageHead, SearchBox, Segmented } from './shell';
import { Trail } from './Trail';

const FAQ = '/v4/knowledge/qa';
const VIEWS = [['', '全部'], ['featured', '精选']] as const;
type View = (typeof VIEWS)[number][0];
/** channel 只在精选里用；asker 为按提问人名字筛选 */
interface Filter { view: View; q: string; asker: string; channel: string }
const addressOf = (f: Partial<Filter>) => Object.fromEntries(Object.entries(f).filter(([, v]) => v));

/** 能不能看精选只认问答接口给的结果：不知道就先问，没有明确说能看就回到全部，不去取 */
export default function Qa() {
  const { canReview } = useV4();
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const asker = params.get('asker')?.trim() ?? '';
  if (params.get('view') !== 'featured') return <Library filter={{ view: '', q, asker, channel: '' }} />;
  if (canReview === undefined) return <Ask />;
  if (!canReview) return <Navigate to={{ pathname: FAQ, search: `${new URLSearchParams(addressOf({ q, asker }))}` }} replace />;
  return <Library filter={{ view: 'featured', q, asker, channel: ['p2p', 'group'].find(c => c === params.get('channel')) ?? '' }} />;
}

/** 直接打开精选、还不知道有没有权限：先问一次问答接口 */
function Ask() {
  const { askReview } = useV4();
  return <Loaded load={useLoad(askReview, [])}>{() => null}</Loaded>;
}

/** 原来单独一页的精选问答，旧地址转过来 */
export function OldFeatured() {
  const [params] = useSearchParams();
  const next = new URLSearchParams(params);
  if (next.get('view') === 'records') next.delete('view');
  else next.set('view', 'featured');
  return <Navigate to={{ pathname: FAQ, search: `${next}` }} replace />;
}

/** 时间线从哪条记录点开的。放在浏览记录里，按后退能关；只放记录编号，不放是谁 */
interface Spot { base?: string; trail?: { kind: TrailKind; id: string }[] }

function Library({ filter }: { filter: Filter }) {
  const { canReview } = useV4();
  const { view, q, asker, channel } = filter;
  const [, setParams] = useSearchParams();
  const { key, search, state } = useLocation();
  const navigate = useNavigate();
  const go = (next: Partial<Filter>) => setParams(addressOf({ ...filter, ...next }));

  const spot = (state ?? {}) as Spot;
  const base = spot.base ?? key;
  /** 点开过时间线的记录，只在内存里；刷新后没有了，时间线也就不再打开 */
  const known = useRef(new Map<string, TrailFrom>());
  const trail = canReview ? (spot.trail ?? []).filter(t => known.current.has(t.id)) : [];
  /** 从哪个按钮点开的，关掉后焦点还给它 */
  const from = useRef<(HTMLElement | null)[]>([]);
  const openTrail: OpenTrail = (kind, r) => {
    known.current.set(r.id, r);
    from.current = [...from.current.slice(0, trail.length), document.activeElement as HTMLElement | null];
    navigate({ search }, { state: { base, trail: [...trail, { kind, id: r.id }] } satisfies Spot });
  };
  useEffect(() => {
    const [back] = from.current.splice(trail.length);
    back?.focus({ preventScroll: true });
  }, [trail.length]);
  const { leaving, leave: closeTrail } = useLeave(() => navigate(-trail.length), trail.length);

  const head: QaHead = ({ total, tools, pick }) => (
    <PageHead
      title="FAQ"
      beside={canReview && <Segmented label="范围" options={VIEWS} value={view} onChange={v => go({ view: v, channel: '' })} />}
      actions={<>{tools}<SearchBox label="搜索人名、问题和回答" placeholder="搜索人名、问题和回答" value={q} onSearch={v => go({ q: v })} /></>}
      sub={<>{pick ?? <span />}{total !== null && <p className="v4-count">共 {total} 条</p>}</>}
    />
  );
  return (
    <>
      <div inert={trail.length > 0}>
        {view
          ? <FeaturedList q={q} asker={asker} channel={channel} base={base} head={head} onTrail={openTrail} onAsker={a => go({ asker: a })} onChannel={c => go({ channel: c })} onClear={() => go({ q: '', asker: '', channel: '' })} />
          : <AllList q={q} asker={asker} base={base} head={head} onTrail={canReview ? openTrail : undefined} onAsker={a => go({ asker: a })} onClear={() => go({ q: '', asker: '' })} />}
      </div>
      {trail.length > 0 && <div className={`v4-trail-veil${leaving ? ' leaving' : ''}`} onClick={closeTrail} aria-hidden="true" />}
      {trail.map((t, i) => (
        <Trail
          key={`${i} ${t.kind} ${t.id}`} kind={t.kind} from={known.current.get(t.id)!} covered={i < trail.length - 1} leaving={leaving}
          onOpen={openTrail} onBack={i > 0 ? () => navigate(-1) : undefined} onClose={closeTrail}
        />
      ))}
    </>
  );
}

/** 两个切换共用的页头。tools 放在搜索框左边，pick 放在第二行最左 */
export type QaHead = (p: { total: number | null; tools?: ReactNode; pick?: ReactNode }) => ReactNode;

/** 提问人横向筛选条（与分享页用途、知识库主题同款 .v4-uses）：前面是「全部人员」，后面列真实提问人 */
export function AskerFilter({ askers, value, onChange }: { askers: string[]; value: string; onChange: (asker: string) => void }) {
  const list = value && !askers.includes(value) ? [...askers, value] : askers;
  return (
    <div className="v4-uses" role="group" aria-label="提问人">
      <button type="button" aria-pressed={!value} onClick={() => onChange('')}>全部人员</button>
      {list.map(name => (
        <button key={name} type="button" aria-pressed={value === name} onClick={() => onChange(name)}>{name}</button>
      ))}
    </div>
  );
}

function AllList({ q, asker, base, head, onTrail, onAsker, onClear }: { q: string; asker: string; base: string; head: QaHead; onTrail?: OpenTrail; onAsker: (asker: string) => void; onClear: () => void }) {
  const { learnReview, placeOf } = useV4();
  const place = placeOf(base);
  const load = useQaPages((offset, signal) => fetchQa(q, offset, signal, asker), JSON.stringify([q, asker]), { pages: place.pages });
  const { open, toggle } = useReading(place, load.ready);
  const { data, ready, pages } = load;
  useEffect(() => { if (ready) place.pages = pages; }, [place, ready, pages]);
  // 赶在画出来之前记下，切换和时间线入口跟列表一起出现，不晚一下
  useLayoutEffect(() => { if (data) learnReview(data.canReviewCoach); }, [data, learnReview]);
  useWake(() => void load.refresh());

  return (
    <>
      {head({
        total: data?.total ?? null,
        pick: <AskerFilter askers={data?.askers ?? []} value={asker} onChange={onAsker} />,
      })}
      <Band>
        <Loaded load={load}>
          {({ rows, total }) => rows.length === 0
            ? q || asker
              ? <Empty action={<button type="button" className="v4-btn-s" onClick={onClear}>清空条件</button>}>没有符合条件的问答。</Empty>
              : <Empty>还没有问答。</Empty>
            : (
              <div aria-busy={load.loading} data-stale={load.stale || undefined}>
                <QaList entries={rows} open={open} onToggle={toggle} onChange={e => load.setRow(e.id, { ...rows.find(r => r.id === e.id), ...e })} onTrail={onTrail} />
                <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
              </div>
            )}
        </Loaded>
      </Band>
    </>
  );
}

export function QaList({ entries, open, onToggle, onChange, onTrail }: {
  entries: QaEntry[]; open: ReadonlySet<string>; onToggle: (id: string) => void; onChange?: (e: QaEntry) => void; onTrail?: OpenTrail;
}) {
  const { me } = useV4();
  return (
    <SwapList>
      {entries.map(e => (
        <QaRow
          key={e.id} question={e.question} open={open.has(e.id)} onToggle={() => onToggle(e.id)}
          side={onTrail && (e.askerId || e.threadId) && <TrailLinks record={{ askerId: '', threadId: '', askerName: '', ...e }} onTrail={onTrail} />}
          // 飞书收录的只知道原话是谁说的、谁确认的，都不是提问人
          meta={joined([askerOf(e.askerName), timeOf(e.askedAt), e.channel && CHANNEL_TEXT[e.channel], e.collected && `飞书收录：${e.collected.author}说的，${e.collected.by}确认`])}
          badges={<>
            {missingOf(e) && <span className="v4-badge warn">{missingOf(e)}</span>}
            {e.feedback && <span className={`v4-badge${e.feedback === 'useless' ? ' draft' : ' ok'}`}>{e.feedback === 'useful' ? '有用' : '没用'}</span>}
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
    </SwapList>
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
