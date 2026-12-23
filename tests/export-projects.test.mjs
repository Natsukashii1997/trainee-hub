// scripts/export-projects.mjs：拿一份仿的 github-tidings（只有脚本用到的那几个函数和数据）整个跑一遍，看导出的文件。
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { toBmp } from '../scripts/covers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../scripts/export-projects.mjs');
const run = promisify(execFile);

const CODE = {
  'src/store.js': `
    import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
    import { dirname, join } from 'node:path';
    export const readJson = p => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
    export const writeAtomic = (p, text) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); };
    export function readLatestSnapshot(data, board) {
      const dir = join(data, 'snapshots', board);
      return existsSync(dir) ? readJson(join(dir, readdirSync(dir).sort().at(-1))) : null;
    }`,
  'src/profiles/index.js': `
    import { join } from 'node:path';
    import { readJson } from '../store.js';
    export const readProfile = (data, id) => readJson(join(data, 'profiles', id + '.json'));
    export const shownGenerated = p => p?.generated ?? null;`,
  'src/web/project-card.js': 'export const dailySeries = (weeks, day) => [day, ...weeks];',
  'src/boards/skills.js': `
    import { join } from 'node:path';
    import { readJson } from '../store.js';
    export const readSkillsBoard = data => readJson(join(data, 'skills.json'));`,
  'src/listed.js': `export const knownProjects = () => new Map([[3, { id: 3, fullName: 'X/Find', ownerId: 33 }]]);`,
  'src/categories/index.js': `export const readCategories = () => ({ get: ({ fullName }) => (fullName === 'y/more' ? { id: 4 } : null) });`,
  'src/map-limit.js': 'export const mapLimit = (items, n, fn) => Promise.all(items.map(fn));',
  // 替掉联网：头像站给写着编号的图；问编号的接口只认得 y；c/pick 没传过封面；site.example 跳到 www，首页写着三张图标；
  // trick.example 的图标指到本机，jump.example 的图标跳到本机，loop.example 一直跳
  'fetch.mjs': `const png = text => new Response(Buffer.from('\\x89PNG:' + text, 'latin1'));
  const page = (url, html) => Object.defineProperty(new Response(html), 'url', { value: url });
  const jump = to => new Response('', { status: 302, headers: { location: to } });
  globalThis.fetch = async (url, { redirect } = {}) => {
    if (process.env.OFFLINE) throw new Error('连不上');
    if (redirect !== 'manual') throw new Error('会自己跟着跳转走');
    if (url === 'https://api.github.com/users/y') return Response.json({ id: 44 });
    if (url === 'https://github.com/c/pick') return new Response('<meta property="og:image" content="https://opengraph.githubassets.com/1/c/pick"/>');
    if (url === 'https://site.example/') return jump('https://www.site.example/home/');
    if (url === 'https://www.site.example/home/') return page(url, '<link rel="icon" href="/s.png" sizes="32x32"><link rel="icon" href="/l.png" sizes="512x512"><link href="img/m.png" rel="apple-touch-icon">');
    if (url === 'https://www.site.example/home/img/m.png') return png('m');
    if (url === 'https://trick.example/') return page(url, '<link rel="icon" href="http://127.0.0.1:5325/x" sizes="180x180">');
    if (url === 'https://jump.example/') return page(url, '<link rel="icon" href="/x" sizes="180x180">');
    if (url === 'https://jump.example/x') return jump('http://127.0.0.1:5325/x');
    if (url === 'http://127.0.0.1:5325/x') return png('local');
    if (url === 'https://loop.example/') return jump('/');
    const id = url.match(/^https:\\/\\/avatars\\.githubusercontent\\.com\\/u\\/(\\d+)\\?/)?.[1];
    if (id && process.env.BLOCKED) return new Response('<html>');
    return id ? png(id) : new Response('', { status: 404 });
  };`,
};

