// 机械邪龙兽的定时任务，launchd 每两分钟跑一次：补发问答、看最近一天回答上的表情；隔两小时更新一次知识库，顺带看最近七天的表情。
// 手动马上更新知识库：COACH_HOME=… node sync.ts --now
import { credentialsOf, loadConfig } from './config.ts';
import { createCoachIm } from './im.ts';
import { type Index, loadIndex, openKb, saveIndex, sync } from './kb.ts';
import { catchUp, postTo } from './platform.ts';
import { ccHistory, collect } from './record.ts';
import { readReactions } from './reactions.ts';
import { openStore } from './store.ts';
import { createApi } from '../v4/mcp.ts';

const EVERY = 2 * 3_600_000;
/** 一次都没成过时机器人没有资料可查，隔这么久就再试 */
const RETRY = 600_000;

const home = process.env.COACH_HOME ?? '';
if (!home) throw new Error('缺环境变量 COACH_HOME');
const config = loadConfig(home);
let old: Index | null = null;
try {
  old = loadIndex(home);
} catch { /* 第一次跑，没有旧的 */ }
const started = Date.now();
const log = (more: object) => console.log(JSON.stringify({ at: new Date().toISOString(), ...more }));

const store = openStore(home);
// 按上次开始的时间算，失败了也等下一轮，不会每两分钟重来一遍
const due = process.argv.includes('--now') || started - Number(store.meta('kb_at')) >= (old ? EVERY : RETRY);
const im = createCoachIm(credentialsOf(config), () => ({ ids: [], text: '' }));
const did = await catchUp({
  store, collect: () => { if (old) collect(store, ccHistory(config), () => old, Boolean(config.platform)); }, react: () => readReactions(store, im, Boolean(config.platform), due ? 7 : 1),
  post: config.platform && postTo(config.platform), tell: (text, key) => im.send(config.ownerChat, text, key),
});
// 没事就不写日志，不然一天七百多行
if (Object.entries(did).some(([k, v]) => k !== 'unsent' || v)) log(did);

if (due) {
  store.setMeta('kb_at', String(started));
  if (config.platform) {
    // 上传 Prompt 时给模型挑的用途标签；取不到就用上次的
    await createApi({ base: config.platform.url, key: config.platform.key }).api('GET', '/tags').then(r => store.setMeta('tags', JSON.stringify(r.tags)), (e: Error) => log({ tags: e.message }));
  }
  const index = await sync({ ...config, ...openKb(credentialsOf(config)), old });
  saveIndex(home, index);
  log({ seconds: Math.round((Date.now() - started) / 1000), docs: index.docs.length, chars: index.docs.reduce((n, d) => n + d.body.length, 0), failed: index.failed });
}
