// v4.0 资源库的数据操作（PRD v4.0 第 3、4.1、4.2、6 节；issue #107）。
// 可见：已上架全员可见；草稿和已下架只有所有者和管理者可见（看不到的一律当不存在，404）。
// 权限：上架、发新版本、改信息只有所有者；下架和恢复是所有者或管理者。
// 收录别人的内容（PRD 5.6）另有原作者：上架后能撤下，撤下的只有原作者能恢复；草稿看不到。顺序固定为 看得到 → 有权限 → 状态对。
import type pg from 'pg';
import { checkAiTask, tagsTaskOf } from './ai.ts';
import type { ExampleImage } from './exampleImage.ts';
import { hasWords } from './paging.ts';
import type { Member } from './session.ts';
import type { SkillPackage } from './skillPackage.ts';
import { checkTags } from './tags.ts';

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** 卡片底色，名字和 web/src/v4/api.ts 的 PAINTS 一致 */
export const PAINTS = ['blue', 'ink', 'sky', 'violet', 'green', 'yellow', 'peach', 'white'] as const;
export interface ResourceInput {
  title: string;
  /** 可以空着 */
  summary: string;
  tags: string[];
  original: boolean;
  /** 不给就不动（新建时为空，页面按编号定） */
  paint?: (typeof PAINTS)[number] | null;
  /** 标签来自哪次 AI 归类；批量上传的另给是那一批的第几条，从 0 数 */
  tagsTaskId?: string;
  tagsAt?: number;
}
export interface VersionInput {
  content: string;
  exampleInput: string;
  exampleOutput: string;
  changelog: string;
  /** 效果样例的截图；keep 是沿用当前版本的 */
  exampleImage?: ExampleImage | 'keep' | null;
  /** 这一版用了哪次 AI 建议 */
  aiTaskId?: string;
  /** Skill 的文件包；Prompt 没有 */
  package: SkillPackage | null;
  /** Skill 只给 GitHub 仓库地址时填，和文件包二选一 */
  githubUrl?: string | null;
  /** 新上传 ZIP 时浏览器提取的脱敏 SKILL.md 短摘要（示范生成完成后自动清空） */
  demoContext?: string | null;
}

type ResourceRow = {
  id: string; type: string; title: string; summary: string; tags: string[]; author_name: string; original: boolean;
  status: string; owner_id: string; current_version_id: string | null; published_at: Date | null; updated_at: Date; favorited?: boolean;
  example?: string; image_no?: number | null; image_ratio?: number | null; fillable?: boolean; help_count?: number;
  withdrawn_by_author: boolean; by_me: boolean; paint: string | null;
  excerpt?: string | null; use_count?: number; package_name?: string | null; package_size?: number | null; github_url?: string | null;
};
/** 当前成员是不是这个飞书编号的人（参数是成员编号） */
const isPerson = (member: string, feishuId: string) => `exists (select 1 from member me where me.id = ${member} and ${feishuId} in (me.open_id, me.union_id))`;
/** member 是放当前成员编号的参数位；by_me：我是署名的原作者 */
const cols = (member: string) => `r.id, r.type, r.title, r.summary, r.tags, r.author_name, r.original, r.status, r.owner_id, r.current_version_id, r.published_at, r.updated_at, r.paint,
  r.withdrawn_by_author, ${isPerson(member, 'r.author_feishu_id')} as by_me`;

/**
 * 卡片要的：当前版本样例输出、Prompt 正文的开头一段，Skill 的来源（包名和大小，或 GitHub 地址）；正文里有没有 {{变量}}（有就能填表，写法见 web/src/v4/variables.ts）；帮到了几个人、取用过几次
 */
const CARD = String.raw`(select left(v.example_output, 200) from resource_version v where v.id = r.current_version_id) as example,
  (r.type = 'prompt' and (select v.content ~ '\{\{\s*[^{}|\s][^{}]*\}\}' from resource_version v where v.id = r.current_version_id)) as fillable,
  (select v.no from resource_version v where v.id = r.current_version_id and (v.example_image is not null or v.image_from is not null)) as image_no,
  (select s.example_image_height::float8 / s.example_image_width from resource_version v join resource_version s on s.id = coalesce(v.image_from, v.id) where v.id = r.current_version_id) as image_ratio,
  (select count(*)::int from resource_help h where h.resource_id = r.id) as help_count,
  (select count(*)::int from resource_use u where u.resource_id = r.id) as use_count,
  (select left(v.content, 200) from resource_version v where v.id = r.current_version_id and r.type = 'prompt') as excerpt,
  (select v.package_name from resource_version v where v.id = r.current_version_id) as package_name,
  (select v.package_size from resource_version v where v.id = r.current_version_id) as package_size,
  (select v.github_url from resource_version v where v.id = r.current_version_id) as github_url`;

