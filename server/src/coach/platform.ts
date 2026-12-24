// 问答和反馈写到网站（issue #160）。先进本机的待发表再发，网站连不上时不丢，下次记问答或定时更新时补发。
// 网站按编号去重，重复发只会更新同一条。
import { createApi } from '../v4/mcp.ts';
import { beijing } from './render.ts';
import type { Store } from './store.ts';

export type Post = (path: string, body: Record<string, unknown>) => Promise<unknown>;

export const postTo = ({ url, key }: { url: string; key: string }): Post => {
  const { api } = createApi({ base: url, key });
  return (path, body) => api('POST', path, body);
};

/** 内容有问题，再发一次也不会收的 */
const REFUSED = [400, 404, 409, 413, 422];

/**
 * 按先后发。连不上、密钥停用就停下，恢复后从这一条接着发。
 * 内容被拒收的记一次失败；网站对某一条报 5xx，先跳过它发后面的：后面有发成功的，说明网站是好的、是这一条有问题，也记一次失败；
 * 后面的也都报错，就是网站坏了，不记。前面那条没发出去的，同一问的反馈跟着等。
 */
export async function flush(store: Store, post: Post): Promise<void> {
  const held = new Set<unknown>();
  const broken: number[] = [];
  let sent = false;
  for (const m of store.outbox()) {
    if (held.has(m.body.externalId)) continue;
    try {
      await post(m.path, m.body);
      store.sent(m.id);
      sent = true;
    } catch (e) {
      const { status = 0 } = e as { status?: number };
      if (REFUSED.includes(status)) store.unsent(m.id);
      else if (status >= 500) broken.push(m.id);
      else break;
      held.add(m.body.externalId);
    }
  }
  if (sent) for (const id of broken) store.unsent(id);
}

/** 写不进网站时提醒负责人：拖过一天的每天说一次，网站不收的每条说一次。发成功才算提醒过 */
export async function remind(store: Store, tell: (text: string, key: string) => Promise<void>, now = new Date()): Promise<void> {
  const { unsent, since, refused } = store.trouble();
  const notices = refused.map(r => ({
    key: `refused:${r.externalId}`,
    text: `网站一直不收这条问答（或它的反馈），已经不再自动重发，也没有挡住后面的：「${r.question}」。内容还在这台电脑上，需要查一下原因。`,
  }));
  if (since && now.getTime() - Date.parse(since) > 86_400_000) {
    notices.push({ key: `unsent:${beijing(now.toISOString()).slice(0, 10)}`, text: `有 ${unsent} 条问答没写进网站，最早的一条已经超过一天。可能是网站连不上、密钥停用或网站出错。内容都在这台电脑上，没有丢，恢复后会自动补上。` });
  }
  for (const { key, text } of notices) {
    if (store.noticed(key)) continue;
    await tell(text, key);
    store.notice(key);
  }
}