/** 假的 sips（真的只有 Mac 有）：什么图都读成一张黑底白块的标志，写出来的是「cover:格式」 */
const LOGO = toBmp({ w: 40, h: 40, d: Uint8ClampedArray.from({ length: 6400 }, (_, i) => (i % 4 === 3 || (i > 2400 && i < 4000 && i % 160 >= 60 && i % 160 < 100) ? 255 : 0)) }).toString('base64');
const SIPS = `#!${process.execPath}
  const { writeFileSync } = require('node:fs'), args = process.argv.slice(2), to = args.at(-1), format = args[args.indexOf('format') + 1];
  if (args[0] === '-g') console.log('  pixelWidth: 460');
  else writeFileSync(to, format === 'bmp' ? Buffer.from('${LOGO}', 'base64') : 'cover:' + format);`;

/** 搭一份仿的 github-tidings，返回写文件和导出两个函数 */
function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'export-projects-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const tidings = join(root, 'tidings');
  const home = join(root, 'home');
  const write = (path, body) => {
    mkdirSync(dirname(join(tidings, path)), { recursive: true });
    writeFileSync(join(tidings, path), typeof body === 'string' ? body : JSON.stringify(body));
  };
  write('package.json', { type: 'module' });
  for (const [path, code] of Object.entries(CODE)) write(path, code);
  mkdirSync(join(tidings, 'data'));
  mkdirSync(join(root, 'bin'));
  writeFileSync(join(root, 'bin/sips'), SIPS);
  chmodSync(join(root, 'bin/sips'), 0o755);
  const db = new DatabaseSync(join(tidings, 'data/center.db'));
  db.exec(`create table pick_tags(id integer primary key, name text, sort integer);
    create table pick_pool(project_id integer primary key, total integer, owner_id integer, updated_at text);
    create table picks(tag_id integer, slot integer, project_id integer, full_name text);
    insert into pick_tags values (1, '编程技能', 1);
    insert into pick_pool values (7, 5000, 77, '2026-12-20T17:00:00Z');
    insert into picks values (1, 1, 7, 'c/pick');`);
  db.close();
  return {
    write,
    out: join(home, 'projects.json'),
    /** 改上一次导出的文件 */
    edit(change) {
      const body = JSON.parse(readFileSync(join(home, 'projects.json'), 'utf8'));
      change(body);
      writeFileSync(join(home, 'projects.json'), JSON.stringify(body));
    },
    async exportAll(env = {}) {
      const { stdout } = await run(process.execPath, ['--import', pathToFileURL(join(tidings, 'fetch.mjs')).href, SCRIPT], { env: { ...process.env, PATH: `${join(root, 'bin')}:${process.env.PATH}`, TIDINGS_DIR: tidings, TRAINEE_HUB_HOME: home, ...env } });
      const { boards, avatars, covers } = JSON.parse(readFileSync(join(home, 'projects.json'), 'utf8'));
      return {
        log: stdout,
        boards: Object.fromEntries(boards.map(b => [b.id, b])),
        avatars: Object.fromEntries(Object.entries(avatars).map(([owner, image]) => [owner, Buffer.from(image, 'base64').toString('latin1').replace('\x89PNG:', 'img:')])),
        covers: Object.fromEntries(Object.entries(covers).map(([source, c]) => [source, { ...c, image: Buffer.from(c.image, 'base64').toString() }])),
      };
    },
  };
}
const profile = (line, more = {}) => ({ description: 'English', generated: { line, what: `${line}的介绍`, ai: { by: 'codex', at: '2026-12-18T02:00:00Z' }, ...more } });