const imagePath = (id: string, no: number) => `/api/v4/resources/${id}/versions/${no}/image`;

function toSummary(r: ResourceRow, member: Member) {
  return {
    id: r.id, type: r.type, title: r.title, summary: r.summary, tags: r.tags, authorName: r.author_name, original: r.original,
    status: r.status, publishedAt: r.published_at, updatedAt: r.updated_at, favorited: r.favorited ?? false, example: r.example ?? '', exampleImage: r.image_no ? imagePath(r.id, r.image_no) : null, imageRatio: r.image_ratio ?? null,
    fillable: r.fillable ?? false, helpCount: r.help_count ?? 0, useCount: r.use_count ?? 0, paint: r.paint, excerpt: r.excerpt ?? '',
    packageName: r.package_name ?? null, packageSize: r.package_size ?? null, githubUrl: r.github_url ?? null,
    isOwner: r.owner_id === member.id, byMe: r.by_me, canManage: canManage(r, member), canEditDemo: r.owner_id === member.id || member.isAdmin,
  };
}

const canSee = (r: ResourceRow, m: Member) => r.status === 'published' || r.owner_id === m.id || m.isAdmin || (r.by_me && r.status === 'unpublished');
/** 能不能下架（已上架时）、恢复（已下架时） */
function canManage(r: ResourceRow, m: Member): boolean {
  if (r.withdrawn_by_author) return r.by_me;
  return r.owner_id === m.id || m.isAdmin || (r.by_me && r.status === 'published');
}
const NOT_FOUND = () => new ApiError(404, '没有这个资源，或你没有权限查看');

