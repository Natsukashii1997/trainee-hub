// 点表情就算反馈（issue #166）。CC Connect 收到表情事件直接丢掉，所以由定时任务去读机器人最近的回答上有哪些表情。
// 代号依据飞书开放平台「表情文案说明」（2026-12-24 读取），区分大小写。
import type { CoachIm, Reaction } from './im.ts';
import type { Store } from './store.ts';

/** 前五个是常浩点名的：点赞、爱心、100、OK、Yes；后面是同一个意思的 */
const GOOD = new Set(['THUMBSUP', 'HEART', 'Hundred', 'OK', 'Yes', 'JIAYI', 'APPLAUSE', 'CLAP', 'FINGERHEART', 'LOVE', 'THANKS', 'MUSCLE', 'DONE', 'CheckMark']);
const BAD = new Set(['ThumbsDown', 'No', 'CrossMark']);
/** 只看最近这几天的回答 */
const DAYS = 7;

export type Verdict = '有用' | '没用' | '';
/** 几个人点了不一样的，以最后点的为准；别的表情不算，机器人自己点的不算 */
export function verdictOf(reactions: Reaction[]): Verdict {
  const last = reactions.filter(r => r.byPerson && (GOOD.has(r.emoji) || BAD.has(r.emoji))).sort((a, b) => b.at - a.at)[0];
  return !last ? '' : GOOD.has(last.emoji) ? '有用' : '没用';
}

/**
 * 把最近回答上的表情记成反馈，返回改了几条。表情撤了，由它来的反馈也撤；没点过表情的、点完又开口说了别的，不动。
 * 某一条读不出来不挡后面的，全看完再报错。
 */
export async function readReactions(store: Store, im: Pick<CoachIm, 'repliesTo' | 'reactions'>, toSite: boolean, now = new Date()): Promise<number> {
  let changed = 0;
  let failed: unknown;
  for (const q of store.reactable(new Date(now.getTime() - DAYS * 86_400_000).toISOString())) {
    try {
      let { replies } = q;
      if (!replies.length) {
        replies = await im.repliesTo({ chat: q.chat, thread: q.thread, messageId: q.messageId, at: q.at });
        if (!replies.length) continue;
        store.repliedWith(q.id, replies);
      }
      const verdict = verdictOf((await Promise.all(replies.map(id => im.reactions(id)))).flat());
      if (verdict === q.reacted) continue;
      const spoken = !verdict && q.feedback !== q.reacted;
      store.react(q.id, verdict, spoken ? q.feedback : verdict, toSite && !spoken && { externalId: q.externalId, feedback: { 有用: 'useful', 没用: 'useless', '': null }[verdict] });
      changed++;
    } catch (e) {
      failed ??= e;
    }
  }
  if (failed) throw failed;
  return changed;
}
