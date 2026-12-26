// GitHub Tidings 取数出榜（issue #216）：缺什么补什么、断了接着来、规则和旧榜一致。上游用替身，库是真的测试库。
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import type pg from 'pg';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { picksBoard, skillsBoard, trendOf } from './boards.ts';
import { createCollector } from './collect.ts';
import { bucketOf, hoursOf, isLate, runDay, shift, sinceDue, statDay } from './days.ts';
import { writeOutput } from './output.ts';
import { dailyOf, gainOf, merge, selfCheck, top, type Week } from './rank.ts';
import { createStore, type RepoRow, type Store } from './store.ts';
import { NoToken, type Repo, type Upstream } from './upstream.ts';

const NOW = new Date('2026-12-26T10:15:00Z'); // 北京时间 18:15
const DAY = '2026-12-25';

describe('日子', () => {
  test('北京时间 18:00 换一期；涨星榜是前一个太平洋日', () => {
    assert.deepEqual([runDay(NOW), statDay(NOW)], ['2026-12-26', DAY]);
    const early = new Date('2026-12-26T09:59:00Z');
    assert.deepEqual([runDay(early), statDay(early)], ['2026-12-25', '2026-12-24']);
    assert.equal(sinceDue(NOW), 15 * 60_000);
  });
  test('统计日是太平洋的一天：冬天从 08:00Z 起，换夏令时那天 23 小时', () => {
    const hours = hoursOf(DAY);
    assert.deepEqual([hours.length, hours[0], hours.at(-1)], [24, '2026-12-25-8', '2026-12-26-7']);
    assert.equal(hoursOf('2026-03-08').length, 23);
    assert.equal(hoursOf('2026-11-01').length, 25);
  });
  test('错过一整次更新才算晚', () => {
    assert.equal(isLate('d7', DAY, new Date('2026-12-27T10:30:00Z')), false);
    assert.equal(isLate('d7', DAY, new Date('2026-12-28T10:30:00Z')), true);
    assert.equal(isLate('skills', '2026-12-26', new Date('2026-12-28T09:00:00Z')), false);
    assert.equal(isLate('skills', '2026-12-26', new Date('2026-12-28T10:30:00Z')), true);
  });
});

/** 从 DAY 那周往前的星数历史，每天都是 n */
const weeks = (n: number, count = 6): Week[] => Array.from({ length: count }, (_, i) => ({ week: bucketOf(DAY).week - i * 7 * 86400, days: Array<number>(7).fill(n) }));
const row = (over: Partial<RepoRow>): RepoRow => ({ id: 1, name: 'a/b', ownerId: null, description: '', stars: 0, intro: null, tags: null, ...over });

