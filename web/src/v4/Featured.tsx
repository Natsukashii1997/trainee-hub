// v4 精选问答（issue #188）：带教负责人在飞书点过认可的回答，和全部提问记录；只有他本人能看。
// 能不能看只认问答接口给的结果，没有明确说能看就不取、不显示；取数时被拒（403）立刻收起。
import { type ReactNode, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { type CoachRecord, fetchCoach } from './api';
import { answerLabel, CoachBadges, type TrailKind, TrailLinks } from './coachParts';
import { Empty, Loaded, More } from './parts';
import { useQaPages, useReading, useWake } from './qaPages';
import { Answer, askerOf, CHANNEL_TEXT, joined, QaRow, timeOf } from './qaParts';
import { useLoad, useV4 } from './session';
import { Back, Band, PageHead, SearchBox, Segmented } from './shell';
import { Trail } from './Trail';

export default function Featured() {
  const { canReview } = useV4();
  if (canReview === undefined) return <Ask />;
  if (!canReview) return <Empty action={<Link className="v4-btn-s" to="/v4/knowledge/qa">去问答记录</Link>}>没有权限查看这个页面。</Empty>;
  return <Library />;
}

/** 直接打开这一页、还不知道有没有权限：先问一次问答接口 */
function Ask() {
  const { askReview } = useV4();
  return <Loaded load={useLoad(askReview, [])}>{() => null}</Loaded>;
}

const VIEWS = [['', '精选'], ['records', '全部记录']] as const;
type Filter = { view: string; q: string; channel: string };
/** 时间线从哪条记录点开的。放在浏览记录里，按后退能关；只放记录编号，不放是谁 */
interface Spot { base?: string; trail?: { kind: TrailKind; id: string }[] }

function Library() {
  const [params, setParams] = useSearchParams();
  const { key, search, state } = useLocation();
  const navigate = useNavigate();
  const view = params.get('view') === 'records' ? 'records' : '';
  const q = params.get('q') ?? '';
  const channel = ['p2p', 'group'].find(c => c === params.get('channel')) ?? '';
  const go = (next: Partial<Filter>) => setParams(Object.fromEntries(Object.entries({ view, q, channel, ...next }).filter(([, v]) => v)));

  const spot = (state ?? {}) as Spot;
  const base = spot.base ?? key;
  /** 点开过时间线的记录，只在内存里；刷新后没有了，时间线也就不再打开 */
  const known = useRef(new Map<string, CoachRecord>());
  const trail = (spot.trail ?? []).filter(t => known.current.has(t.id));
  /** 从哪个按钮点开的，关掉后焦点还给它 */
  const from = useRef<(HTMLElement | null)[]>([]);
  const openTrail = (kind: TrailKind, r: CoachRecord) => {
    known.current.set(r.id, r);
    from.current = [...from.current.slice(0, trail.length), document.activeElement as HTMLElement | null];
    navigate({ search }, { state: { base, trail: [...trail, { kind, id: r.id }] } satisfies Spot });
  };
  useEffect(() => {
    const [back] = from.current.splice(trail.length);
    back?.focus({ preventScroll: true });
  }, [trail.length]);

  return (
    <>
      <div inert={trail.length > 0}>
        <Records
          key={view} view={view || 'featured'} q={q} channel={channel} base={base} onTrail={openTrail} onClear={() => go({ q: '', channel: '' })}
          head={(count, refresh, busy) => (
            <PageHead
              back={<Back to="/v4/knowledge/qa">返回问答记录</Back>}
              title="精选问答"
              beside={<Segmented label="范围" options={VIEWS} value={view} onChange={v => go({ view: v })} />}
              actions={<>
                <button type="button" className="v4-btn-s" disabled={busy} onClick={refresh}>刷新</button>
                <SearchBox label="搜索人名、问题和回答" placeholder="搜索人名、问题和回答" value={q} onSearch={v => go({ q: v })} />
              </>}
              sub={<>
                <select className="v4-pick" aria-label="渠道" value={channel} onChange={e => go({ channel: e.target.value })}>
                  <option value="">群聊和私聊</option>
                  <option value="group">{CHANNEL_TEXT.group}</option>
                  <option value="p2p">{CHANNEL_TEXT.p2p}</option>
                </select>
                {count !== null && <p className="v4-count">共 {count} 条</p>}
              </>}
            />
          )}
        />
      </div>
      {trail.length > 0 && <div className="v4-trail-veil" onClick={() => navigate(-trail.length)} aria-hidden="true" />}
      {trail.map((t, i) => (
        <Trail
          key={`${i} ${t.kind} ${t.id}`} kind={t.kind} from={known.current.get(t.id)!} covered={i < trail.length - 1}
          onOpen={openTrail} onBack={i > 0 ? () => navigate(-1) : undefined} onClose={() => navigate(-trail.length)}
        />
      ))}
    </>
  );
}

function Records({ view, q, channel, base, head, onTrail, onClear }: {
  view: 'featured' | 'records'; q: string; channel: string; base: string;
  head: (count: number | null, refresh: () => void, busy: boolean) => ReactNode;
  onTrail: (kind: TrailKind, r: CoachRecord) => void; onClear: () => void;
}) {
  const { learnReview, placeOf } = useV4();
  const place = placeOf(base);
  const load = useQaPages((offset, signal) => fetchCoach(view, { q, channel }, offset, signal), JSON.stringify([q, channel]), { pages: place.pages, onDenied: () => learnReview(false) });
  const { open, toggle } = useReading(place, load.ready);
  const { ready, pages } = load;
  useEffect(() => { if (ready) place.pages = pages; }, [place, ready, pages]);
  useWake(() => void load.refresh());

  return (
    <>
      {head(load.data?.total ?? null, () => void load.refresh(), load.loading)}
      <Band>
        <Loaded load={load}>
          {({ rows, total }) => rows.length === 0
            ? q || channel
              ? <Empty action={<button type="button" className="v4-btn-s" onClick={onClear}>清空条件</button>}>没有符合条件的问答。</Empty>
              : <Empty>{view === 'records' ? '还没有问答记录。' : '还没有精选。在飞书里给机器人的正式回答点 👍、❤️、💯 或 OK，就会出现在这里。'}</Empty>
            : (
              <div aria-busy={load.loading}>
                <ul className="v4-qa">
                  {rows.map(r => <CoachRow key={r.id} record={r} featured={view === 'featured'} open={open.has(r.id)} onToggle={() => toggle(r.id)} onTrail={onTrail} />)}
                </ul>
                <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
              </div>
            )}
        </Loaded>
      </Band>
    </>
  );
}

function CoachRow({ record: r, featured, open, onToggle, onTrail }: {
  record: CoachRecord; featured: boolean; open: boolean; onToggle: () => void; onTrail: (kind: TrailKind, r: CoachRecord) => void;
}) {
  const side = <TrailLinks record={r} onTrail={onTrail} />;
  const asked = timeOf(r.askedAt);
  if (r.recalled) {
    return (
      <li className="has-side v4-qa-gone">
        <p>这条问答已撤回</p>
        <p className="v4-qa-meta">{joined([askerOf(r.askerName), asked, CHANNEL_TEXT[r.channel]])}</p>
        <div className="v4-qa-side">{side}</div>
      </li>
    );
  }
  return (
    <QaRow
      question={r.question} open={open} onToggle={onToggle} side={side}
      meta={joined([askerOf(r.askerName), featured ? `${asked} 提问` : asked, CHANNEL_TEXT[r.channel], featured && r.approvedAt && `${timeOf(r.approvedAt)} 确认`])}
      badges={<CoachBadges record={r} featured={featured} />}
    >
      <Answer entry={r} label={answerLabel(r)} />
    </QaRow>
  );
}
