// scripts/export-projects.mjs：拿一份仿的 github-tidings（只有脚本用到的那几个函数和数据）整个跑一遍，看导出的文件。
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../scripts/export-projects.mjs');
const run = promisify(execFile);

const CODE = {
  'src/store.js': `
    import { existsSync, readFileSync, readdirSync } from 'node:fs';
    import { join } from 'node:path';
    export const readJson = p => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
    export function readLatestSnapshot(data, board) {
      const dir = join(data, 'snapshots', board);
      return existsSync(dir) ? readJson(join(dir, readdirSync(dir).sort().at(-1))) : null;
    }`,
  'src/profiles/index.js': `
    import { join } from 'node:path';
    import { readJson } from '../store.js';
    export const readProfile = (data, id) => readJson(join(data, 'profiles', id + '.json'));
    export const shownGenerated = p => p?.generated ?? null;`,
};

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
  const db = new DatabaseSync(join(tidings, 'data/center.db'));
  db.exec(`create table pick_tags(id integer primary key, name text, sort integer);
    create table pick_pool(project_id integer primary key, total integer, updated_at text);
    create table picks(tag_id integer, slot integer, project_id integer, full_name text);
    insert into pick_tags values (1, '编程技能', 1);
    insert into pick_pool values (7, 5000, '2026-12-20T17:00:00Z');
    insert into picks values (1, 1, 7, 'c/pick');`);
  db.close();
  return {
    write,
    async exportAll(env = {}) {
      await run(process.execPath, [SCRIPT], { env: { ...process.env, TIDINGS_DIR: tidings, TRAINEE_HUB_HOME: home, ...env } });
      const { boards, ...rest } = JSON.parse(readFileSync(join(home, 'projects.json'), 'utf8'));
      return { ...rest, boards: Object.fromEntries(boards.map(b => [b.id, b])) };
    },
  };
}
const profile = (line, more = {}) => ({ description: 'English', generated: { line, what: `${line}的介绍`, ai: { by: 'codex', at: '2026-12-18T02:00:00Z' }, ...more } });

test('涨星榜和精选：带上简介、星数、分类和简介出处；没有中文简介就用 GitHub 上的描述', async t => {
  const { write, exportAll } = setup(t);
  write('data/profiles/1.json', profile('一个工具'));
  write('data/profiles/2.json', { description: 'Only English' });
  write('data/snapshots/d7/2026-12-18.json', { statDay: '2026-12-18', entries: [{ fullName: 'a/tool', projectId: 1, gain: 300, total: 9000 }, { fullName: 'b/raw', projectId: 2, gain: 200, total: 800 }] });
  const { boards } = await exportAll();
  assert.equal(boards.d7.day, '2026-12-18');
  assert.deepEqual(boards.d7.items.map(i => [i.gain, i.stars, i.intro, i.ai]), [
    [300, 9000, '一个工具的介绍', { by: 'Codex', at: '2026-12-18T02:00:00Z' }],
    [200, 800, 'Only English', null],
  ]);
  // 更新时间按北京时间算是第二天
  assert.equal(boards.picks.day, '2026-12-21');
  assert.deepEqual(boards.picks.items.map(i => [i.group, i.stars]), [['编程技能', 5000]]);
});
