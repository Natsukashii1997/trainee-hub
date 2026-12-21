// 把 Mac 上 github-tidings 的榜单导出成一份 JSON，给发现页的 GitHub 项目用（issue #123，docs/部署.md「GitHub 项目数据」）。
// 用法：node scripts/export-projects.mjs [--server]。--server 再传到服务器（连接配置和 scripts/deploy.sh 共用）。
// 只读 github-tidings 的数据，不改它；不联网取数。每天自动跑由 scripts/schedule-projects.sh 装。
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const HOME = process.env.TRAINEE_HUB_HOME ?? join(homedir(), 'Library/Application Support/trainee-hub');
const OUT = join(HOME, 'projects.json');
const here = dirname(fileURLToPath(import.meta.url));
// 工作树里跑也要找到主仓库旁边的 github-tidings
const main = dirname(resolve(here, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: here, encoding: 'utf8' }).trim()));
const TIDINGS = process.env.TIDINGS_DIR ?? join(main, '../github-tidings');
if (!existsSync(join(TIDINGS, 'data'))) fail(`找不到 ${TIDINGS}/data，用 TIDINGS_DIR 指定 github-tidings 的位置`);
const DATA = join(TIDINGS, 'data');
const { readLatestSnapshot, readJson } = await import(join(TIDINGS, 'src/store.js'));
const { readProfile, shownGenerated } = await import(join(TIDINGS, 'src/profiles/index.js'));

/** 定时跑时日志里要看得出是哪一次 */
function log(message) {
  console.log(`${new Date().toISOString()} ${message}`);
}
function fail(message) {
  console.error(`${new Date().toISOString()} ${message}`);
  process.exit(1);
}
const AI = { codex: 'Codex', claude: 'Claude' };

/** 中文简介优先，没有就用 GitHub 上的原描述 */
function item(repo, id, more) {
  const profile = readProfile(DATA, id);
  const g = shownGenerated(profile);
  const intro = g?.what || g?.line || '';
  return {
    repo, intro: intro || profile?.description || more.description || '', lang: more.lang ?? '', stars: more.stars ?? null, gain: more.gain ?? null, heat: more.heat ?? null,
    group: more.group ?? '', ai: intro && g.ai?.by ? { by: AI[g.ai.by] ?? g.ai.by, at: g.ai.at ?? g.at } : null,
  };
}

const boards = [];
for (const id of ['d1', 'd7', 'd30']) {
  const s = readLatestSnapshot(DATA, id);
  if (!s) continue;
  boards.push({
    id, day: s.statDay, items: s.entries.map(e => {
      const raw = e.evidence?.project ? readJson(join(DATA, e.evidence.project.path)) : null;
      return item(e.fullName, e.projectId, { gain: e.gain, stars: e.total, lang: raw?.language, description: raw?.description });
    }),
  });
}
const hot = readLatestSnapshot(DATA, 'hot');
if (hot) boards.push({ id: 'hot', day: hot.statDay, items: hot.entries.slice(0, 20).map(e => item(e.repo, e.id, { heat: e.heat, stars: e.total, description: e.description })) });

const db = new DatabaseSync(join(DATA, 'center.db'), { readOnly: true });
const picks = db.prepare(`select p.project_id as id, p.full_name as repo, t.name as tag, o.total, o.updated_at from picks p join pick_tags t on t.id = p.tag_id
  left join pick_pool o on o.project_id = p.project_id order by t.sort, t.id, p.slot`).all();
db.close();
if (picks.length) {
  const last = picks.map(p => p.updated_at ?? '').sort().at(-1);
  if (last) boards.push({ id: 'picks', day: new Date(Date.parse(last) + 8 * 3600e3).toISOString().slice(0, 10), items: picks.map(p => item(p.repo, p.id, { stars: p.total, group: p.tag })) });
}
if (!boards.length) fail('github-tidings 里没有榜单，没有导出');

mkdirSync(HOME, { recursive: true });
writeFileSync(`${OUT}.part`, JSON.stringify({ boards }));
renameSync(`${OUT}.part`, OUT);
log(`已导出 ${OUT}：${boards.map(b => `${b.id} ${b.day} ${b.items.length} 个`).join('，')}`);

if (process.argv.includes('--server')) {
  const conf = Object.fromEntries(readFileSync(join(HOME, 'deploy.env'), 'utf8').split('\n').flatMap(l => {
    const m = l.match(/^(\w+)=["']?(.*?)["']?$/);
    return m ? [[m[1], m[2].replace(/^(~|\$HOME)(?=\/)/, homedir())]] : [];
  }));
  if (!conf.DEPLOY_SSH || !conf.DEPLOY_KEY) fail('deploy.env 里缺 DEPLOY_SSH 或 DEPLOY_KEY');
  const dest = '/srv/trainee-hub/shared/projects.json';
  execFileSync('ssh', ['-i', conf.DEPLOY_KEY, '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', conf.DEPLOY_SSH,
    `umask 022 && cat > ${dest}.part && mv ${dest}.part ${dest}`], { input: readFileSync(OUT), stdio: ['pipe', 'inherit', 'inherit'] });
  log('已传到服务器');
}
