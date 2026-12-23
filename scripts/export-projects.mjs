// 把 Mac 上 github-tidings 的榜单导出成一份 JSON，给发现页的 GitHub Tidings 用（issue #123、#144，docs/部署.md「GitHub 项目数据」）。
// 用法：node scripts/export-projects.mjs [--server]。--server 再传到服务器（连接配置和 scripts/deploy.sh 共用）。
// 只读 github-tidings 的数据，不改它；联网只取项目的头像和封面图。每天自动跑由 scripts/schedule.sh 装。
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { coverOf } from './covers.mjs';
import { HOME, ssh } from './server.mjs';

const OUT = join(HOME, 'projects.json');
const here = dirname(fileURLToPath(import.meta.url));
// 工作树里跑也要找到主仓库旁边的 github-tidings
const main = dirname(resolve(here, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: here, encoding: 'utf8' }).trim()));
const TIDINGS = process.env.TIDINGS_DIR ?? join(main, '../github-tidings');
if (!existsSync(join(TIDINGS, 'data'))) fail(`找不到 ${TIDINGS}/data，用 TIDINGS_DIR 指定 github-tidings 的位置`);
const DATA = join(TIDINGS, 'data');
const load = path => import(join(TIDINGS, path));
const { readLatestSnapshot, readJson, writeAtomic } = await load('src/store.js');
const { readProfile, shownGenerated } = await load('src/profiles/index.js');
const { dailySeries } = await load('src/web/project-card.js');
const { readSkillsBoard } = await load('src/boards/skills.js');
const { knownProjects } = await load('src/listed.js');
const { readCategories } = await load('src/categories/index.js');
const { mapLimit } = await load('src/map-limit.js');

/** 定时跑时日志里要看得出是哪一次 */
function log(message) {
  console.log(`${new Date().toISOString()} ${message}`);
}
function fail(message) {
  console.error(`${new Date().toISOString()} ${message}`);
  process.exit(1);
}
const AI = { codex: 'Codex', claude: 'Claude' };
/** 公司内的平台不放成人内容（#144）；榜单本身是客观排名，github-tidings 那边不动。没放进来的写进日志 */
const ADULT = /成人|(?<!未)成年|色情|情色|hentai|porn|nsfw/i;
const dropped = new Set();
/** 要取头像的作者（小写）→ GitHub 上的编号，不知道的为空；网站的编号记成 SITE */
const owners = new Map();
const SITE = 'site';
/** 历史榜里不是 GitHub 账号、但查过是谁家的来源 → 那家在 GitHub 上的编号（飞书、shadcn-ui、getsentry） */
const HOUSES = { 'open.feishu.cn': 54944174, shadcn: 139895814, sentry: 1396951 };

/** source 是 GitHub 的 作者/仓库，或 Skill 所在的网站；id 是仓库编号，不在 GitHub 上的没有。中文简介优先，没有就用原描述；不该放的返回空 */
function item(source, id, { description, ownerId, ...more } = {}) {
  const profile = id ? readProfile(DATA, id) : null;
  const g = shownGenerated(profile);
  const own = profile?.description || description || '';
  const uses = g?.use ?? [];
  if (ADULT.test([source, more.name, own, g?.line, g?.what, g?.tag, ...uses, ...(g?.scene ?? [])].join('\n'))) {
    dropped.add(source);
    return [];
  }
  const owner = source.split('/')[0].toLowerCase();
  if (id) owners.set(owner, ownerId ?? owners.get(owner));
  else if (HOUSES[owner] || !source.includes('/')) owners.set(owner, HOUSES[owner] ?? SITE);
  return [{
    source, line: g?.line || g?.what || own, intro: g?.what || own, uses: uses.slice(0, 3), kind: g?.type ?? '', ...more,
    // 2026-11-08 之前的没记是哪个 AI 写的，照实写「AI」
    ai: g?.line || g?.what ? { by: AI[g.ai?.by] ?? g.ai?.by ?? 'AI', at: g.ai?.at ?? g.at } : null,
  }];
}

const boards = [];
for (const id of ['d7', 'd30']) {
  const s = readLatestSnapshot(DATA, id);
  if (!s) continue;
  boards.push({
    id, day: s.statDay, items: s.entries.flatMap(e => {
      const read = name => e.evidence?.[name] && readJson(join(DATA, e.evidence[name].path));
      const weeks = read('history');
      return item(e.fullName, e.projectId, { ownerId: read('project')?.owner?.id, gain: e.gain, stars: e.total, daily: weeks ? dailySeries(weeks, s.statDay) : [] });
    }),
  });
}

