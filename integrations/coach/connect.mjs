// 把机械邪龙兽接到网站：问答自动写进去，还能搜网站、收录引用的消息（issue #160）。
//   1. node integrations/coach/connect.mjs [网站地址]，它会等着
//   2. 登录网站，管理页「Agent 密钥」生成一把，名字填「机械邪龙兽」，用途选「飞书 Agent」，点复制
// 先跑命令再复制密钥：反过来的话，复制命令会把密钥从剪贴板里顶掉。密钥从剪贴板读，不用打出来，也不会显示；先试连，成功才存进 config.json（只有本人能读），存完清空剪贴板。
// 地址默认走 AI 助手常驻的那条 SSH 隧道；对公网开放后换成正式网址再跑一次。
import { execFileSync } from 'node:child_process';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const url = (process.argv[2] ?? 'http://127.0.0.1:5331').replace(/\/$/, '');
const file = join(process.env.COACH_HOME ?? join(homedir(), 'Library/Application Support/trainee-hub/coach'), 'config.json');
const stop = message => {
  console.error(message);
  process.exit(1);
};
const copied = () => {
  const text = execFileSync('pbpaste', { encoding: 'utf8' }).trim();
  return /^th_agent_[\w-]{20,}$/.test(text) ? text : '';
};
let key = copied();
if (!key) console.log('在等密钥：到网站管理页「Agent 密钥」那里点复制就行，不用粘贴到这里（最多等 10 分钟）');
for (const until = Date.now() + 600_000; !key && Date.now() < until; key = copied()) await sleep(500);
if (!key) stop('10 分钟没等到密钥，没有保存。重跑这条命令再复制');
const res = await fetch(`${url}/api/v4/agent/search?q=${encodeURIComponent('测试')}`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
if (!res) stop(`连不上 ${url}`);
if (res.status === 401) stop('网站不认这把密钥：可能复制漏了，或者已经停用');
if (res.status === 403) stop('这把密钥的用途不对，要选「飞书 Agent」');
if (!res.ok) stop(`网站返回 ${res.status}，没有保存`);
const config = JSON.parse(readFileSync(file, 'utf8'));
writeFileSync(`${file}.new`, `${JSON.stringify({ ...config, platform: { url, key } }, null, 2)}\n`, { mode: 0o600 });
renameSync(`${file}.new`, file);
execFileSync('pbcopy', { input: '' });
console.log('接好了，剪贴板已清空。到飞书里给机械邪龙兽发 /new，之后的问答会自动写进网站');
