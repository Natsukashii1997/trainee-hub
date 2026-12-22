// 通知原作者（PRD v4.0 第 5.6 节，issue #136）：定时问平台有谁要通知，用亚古兽发飞书私信，发成功才回报。
// 跟着 MCP 进程跑（mcp.ts），默认关着：设 TRAINEE_HUB_NOTIFY=1 才发。
import { ImError, type ImClient } from './feishuIm.ts';

export const NOTIFY_EVERY_MS = 5 * 60_000;

export interface PendingNotice { resourceId: string; title: string; authorId: string; collectorName: string; url: string }
export interface NotifierDeps {
  list(): Promise<PendingNotice[]>;
  /** 告诉平台这条通知过了 */
  done(resourceId: string): Promise<void>;
  /** 告诉平台这个人发不到，平台一天内不再给出这条，免得占住后面的 */
  failed(resourceId: string): Promise<void>;
  im: Pick<ImClient, 'notify'>;
  log(line: string): void;
}

/** 返回跑一轮的函数；上一轮没跑完时再叫，不重叠 */
export function createNotifier({ list, done, failed, im, log }: NotifierDeps) {
  /** 发出去了但没回报成功的：下一轮只补回报，不再发一遍 */
  const sent = new Set<string>();
  let running = false;

  async function one(n: PendingNotice) {
    if (!sent.has(n.resourceId)) {
      try {
        await im.notify(n.authorId, n.resourceId, n);
      } catch (e) {
        log(`没通知到「${n.title}」的原作者：${(e as Error).message}`);
        if (e instanceof ImError && e.lasting) await failed(n.resourceId);
        return;
      }
      sent.add(n.resourceId);
    }
    await done(n.resourceId);
    sent.delete(n.resourceId);
  }

  return async function tick(): Promise<void> {
    if (running) return;
    running = true;
    try {
      for (const n of await list()) {
        try {
          await one(n);
        } catch (e) {
          log(`「${n.title}」的通知结果没回报成功，稍后再报：${(e as Error).message}`);
        }
      }
    } catch (e) {
      log(`取待通知列表失败：${(e as Error).message}`);
    } finally {
      running = false;
    }
  };
}