// 历史榜：skills.sh 的累计安装量，同一来源的 Skill 合成一行。项目编号先从本地有数字的项目里找，再从归类记录里找
const skills = readSkillsBoard(DATA);
if (skills?.entries.length) {
  const known = new Map([...knownProjects(DATA).values()].map(p => [p.fullName.toLowerCase(), p]));
  const category = readCategories(DATA).get;
  boards.push({
    id: 'skills', day: skills.day, items: skills.entries.flatMap(e => {
      const p = e.repo && (known.get(e.repo.toLowerCase()) ?? category({ fullName: e.repo }));
      return item(e.source, p?.id, { ownerId: p?.ownerId, name: e.skill, installs: e.installs, skills: e.count });
    }),
  });
}

const db = new DatabaseSync(join(DATA, 'center.db'), { readOnly: true });
const picks = db.prepare(`select p.project_id as id, p.full_name as repo, t.name as tag, o.total, o.owner_id, o.updated_at from picks p join pick_tags t on t.id = p.tag_id
  left join pick_pool o on o.project_id = p.project_id order by t.sort, t.id, p.slot`).all();
db.close();
if (picks.length) {
  const trend = recentTotals();
  const last = picks.map(p => p.updated_at ?? '').sort().at(-1);
  if (last) {
    boards.push({
      id: 'picks', day: new Date(Date.parse(last) + 8 * 3600e3).toISOString().slice(0, 10),
      items: picks.flatMap(p => item(p.repo, p.id, { ownerId: p.owner_id, stars: p.total, group: p.tag, ...trend(p.id) })),
    });
  }
}
if (!boards.some(b => b.items.length)) fail('github-tidings 里没有榜单，没有导出');

/**
 * 精选没有官方的每日新增，用每天存下的「全站 Star 前 100」相减：最多 30 天，从早到晚。
 * 中间缺几天的，把这几天的增量摊平。最近一天不在前 100 的没有走势：停在以前某天的数不能当成最近的
 */