describe('怎么算', () => {
  test('改过名的合成一个，用后来的名字；不改传进来的', () => {
    const rows = [{ id: 1, name: 'old/x', events: 2 }, { id: null, name: 'A/B', events: 1 }, { id: 1, name: 'new/x', events: 3 }, { id: 2, name: 'a/b', events: 4 }];
    const copy = structuredClone(rows);
    assert.deepEqual(merge(rows).map(r => [r.id, r.name, r.events]), [[1, 'new/x', 5], [2, 'a/b', 5]]);
    assert.deepEqual(rows, copy);
  });
  test('缺一周算不出，不当成 0；项目那时还不存在的才是 0', () => {
    assert.equal(gainOf(weeks(3), DAY, 7), 21);
    const holed = weeks(3).filter((_, i) => i !== 1);
    assert.equal(gainOf([...holed, { week: holed.at(-1)!.week - 7 * 86400, days: Array<number>(7).fill(3) }], DAY, 14), null);
    assert.equal(gainOf(weeks(3, 1), DAY, 30), 18); // 只有这一周：周日到周五 6 天
    assert.equal(dailyOf(weeks(3, 1), DAY, 7)[0], 0);
  });
  test('前 20，末位同分一起上', () => {
    const items = Array.from({ length: 25 }, (_, i) => ({ name: `a/${i}`, gain: i < 19 ? 100 - i : i < 22 ? 10 : 1 }));
    assert.equal(top(items).length, 22);
  });
  test('自检：记录太少、门槛太高就要放宽', () => {
    assert.equal(selfCheck([{ gain: 1000, events: 100 }, { gain: 500, events: 50 }], 8).passed, true);
    const loose = selfCheck([{ gain: 1000, events: 10 }, { gain: 500, events: 5 }], 8);
    assert.deepEqual(loose, { passed: false, lower: 1 });
  });
  test('历史榜：同一来源一行，同一套放两处的并掉', () => {
    const skill = (source: string, id: string, installs: number) => ({ source, id, name: id, installs });
    const items = skillsBoard([skill('a/x', 's1', 90), skill('a/x', 's2', 80), skill('a/x', 's3', 70), skill('b/copy', 's1', 60), skill('b/copy', 's2', 50), skill('b/copy', 's3', 40), skill('site.example', 'q', 30)]);
    assert.deepEqual(items.map(i => [i.name, i.title, i.installs, i.skills]), [['a/x', 's1', 90, 3], ['site.example', 'q', 30, 1]]);
  });
  test('精选每类按星数取前 7；走势拿全站前 100 相减，缺的天摊平，掉出前 100 的没有', () => {
    const repos = Array.from({ length: 9 }, (_, i) => row({ id: i + 1, name: `a/${i}`, tags: ['实用工具'] }));
    const trend = trendOf(new Map<string, Record<string, number>>([['2026-12-22', { 1: 100, 2: 5 }], ['2026-12-25', { 1: 130, 2: 8 }], ['2026-12-26', { 1: 145 }]]));
    const items = picksBoard(repos, trend);
    assert.deepEqual(items.map(i => i.id), [1, 2, 3, 4, 5, 6, 7]);
    assert.deepEqual([items[0].gain, items[0].daily], [45, [10, 10, 10, 15]]);
    assert.deepEqual([items[1].gain, items[1].daily], [null, []]);
  });
});

const url = process.env.TEST_DATABASE_URL;
const refused = checkTestUrl(url);
if (refused) throw new Error(`不清库，停止测试：${refused}`);
const TEST_LOCK = 5_320_002;

