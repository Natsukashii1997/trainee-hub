// 点表情就算反馈（issue #166）。CC Connect 收到表情事件直接丢掉，所以由定时任务去读机器人最近的回答上有哪些表情。
// 代号依据飞书开放平台「表情文案说明」（2026-12-24 读取），区分大小写。
import type { CoachIm, Reaction } from './im.ts';
import type { Store } from './store.ts';

/** 前五个是常浩点名的：点赞、爱心、100、OK、Yes；后面是同一个意思的 */
const GOOD = new Set(['THUMBSUP', 'HEART', 'Hundred', 'OK', 'Yes', 'JIAYI', 'APPLAUSE', 'CLAP', 'FINGERHEART', 'LOVE', 'THANKS', 'MUSCLE', 'DONE', 'CheckMark']);
const BAD = new Set(['ThumbsDown', 'No', 'CrossMark']);
/** 机器人可能分几段回，这么久之后才认定就是那几条 */
const SETTLED = 600_000;

export type Verdict = '有用' | '没用' | '';
/** 几个人点了不一样的，以最后点的为准；别的表情不算，机器人自己点的不算 */
export function verdictOf(reactions: Reaction[]): Verdict {
  const last = reactions.filter(r => r.byPerson && (GOOD.has(r.emoji) || BAD.has(r.emoji))).sort((a, b) => b.at - a.at)[0];
  return !last ? '' : GOOD.has(last.emoji) ? '有用' : '没用';
}

/** 飞书说的是这一条消息的事（撤回、机器人不在那个群了……），别的消息还能照看；连不上、限流、没权限就都不用看了 */
const onlyThis = (e: unknown) => /^23\d{4}$/.test(String((e as { code?: unknown } | null)?.code));
const OUT = { 有用: 'useful', 没用: 'useless', '': null };

/**
 * 把最近几天回答上的表情记成反馈，返回改了几条。没点过表情的不动；表情和开口说的，后来的算；表情撤了，退回他开口说的，没说过就清掉。
 * 有读不出来的，看完能看的再报错。
 */
export async function readReactions(store: Store, im: Pick<CoachIm, 'repliesTo' | 'reactions'>, toSite: boolean, days: number, now = new Date()): Promise<number> {
  let changed = 0;
  let failed: unknown;
  for (const q of store.reactable(new Date(now.getTime() - days * 86_400_000).toISOString())) {
    try {
      let { replies } = q;
      if (!replies.length) {
        replies = await im.repliesTo({ chat: q.chat, thread: q.thread, messageId: q.messageId, at: q.at });
        if (!replies.length) continue;
        if (now.getTime() - Date.parse(q.at) > SETTLED) store.repliedWith(q.id, replies);
      }
      const verdict = verdictOf((await Promise.all(replies.map(id => im.reactions(id)))).flat());
      if (verdict === q.reacted) continue;
      const feedback = (verdict || q.spoken) as Verdict;
      store.react(q.id, verdict, feedback, toSite && feedback !== q.feedback && { externalId: q.externalId, feedback: OUT[feedback] });
      changed++;
    } catch (e) {
      failed ??= e;
      if (!onlyThis(e)) break;
    }
  }
  if (failed) throw failed;
  return changed;
}
