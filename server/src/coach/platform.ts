// 问答和反馈写到网站（issue #160）。先进本机的待发表再发，网站连不上时不丢，下次记问答或定时更新时补发。
// 网站按飞书消息编号去重，重复发只会更新同一条。
import { createApi } from '../v4/mcp.ts';
import type { Store } from './store.ts';

export type Post = (path: string, body: Record<string, unknown>) => Promise<unknown>;

export const postTo = ({ url, key }: { url: string; key: string }): Post => {
  const { api } = createApi({ base: url, key });
  return (path, body) => api('POST', path, body);
};

/** 按先后发，返回还剩几条没发出去的。连不上就停下等下次；网站明确拒收的记一次失败，接着发后面的 */
export async function flush(store: Store, post: Post): Promise<number> {
  const waiting = store.outbox();
  let left = waiting.length;
  for (const m of waiting) {
    try {
      await post(m.path, m.body);
      store.sent(m.id);
      left--;
    } catch (e) {
      if (/^连不上/.test((e as Error).message)) break;
      store.unsent(m.id);
    }
  }
  return left;
}
