// 更新机械邪龙兽的知识库索引。由 launchd 定时跑，也可以手动跑：COACH_HOME=… node sync.ts
import { credentialsOf, loadConfig } from './config.ts';
import { createCoachIm } from './im.ts';
import { type Index, loadIndex, openKb, saveIndex, sync } from './kb.ts';
import { catchUp, postTo } from './platform.ts';
import { ccHistory, collect } from './record.ts';
import { openStore } from './store.ts';

const home = process.env.COACH_HOME ?? '';
if (!home) throw new Error('缺环境变量 COACH_HOME');
const config = loadConfig(home);
let old: Index | null = null;
try {
  old = loadIndex(home);
} catch { /* 第一次跑，没有旧的 */ }
const started = Date.now();
const log = (more: object) => console.log(JSON.stringify({ at: new Date().toISOString(), ...more }));

// 放在前面：知识库更新失败也不耽误问答补进网站
const store = openStore(home);
const im = createCoachIm(credentialsOf(config), () => ({ ids: [], text: '' }));
log(await catchUp({
  store, collect: () => { if (old) collect(store, ccHistory(config), () => old, Boolean(config.platform)); },
  post: config.platform && postTo(config.platform), tell: (text, key) => im.send(config.ownerChat, text, key),
}));

const index = await sync({ ...config, ...openKb(credentialsOf(config)), old });
saveIndex(home, index);
log({ seconds: Math.round((Date.now() - started) / 1000), docs: index.docs.length, chars: index.docs.reduce((n, d) => n + d.body.length, 0), failed: index.failed });
