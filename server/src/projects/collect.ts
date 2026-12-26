// GitHub Tidings 的取数和出榜（issue #216）：每 15 分钟叫一次，只做还没做成的。
// 一步没成不影响别的步骤，已经取到的留着，下一次从缺的地方接着来，不限次数。
import { createHash } from 'node:crypto';
import { isRepo, picksBoard, skillsBoard, trendOf } from './boards.ts';
import { daysTo, hourAge, hoursOf, runDay, shift, sinceDue, statDay } from './days.ts';
import { byEvents, type Candidate, dailyOf, gainOf, merge, selfCheck, top, type Verified, type Week } from './rank.ts';
import type { Item, Store } from './store.ts';
import { NoToken, type Repo, type Upstream } from './upstream.ts';

const HOUR = 3600e3;
const WINDOWS = { d7: { days: 7, since: 'weekly' }, d30: { days: 30, since: 'monthly' } } as const;
/** 先核事件最多的这么多个；自检不过再放宽，最多到 MOST */
const FIRST = 300;
const MOST = 5000;
/** 每天给精选补这么多个候选 */
const POOL = 500;
/** 每类排在前面的这么多个，每天更新星数 */
const NEAR = 30;
/** 该出榜的时候过去这么久，个别取不到的就不等了 */
const PATIENCE = 3 * HOUR;
/** 事件文件过了这么久对方还没有，当它不会有了 */
const NEVER = 12 * HOUR;
/** 一天缺得比这多，多半是对方整个停了：再等 GIVE_UP，不急着拿残缺的一天出榜 */
const MAX_GAP = 2;
const GIVE_UP = 72 * HOUR;
/** 一步最多做这么久，剩下的下一轮再说：一个上游卡住，不能让后面几步都轮不到 */
const STEP_MAX = 10 * 60_000;
/** 不等也最多容忍这么多核不出数的 */
const MAX_FAILED = 0.05;
const README_CHARS = 40_000;
const REFRESH_DAYS = 30;
/** 存这么多天，再早的删掉 */
const KEEP = 40;

/** 同时做 n 个；一个没成不影响别的，返回没成的原因 */
export async function each<T>(items: T[], n: number, fn: (item: T) => Promise<void>): Promise<Error[]> {
  const queue = [...items];
  const errors: Error[] = [];
  await Promise.all(Array.from({ length: n }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      try {
        await fn(item);
      } catch (e) {
        errors.push(e as Error);
      }
    }
  }));
  return errors;
}
const throwIf = (errors: Error[], what: string) => {
  if (errors.length) throw errors.find(e => e instanceof NoToken) ?? new Error(`${what} ${errors.length} 个没取到，如：${errors[0].message}`);
};

