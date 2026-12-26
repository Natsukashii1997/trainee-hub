// 把库里的榜单写成发现页读的那份 JSON（issue #216），格式和 server/src/v4/projects.ts 读的一致。
import { readFile, rename, stat, writeFile } from 'node:fs/promises';
import { isRepo } from './boards.ts';
import { each } from './collect.ts';
import type { Item, RepoRow, Store } from './store.ts';
import { NoToken, type Upstream } from './upstream.ts';

/** 不放成人内容（issue #144） */
const ADULT = /成人|(?<!未)成年|色情|情色|hentai|porn|nsfw/i;
/** 历史榜里不是 GitHub 账号、但查过是谁家的来源 → 那家在 GitHub 上的编号（飞书、shadcn-ui、getsentry） */
const HOUSES: Record<string, number> = { 'open.feishu.cn': 54944174, shadcn: 139895814, sentry: 1396951 };
const HOUR = 3600e3;
/** 头像一周换一次；没取到的过 6 小时再试，先用旧的 */
const AVATAR_AGE = 7 * 24 * HOUR;
const AVATAR_RETRY = 6 * HOUR;

/** 没有这个文件是空的；有却读不了就抛错 */
const readJson = async (path: string): Promise<unknown> => {
  const text = await readFile(path, 'utf8').catch(e => {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return '{}';
    throw e;
  });
  return JSON.parse(text);
};

/** 中文简介优先，没有就用 GitHub 上的原描述；不该放的返回空 */
function toLine(item: Item, repo: RepoRow | undefined) {
  const { intro = null, description = '' } = repo ?? {};
  // 历史榜照 skills.sh 的写法，链接也去那里；它不显示总星数
  const skill = item.title !== undefined;
  const source = skill ? item.name : repo?.name ?? item.name;
  if (ADULT.test([source, item.title, description, intro?.line, intro?.what, ...intro?.uses ?? []].join('\n'))) return [];
  return [{
    source, line: intro?.line || description, intro: intro?.what || description, uses: intro?.uses ?? [], kind: intro?.type ?? '',
    name: item.title, group: item.group, gain: item.gain, daily: item.daily, installs: item.installs, skills: item.skills, stars: skill ? undefined : repo?.stars,
    ai: intro && { by: intro.by, at: intro.at },
  }];
}

export async function writeOutput({ store, up, file, coversFile, now = () => new Date(), log = console.log }: {
  store: Store; up: Upstream; file: string; /** Mac 传上来的封面（scripts/push-covers.mjs） */ coversFile: string; now?: () => Date; log?: (line: string) => void }) {
  const boards = [];
  const owners = new Map<string, Parameters<Upstream['avatar']>[0]>();
  for (const id of ['picks', 'd7', 'd30', 'skills'] as const) {
    const board = await store.board(id);
    if (!board) continue;
    const repos = await store.repos(board.items.flatMap(i => i.id ?? []), board.items.flatMap(i => (i.id ? [] : i.name)));
    const byId = new Map(repos.map(r => [r.id, r]));
    const byName = new Map(repos.map(r => [r.name.toLowerCase(), r]));
    const items = board.items.flatMap(item => {
      const repo = item.id ? byId.get(item.id) : byName.get(item.name.toLowerCase());
      const lines = toLine(item, repo);
      for (const { source } of lines) {
        const owner = source.split('/')[0].toLowerCase();
        const house = HOUSES[owner] ?? repo?.ownerId;
        owners.set(owner, house ? { id: house } : isRepo(source) ? { login: owner } : { site: owner });
      }
      return lines;
    });
    boards.push({ id, day: board.day, items });
  }
  if (!boards.some(b => b.items.length)) {
    log('还没有榜单，不写文件');
    return;
  }

  const kept = await store.all('avatar');
  const missed = await each([...owners], 4, async ([owner, of]) => {
    const old = kept.get(owner);
    const age = old ? now().getTime() - Date.parse(old.at) : Infinity;
    if (age < (old?.image ? AVATAR_AGE : AVATAR_RETRY)) return;
    const save = async (image: string, at: number) => {
      kept.set(owner, { image, at: new Date(at).toISOString() });
      await store.put('avatar', owner, kept.get(owner)!);
    };
    try {
      await save((await up.avatar(of)).toString('base64'), now().getTime());
    } catch (e) {
      // 还没有 token 的不算取过，有了马上取
      if (!(e instanceof NoToken)) await save(old?.image ?? '', now().getTime() - (old?.image ? AVATAR_AGE - AVATAR_RETRY : 0));
      throw new Error(`${owner}：${(e as Error).message}`);
    }
  });
  if (missed.length) log(`头像没取到 ${missed.length} 个，如 ${missed[0].message}`);

  // 封面文件坏了就接着用上次写出去的，不能把已有的封面清空
  const covers: unknown = await readJson(coversFile).catch(async e => {
    log(`封面读不了，用上一次的：${(e as Error).message}`);
    return ((await readJson(file)) as { covers?: unknown }).covers;
  });
  const text = JSON.stringify({ boards, covers, avatars: Object.fromEntries([...owners.keys()].flatMap(o => (kept.get(o)?.image ? [[o, kept.get(o)!.image]] : []))) });
  if (text === await readFile(file, 'utf8').catch(() => '')) return;
  await writeFile(`${file}.part`, text, { mode: 0o644 });
  await rename(`${file}.part`, file);
  log(`已写 ${file}：${boards.map(b => `${b.id} ${b.day} ${b.items.length} 个`).join('，')}，${(await stat(file)).size} 字节`);
}
