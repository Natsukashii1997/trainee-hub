// 问答和反馈写到网站（issue #160、#164）。每条都要写进去：先进本机的待发表再发，没发成就留着，一直补到成功为止。
// 网站按编号去重，重复发只会更新同一条。
import { createApi } from '../v4/mcp.ts';
import { beijing } from './render.ts';
import type { Store } from './store.ts';

export type Post = (path: string, body: Record<string, unknown>) => Promise<unknown>;

export const postTo = ({ url, key }: { url: string; key: string }): Post => {
  const { api } = createApi({ base: url, key });
  return (path, body) => api('POST', path, body);
};

/** 反馈对应的问答不在网站上（接网站之前记的、密钥换过名字）：先把那一问补上，再发反馈 */
async function deliver(store: Store, post: Post, path: string, body: Record<string, unknown>) {
  try {
    await post(path, body);
  } catch (e) {
    const qa = path === '/qa/feedback' && (e as { status?: number }).status === 404 && store.answer(String(body.externalId));
    if (!qa) throw e;
    await post('/qa', qa);
    await post(path, body);
  }
}

/** 按先后发，返回最后一次没发成的原因。连不上、密钥停用时后面的也不用试；只是某一条没发成就先跳过，不挡后面的，同一问的反馈跟着它等 */
export async function flush(store: Store, post: Post): Promise<string> {
  const held = new Set<unknown>();
  let why = '';
  for (const m of store.outbox()) {
    if (held.has(m.body.externalId)) continue;
    try {
      await deliver(store, post, m.path, m.body);
      store.sent(m.id);
    } catch (e) {
      const { message, status = 0 } = e as Error & { status?: number };
      why = message;
      if ([0, 401, 403, 429].includes(status)) break;
      held.add(m.body.externalId);
    }
  }
  return why;
}

export interface CatchUp { store: Store; collect: () => void; /** 看表情，返回改了几条反馈 */ react: () => Promise<number>; post: Post | null; tell: (text: string, key: string) => Promise<void>; now?: Date }
/**
 * 定时跑：先收下进程中途退出没收到的问答、看一遍表情，再补发；最早一条拖过一天的，每天提醒负责人一次，发成功才算提醒过。
 * 哪一步出错都只写进返回的日志，不耽误后面的事。
 */
export async function catchUp({ store, collect, react, post, tell, now = new Date() }: CatchUp): Promise<Record<string, unknown>> {
  const log: Record<string, unknown> = {};
  const step = async (name: string, run: () => unknown) => {
    try {
      await run();
    } catch (e) {
      log[name] = (e as Error).message;
    }
  };
  await step('collect', collect);
  await step('react', async () => {
    const reacted = await react();
    if (reacted) log.reacted = reacted;
  });
  if (post) await step('flush', async () => {
    const why = await flush(store, post);
    const { unsent, since } = store.backlog();
    Object.assign(log, { unsent, ...(why && { why }) });
    const today = `unsent:${beijing(now.toISOString()).slice(0, 10)}`;
    if (!since || now.getTime() - Date.parse(since) < 86_400_000 || store.noticed(today)) return;
    await step('tell', async () => {
      await tell(`有 ${unsent} 条问答还没写进网站，最早的一条已经超过一天。原因：${why || '没有返回原因'}。内容都在这台电脑上，没有丢，会一直自动补到写进去为止。`, today);
      store.notice(today);
    });
  });
  return log;
}