test('涨星榜和精选：带上简介、用途、星数、分类和简介出处；没有中文简介就用 GitHub 上的描述', async t => {
  const { write, exportAll } = setup(t);
  write('data/profiles/1.json', profile('一个工具', { type: 'Agent', use: ['甲', '乙', '丙', '丁'] }));
  write('data/profiles/2.json', { description: 'Only English' });
  // 精选那个是早先写的，没记是哪个 AI
  write('data/profiles/7.json', { generated: { line: '早先写的', at: '2026-11-03T02:00:00Z' } });
  write('data/raw/1.json', [5, null, 7]);
  write('data/raw/owner.json', { owner: { id: 11 } });
  write('data/snapshots/d7/2026-12-18.json', { statDay: '2026-12-18', entries: [
    { fullName: 'A/tool', projectId: 1, gain: 300, total: 9000, evidence: { history: { path: 'raw/1.json' }, project: { path: 'raw/owner.json' } } },
    { fullName: 'b/raw', projectId: 2, gain: 200, total: 800 },
  ] });
  const { boards, avatars } = await exportAll();
  assert.equal(boards.d7.day, '2026-12-18');
  assert.deepEqual(boards.d7.items, [
    { source: 'A/tool', line: '一个工具', intro: '一个工具的介绍', uses: ['甲', '乙', '丙'], kind: 'Agent', gain: 300, stars: 9000, daily: ['2026-12-18', 5, null, 7], ai: { by: 'Codex', at: '2026-12-18T02:00:00Z' } },
    { source: 'b/raw', line: 'Only English', intro: 'Only English', uses: [], kind: '', gain: 200, stars: 800, daily: [], ai: null },
  ]);
  // 更新时间按北京时间算是第二天
  assert.equal(boards.picks.day, '2026-12-21');
  assert.deepEqual(boards.picks.items.map(i => [i.group, i.stars, i.daily, i.gain, i.ai]), [['编程技能', 5000, [], null, { by: 'AI', at: '2026-11-03T02:00:00Z' }]]);
  // 编号本地有就直接取；问不到编号的（b）空着
  assert.deepEqual(avatars, { a: 'img:11', c: 'img:77' });
});

test('精选的每日新增：用每天的总 Star 相减，缺的几天摊平，只看最近 30 天', async t => {
  const { write, exportAll } = setup(t);
  const day = (d, total) => write(`data/snapshots/history/${d}.json`, { entries: total === null ? [] : [{ id: 7, total }] });
  day('2026-11-01', 1);
  day('2026-12-15', 1000);
  day('2026-12-16', 1010);
  // 17 日没存；18 日存了但这个项目不在前 100
  day('2026-12-18', null);
  day('2026-12-19', 1100);
  const trend = async () => (await exportAll()).boards.picks.items.map(i => [i.daily, i.gain]);
  assert.deepEqual(await trend(), [[[10, 30, 30, 30], 100]]);
  // 最近一天掉出前 100：停在 19 日的数不当成最近的
  day('2026-12-20', null);
  assert.deepEqual(await trend(), [[[], null]]);
});

test('历史榜：带上 Skill 名和安装量；头像在 GitHub 上的按账号取，是网站的取它的图标，断网时用上一次的', async t => {
  const { write, exportAll } = setup(t);
  write('data/profiles/3.json', profile('找技能'));
  write('data/skills.json', { day: '2026-12-20', entries: [
    { skill: 'find', source: 'x/find', repo: 'x/find', installs: 90, count: 1 }, { skill: 'more', source: 'y/more', repo: 'y/more', installs: 80, count: 3 },
    { skill: 'alias', source: 'sentry/dev', repo: 'sentry/dev', installs: 70, count: 1 }, { skill: 'lark-doc', source: 'open.feishu.cn', repo: null, installs: 60, count: 28 },
    { skill: 'site', source: 'site.example', repo: null, installs: 50, count: 1 }, { skill: 'gone', source: 'gone.example', repo: null, installs: 40, count: 1 },
    { skill: 'trick', source: 'trick.example', repo: null, installs: 30, count: 1 }, { skill: 'jump', source: 'jump.example', repo: null, installs: 20, count: 1 },
    { skill: 'loop', source: 'loop.example', repo: null, installs: 10, count: 1 },
  ] });
  const first = await exportAll();
  assert.deepEqual(first.boards.skills.items.map(i => [i.source, i.name, i.installs, i.skills, i.line]), [
    ['x/find', 'find', 90, 1, '找技能'], ['y/more', 'more', 80, 3, ''], ['sentry/dev', 'alias', 70, 1, ''], ['open.feishu.cn', 'lark-doc', 60, 28, ''],
    ['site.example', 'site', 50, 1, ''], ['gone.example', 'gone', 40, 1, ''], ['trick.example', 'trick', 30, 1, ''],
    ['jump.example', 'jump', 20, 1, ''], ['loop.example', 'loop', 10, 1, ''],
  ]);
  // 飞书和 Sentry 在 skills.sh 上不写账号，用查过的编号；网站挑够清楚的里面最小的；打不开的、图标指到或跳到本机的、一直跳的空着
  assert.deepEqual(first.avatars, { x: 'img:33', y: 'img:44', c: 'img:77', sentry: 'img:1396951', 'open.feishu.cn': 'img:54944174', 'site.example': 'img:m' });
  assert.match(first.log, /这次没取到 4 个：gone\.example.+trick\.example.+jump\.example（不是 https：http:\/\/127\.0\.0\.1:5325\/x）/);
  assert.deepEqual((await exportAll({ OFFLINE: '1' })).avatars, first.avatars);
  // 给了回应、但不是图（比如被中间的登录页拦了）
  const blocked = await exportAll({ BLOCKED: '1' });
  assert.deepEqual(blocked.avatars, first.avatars);
  assert.match(blocked.log, /x（取到的不是图片）/);
});

