// 这一轮是哪条飞书消息触发的（issue #164）。CC Connect 只告诉执行端是哪个会话、谁在问，不给消息编号；
// 但它的日志（INFO 级）每收到一条都写编号，话题里的也写。这里挑出可能的几条，再由 im.ts 取回来和这一问的原文比对，对得上才认。
// 只看先后不够：答题时又来的消息、命令、撤回的、排队的都会混进来。
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { CoachConfig } from './config.ts';
import type { Asked, Caller } from './im.ts';
import type { History } from './record.ts';

/** 日志只看最后这么多，够装下几千条消息 */
const TAIL = 1_000_000;
/** CC Connect 最多排 5 条，再宽一点；等得再久也不过几分钟 */
const MOST = 10;
const WAIT = 600_000;

/** 这一问开始之前收到的、可能就是它的几条，新的在前 */
export function ccTurn({ ccConfig }: Pick<CoachConfig, 'ccConfig'>, history: History): (caller: Caller) => Asked {
  const file = join(dirname(ccConfig), 'logs/cc-connect.log');
  return ({ chat, user }) => {
    const q = history.asking(chat, user);
    if (!q) return { ids: [], text: '' };
    const fd = openSync(file, 'r');
    try {
      const { size } = fstatSync(fd);
      const tail = Buffer.alloc(Math.min(size, TAIL));
      readSync(fd, tail, 0, tail.length, size - tail.length);
      const ids: string[] = [];
      // 编号和会话写在用户名前面，用户名里带什么都冒充不了
      for (const [, time, id, session] of tail.toString().matchAll(/^time=(\S+) level=INFO msg="message received" platform=\S+ msg_id=(\S+) session=(\S+) /gm)) {
        const early = q.at - Date.parse(time);
        if (session === `feishu:${chat}:${user}` && early > -1000 && early < WAIT) ids.unshift(id);
      }
      return { ids: ids.slice(0, MOST), text: q.text };
    } finally {
      closeSync(fd);
    }
  };
}
