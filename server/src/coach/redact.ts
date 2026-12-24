// 把执行端登录账号的邮箱和用户名从文字里抹掉（issue #160）。启动脚本 claude.mjs 抹发出去的，mcp.ts 抹要存下来的，用的是同一份。
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

/** file 是 Claude Code 的 .claude.json。它随时可能正被改写，多读几次；一直读不了就抛错，不带着没抹的内容往下走 */
export async function redactor(file: string): Promise<(text: string) => string> {
  for (let tried = 1; ; tried++) {
    try {
      const account = String(JSON.parse(readFileSync(file, 'utf8')).oauthAccount?.emailAddress ?? '');
      const name = account.split('@')[0];
      const secrets = [account, name.length >= 6 ? name : ''].filter(Boolean).map(s => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'));
      return text => secrets.reduce((s, re) => s.replace(re, '（已隐去）'), text);
    } catch {
      if (tried === 5) throw new Error('读不了执行端的登录信息，没法保证不带出邮箱，这次不启动');
      await sleep(100);
    }
  }
}