test('上一次导出的文件坏了：说一声，全部重取，不会卡在那里', async t => {
  const { out, exportAll } = setup(t);
  const first = await exportAll();
  writeFileSync(out, '{"boards":[');
  const again = await exportAll();
  assert.deepEqual([again.boards, again.avatars, Object.keys(again.covers)], [first.boards, first.avatars, Object.keys(first.covers)]);
  assert.match(again.log, /上一次导出的读不出来/);
});

test('精选的封面：没有合适的项目图用作者头像；一周内不重取，到期或算法改了才重取，取不到用上一次的', async t => {
  const { edit, exportAll } = setup(t);
  const first = await exportAll();
  const { rule, at, ...look } = first.covers['c/pick'];
  assert.deepEqual(look, { image: 'cover:png', how: 'logo', dark: true, bg: '#000000', bg2: '#000000', accent: '#5b7c9d', ratio: 1, whole: false, cut: false });
  assert.match(first.log, /封面 1 张，新取 1 张/);
  const again = await exportAll({ OFFLINE: '1' });
  assert.deepEqual(again.covers, first.covers);
  assert.match(again.log, /封面 1 张，新取 0 张\n/);
  edit(body => { body.covers['c/pick'].at = new Date(Date.parse(at) - 8 * 864e5).toISOString(); });
  const late = await exportAll({ OFFLINE: '1' });
  assert.equal(late.covers['c/pick'].image, 'cover:png');
  assert.match(late.log, /没取到 1 张：c\/pick（连不上）/);
  edit(body => { Object.assign(body.covers['c/pick'], { rule: '旧的', at: new Date().toISOString() }); });
  assert.equal((await exportAll()).covers['c/pick'].rule, rule);
});

test('成人内容不放进来，不管写在项目名、Skill 名、描述还是中文简介里；没放哪几个写进日志，说到未成年人的不算', async t => {
  const { write, exportAll } = setup(t);
  write('data/profiles/1.json', profile('未成年人上网保护'));
  write('data/profiles/2.json', profile('聚合客户端', { tag: '成人内容' }));
  write('data/profiles/3.json', { description: 'An NSFW gallery' });
  write('data/snapshots/d30/2026-12-18.json', { statDay: '2026-12-18', entries: [['a/ok', 1], ['b/x', 2], ['c/y', 3], ['d/Hentai-Park', 4]].map(([fullName, projectId]) => ({ fullName, projectId, gain: 1, total: 2 })) });
  write('data/skills.json', { day: '2026-12-20', entries: ['find', 'porn-search'].map((skill, i) => ({ skill, source: `e/${i}`, repo: null, installs: 1, count: 1 })) });
  const { boards, avatars, log } = await exportAll();
  assert.deepEqual(boards.d30.items.map(i => i.source), ['a/ok']);
  assert.deepEqual(boards.skills.items.map(i => i.name), ['find']);
  assert.match(log, /没放成人内容 4 个：b\/x、c\/y、d\/Hentai-Park、e\/1/);
  assert.ok(!('b' in avatars));
});