export async function tx<T>(pool: pg.Pool, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const result = await fn(c);
    await c.query('commit');
    return result;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/**
 * 锁住资源行并做可见性检查；看不到的当不存在。
 * 改状态、发版本、改信息用 update 锁；取用、收藏用 share 锁：彼此可以并行，但都要等改动提交，
 * 所以权限判断、读当前版本、写记录看到的是同一个状态。
 */
async function lockVisible(c: pg.PoolClient, id: string, m: Member, mode: 'update' | 'share' = 'update'): Promise<ResourceRow> {
  const { rows } = await c.query<ResourceRow>(`select ${cols('$2')} from resource r where r.id = $1 for ${mode === 'share' ? 'share' : 'update'} of r`, [id, m.id]);
  if (!rows[0] || !canSee(rows[0], m)) throw NOT_FOUND();
  return rows[0];
}

const event = (c: pg.PoolClient, resourceId: string, actorId: string, action: string, reason = '') =>
  c.query('insert into resource_event (resource_id, actor_id, action, reason) values ($1, $2, $3, $4)', [resourceId, actorId, action, reason]);

/** 版本内容和资源类型要对得上：Prompt 要正文、不带文件包；Skill 要文件包或 GitHub 地址，正文（使用说明）可空 */
function checkVersionFits(type: string, v: VersionInput) {
  if (type === 'prompt' && (v.package || v.githubUrl)) throw new ApiError(400, 'Prompt 不能附文件包或 GitHub 地址');
  if (type === 'prompt' && !v.content.trim()) throw new ApiError(400, '正文不能为空');
  if (type === 'skill' && !v.package && !v.githubUrl) throw new ApiError(400, 'Skill 每个版本都要附文件包（ZIP），或给 GitHub 仓库地址');
  if (v.package && v.githubUrl) throw new ApiError(400, '文件包和 GitHub 地址只能给一个');
}

/** 当前版本的截图存在哪一版：发新版本沿用时只记这个编号，不再存一份 */
async function currentImage(c: pg.PoolClient, resourceId: string): Promise<string | null> {
  const { rows } = await c.query<{ at: string | null }>(
    'select coalesce(v.image_from, case when v.example_image is not null then v.id end) as at from resource_version v join resource r on r.current_version_id = v.id where r.id = $1', [resourceId]);
  return rows[0]?.at ?? null;
}

/** 每人的文件包和截图加起来最多 100 MB：文件都存在库里，每天和每次发布的备份还要各留 14 份 */
export const MAX_STORED = 100 * 1024 * 1024;
async function checkStored(c: pg.PoolClient, m: Member, adding: number) {
  if (!adding) return;
  // 同一个人同时传的排队算，不然两个都按传之前的总量放行。no key：不和别处引用成员的外键检查互相等
  await c.query('select 1 from member where id = $1 for no key update', [m.id]);
  const { rows } = await c.query<{ used: string }>(
    'select coalesce(sum(coalesce(package_size, 0) + coalesce(octet_length(example_image), 0)), 0) as used from resource_version where created_by = $1', [m.id]);
  if (Number(rows[0].used) + adding > MAX_STORED) throw new ApiError(413, '你上传的文件加起来超过 100 MB 了，请联系管理者');
}

async function insertVersion(c: pg.PoolClient, resourceId: string, m: Member, v: VersionInput) {
  const p = v.package;
  const from = v.exampleImage === 'keep' ? await currentImage(c, resourceId) : null;
  const image = v.exampleImage === 'keep' ? null : v.exampleImage ?? null;
  await checkStored(c, m, (p?.data.length ?? 0) + (image?.data.length ?? 0));
  const demoContext = p && v.demoContext ? v.demoContext : null;
  const { rows } = await c.query<{ id: string; no: number }>(
    `insert into resource_version (resource_id, no, content, example_input, example_output, changelog, created_by, package, package_name, package_size, package_sha256, package_files, example_image, example_image_type, ai_task_id, image_from, example_image_width, example_image_height, github_url, demo_context)
     values ($1, (select coalesce(max(no), 0) + 1 from resource_version where resource_id = $1), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
     returning id, no`,
    [resourceId, v.content, v.exampleInput, v.exampleOutput, v.changelog, m.id, p?.data ?? null, p?.name ?? null, p?.data.length ?? null, p?.sha256 ?? null, p?.files ?? null, image?.data ?? null, image?.type ?? null, v.aiTaskId || null, from, image?.size?.width ?? null, image?.size?.height ?? null, v.githubUrl || null, demoContext],
  );
  await c.query('update resource set current_version_id = $2, updated_at = now() where id = $1', [resourceId, rows[0].id]);
  return rows[0];
}

export async function createResource(pool: pg.Pool, m: Member, type: 'prompt' | 'skill', info: ResourceInput, v: VersionInput) {
  const id = await tx(pool, c => insertResource(c, m, type, info, v));
  return getResource(pool, m, id);
}

/** 一次录入并上架多条 Prompt（#176）：在一个事务里，有一条不行就都不录，说明是第几条 */
export async function createPrompts(pool: pg.Pool, m: Member, items: { info: ResourceInput; version: VersionInput }[]) {
  return tx(pool, async c => {
    // 用到的标签一次锁齐：逐条锁的话，和管理者删标签的顺序可能对不上
    await checkTags(c, [...new Set(items.flatMap(i => i.info.tags))]);
    const ids: string[] = [];
    for (const [i, { info, version }] of items.entries()) {
      const id = await insertResource(c, m, 'prompt', info, version);
      // 分享页新的在前：错开一毫秒，第一条排最前，顺序和贴的一样
      await c.query(`update resource set status = 'published', published_at = now() - $2 * interval '1 millisecond' where id = $1`, [id, i]);
      await event(c, id, m.id, 'publish');
      ids.push(id);
    }
    return ids;
  });
}

/** 建一条草稿；author 是收录别人的内容时的原作者 */
export async function insertResource(c: pg.PoolClient, m: Member, type: 'prompt' | 'skill', info: ResourceInput, v: VersionInput, author: { name: string; feishuId: string } | null = null) {
  checkVersionFits(type, v);
  if (v.aiTaskId) await checkAiTask(c, m, v.aiTaskId, type);
  await checkTags(c, info.tags);
  const { rows } = await c.query<{ id: string }>(
    `insert into resource (type, title, summary, tags, author_name, owner_id, original, author_feishu_id, paint, tags_ai_task_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
    [type, info.title, info.summary, info.tags, author?.name ?? m.name, m.id, info.original, author?.feishuId ?? null, info.paint ?? null, await tagsTaskOf(c, m, info.tagsTaskId ?? '', info.tags, info.tagsAt)],
  );
  await insertVersion(c, rows[0].id, m, v);
  await event(c, rows[0].id, m.id, 'create');
  return rows[0].id;
}

/** 这个飞书编号是不是成员本人 */
export const isAuthor = async (c: pg.PoolClient, m: Member, feishuId: string) =>
  (await c.query<{ yes: boolean }>(`select ${isPerson('$1', '$2')} as yes`, [m.id, feishuId])).rows[0].yes;

/** 留痕的一份：AI 建议是谁做的、原定是谁、为什么转交（t 是 ai_task） */
export const TRACE = `json_build_object('executor', t.executor, 'model', t.model, 'at', t.finished_at, 'wanted', t.wanted, 'handover', t.handover)`;

// 版本详情不带文件本身，只带包名、大小、指纹与结构化模拟示范
const VERSION_COLS = 'no, content, example_input, example_output, (example_image is not null or image_from is not null) as has_image, changelog, created_at, package_name, package_size, package_sha256, package_files, github_url, (select ' + TRACE + ' from ai_task t where t.id = ai_task_id) as ai, demo_spec, demo_status, (demo_req_id is not null) as demo_running, (demo_context is not null and trim(demo_context) <> \'\') as has_demo_context, (select ' + TRACE + ' from ai_task t where t.id = demo_ai_task_id) as demo_ai';
type VersionRow = {
  no: number; content: string; example_input: string; example_output: string; changelog: string; created_at: Date;
  ai: { executor: string; model: string; at: string; wanted: string; handover: string } | null;
  demo_spec: unknown | null;
  demo_status: 'pending' | 'ready' | 'skipped' | 'hidden' | 'failed';
  demo_running: boolean;
  has_demo_context: boolean;
  demo_ai: { executor: string; model: string; at: string; wanted: string; handover: string } | null;
  package_name: string | null; package_size: number | null; package_sha256: string | null; package_files: string[] | null; has_image: boolean; github_url: string | null;
};
const toVersion = (resourceId: string, v: VersionRow, summary = '') => ({
  no: v.no, content: v.content, exampleInput: v.example_input, exampleOutput: v.example_output, changelog: v.changelog, createdAt: v.created_at,
  exampleImage: v.has_image ? imagePath(resourceId, v.no) : null, ai: v.ai,
  demoSpec: v.demo_status === 'hidden' ? null : v.demo_spec,
  demoStatus: v.demo_status,
  demoRunning: v.demo_running,
  canGenerateDemo: Boolean(v.content.trim() || summary.trim() || v.has_demo_context),
  demoAi: v.demo_status === 'hidden' ? null : v.demo_ai,
  package: v.package_name ? { name: v.package_name, size: v.package_size, sha256: v.package_sha256, files: v.package_files } : null,
  githubUrl: v.github_url,
});

export async function getResource(pool: pg.Pool, m: Member, id: string) {
  const { rows } = await pool.query<ResourceRow>(
    `select ${cols('$2')}, exists (select 1 from resource_favorite f where f.member_id = $2 and f.resource_id = r.id) as favorited, ${CARD}
       from resource r where r.id = $1`,
    [id, m.id],
  );
  if (!rows[0] || !canSee(rows[0], m)) throw NOT_FOUND();
  // 历史版本只取列表要的几列：全文都读出来，版本一多，打开一次详情就能撑爆内存（#134）
  const [current, versions] = await Promise.all([
    pool.query<VersionRow>(`select ${VERSION_COLS} from resource_version where id = $1`, [rows[0].current_version_id]),
    pool.query<{ no: number; changelog: string; createdAt: Date }>('select no, changelog, created_at as "createdAt" from resource_version where resource_id = $1 order by no desc', [id]),
  ]);
  return {
    ...toSummary(rows[0], m),
    unpublished: rows[0].status === 'unpublished' ? { ...(await lastUnpublish(pool, id))!, byAuthor: rows[0].withdrawn_by_author } : null,
    collected: await collectedOf(pool, id),
    tagsAi: await tagsAiOf(pool, id),
    help: await helpOf(pool, m, id),
    version: toVersion(id, current.rows[0], rows[0].summary),
    versions: versions.rows,
  };
}

/** 从飞书收录来的：原消息、哪个 Agent 提取的、谁什么时候确认的；不是收录来的给 null */
async function collectedOf(pool: pg.Pool, id: string) {
  const { rows } = await pool.query(
    `select c.message_url as "messageUrl", c.agent_name as agent, c.model, m.name as by, c.decided_at as at,
            r.author_feishu_id is not null as "ofOthers"
       from capture c join member m on m.id = c.collector_id join resource r on r.id = c.resource_id
      where c.resource_id = $1 and c.target_id is distinct from c.resource_id limit 1`,
    [id],
  );
  return rows[0] ?? null;
}

/** 标签是 AI 归类的：谁、什么时候；人选的给 null */
async function tagsAiOf(pool: pg.Pool, id: string) {
  const { rows } = await pool.query<{ trace: unknown }>(`select ${TRACE} as trace from resource r join ai_task t on t.id = r.tags_ai_task_id where r.id = $1`, [id]);
  return rows[0]?.trace ?? null;
}

/** 最近一次下架是谁、什么时候、为什么；已下架的资源本来就只有所有者和管理者看得到 */
async function lastUnpublish(pool: pg.Pool, id: string) {
  const { rows } = await pool.query<{ by: string; reason: string; at: Date }>(
    `select a.name as by, e.reason, e.created_at as at from resource_event e join member a on a.id = e.actor_id
      where e.resource_id = $1 and e.action = 'unpublish' order by e.created_at desc limit 1`,
    [id],
  );
  return rows[0] ?? null;
}

/** 本周：北京时间周一零点起 */
const THIS_WEEK = `h.created_at >= date_trunc('week', now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai'`;

/** 「帮到我了」（PRD 5.4）：总人数、本周人数和留了心得的人数、我点过没有、最近的心得 */
async function helpOf(pool: pg.Pool, m: Member, id: string) {
  const { rows } = await pool.query<{ people: number; week_people: number; week_noted: number; mine: string | null }>(
    `select count(*)::int as people, count(*) filter (where ${THIS_WEEK})::int as week_people,
            count(*) filter (where ${THIS_WEEK} and h.note <> '')::int as week_noted, max(h.note) filter (where h.member_id = $2) as mine
       from resource_help h where h.resource_id = $1`,
    [id, m.id],
  );
  const notes = await pool.query<{ name: string; note: string; at: Date }>(
    `select a.name, h.note, h.updated_at as at from resource_help h join member a on a.id = h.member_id
      where h.resource_id = $1 and h.note <> '' order by h.updated_at desc, h.member_id limit 50`,
    [id],
  );
  const h = rows[0];
  return { people: h.people, week: { people: h.week_people, noted: h.week_noted }, mine: h.mine === null ? null : { note: h.mine }, notes: notes.rows };
}

/** 点「帮到我了」或改心得；再点只更新心得，不多算一次。作者给自己点不算，所以直接不收 */
export async function setHelp(pool: pg.Pool, m: Member, id: string, note: string) {
  await tx(pool, async c => {
    const r = await lockVisible(c, id, m, 'share');
    if (r.owner_id === m.id || r.by_me) throw new ApiError(403, '自己分享的不能给自己点');
    if (r.status !== 'published') throw new ApiError(409, `资源现在是「${STATUS_TEXT[r.status]}」，不能这样操作`);
    await c.query(
      `insert into resource_help (member_id, resource_id, note) values ($1, $2, $3)
       on conflict (member_id, resource_id) do update set note = excluded.note, updated_at = now()`,
      [m.id, id, note],
    );
  });
  return getResource(pool, m, id);
}

export async function removeHelp(pool: pg.Pool, m: Member, id: string) {
  await pool.query('delete from resource_help where member_id = $1 and resource_id = $2', [m.id, id]);
  return getResource(pool, m, id);
}

/** 我分享的东西本周帮到几位同事（同一个人只算一次）、其中几位留了心得 */
export async function helpedThisWeek(pool: pg.Pool, m: Member) {
  const { rows } = await pool.query<{ people: number; noted: number }>(
    `select count(distinct h.member_id)::int as people, count(distinct h.member_id) filter (where h.note <> '')::int as noted
       from resource_help h join resource r on r.id = h.resource_id where r.owner_id = $1 and ${THIS_WEEK}`,
    [m.id],
  );
  return rows[0];
}

export async function getVersion(pool: pg.Pool, m: Member, id: string, no: number) {
  await getResource(pool, m, id);
  const { rows } = await pool.query<VersionRow>(`select ${VERSION_COLS} from resource_version where resource_id = $1 and no = $2`, [id, no]);
  if (!rows[0]) throw new ApiError(404, '没有这个版本');
  return toVersion(id, rows[0]);
}

/** 效果样例的截图；看不到资源的人也看不到图 */
export async function getExampleImage(pool: pg.Pool, m: Member, id: string, no: number): Promise<Pick<ExampleImage, 'type' | 'data'>> {
  const { rows } = await pool.query<ResourceRow & { data: Buffer | null; type_: string }>(
    `select ${cols('$2')}, i.example_image as data, i.example_image_type as type_ from resource r join resource_version v on v.resource_id = r.id join resource_version i on i.id = coalesce(v.image_from, v.id) where r.id = $1 and v.no = $3`, [id, m.id, no]);
  if (!rows[0] || !canSee(rows[0], m) || !rows[0].data) throw new ApiError(404, '没有这张截图');
  return { type: rows[0].type_, data: rows[0].data };
}

export async function addVersion(pool: pg.Pool, m: Member, id: string, v: VersionInput) {
  const no = await tx(pool, async c => {
    const r = await lockVisible(c, id, m);
    if (r.owner_id !== m.id) throw new ApiError(403, '只有所有者能发新版本');
    checkVersionFits(r.type, v);
    if (v.aiTaskId) await checkAiTask(c, m, v.aiTaskId, r.type);
    const created = await insertVersion(c, id, m, v);
    await event(c, id, m.id, 'new_version');
    return created.no;
  });
  return { no };
}

/** 从飞书收录时新建的（不是收藏已有的）：介绍和样例的要求比自己上传的严 */
const FROM_CAPTURE = 'exists (select 1 from capture c where c.resource_id = $1 and c.target_id is distinct from c.resource_id)';

export async function editResource(pool: pg.Pool, m: Member, id: string, info: ResourceInput) {
  await tx(pool, async c => {
    await checkTags(c, info.tags);
    const r = await lockVisible(c, id, m);
    if (r.owner_id !== m.id) throw new ApiError(403, '只有所有者能修改资源信息');
    if (!info.summary) {
      const { rows } = await c.query<{ captured: boolean }>(`select ${FROM_CAPTURE} as captured`, [id]);
      if (rows[0].captured) throw new ApiError(400, '收录的内容，一句话介绍不能为空');
    }
    // 标签改过就不再算 AI 归类的
    await c.query(`update resource set title = $2, summary = $3, tags = $4, original = $5, paint = coalesce($6, paint), updated_at = now(),
        tags_ai_task_id = case when tags @> $4 and tags <@ $4 then tags_ai_task_id end where id = $1`, [id, info.title, info.summary, info.tags, info.original, info.paint ?? null]);
    await event(c, id, m.id, 'edit');
  });
  return getResource(pool, m, id);
}

const STATUS_TEXT: Record<string, string> = { draft: '草稿', published: '已上架', unpublished: '已下架' };

export async function changeStatus(pool: pg.Pool, m: Member, id: string, action: 'publish' | 'unpublish' | 'restore', reason = '') {
  await tx(pool, async c => {
    const r = await lockVisible(c, id, m);
    const from = { publish: 'draft', unpublish: 'published', restore: 'unpublished' }[action];
    if (action === 'publish' && r.owner_id !== m.id) throw new ApiError(403, '只有所有者能上架');
    if (action === 'restore' && r.withdrawn_by_author && !r.by_me) throw new ApiError(403, '这是原作者撤下的，只有原作者能恢复');
    // 原作者能撤下别人收录的，但管理者、所有者下架的他不能恢复
    const byAuthor = r.by_me && (action === 'unpublish' || r.withdrawn_by_author);
    if (action !== 'publish' && r.owner_id !== m.id && !m.isAdmin && !byAuthor) throw new ApiError(403, '只有所有者或管理者能下架、恢复');
    if (r.status !== from) throw new ApiError(409, `资源现在是「${STATUS_TEXT[r.status]}」，不能这样操作`);
    if (action === 'publish') {
      // 自己上传的，效果样例选填（2026-12-24 的新上传页没有这一项，#158）；从飞书收录来的 Prompt 还是要有
      const { rows } = await c.query<{ lacking: boolean }>(
        `select ${FROM_CAPTURE}
           and trim(v.example_output) = '' and v.example_image is null and v.image_from is null as lacking from resource_version v where v.id = $2`, [id, r.current_version_id]);
      if (rows[0]?.lacking) throw new ApiError(409, '收录的内容上架前要有效果样例（输出的文字或截图）');
      await c.query(`update resource set status = 'published', published_at = now(), updated_at = now() where id = $1`, [id]);
    } else if (action === 'unpublish') {
      await c.query(`update resource set status = 'unpublished', unpublished_at = now(), updated_at = now(), withdrawn_by_author = $2 where id = $1`, [id, r.by_me]);
      if (r.current_version_id) {
        await c.query('update resource_version set demo_req_id = null where id = $1', [r.current_version_id]);
      }
    } else {
      await c.query(`update resource set status = 'published', unpublished_at = null, updated_at = now(), withdrawn_by_author = false where id = $1`, [id]);
      if (r.current_version_id) {
        await c.query(`update resource_version set demo_req_id = null, demo_next_at = now() where id = $1 and demo_status = 'pending'`, [r.current_version_id]);
      }
    }
    await event(c, id, m.id, action, reason);
  });
  return getResource(pool, m, id);
}

/** 取用：在同一个事务里锁行、判可见、读当前版本、写取用记录，返回的正文和记录的版本一定一致 */
export async function useResource(pool: pg.Pool, m: Member, id: string, method: 'copy' | 'form' | 'github') {
  return tx(pool, async c => {
    const r = await lockVisible(c, id, m, 'share');
    if (r.type !== 'prompt' && method !== 'github') throw new ApiError(409, 'Skill 请用下载');
    const { rows } = await c.query<{ id: string; no: number; content: string; github_url: string | null }>(
      'select id, no, content, github_url from resource_version where id = $1 and resource_id = $2',
      [r.current_version_id, id],
    );
    if (method === 'github' && !rows[0].github_url) throw new ApiError(409, '这个资源不在 GitHub 上');
    await c.query('insert into resource_use (member_id, resource_id, version_id, method) values ($1, $2, $3, $4)', [m.id, id, rows[0].id, method]);
    return { content: rows[0].content, versionNo: rows[0].no };
  });
}

/** 下载 Skill 当前版本的文件包：同一事务里锁行、判可见、读包、记一条下载，拿到的和记的是同一个版本 */
export async function downloadPackage(pool: pg.Pool, m: Member, id: string) {
  return tx(pool, async c => {
    const r = await lockVisible(c, id, m, 'share');
    if (r.type !== 'skill') throw new ApiError(409, 'Prompt 请用复制取用');
    const { rows } = await c.query<{ id: string; package: Buffer | null; package_name: string }>(
      'select id, package, package_name from resource_version where id = $1 and resource_id = $2',
      [r.current_version_id, id],
    );
    const file = rows[0].package;
    if (!file) throw new ApiError(409, '这个 Skill 放在 GitHub 上，请去仓库下载');
    await c.query(`insert into resource_use (member_id, resource_id, version_id, method) values ($1, $2, $3, 'download')`, [m.id, id, rows[0].id]);
    return { name: rows[0].package_name, data: file };
  });
}

export async function favoriteIn(c: pg.PoolClient, m: Member, id: string) {
  await lockVisible(c, id, m, 'share');
  await c.query('insert into resource_favorite (member_id, resource_id) values ($1, $2) on conflict do nothing', [m.id, id]);
}

export async function setFavorite(pool: pg.Pool, m: Member, id: string, on: boolean) {
  if (on) {
    await tx(pool, c => favoriteIn(c, m, id));
  } else {
    await pool.query('delete from resource_favorite where member_id = $1 and resource_id = $2', [m.id, id]);
  }
}

export interface ListFilter {
  type?: string;
  tag?: string;
  words?: string[];
  /** 只看我收藏的 */
  favorited?: boolean;
  limit: number;
  offset?: number;
}

/** 搜索查这些：标题、介绍、作者、标签、当前版本的正文 */
const SEARCH_TEXT = `concat_ws(' ', r.title, r.summary, r.author_name, array_to_string(r.tags, ' '), (select v.content from resource_version v where v.id = r.current_version_id))`;

/** 已上架的列表（浏览、搜索、最近上新）：标题就命中的在前，其余按上架时间倒序；total 是符合条件的总数，favorites 是其中我收藏的 */
export async function listPublished(pool: pg.Pool, m: Member, f: ListFilter) {
  const from = `from resource r
      where r.status = 'published'
        and ($1::text is null or r.type = $1)
        and ($2::text is null or $2 = any (r.tags))
        and ${hasWords('$3', SEARCH_TEXT)}`;
  const params = [f.type ?? null, f.tag ?? null, f.words ?? []];
  const mine = (member: string) => `exists (select 1 from resource_favorite fv where fv.member_id = ${member} and fv.resource_id = r.id)`;
  const [page, all] = await Promise.all([
    pool.query<ResourceRow>(
      `select ${cols('$4')}, ${mine('$4')} as favorited, ${CARD}
         ${from} and (not $7::boolean or ${mine('$4')}) order by ${hasWords('$3', 'r.title')} desc, r.published_at desc, r.id limit $5 offset $6`,
      [...params, m.id, f.limit, f.offset ?? 0, f.favorited ?? false],
    ),
    pool.query<{ n: number; fav: number }>(`select count(*)::int as n, count(*) filter (where ${mine('$4')})::int as fav ${from}`, [...params, m.id]),
  ]);
  const { n, fav } = all.rows[0];
  return { resources: page.rows.map(r => toSummary(r, m)), total: f.favorited ? fav : n, favorites: fav };
}

export async function listMine(pool: pg.Pool, m: Member) {
  const { rows } = await pool.query<ResourceRow>(
    `select ${cols('$1')}, exists (select 1 from resource_favorite fv where fv.member_id = $1 and fv.resource_id = r.id) as favorited, ${CARD}
       from resource r where r.owner_id = $1 order by r.updated_at desc, r.id limit 200`,
    [m.id],
  );
  return rows.map(r => toSummary(r, m));
}

/** 别人从飞书收录、署我名字的（PRD 5.6）：上架过的才看得到 */
export async function listAuthored(pool: pg.Pool, m: Member) {
  const { rows } = await pool.query<ResourceRow>(
    `select ${cols('$1')}, exists (select 1 from resource_favorite fv where fv.member_id = $1 and fv.resource_id = r.id) as favorited, ${CARD}
       from resource r where ${isPerson('$1', 'r.author_feishu_id')} and r.status <> 'draft' order by r.updated_at desc, r.id limit 200`,
    [m.id],
  );
  return rows.map(r => toSummary(r, m));
}

/** 我的常用（PRD 4.1）：收藏的在前（按收藏时间倒序），其余按最近取用倒序；同一资源只出现一次；看不到的不出现 */
export async function listCommon(pool: pg.Pool, m: Member) {
  const { rows } = await pool.query<ResourceRow>(
    `with fav as (select resource_id, created_at from resource_favorite where member_id = $1),
          used as (select resource_id, max(created_at) as last_used from resource_use where member_id = $1 group by resource_id)
     select ${cols('$1')}, (f.resource_id is not null) as favorited, ${CARD}
       from resource r
       left join fav f on f.resource_id = r.id
       left join used u on u.resource_id = r.id
      where (f.resource_id is not null or u.resource_id is not null)
        and (r.status = 'published' or r.owner_id = $1 or $2)
      order by (f.resource_id is null), f.created_at desc nulls last, u.last_used desc nulls last, r.id
      limit 200`,
    [m.id, m.isAdmin],
  );
  return rows.map(r => toSummary(r, m));
}

/** 全部已下架的资源（PRD 第 6 节：管理者能恢复），只给管理者；按下架时间倒序 */
export async function listUnpublished(pool: pg.Pool, m: Member) {
  if (!m.isAdmin) throw new ApiError(403, '只有管理者能看全部已下架的资源');
  const { rows } = await pool.query<ResourceRow>(
    `select ${cols('$1')}, ${CARD},
            exists (select 1 from resource_favorite fv where fv.member_id = $1 and fv.resource_id = r.id) as favorited
       from resource r where r.status = 'unpublished' order by r.unpublished_at desc, r.id limit 200`,
    [m.id],
  );
  return rows.map(r => toSummary(r, m));
}