function recentTotals() {
  const DAY = 864e5;
  const dir = join(DATA, 'snapshots/history');
  const files = existsSync(dir) ? readdirSync(dir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort() : [];
  const at = f => Date.parse(f.slice(0, 10));
  const days = files.filter(f => at(f) >= at(files.at(-1)) - 30 * DAY).map(f => ({ at: at(f), totals: new Map(readJson(join(dir, f)).entries.map(e => [e.id, e.total])) }));
  return id => {
    const known = days.filter(d => d.totals.has(id));
    if (known.at(-1) !== days.at(-1)) return { daily: [], gain: null };
    const daily = known.slice(1).flatMap((d, i) => {
      const n = (d.at - known[i].at) / DAY;
      return Array(n).fill(Math.round((d.totals.get(id) - known[i].totals.get(id)) / n));
    });
    return { daily, gain: daily.length ? known.at(-1).totals.get(id) - known[0].totals.get(id) : null };
  };
}

/** 定时任务里没有终端的代理变量（全局坑 G-19），直连 github.com 又时断时续：跟着系统设置里的代理走 */
function followSystemProxy() {
  let set;
  try {
    set = execFileSync('/usr/sbin/scutil', ['--proxy'], { encoding: 'utf8' });
  } catch {
    return; // 不是 Mac
  }
  const of = key => set.match(new RegExp(`\\b${key} : (\\S+)`))?.[1];
  if (of('HTTPSEnable') === '1') http.setGlobalProxyFromEnv?.({ HTTPS_PROXY: `http://${of('HTTPSProxy')}:${of('HTTPSPort')}` });
}
followSystemProxy();

/** 网站图标的地址是别人网页里写的，不让它指到本机的服务上：每跳一步都要是 https */
async function get(url, hops = 5) {
  if (!url.startsWith('https://')) throw new Error(`不是 https：${url}`);
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(25_000), headers: { 'user-agent': 'Mozilla/5.0' } });
  const to = res.status > 300 && res.status < 400 && res.headers.get('location');
  if (to && hops) return get(new URL(to, url).href, hops - 1);
  if (!res.ok) throw new Error(`${url} 返回 ${res.status}`);
  return res;
}
/** 头像站只认编号；本地没有编号的去 GitHub 问一次（不登录每小时 60 次） */
async function avatarUrl(owner, size) {
  const id = owners.get(owner) ?? (await (await get(`https://api.github.com/users/${owner}`)).json()).id;
  return `https://avatars.githubusercontent.com/u/${id}?s=${size}&v=4`;
}
/** 网站的图标：首页里写明的，挑够清楚的里面最小的；没写就试给苹果设备用的那张 */
async function siteIcon(host) {
  const page = await get(`https://${host}/`);
  const icons = ((await page.text()).match(/<link\b[^>]*>/gi) ?? []).flatMap(tag => {
    const href = /\brel=["'][^"']*icon/i.test(tag) && tag.match(/\bhref=["']([^"']+)/i)?.[1];
    const size = Number(tag.match(/\bsizes=["'](\d+)/i)?.[1] ?? (/apple/i.test(tag) ? 180 : 0));
    return href && size >= 96 ? [{ href, size }] : [];
  }).sort((a, b) => a.size - b.size);
  return new URL(icons[0]?.href ?? '/apple-touch-icon.png', page.url).href;
}

/** 上一次导出的。坏了就当没有，不然以后每次都卡在这里 */
let before = {};
try {
  before = readJson(OUT) ?? {};
} catch (e) {
  log(`上一次导出的读不出来，头像和封面全部重取：${e.message}`);
}
/** 平台给出去的图只有这三种（server/src/v4/exampleImage.ts） */
const PICTURE = /^(\x89PNG|\xff\xd8\xff|RIFF.{4}WEBP)/s;
/** 头像由平台自己给，免得看的人连不上 GitHub。每次都重取，这次没取到的用上一次的，还没有就空着；没有编号的取到过就不再问 */
async function avatars() {
  const old = before.avatars ?? {};
  const missed = [];
  const got = await mapLimit([...owners], 8, async ([owner, id]) => {
    if (!id && old[owner]) return [owner, old[owner]];
    try {
      const image = Buffer.from(await (await get(id === SITE ? await siteIcon(owner) : await avatarUrl(owner, 176))).arrayBuffer());
      if (!PICTURE.test(image.toString('latin1', 0, 12))) throw new Error('取到的不是图片');
      return [owner, image.toString('base64')];
    } catch (e) {
      missed.push(`${owner}（${e.message}）`);
      return [owner, old[owner]];
    }
  });
  log(`头像 ${owners.size} 个${missed.length ? `，这次没取到 ${missed.length} 个：${missed.slice(0, 3).join('、')}` : ''}`);
  return Object.fromEntries(got.filter(([, image]) => image));
}

/** 精选卡片的封面。一周内取过的接着用，covers.mjs 改过就全部重取；没取到的用上一次的，还没有就空着（页面上用头像顶） */
async function covers() {
  const old = before.covers ?? {};
  const rule = createHash('sha1').update(readFileSync(join(here, 'covers.mjs'))).digest('hex').slice(0, 12);
  const sources = [...new Set(boards.find(b => b.id === 'picks')?.items.map(i => i.source))];
  const missed = [];
  let fresh = 0;
  const got = await mapLimit(sources, 4, async source => {
    const kept = old[source];
    if (kept?.rule === rule && Date.now() - Date.parse(kept.at) < 7 * 864e5) return [source, kept];
    try {
      const cover = await coverOf(source, () => avatarUrl(source.split('/')[0].toLowerCase(), 460), get);
      fresh += 1;
      return [source, { ...cover, rule, at: new Date().toISOString() }];
    } catch (e) {
      missed.push(`${source}（${e.message.split('\n')[0]}）`);
      return [source, kept];
    }
  });
  log(`封面 ${sources.length} 张，新取 ${fresh} 张${missed.length ? `，没取到 ${missed.length} 张：${missed.slice(0, 3).join('、')}` : ''}`);
  return Object.fromEntries(got.filter(([, cover]) => cover));
}

const content = { boards, avatars: await avatars(), covers: await covers() };
writeAtomic(OUT, JSON.stringify(content));
log(`已导出 ${OUT}：${boards.map(b => `${b.id} ${b.day} ${b.items.length} 个`).join('，')}${dropped.size ? `；没放成人内容 ${dropped.size} 个：${[...dropped].join('、')}` : ''}`);

if (process.argv.includes('--server')) {
  const dest = '/srv/trainee-hub/shared/projects.json';
  try {
    ssh(`umask 022; cat > ${dest}.$$ && mv ${dest}.$$ ${dest} || { rm -f ${dest}.$$; exit 1; }`, { input: readFileSync(OUT) });
  } catch (e) {
    fail(e.message);
  }
  log('已传到服务器');
}
