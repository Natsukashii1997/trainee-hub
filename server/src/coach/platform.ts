// 问答和反馈写到网站（issue #160）。先进本机的待发表再发，网站连不上时不丢，下次记问答或定时更新时补发。
// 网站按编号去重，重复发只会更新同一条。
import { createApi } from '../v4/mcp.ts';
import type { Store } from './store.ts';

export type Post = (path: string, body: Record<string, unknown>) => Promise<unknown>;

export const postTo = ({ url, key }: { url: string; key: string }): Post => {
  const { api } = createApi({ base: url, key });
  return (path, body) => api('POST', path, body);
};

/** 内容有问题，再发一次也不会收的 */
const REFUSED = [400, 404, 409, 413, 422];

/** 按先后发。内容被拒收的记一次失败，接着发后面的；其余（连不上、密钥停用、网站出错）停下，恢复后从这一条接着发 */
export async function flush(store: Store, post: Post): Promise<void> {
  for (const m of store.outbox()) {
    try {
      await post(m.path, m.body);
      store.sent(m.id);
    } catch (e) {
      if (!REFUSED.includes(Number((e as { status?: number }).status))) return;
      store.unsent(m.id);
    }
  }
}
