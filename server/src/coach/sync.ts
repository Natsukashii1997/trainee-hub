// 更新机械邪龙兽的知识库索引。由 launchd 定时跑，也可以手动跑：COACH_HOME=… node sync.ts
import { credentialsOf, loadConfig } from './config.ts';
import { type Index, loadIndex, openKb, saveIndex, sync } from './kb.ts';
import { flush, postTo } from './platform.ts';
import { openStore } from './store.ts';

const home = process.env.COACH_HOME ?? '';
if (!home) throw new Error('缺环境变量 COACH_HOME');
const config = loadConfig(home);
let old: Index | null = null;
try {
  old = loadIndex(home);
} catch { /* 第一次跑，没有旧的 */ }
// 网站之前没连上时攒下的问答，先补发
if (config.platform) {
  const left = await flush(openStore(home), postTo(config.platform));
  if (left) console.log(JSON.stringify({ at: new Date().toISOString(), unsent: left }));
}
const started = Date.now();
const index = await sync({ ...config, ...openKb(credentialsOf(config)), old });
saveIndex(home, index);
console.log(JSON.stringify({ at: index.syncedAt, seconds: Math.round((Date.now() - started) / 1000), docs: index.docs.length, chars: index.docs.reduce((n, d) => n + d.body.length, 0), failed: index.failed }));
