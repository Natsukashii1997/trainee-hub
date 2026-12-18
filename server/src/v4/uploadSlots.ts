// 带文件包的请求（新建、发版本）同时最多几个（#111 审查 TH111-P2-04）：每个要整包读进内存，
// 10 MB 的 ZIP 在 base64、JSON、Buffer 之间要占几十 MB，并发不设上限会把进程撑大。
export const MAX_UPLOADS = 3;
let inUse = 0;

/** 占一个上传名额；满了返回 null。返回的函数归还名额，重复调用只算一次 */
export function takeUploadSlot(): (() => void) | null {
  if (inUse >= MAX_UPLOADS) return null;
  inUse++;
  let returned = false;
  return () => {
    if (returned) return;
    returned = true;
    inUse--;
  };
}
