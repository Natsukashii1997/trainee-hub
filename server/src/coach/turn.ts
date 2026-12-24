// 这一轮是哪条飞书消息触发的（issue #160 的后续）。CC Connect 只告诉执行端是哪个会话、谁在问，不给消息编号，
// 但它的日志（INFO 级）每收到一条消息都写编号，排队和轮到时也各写一行，顺着走一遍就知道正在答的是哪条。
// 按编号认，话题里的消息也认得准；只查「他最近发的一条」会漏掉话题里的，认到别的消息上。
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { CoachConfig } from './config.ts';
import type { Caller } from './im.ts';
import type { History } from './record.ts';

/** 日志只看最后这么多，够装下几千条消息 */
const TAIL = 1_000_000;

/** 按 CC Connect 1.5.5 的写法（core/engine.go）：正忙时来的消息排队，先来先答；remaining_queue 是取走一条之后还剩几条 */
export function currentMessage(log: string, key: string): { id: string; at: number } {
  let now = { id: '', at: NaN };
  let before = now;
  let queue: string[] = [];
  for (const line of log.split('\n')) {
    const [, time, event] = /^time=(\S+) level=INFO msg="([^"]*)"/.exec(line) ?? [];
    const field = (name: string) => new RegExp(` ${name}=(\\S+)`).exec(line)?.[1] ?? '';
    if (!event || field('session') !== key) continue;
    if (event === 'message received') {
      before = now;
      now = { id: field('msg_id'), at: Date.parse(time) };
    } else if (event === 'message queued for busy session') {
      queue.push(now.id);
      now = before;
    } else if (event === 'processing queued message') {
      // 排太久被丢掉的在队头，按剩余条数对齐
      const left = field('remaining_queue');
      if (left) queue = queue.slice(-(Number(left) + 1));
      now = { id: queue.shift() ?? '', at: Date.parse(time) };
    }
  }
  return now;
}

/** 正在答的那条消息的编号；认不准就是空。定时任务触发的没有飞书消息，靠和会话记录里这一问的开始时间对一下认出来 */
export function ccTurn({ ccConfig }: Pick<CoachConfig, 'ccConfig'>, history: History) {
  const file = join(dirname(ccConfig), 'logs/cc-connect.log');
  return ({ chat, user }: Caller): string => {
    const fd = openSync(file, 'r');
    try {
      const { size } = fstatSync(fd);
      const tail = Buffer.alloc(Math.min(size, TAIL));
      readSync(fd, tail, 0, tail.length, size - tail.length);
      const { id, at } = currentMessage(tail.toString(), `feishu:${chat}:${user}`);
      return Math.abs(history.asking(chat, user) - at) < 60_000 ? id : '';
    } finally {
      closeSync(fd);
    }
  };
}