export function createCollector({ store, up, now = () => new Date(), log = console.log }: { store: Store; up: Upstream; now?: () => Date; log?: (line: string) => void }) {
  const impatient = () => sinceDue(now()) > PATIENCE;
  let stopAt = Infinity;
  const work = <T>(items: T[], n: number, fn: (item: T) => Promise<void>) => each(items, n, async item => {
    if (now().getTime() > stopAt) throw new Error('这一步的时间用完了，下一轮接着取');
    await fn(item);
  });

  /** 最近 30 个统计日的事件，加上正在过的这一天已经有的小时：平时就取着，到点不用等 */
  async function events() {
    const have = await store.all('day');
    const days = [...daysTo(statDay(now()), WINDOWS.d30.days), shift(statDay(now()), 1), shift(statDay(now()), 2)].reverse();
    const errors: Error[] = [];
    for (const day of days) {
      // 齐过、但缺着几个小时的，对方后来补上了就加进去
      const old = have.get(day);
      const hours = old ? old.missing : hoursOf(day);
      if (!hours.length) continue;
      const got = await store.keys('hour');
      const never: string[] = [];
      errors.push(...await work(hours.filter(h => !got.has(h) && hourAge(h, now()) > 0), 3, async h => {
        const rows = await up.hour(h);
        if (rows) {
          await store.put('hour', h, rows);
          got.add(h);
        } else if (hourAge(h, now()) > NEVER) never.push(h);
      }));
      if (hours.some(h => !got.has(h) && !never.includes(h))) continue;
      if (old && never.length === hours.length) continue;
      if (!old && never.length > MAX_GAP && hourAge(hours.at(-1)!, now()) < GIVE_UP) {
        errors.push(new Error(`${day} 对方缺 ${never.length} 个小时的文件`));
        continue;
      }
      const rows: Candidate[] = [...old?.rows ?? []];
      for (const h of hours) rows.push(...(await store.get('hour', h)) ?? []);
      await store.put('day', day, { rows: merge(rows), missing: never });
      await store.drop('hour', hours);
      log(`${day} 的事件齐了${never.length ? `，对方没有这几个小时：${never.join('、')}` : ''}`);
    }
    throwIf(errors, '事件文件');
  }

  async function trending() {
    const day = statDay(now());
    const have = await store.keys('trending');
    throwIf(await work(Object.values(WINDOWS).filter(w => !have.has(`${day}/${w.since}`)), 1, async w => store.put('trending', `${day}/${w.since}`, await up.trending(w.since))), '官方热门页');
  }

  async function gainBoard(id: keyof typeof WINDOWS) {
    const day = statDay(now());
    if (await store.get('board', `${id}/${day}`)) return;
    const { days: n, since } = WINDOWS[id];
    const rows: Candidate[] = [];
    for (const d of daysTo(day, n)) {
      const got = await store.get('day', d);
      if (!got) throw new Error(`${d} 的事件还没齐`);
      rows.push(...got.rows);
    }
    const hot = await store.get('trending', `${day}/${since}`);
    if (!hot && !impatient()) throw new Error('官方热门页还没取到');
    const all = merge(rows).sort(byEvents);
    const recorded = new Map<string | number | null, number>(all.flatMap(r => [[r.name.toLowerCase(), r.events] as const, [r.id, r.events] as const]));
    let threshold = all[Math.min(FIRST, all.length) - 1]?.events ?? 1;
    const floor = all.length > MOST ? all[MOST].events + 1 : 1;
    for (;;) {
      const candidates = merge([...all.filter(r => r.events >= threshold), ...hot ?? []]);
      const verified = await verify(candidates, day, n);
      // 只从热门页来的，自检时也按它在事件里真实的次数算
      const items = await entries(verified.map(v => ({ ...v, events: v.events || (v.id && recorded.get(v.id)) || recorded.get(v.name.toLowerCase()) || 0 })));
      const check = selfCheck(items, threshold);
      const next = Math.max(check.lower, floor);
      if (check.passed || next >= threshold) {
        await store.put('board', `${id}/${day}`, { day, items: items.map(v => ({ id: v.repo.id, name: v.repo.name, gain: v.gain, daily: dailyOf(v.weeks, day, 30) })) });
        log(`${id} ${day} 出榜：核了 ${candidates.length} 个，上榜 ${items.length} 个${check.passed ? '' : '，自检没过，可能不全'}`);
        return;
      }
      threshold = next;
    }
  }
  /** 读每个候选的官方星数历史，读到的存下；算不出的不当成 0 */
  async function verify(candidates: Candidate[], day: string, n: number): Promise<Verified[]> {
    const keyOf = (c: Candidate) => `${day}/${c.id ?? c.name.toLowerCase()}`;
    // 官方还没算到这一天、或中间缺着的，不算核过，下次再问
    const holed = (weeks: Week[] | null) => weeks !== null && gainOf(weeks, day, n) === null;
    const have = await store.all('stars', `${day}/`);
    const errors = await work(candidates.filter(c => { const s = have.get(keyOf(c)); return !s || holed(s.weeks); }), 4, async c => {
      const weeks = await up.stars(c);
      if (holed(weeks)) throw new Error(`${c.name} 到 ${day} 的星数历史不全`);
      await store.put('stars', keyOf(c), { name: c.name, weeks });
    });
    if (errors.length && (!impatient() || errors.length > MAX_FAILED * candidates.length)) throwIf(errors, '候选的星数历史');
    const got = await store.all('stars', `${day}/`);
    return candidates.flatMap(c => {
      const weeks = got.get(keyOf(c))?.weeks;
      const gain = weeks ? gainOf(weeks, day, n) : null;
      return weeks && gain !== null && gain > 0 ? [{ ...c, gain, weeks }] : [];
    });
  }
  /** 前 20 再读一次仓库资料。改过名的会用新旧两个名字都进来，只留一个再排；刚删掉的也去掉 */
  async function entries(verified: Verified[]): Promise<(Verified & { repo: Repo })[]> {
    if (!verified.length) throw new Error('一个核出数的候选都没有');
    const known = new Map<Verified, Repo | null>();
    for (;;) {
      const best = top(verified);
      throwIf(await work(best.filter(v => !known.has(v)), 4, async v => { known.set(v, await up.repo(v)); }), '上榜项目的资料');
      const seen = new Set<number>();
      const bad = new Set(best.filter(v => {
        const id = known.get(v)?.id;
        return !id || seen.has(id) || !seen.add(id);
      }));
      if (!bad.size) {
        await store.saveRepos(best.map(v => known.get(v)!), false);
        return best.map(v => ({ ...v, repo: known.get(v)! }));
      }
      verified = verified.filter(v => !bad.has(v));
    }
  }

  /** 全站总星数前 100：精选的走势靠它 */
  async function totals() {
    const day = runDay(now());
    if (await store.get('totals', day)) return;
    const repos = await up.mostStars();
    await store.saveRepos(repos, true);
    await store.put('totals', day, Object.fromEntries(repos.map(r => [r.id, r.stars])));
  }

  /** 精选的候选：涨星榜核过数的里总星数最多的，加上全站前 100；归过类、排在前面的顺便更新星数 */
  async function pool() {
    const [day, stat] = [runDay(now()), statDay(now())];
    if (await store.get('pool', day)) return;
    const ready = (await Promise.all(Object.keys(WINDOWS).map(id => store.get('board', `${id}/${stat}`)))).every(Boolean);
    if (!ready && !impatient()) throw new Error('等涨星榜出来');
    const names = [...(await store.all('stars', `${stat}/`)).values()].filter(s => s.weeks).map(s => s.name);
    const fresh = (await up.repos(names)).filter(r => !!r).sort((a, b) => b.stars - a.stars).slice(0, POOL);
    await store.saveRepos(fresh, true);
    // 每类只露前 7，后面的星数旧一点没关系
    const old = await store.tagged(NEAR);
    const again = await up.repos(old.map(r => r.name));
    await store.saveRepos(again.filter(r => !!r), true);
    await store.leavePool(old.filter((_, i) => again[i] === null).map(r => r.id));
    await store.put('pool', day, { size: fresh.length });
    log(`精选候选更新了 ${fresh.length} 个，归过类、排在前面的 ${old.length} 个`);
  }
  /** 新归好类的随时补进来，所以每次都重排 */
  async function picks() {
    const day = [...await store.keys('pool')].sort().at(-1);
    if (!day) return;
    const items = picksBoard(await store.tagged(NEAR), trendOf(await store.all('totals')));
    if (items.length) await store.put('board', `picks/${day}`, { day, items });
  }

  async function skills() {
    const day = runDay(now());
    if (await store.get('board', `skills/${day}`)) return;
    await store.put('board', `skills/${day}`, { day, items: skillsBoard(await up.skills()) });
  }

  /** 页面上看得到的都要有仓库资料；历史榜只给了名字的在这里查 */
  async function listed() {
    const items: Item[] = [];
    for (const id of ['picks', 'd7', 'd30', 'skills'] as const) items.push(...(await store.board(id))?.items ?? []);
    const [ids, names] = [items.flatMap(i => i.id ?? []), items.flatMap(i => (i.id || !isRepo(i.name) ? [] : i.name.toLowerCase()))];
    const known = new Set((await store.repos([], names)).map(r => r.name.toLowerCase()));
    const missing = names.filter(n => !known.has(n));
    let failed: unknown;
    const found = missing.length ? await up.repos(missing).catch(e => { failed = e; return []; }) : [];
    await store.saveRepos(found.filter(r => !!r), false);
    await store.list((await store.repos(ids, names)).map(r => r.id));
    if (failed) throw failed;
  }

  async function readmes() {
    throwIf(await work(await store.unread(REFRESH_DAYS), 4, async id => {
      const text = await up.readme(id);
      await store.saveReadme(id, text.slice(0, README_CHARS), createHash('sha256').update(text).digest('hex'));
    }), 'README');
  }

  async function tidy() {
    const before = shift(statDay(now()), -KEEP);
    for (const kind of ['hour', 'day', 'trending', 'totals', 'pool'] as const) await store.drop(kind, [...await store.keys(kind)].filter(k => k < before));
    await store.drop('board', [...await store.keys('board')].filter(k => k.split('/')[1] < before));
    await store.drop('stars', [...await store.keys('stars')].filter(k => k < shift(statDay(now()), -2)));
  }

  const steps: [string, () => Promise<void>][] = [
    ['事件', events], ['官方热门页', trending], ['近 7 天涨星榜', () => gainBoard('d7')], ['近 30 天涨星榜', () => gainBoard('d30')],
    ['总星数前 100', totals], ['精选候选', pool], ['精选', picks], ['历史榜', skills], ['仓库资料', listed], ['README', readmes], ['清理', tidy],
  ];
  /** 返回没成的步骤 */
  return async function run(): Promise<string[]> {
    const failed: { step: string; reason: string }[] = [];
    for (const [name, step] of steps) {
      stopAt = now().getTime() + STEP_MAX;
      try {
        await step();
      } catch (e) {
        failed.push({ step: name, reason: (e as Error).message.slice(0, 200) });
        log(`${name}：${(e as Error).message}`);
      }
    }
    await store.put('status', 'last', { at: now().toISOString(), failed });
    return failed.map(f => f.step);
  };
}
