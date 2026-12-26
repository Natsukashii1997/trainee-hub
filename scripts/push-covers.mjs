// 精选卡片的封面图（issue #216）：取数和出榜都在服务器上，只有封面要用 Mac 自带的 sips 处理（covers.mjs），所以在这里做好了传过去。
// 用法：node scripts/push-covers.mjs。看服务器上现在精选是哪些项目，缺的、放了一周的重取，有变化才传。没传到时页面上用作者头像顶着。
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { coverOf } from './covers.mjs';
import { followSystemProxy, get } from './net.mjs';
import { HOME, ssh } from './server.mjs';

const REMOTE = '/var/lib/trainee-hub';
const LOCAL = join(HOME, 'covers.json');
const WEEK = 7 * 864e5;
const log = message => console.log(`${new Date().toISOString()} ${message}`);

/** kept 是手上有的封面；返回这次该有的，和没取到的原因。没取到的先用旧的 */
export async function coversFor(sources, kept, { rule, make, now = Date.now }) {
  const covers = {};
  const missed = [];
  let fresh = 0;
  for (const source of sources) {
    const old = kept[source];
    if (old) covers[source] = old;
    if (old?.rule === rule && now() - Date.parse(old.at) < WEEK) continue;
    try {
      covers[source] = { ...await make(source), rule, at: new Date(now()).toISOString() };
      fresh += 1;
    } catch (e) {
      missed.push(`${source}（${e.message.split('\n')[0]}）`);
    }
  }
  return { covers, missed, fresh };
}

async function main() {
  const listed = ssh(`[ ! -f ${REMOTE}/projects.json ] || /opt/node24/bin/node -e 'const b = JSON.parse(require("fs").readFileSync("${REMOTE}/projects.json", "utf8")).boards.find(b => b.id === "picks"); console.log(JSON.stringify([...new Set((b?.items ?? []).map(i => i.source))]))'; sha256sum ${REMOTE}/covers.json 2>/dev/null || true`);
  const [first = '', second = ''] = String(listed).trim().split('\n');
  const sources = first.startsWith('[') ? JSON.parse(first) : [];
  if (!sources.length) return log('服务器上还没有精选，不用做封面');
  followSystemProxy();
  // 第一次用以前导出的那份里的，不用全部重取
  const kept = existsSync(LOCAL) ? JSON.parse(readFileSync(LOCAL, 'utf8')) : JSON.parse(readFileSync(join(HOME, 'projects.json'), 'utf8')).covers ?? {};
  const rule = createHash('sha1').update(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'covers.mjs'))).digest('hex').slice(0, 12);
  const { covers, missed, fresh } = await coversFor(sources, kept, { rule, make: source => coverOf(source, () => `https://github.com/${source.split('/')[0]}.png?size=460`, get) });
  const text = JSON.stringify(covers);
  writeFileSync(`${LOCAL}.part`, text);
  renameSync(`${LOCAL}.part`, LOCAL);
  log(`封面 ${sources.length} 张，新取 ${fresh} 张${missed.length ? `，没取到 ${missed.length} 张：${missed.slice(0, 3).join('、')}` : ''}`);
  if (second.startsWith(createHash('sha256').update(text).digest('hex'))) return;
  ssh(`umask 022; cat > ${REMOTE}/covers.json.part && mv ${REMOTE}/covers.json.part ${REMOTE}/covers.json`, { input: text });
  log('已传到服务器');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(e => {
    log(e.message);
    process.exitCode = 1;
  });
}