describe('取数', () => {
  let pool: pg.Pool;
  let lockClient: pg.PoolClient;
  let store: Store;
  let dir: string;
  before(async () => {
    pool = createPool(url);
    lockClient = await pool.connect();
    const wrong = await checkConnectedTestDb(lockClient);
    if (wrong) throw new Error(`不清库，停止测试：${wrong}`);
    await lockClient.query('select pg_advisory_lock($1)', [TEST_LOCK]);
    await lockClient.query('drop schema public cascade; create schema public');
    await migrate(pool);
    store = createStore(pool);
    dir = mkdtempSync(join(tmpdir(), 'th-projects-'));
  });
  after(async () => {
    await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
    lockClient.release();
    await pool.end();
    rmSync(dir, { recursive: true, force: true });
  });
  beforeEach(async () => { await pool.query('truncate project_doc, project_repo'); });

  const repo = (id: number, over: Partial<Repo> = {}): Repo => ({ id, name: `o${id}/r${id}`, ownerId: id + 1000, description: `第 ${id} 个`, topics: [], stars: id * 100, ...over });
  /** 30 个仓库，编号越大涨得越多；calls 记着问了什么 */
  function fake(over: Partial<Upstream> = {}) {
    const calls: string[] = [];
    const idOf = (name: string) => Number(name.split('/r')[1]);
    const say = <A extends unknown[], R>(name: string, fn: (...args: A) => R) => (...args: A) => { calls.push(`${name} ${JSON.stringify(args[0] ?? '')}`); return fn(...args); };
    const up: Upstream = {
      hour: async () => Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `o${i + 1}/r${i + 1}`, events: 1 })),
      trending: async () => [{ id: 40, name: 'o40/r40', events: 0 }],
      stars: async c => weeks(c.id!),
      repo: async c => repo(c.id!),
      repos: async names => names.map(n => repo(idOf(n))),
      mostStars: async () => [repo(40), repo(30)],
      readme: async id => `# 说明 ${id}`,
      skills: async () => [{ source: 'o50/r50', id: 's', name: 's', installs: 9 }, { source: 'site.example', id: 'q', name: 'q', installs: 5 }],
      avatar: async () => Buffer.from('\x89PNG图'),
      ...over,
    };
    for (const k of Object.keys(up) as (keyof Upstream)[]) (up as unknown as Record<string, unknown>)[k] = say(k, up[k] as (...a: unknown[]) => unknown);
    return { up, calls };
  }
  const logs: string[] = [];
  const run = (up: Upstream, now = NOW) => createCollector({ store, up, now: () => now, log: l => logs.push(l) })();

  test('一轮出全四个榜；再跑一轮什么都不重取', async () => {
    const { up, calls } = fake();
    assert.deepEqual(await run(up), []);
    const d7 = (await store.board('d7'))!;
    assert.equal(d7.day, DAY);
    assert.deepEqual(d7.items.slice(0, 2).map(i => [i.name, i.gain]), [['o40/r40', 280], ['o30/r30', 210]]);
    assert.equal(d7.items.length, 20);
    assert.equal((await store.board('d30'))!.items[0].gain, 1200);
    assert.deepEqual((await store.board('skills'))!.items.map(i => i.name), ['o50/r50', 'site.example']);
    assert.equal(calls.filter(c => c.startsWith('hour')).length, new Set(calls.filter(c => c.startsWith('hour'))).size);
    assert.equal((await store.keys('day')).size, 30);

    calls.length = 0;
    assert.deepEqual(await run(up), []);
    assert.deepEqual(calls, []);
  });

  test('有的小时没下到：别的都留着，下一轮只补缺的那几个', async () => {
    const [bad, other] = [hoursOf(DAY)[5], hoursOf(shift(DAY, -3))[0]];
    const down = fake();
    const real = down.up.hour;
    const failed = await run({ ...down.up, hour: async h => { if (h === bad || h === other) throw new Error('断了'); return real(h); } });
    assert.deepEqual(failed, ['事件', '近 7 天涨星榜', '近 30 天涨星榜', '精选候选']);
    assert.ok(await store.board('skills')); // 别的榜不受影响
    const next = fake();
    assert.deepEqual(await run(next.up), []);
    assert.deepEqual(next.calls.filter(c => c.startsWith('hour')).sort(), [bad, other].map(h => `hour ${JSON.stringify(h)}`).sort());
    assert.ok(await store.board('d7'));
  });

  test('对方一直没有的小时：先等，过了 12 小时当它不会有，照样出榜并记下来', async () => {
    const gone = hoursOf(DAY)[20];
    const { up } = fake({ hour: async h => (h === gone ? null : [{ id: 1, name: 'o1/r1', events: 9 }]) });
    await run(up);
    assert.equal(await store.board('d7'), null);
    assert.deepEqual(await run(up, new Date('2026-12-26T19:00:00Z')), []);
    assert.deepEqual((await store.get('day', DAY))!.missing, [gone]);
    assert.ok(await store.board('d7'));
  });

  test('一天缺好几个小时：不当成齐了，三天后才放行；对方后来补上的加进去', async () => {
    const gone = new Set(hoursOf(DAY).slice(3, 8));
    const { up, calls } = fake({ hour: async h => (gone.has(h) ? null : [{ id: 1, name: 'o1/r1', events: 1 }]) });
    const late = new Date('2026-12-27T03:00:00Z');
    assert.ok((await run(up, late)).includes('事件'));
    assert.equal(await store.get('day', DAY), null);
    assert.equal(await store.board('d7'), null);
    assert.match((await store.get('status', 'last'))!.failed[0].reason, /2026-12-25 对方缺 5 个小时/);
    await run(up, new Date('2026-12-29T09:00:00Z'));
    assert.equal((await store.get('day', DAY))!.missing.length, 5);
    calls.length = 0;
    gone.clear();
    await run(up, new Date('2026-12-29T09:15:00Z'));
    assert.deepEqual(await store.get('day', DAY), { rows: [{ id: 1, name: 'o1/r1', events: 24 }], missing: [] });
    assert.equal(calls.filter(c => c.includes('2026-12-25-')).length, 5);
  });

  test('一步耗得太久：先做后面的，取到的留着', async () => {
    let at = NOW.getTime();
    const { up } = fake({ hour: async () => { at += 60_000; return []; } });
    const failed = await createCollector({ store, up, now: () => new Date(at), log: () => {} })();
    assert.ok(failed.includes('事件') && !failed.includes('历史榜'));
    assert.equal((await store.keys('hour')).size, 11); // 每个 1 分钟，过了 10 分钟就不再开新的
  });

  test('星数历史中间缺一周的算没核到，不悄悄丢掉；补全了再出榜', async () => {
    const holed = (n: number) => weeks(n).filter((_, i) => i !== 2);
    const { up } = fake({ stars: async c => (c.id! > 10 ? holed(c.id!) : weeks(c.id!)) });
    const failed = await run(up, new Date('2026-12-26T18:00:00Z'));
    assert.ok(failed.includes('近 30 天涨星榜') && !failed.includes('近 7 天涨星榜'));
    assert.equal(await store.board('d30'), null);
    await run(fake().up, new Date('2026-12-26T18:15:00Z'));
    assert.equal((await store.board('d30'))!.items.length, 20);
  });

  test('官方还没算到统计日：不存下，下一轮再问', async () => {
    const { up } = fake({ stars: async c => weeks(c.id!).map((w, i) => (i ? w : { ...w, days: w.days.slice(0, 5) })) });
    await run(up);
    assert.equal((await store.keys('stars')).size, 0);
  });

  test('自检不过就放宽门槛，再核更多候选', async () => {
    // 每天只有一个小时有事件，七天加起来 14 次和 7 次：先核 14 次的 300 个，漏掉的概率太高，再核 7 次的
    const hour = async (h: string) => Array.from({ length: h.endsWith('-8') ? 400 : 0 }, (_, i) => ({ id: i + 1, name: `o${i + 1}/r${i + 1}`, events: i < 300 ? 2 : 1 }));
    const { up, calls } = fake({ hour, stars: async c => weeks(c.id! > 300 ? 50 : 40) });
    await run(up);
    assert.equal(calls.filter(c => c.startsWith('stars')).length, 400);
  });

  test('太旧的清掉，还用得上的留着', async () => {
    await store.put('day', '2026-11-01', { rows: [], missing: [] });
    await store.put('stars', '2026-12-20/1', { name: 'a/b', weeks: null });
    await store.put('board', 'd7/2026-11-01', { day: '2026-11-01', items: [] });
    await store.put('totals', '2026-12-01', { 1: 5 });
    await run(fake().up);
    assert.deepEqual([(await store.keys('day')).has('2026-11-01'), (await store.keys('stars')).has('2026-12-20/1'), (await store.keys('board')).has('d7/2026-11-01'), (await store.keys('totals')).has('2026-12-01')], [false, false, false, true]);
  });

  test('核数断在一半：下一轮只问没核到的；个别一直取不到的，三小时后不等了', async () => {
    let left = 10;
    const half = fake({ stars: async c => { if (left-- <= 0) throw new Error('额度用完了'); return weeks(c.id!); } });
    assert.ok((await run(half.up)).includes('近 7 天涨星榜'));
    const next = fake({ stars: async c => { if (c.id === 3) throw new Error('返回 502'); return weeks(c.id!); } });
    assert.ok((await run(next.up)).includes('近 7 天涨星榜'));
    assert.equal(new Set(next.calls.filter(c => c.startsWith('stars')).map(c => JSON.parse(c.slice(6)).id)).size, 21);
    assert.ok(!(await run(next.up, new Date('2026-12-26T14:00:00Z'))).includes('近 7 天涨星榜'));
    assert.equal((await store.board('d7'))!.items.length, 20);
  });
  test('大面积核不出数的，等多久都不出榜', async () => {
    const { up } = fake({ stars: async c => { if (c.id! > 20) throw new Error('返回 502'); return weeks(c.id!); } });
    assert.ok((await run(up, new Date('2026-12-26T18:00:00Z'))).includes('近 7 天涨星榜'));
    assert.equal(await store.board('d7'), null);
  });

  test('同一个项目用新旧两个名字都进来的只留一个；刚删掉的不上榜', async () => {
    const { up } = fake({
      trending: async () => [{ id: null, name: 'old/name', events: 0 }, { id: 41, name: 'o41/r41', events: 0 }],
      stars: async c => weeks(c.id ?? 30), repo: async c => (c.id === 41 ? null : repo(c.id ?? 30)),
    });
    await run(up);
    const names = (await store.board('d7'))!.items.map(i => i.name);
    assert.deepEqual([names[0], names.length, new Set(names).size, names.includes('o41/r41')], ['o30/r30', 20, 20, false]);
  });

  test('没有 token：事件、热门页、历史榜照常取', async () => {
    const no = async () => { throw new NoToken(); };
    const { up } = fake({ stars: no, repo: no, repos: no, mostStars: no, readme: no });
    const failed = await run(up);
    assert.ok(failed.includes('近 7 天涨星榜') && !failed.includes('事件') && !failed.includes('历史榜'));
    assert.deepEqual((await store.get('status', 'last'))!.failed[0], { step: '近 7 天涨星榜', reason: '还没有 GitHub token' });
  });

  test('不在了的精选候选去掉；这次没给出来的留着', async () => {
    await store.saveRepos([repo(61), repo(62), repo(63)], true);
    await pool.query(`update project_repo set tags = '{实用工具}'`);
    const { up } = fake({ repos: async names => names.map(n => (n === 'o61/r61' ? null : n === 'o62/r62' ? undefined : repo(Number(n.split('/r')[1])))) });
    assert.deepEqual(await run(up), []);
    assert.deepEqual((await store.board('picks'))!.items.map(i => i.id), [63, 62]);
  });

  test('写出去的文件：中文简介优先，没有就用原文；不放成人内容；头像没取到先用旧的；封面坏了不清空', async () => {
    const [file, coversFile] = [join(dir, 'out.json'), join(dir, 'covers.json')];
    const real = (id: number) => repo(id, id === 30 ? { description: 'NSFW generator' } : {});
    const { up } = fake({ mostStars: async () => [real(40), real(30)], repo: async c => real(c.id!), repos: async names => names.map(n => real(Number(n.split('/r')[1]))) });
    await run(up);
    await pool.query(`update project_repo set intro = '{"line":"一句","what":"完整","uses":["甲"],"type":"工具","by":"Claude","at":"2026-12-20T00:00:00Z"}' where id = 40`);
    writeFileSync(coversFile, '{"a/b":{"image":"x"}}');
    const write = (u = up, now = NOW) => writeOutput({ store, up: u, file, coversFile, now: () => now, log: l => logs.push(l) });
    await write();
    const read = () => JSON.parse(readFileSync(file, 'utf8'));
    const d7 = read().boards.find((b: { id: string }) => b.id === 'd7');
    assert.deepEqual({ ...d7.items[0], daily: d7.items[0].daily.length }, { source: 'o40/r40', line: '一句', intro: '完整', uses: ['甲'], kind: '工具', gain: 280, daily: 30, stars: 4000, ai: { by: 'Claude', at: '2026-12-20T00:00:00Z' } });
    assert.equal(d7.items[1].source, 'o29/r29');
    assert.equal(d7.items[1].line, '第 29 个');
    assert.equal(d7.items[1].ai, null);
    assert.ok(read().avatars['site.example'] && read().avatars.o40);
    const skill = read().boards.find((b: { id: string }) => b.id === 'skills').items[0];
    assert.deepEqual([skill.source, skill.installs, 'stars' in skill], ['o50/r50', 9, false]);

    // 没有 token 时没取到的头像，有了马上取，不用等 6 小时
    await store.drop('avatar', ['o40']);
    await write({ ...up, avatar: async () => { throw new NoToken(); } });
    assert.equal(read().avatars.o40, undefined);
    await write();
    assert.ok(read().avatars.o40);

    writeFileSync(coversFile, '{坏的');
    await write({ ...up, avatar: async () => { throw new Error('连不上'); } }, new Date('2027-01-10T00:00:00Z'));
    assert.deepEqual(read().covers, { 'a/b': { image: 'x' } });
    assert.ok(read().avatars.o40);
  });
});
