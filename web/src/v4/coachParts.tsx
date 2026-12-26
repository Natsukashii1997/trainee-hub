// FAQ 的「全部」「精选」和追问时间线共用（issue #188、#198）：管理记录上的标记、答复说明、去时间线的入口。只画给带教负责人本人看。
import type { CoachRecord } from './api';
import { DELIVERY_TEXT, joined, missingOf, timeOf } from './qaParts';

export type TrailKind = 'asker' | 'thread';
/** 打开时间线要知道的：从哪条点进去、提问人和话题的编号 */
export type TrailFrom = Pick<CoachRecord, 'id' | 'askerId' | 'threadId' | 'askerName' | 'askedAt'>;
export type OpenTrail = (kind: TrailKind, r: TrailFrom) => void;

export function TrailLinks({ record: r, only, onTrail }: { record: TrailFrom; only?: TrailKind; onTrail: OpenTrail }) {
  // 编号是空的就不给入口：不带编号去取会变成全部记录
  return (
    <>
      {only !== 'thread' && r.askerId && <button type="button" className="v4-link" onClick={() => onTrail('asker', r)}>这个人的提问</button>}
      {only !== 'asker' && r.threadId && <button type="button" className="v4-link" onClick={() => onTrail('thread', r)}>同一话题</button>}
    </>
  );
}

const REACTION: Record<string, string> = { THUMBSUP: '👍', HEART: '❤️', Hundred: '💯', OK: 'OK' };

/** 精选里每条都确认过，只列表情；时间线里才标「已确认」 */
export function CoachBadges({ record: r, featured }: { record: CoachRecord; featured?: boolean }) {
  const marks = r.reactions.map(x => REACTION[x]).filter(Boolean);
  return (
    <>
      {missingOf(r) && <span className="v4-badge draft">{missingOf(r)}</span>}
      {r.approvedAt && !featured && <span className="v4-badge">已确认</span>}
      {marks.length > 0 && <span className="v4-qa-marks" role="img" aria-label={`本人认可：${marks.join(' ')}`}>{marks.map(m => <span key={m} className={m === 'OK' ? 'ok' : undefined}>{m}</span>)}</span>}
    </>
  );
}

/** 答复上面那行小字。模型只写核实过的，配置里顶上来的不写 */
export const answerLabel = (r: CoachRecord) => joined([
  r.approvedAt ? '标准答复' : '机器人原答',
  `${DELIVERY_TEXT.sent} ${timeOf(r.answeredAt)}`.trim(),
  r.modelConfigured === false && r.model && `实际回答模型 ${r.model}`,
  r.effort && `推理档 ${r.effort}`,
  typeof r.elapsedMs === 'number' && r.elapsedMs >= 0 && `用时 ${Number((r.elapsedMs / 1000).toFixed(1))} 秒`,
]);
