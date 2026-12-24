// 问答记录（issue #160）：模型只在查资料时说一句「记不记、问题怎么概括」，答案由程序从 CC Connect 存的会话里抄。
// 让模型自己写进记录，等于把答案写两遍，每题多花 6–8 秒。先记成待收，答完再抄；进程中途退出的，下次收。
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { obj, str } from '../v4/feishuApp.ts';
import type { CoachConfig } from './config.ts';
import type { Doc, Index } from './kb.ts';
import { flush, type Post } from './platform.ts';
import type { Store } from './store.ts';

/** 某人在某个会话里，某个时间之后机器人发出的第一条回复；还没有就是空 */
export type History = (chat: string, asker: string, after: string) => string;

export function ccHistory({ ccConfig, project }: Pick<CoachConfig, 'ccConfig' | 'project'>): History {
  const dir = join(dirname(ccConfig), 'sessions');
  return (chat, asker, after) => {
    const key = `feishu:${chat}:${asker}`;
    const found: { at: number; text: string; mine: boolean }[] = [];
    for (const file of readdirSync(dir).filter(f => f.startsWith(`${project}_`) && f.endsWith('.json'))) {
      let all;
      try {
        all = obj(JSON.parse(readFileSync(join(dir, file), 'utf8')));
      } catch {
        continue; // 正好写到一半，下次再读
      }
      const listed = obj(all.user_sessions)[key];
      const ids = new Set([str(obj(all.active_session)[key]), ...(Array.isArray(listed) ? listed.map(str) : [])]);
      for (const id of ids) {
        const { history } = obj(obj(all.sessions)[id]);
        for (const e of (Array.isArray(history) ? history : []).map(obj)) {
          const at = Date.parse(str(e.timestamp));
          if (at > Date.parse(after)) found.push({ at, text: str(e.content), mine: e.role === 'assistant' });
        }
      }
    }
    // 先冒出来的是下一个问题，说明这一问被打断了，不拿后面的答案顶替
    const next = found.sort((a, b) => a.at - b.at)[0];
    return next?.mine ? next.text.trim() : '';
  };
}

/** 来源取答案最后「依据：」后面的链接；可靠程度看这些文档的状态，不让模型自己报 */
export function readAnswer(answer: string, docs: Doc[]) {
  const cited = answer.slice(Math.max(answer.lastIndexOf('依据：'), 0));
  const sources = !answer.includes('依据：') ? [] : [...cited.matchAll(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g)].map(([, title, url]) => ({ title: title.slice(0, 200), url })).slice(0, 20);
  const confirmed = sources.every(s => docs.find(d => d.url === s.url)?.status === '已确认');
  return { sources, state: !sources.length ? '分析建议' : confirmed ? '已确认' : '待确认' };
}

/** 把已经答完的待收问答收进来，接了网站就一起发；返回还没答完的有几条 */
export async function collect(store: Store, history: History, index: () => Index, post: Post | null): Promise<number> {
  for (const w of store.unanswered()) {
    const answer = history(w.chat, w.asker, w.at).slice(0, 20_000);
    if (!answer) continue;
    const { sources, state } = readAnswer(answer, index().docs);
    store.record({ externalId: w.messageId, question: w.question, answer, state, sources, chat: w.chat, asker: w.asker });
    if (post) store.queue('/qa', { externalId: w.messageId, question: w.question, answer, sources, askerOpenId: w.unionId || w.asker, model: w.model, askedAt: w.at });
    store.answered(w.messageId);
  }
  if (post) await flush(store, post);
  return store.unanswered().length;
}
