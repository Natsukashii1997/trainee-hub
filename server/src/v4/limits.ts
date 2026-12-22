// 名额和限流（#111 审查 TH111-P2-04、#134）：服务器只有 2 GB 内存，大文件整个读进内存，不设上限几个请求就能撑满。
// 都记在进程内存里：只有一个后端进程，重启清零也没关系。

export type Slots = (owner: string) => (() => void) | null;

/** 同时最多 total 个，每人最多 each 个；满了返回 null。返回的函数归还名额，重复调用只算一次 */
export function createSlots(total: number, each: number): Slots {
  const held = new Map<string, number>();
  let inUse = 0;
  return owner => {
    const mine = held.get(owner) ?? 0;
    if (inUse >= total || mine >= each) return null;
    inUse++;
    held.set(owner, mine + 1);
    let returned = false;
    return () => {
      if (returned) return;
      returned = true;
      inUse--;
      const left = held.get(owner)! - 1;
      if (left) held.set(owner, left);
      else held.delete(owner);
    };
  };
}

/** 带文件包的请求（新建、发版本）：10 MB 的 ZIP 在 base64、JSON、Buffer 之间要占几十 MB。一个人占不满，别人总能传 */
export const MAX_UPLOADS = 3;
export const takeUploadSlot = createSlots(MAX_UPLOADS, MAX_UPLOADS - 1);

/** 发文件包和截图：对方收完或断开前，整个文件都留在内存里 */
export const MAX_SENDS = 12;
export const MAX_SENDS_EACH = 4;
export const takeSendSlot = createSlots(MAX_SENDS, MAX_SENDS_EACH);

/** 每个来源在一段时间里最多 max 次；超了返回 false。来源太多也拒绝，免得名单把内存撑大 */
export function createLimiter(max: number, windowMs: number, now = Date.now, maxSources = 10_000): (source: string) => boolean {
  let since = now();
  let counts = new Map<string, number>();
  return source => {
    if (now() - since >= windowMs) {
      since = now();
      counts = new Map();
    }
    const n = (counts.get(source) ?? 0) + 1;
    if (n > max || (n === 1 && counts.size >= maxSources)) return false;
    counts.set(source, n);
    return true;
  };
}
