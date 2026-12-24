// 问答记录（issue #160）：模型只在查资料时说一句「记不记、问题怎么概括」，答案由程序从 CC Connect 存的会话里抄。
// 让模型自己写进记录，等于把答案写两遍，每题多花 6–8 秒。先记成待收，答完再抄；进程中途退出的，下次收。
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { obj, str } from '../v4/feishuApp.ts';
import type { CoachConfig } from './config.ts';
import type { Doc, Index } from './kb.ts';
import type { Store } from './store.ts';

export interface History {
  /** at 这一刻正在答的那一问，最后发出去的原文；还没答完、或者被打断了就是空 */
  answer(chat: string, asker: string, at: string): string;
  /** 他正在等答案的那一问：开始答的时间和原文；没有就是空 */
  asking(chat: string, asker: string): { at: number; text: string } | undefined;
  /** 这个人在这个会话里最近收到的一条回复 */
  last(chat: string, asker: string): string;
  /** 这个会话里最近说过的话，两边的都有，旧的在前；mine 是机器人说的 */
  recent(chat: string, asker: string): { mine: boolean; text: string }[];
  /** 这个时间之后的提问收到的全部回复，不分谁问的 */
  replies(since: number): string[];
}
interface Entry { at: number; mine: boolean; text: string }

/**
 * CC Connect 1.5.5 的写法（core/engine.go）：轮到一条消息时先把提问存盘，再叫执行端；答完存回复。排队的消息轮到了才存。
 * 所以「正在答的那一问」就是最后一条还没有回复的提问。主动推送的消息前面没有提问，不会被当成答案。
 */
export function ccHistory({ ccConfig, project }: Pick<CoachConfig, 'ccConfig' | 'project'>): History {
  const dir = join(dirname(ccConfig), 'sessions');
  function* files() {
    for (const file of readdirSync(dir).filter(f => f.startsWith(`${project}_`) && f.endsWith('.json'))) {
      try {
        yield obj(JSON.parse(readFileSync(join(dir, file), 'utf8')));
      } catch { /* 正好写到一半，下次再读 */ }
    }
  }
  function entries(session: unknown): Entry[] {
    const { history } = obj(session);
    return (Array.isArray(history) ? history : []).map(obj).map(e => ({ at: Date.parse(str(e.timestamp)), mine: e.role === 'assistant', text: str(e.content).replaceAll('\0', '').trim().slice(0, 20_000) }));
  }
  function sessions(chat: string, asker: string): Entry[][] {
    const key = `feishu:${chat}:${asker}`;
    return [...files()].flatMap(all => {
      const listed = obj(all.user_sessions)[key];
      return [...new Set([str(obj(all.active_session)[key]), ...(Array.isArray(listed) ? listed.map(str) : [])])].map(id => entries(obj(all.sessions)[id]));
    });
  }
  const newest = (found: Entry[], text: (e: Entry) => string) => {
    const e = found.sort((a, b) => b.at - a.at)[0];
    return e ? text(e) : '';
  };
  return {
    answer(chat, asker, at) {
      const replies = new Map<Entry, string>();
      for (const s of sessions(chat, asker)) {
        const i = s.findLastIndex(e => e.at <= Date.parse(at));
        if (i >= 0 && !s[i].mine) replies.set(s[i], s[i + 1]?.mine ? s[i + 1].text : '');
      }
      return newest([...replies.keys()], e => replies.get(e) ?? '');
    },
    asking: (chat, asker) => sessions(chat, asker).flatMap(s => s.slice(-1)).filter(e => !e.mine).sort((a, b) => b.at - a.at)[0],
    last: (chat, asker) => newest(sessions(chat, asker).flat().filter(e => e.mine), e => e.text),
    recent: (chat, asker) => (sessions(chat, asker).sort((a, b) => (b.at(-1)?.at ?? 0) - (a.at(-1)?.at ?? 0))[0] ?? []).slice(-20),
    replies: since => [...files()].flatMap(all => Object.values(obj(all.sessions)).map(entries)).flatMap(s => s.filter((e, i) => e.mine && i && !s[i - 1].mine && s[i - 1].at >= since)).map(e => e.text),
  };
}

/** 来源取答案最后「依据：」后面的链接；可靠程度看这些文档的状态，不让模型自己报 */
export function readAnswer(answer: string, docs: Doc[]) {
  const cited = answer.slice(Math.max(answer.lastIndexOf('依据：'), 0));
  const sources = !answer.includes('依据：') ? [] : [...cited.matchAll(/\[([^\]]+)\]\((https:\/\/[^\s)]{1,1900})\)/g)].map(([, title, url]) => ({ title: title.slice(0, 200), url })).slice(0, 20);
  const confirmed = sources.every(s => docs.find(d => d.url === s.url)?.status === '已确认');
  return { sources, state: !sources.length ? '分析建议' : confirmed ? '已确认' : '待确认' };
}

/** 把已经答完的待收问答收进来，返回收了几条；接了网站就同时放进待发表，由调用的人去发 */
export function collect(store: Store, history: History, index: () => Index, toSite: boolean): number {
  let got = 0;
  for (const w of store.unanswered()) {
    const answer = history.answer(w.chat, w.asker, w.at);
    if (!answer) continue;
    const { sources, state } = readAnswer(answer, index().docs);
    store.record({ externalId: w.id, question: w.question, answer, state, sources, chat: w.chat, asker: w.asker, messageId: w.messageId, thread: w.thread });
    if (toSite) store.queue('/qa', { externalId: w.id, question: w.question, answer, sources, askerOpenId: w.unionId || w.asker, model: w.model, askedAt: w.at });
    store.answered(w.id);
    got++;
  }
  store.expire();
  return got;
}
