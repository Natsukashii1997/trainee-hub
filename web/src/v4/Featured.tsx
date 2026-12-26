// v4 FAQ 的「精选」（issue #188、#198）：带教负责人在飞书点过认可的回答，只有他本人能看；页头和时间线在 Qa.tsx。
// 取数时被拒（403）立刻收起，回到「全部」。
import { useEffect } from 'react';
import { type CoachRecord, fetchCoach } from './api';
import { answerLabel, CoachBadges, type OpenTrail, TrailLinks } from './coachParts';
import { SwapList } from './motion';
import { Empty, Loaded, More } from './parts';
import { AskerFilter, type QaHead } from './Qa';
import { useQaPages, useReading, useWake } from './qaPages';
import { Answer, askerOf, CHANNEL_TEXT, joined, QaRow, timeOf } from './qaParts';
import { useV4 } from './session';
import { Band } from './shell';

export function FeaturedList({ q, asker = '', channel, base, head, onTrail, onAsker, onChannel, onClear }: {
  q: string; asker?: string; channel: string; base: string; head: QaHead; onTrail: OpenTrail; onAsker?: (asker: string) => void; onChannel: (channel: string) => void; onClear: () => void;
}) {
  const { learnReview, placeOf } = useV4();
  const place = placeOf(base);
  const load = useQaPages((offset, signal) => fetchCoach('featured', { q, askerName: asker, channel }, offset, signal), JSON.stringify([q, asker, channel]), { pages: place.pages, onDenied: () => learnReview(false) });
  const { open, toggle } = useReading(place, load.ready);
  const { ready, pages } = load;
  useEffect(() => { if (ready) place.pages = pages; }, [place, ready, pages]);
  useWake(() => void load.refresh());

  return (
    <>
      {head({
        total: load.data?.total ?? null,
        tools: <>
          <select className="v4-pick" aria-label="渠道" value={channel} onChange={e => onChannel(e.target.value)}>
            <option value="">群聊和私聊</option>
            <option value="group">{CHANNEL_TEXT.group}</option>
            <option value="p2p">{CHANNEL_TEXT.p2p}</option>
          </select>
          <button type="button" className="v4-btn-s" disabled={load.loading} onClick={() => void load.refresh()}>刷新</button>
        </>,
        pick: onAsker ? <AskerFilter askers={load.data?.askers ?? []} value={asker} onChange={onAsker} /> : undefined,
      })}
      <Band>
        <Loaded load={load}>
          {({ rows, total }) => rows.length === 0
            ? q || asker || channel
              ? <Empty action={<button type="button" className="v4-btn-s" onClick={onClear}>清空条件</button>}>没有符合条件的问答。</Empty>
              : <Empty>还没有精选。</Empty>
            : (
              <div aria-busy={load.loading} data-stale={load.stale || undefined}>
                <SwapList>
                  {rows.map(r => <FeaturedRow key={r.id} record={r} open={open.has(r.id)} onToggle={() => toggle(r.id)} onTrail={onTrail} />)}
                </SwapList>
                <More shown={rows.length} total={total} busy={load.moreBusy} onMore={() => void load.more()} />
              </div>
            )}
        </Loaded>
      </Band>
    </>
  );
}

const FeaturedRow = ({ record: r, open, onToggle, onTrail }: { record: CoachRecord; open: boolean; onToggle: () => void; onTrail: OpenTrail }) => (
  <QaRow
    question={r.question} open={open} onToggle={onToggle} side={<TrailLinks record={r} onTrail={onTrail} />}
    meta={joined([askerOf(r.askerName), `${timeOf(r.askedAt)} 提问`, CHANNEL_TEXT[r.channel], r.approvedAt && `${timeOf(r.approvedAt)} 确认`])}
    badges={<CoachBadges record={r} featured />}
  >
    <Answer entry={r} label={answerLabel(r)} />
  </QaRow>
);
