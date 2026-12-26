// v4.0 平台里的 AI 功能（PRD v4.0 第 4.2、5.1、5.2、11 节，issue #132、#158、#176）：补全 Skill 的使用说明和标签、建议 Prompt 里的变量、上传时归类用途标签（Prompt 还起标题、写介绍、标填空）、批量上传时每条都做这几样、自动整理知识库、给 GitHub 项目写简介和归类。
// 平台只排任务、验结果；真正调 AI 的是 Mac 上的 AI 助手（aiWorker.ts），用本机登录的 Claude 或 Codex。
// 前四项的结果只是建议：作者在表单里确认、存下来才生效，存的那一版记着是哪次任务。后台的几样没有人点，AI 助手空下来就自动排，结果直接用（wikiAuto.ts、demoAuto.ts、projectsAuto.ts）。
import type http from 'node:http';
import type pg from 'pg';
import { send } from '../http.ts';
import type { AgentKey } from './captures.ts';
import { allow, bad, type Body, bodyOf, jsonOf, needAdmin, text } from './input.ts';
import { blanksOf, holderList } from './blanks.ts';
import { BAD_OUTPUT, closed, data, DATA_ONLY, obj, type Spec, str, strings } from './aiSpec.ts';
import { applyDemo, DEMO_PER_HOUR, DEMO_TIMEOUT_MS, failDemo, queueDemo, settleDemos } from './demoAuto.ts';
import { DEMO_SPEC } from './demoSpec.ts';
import { applyProjects, failProjects, PROJECTS_PER_HOUR, PROJECTS_SPEC, queueProjects } from './projectsAuto.ts';
import { applyWiki, queueWiki, WIKI_PER_HOUR, WIKI_SPEC } from './wikiAuto.ts';
import { ApiError, TRACE, tx } from './resources.ts';
import type { Member } from './session.ts';
import { tagsForAi } from './tags.ts';

const EXECUTORS = ['claude', 'codex'] as const;
export type Executor = (typeof EXECUTORS)[number];
const NAME: Record<Executor, string> = { claude: 'Claude', codex: 'Codex' };
const INTERACTIVE_FEATURES = ['skill_info', 'prompt_vars', 'classify', 'batch'] as const;
const BACKGROUND_FEATURES = ['wiki', 'demo', 'projects'] as const;
const FEATURES = [...INTERACTIVE_FEATURES, ...BACKGROUND_FEATURES] as const;
export type Feature = (typeof FEATURES)[number];

/** AI 助手几秒来一次；这么久没来就当它不在线 */
const ONLINE = `interval '1 minute'`;
/** 排队加执行最多等这么久 */
const TIMEOUT = `interval '4 minutes'`;
/** demo 任务单独短超时，避免占住助手 */
const DEMO_TIMEOUT = `interval '90 seconds'`;
/** 每人每小时最多几次。归类是填表时自动做的，次数放宽 */
const PER_HOUR: Record<Feature, number> = { skill_info: 20, prompt_vars: 20, classify: 60, batch: 20, wiki: WIKI_PER_HOUR, demo: DEMO_PER_HOUR, projects: PROJECTS_PER_HOUR };
/** 上传表单自己排的，不是人点的按钮（绝不含后台的几样） */
const AUTO: Feature[] = ['classify', 'batch'];
type Background = (typeof BACKGROUND_FEATURES)[number];
const isBackground = (f: Feature): f is Background => BACKGROUND_FEATURES.some(b => b === f);
const QUEUE = { wiki: queueWiki, demo: queueDemo, projects: queueProjects };
/** 按租户记录上一次空闲拉取的后台类型，几样轮着来 */
const lastBackground = new Map<string, Background>();

const oneOf = <T extends string>(all: readonly T[], v: unknown, label: string): T => {
  const hit = all.find(x => x === v);
  if (!hit) throw bad(`${label}只能是 ${all.join('、')}`);
  return hit;
};
/** 归类只看开头这么多字：够判断用途，又不会让长文拖慢 */
const CLASSIFY_READS = 8000;
/** 批量上传一次最多几条（web/src/v4/splitPrompts.ts 也写着）；整批一共给 AI 看这么多字，每条平分 */
export const MAX_BATCH = 30;
const BATCH_READS = 60000;
const knownTags = (given: unknown, tags: string[]) => [...new Set(strings(given))].filter(t => tags.includes(t)).slice(0, 3);

/* 上传 Prompt 时一次给全：标题、介绍、标签、占位的名字。一条和批量用同一套说法和检查 */
const IDEA_FIELDS = {
  title: { type: 'string' }, summary: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } },
  blanks: { type: 'array', items: closed({ no: { type: 'integer' }, name: { type: 'string' }, multiline: { type: 'boolean' } }) },
};
const ideaRules = (tags: string) => [
  'title：这条 Prompt 的名字，简体中文，4 到 16 个字，说清它帮人做成什么（如「周报改写助手」），不加书名号、序号和句号；已经给了标题的照抄。',
  'summary：放在标题下面的一句话介绍，简体中文，6 到 18 个字，说标题没说到的特点、做法或得到什么（如标题「客服回复润色」配「语气友好但不过度道歉」），不重复标题，只说正文里有的，句末不加句号。',
  `tags：1 到 3 个用途标签，按它帮人做成的事归类，不按里面出现的个别词，最贴切的放第一个，只在确实符合时才给第二、第三个；看不出用途时给空数组。只能从下面这些里选，冒号后面是这一类放什么，tags 里只写冒号前面的名字：\n${tags}`,
  'blanks：「可能是占位的地方」里，确实是留给使用的人自己填的，才给一项：no 是清单里的编号；name 是这个空的名字，简体中文，2 到 8 个字，放回原处读得通（如「最近〔XX〕天」叫「天数」），同一样东西用同一个名字，不同的用不同的名字；multiline 表示要填一大段。小标题（如【角色】【要求】）、代码、示例、固定写法都不是占位。没有清单就给空数组。',
].join('\n');
/** 正文，加上程序找出来的可能是占位的地方 */
const promptData = (label: string, title: unknown, content: string) => {
  const list = holderList(content);
  return data(label, `${str(title) && `标题：${str(title)}\n`}正文：\n${content}${list && `\n\n可能是占位的地方（用〔〕圈出，前后是它旁边的字）：\n${list}`}`);
};
const ideaOf = (x: Body, content: string, tags: string[]) => ({
  title: str(x.title).slice(0, 100), summary: str(x.summary).replace(/\s+/g, ' ').replace(/。$/, '').slice(0, 60), tags: knownTags(x.tags, tags), blanks: blanksOf(x.blanks, content),
});

const SPECS: Record<Feature, Spec> = {
  skill_info: {
    input: b => ({ skill: text(b, 'skill', 'SKILL.md', 60000, true), files: strings(b.files).slice(0, 300).map(f => f.slice(0, 300)), needs: strings(b.needs).slice(0, 50).map(n => n.slice(0, 100)) }),
    schema: closed({ usage: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } }),
    prompt: (i, tags) => [
      '你在帮同事把一个 Agent Skill 上架到团队的分享平台。根据下面的资料写两样东西：',
      '1. usage：使用说明，简体中文，纯文字不用 Markdown 标记，300 字以内，依次分四段，每段以小标题加冒号开头：「适合什么时候用：」「怎么安装：」「怎么触发：」「需要什么：」。资料里没写的不要编；安装办法没写时，写把文件夹放进自己所用 AI 工具的 Skill 目录。需要什么只写资料里出现的依赖，没有就写「没有额外依赖」。',
      `2. tags：最多 3 个用途标签，只能从下面这些里选，冒号后面是这一类放什么，tags 里只写冒号前面的名字：\n${tags}`,
      DATA_ONLY, data('SKILL.md', String(i.skill)), data('文件列表', strings(i.files).join('\n')), data('脚本里用到的依赖', strings(i.needs).join('、') || '没认出来'),
    ].join('\n\n'),
    check(out, _input, tags) {
      const usage = str(out.usage).slice(0, 5000);
      return usage ? { usage, tags: knownTags(out.tags, tags) } : null;
    },
  },
  prompt_vars: {
    input: b => ({ content: text(b, 'content', 'Prompt 正文', 50000, true) }),
    schema: closed({ variables: { type: 'array', items: closed({ text: { type: 'string' }, name: { type: 'string' }, multiline: { type: 'boolean' }, required: { type: 'boolean' } }) } }),
    prompt: i => [
      '下面是一份别人要反复使用的 Prompt。找出每次用都要换的具体内容（如某个日期、公司名、产品名、一段待处理的材料、「在这里粘贴……」这种占位），建议把它们变成表单里的空格。',
      'variables 里每项：text 是正文里要被替换的原文，必须一字不差照抄、尽量短；name 是空格的名字，简体中文，2 到 8 个字；multiline 表示要填一大段；required 表示不填就没法用。最多 8 个。角色设定、固定要求、输出格式不要动；已经写成 {{…}} 的不要管。没有合适的就给空数组。',
      DATA_ONLY, data('Prompt 正文', String(i.content)),
    ].join('\n\n'),
    check(out, input) {
      if (!Array.isArray(out.variables)) return null;
      // 已经是变量的部分不能再套一层
      const plain = String(input.content).replace(/\{\{[^{}]*\}\}/g, '\u0000');
      const seen = new Set<string>();
      const variables = out.variables.map(obj).flatMap(v => {
        const from = typeof v.text === 'string' ? v.text : '';
        const name = str(v.name).slice(0, 20);
        if (!from.trim() || !plain.includes(from) || !name || /[{}|:]/.test(name) || seen.has(from)) return [];
        seen.add(from);
        return [{ text: from, name, multiline: v.multiline === true, required: v.required === true }];
      });
      return { variables: variables.slice(0, 8) };
    },
  },
  classify: {
    input(b) {
      const input = {
        type: oneOf(['prompt', 'skill'] as const, b.type, '类型'), title: text(b, 'title', '标题', 100), summary: text(b, 'summary', '一句话介绍', 300),
        content: text(b, 'content', '内容', 60000).slice(0, CLASSIFY_READS), files: strings(b.files).slice(0, 100).map(f => f.slice(0, 200)), repo: text(b, 'repo', '仓库', 200),
      };
      if (!input.content && !input.repo && !input.files.length) throw bad('还没有能归类的内容');
      return input;
    },
    schema: (i: Body) => closed(i.type === 'prompt' ? IDEA_FIELDS : { tags: IDEA_FIELDS.tags }),
    prompt: (i, tags) => (i.type === 'prompt' ? [
      '下面是要分享出去给别人反复使用的一条 Prompt，太长的只给了开头。', ideaRules(tags), DATA_ONLY,
      ...(i.summary ? [data('作者写的介绍', String(i.summary))] : []), promptData('Prompt', i.title, String(i.content)),
    ] : [
      '下面是同事要分享到团队平台的一个 Agent Skill。按它帮人做成的事归类，不按里面出现的个别词。',
      `tags：1 到 3 个用途标签，最贴切的放第一个，只在确实符合时才给第二、第三个；内容看不出用途时给空数组。只能从下面这些里选，冒号后面是这一类放什么，tags 里只写冒号前面的名字：\n${tags}`,
      DATA_ONLY,
      ...([['标题', i.title], ['一句话介绍', i.summary], ['GitHub 仓库', i.repo], ['文件列表', strings(i.files).join('\n')], ['SKILL.md', i.content]] as [string, unknown][])
        .filter(([, v]) => v).map(([label, v]) => data(label, String(v))),
    ]).join('\n\n'),
    check: (out, i, tags) => (!Array.isArray(out.tags) ? null : i.type === 'prompt' ? ideaOf(out, str(i.content), tags) : { tags: knownTags(out.tags, tags) }),
  },
  batch: {
    input(b) {
      const given = Array.isArray(b.items) ? b.items.map(obj) : [];
      if (!given.length || given.length > MAX_BATCH) throw bad(`一次要有 1 到 ${MAX_BATCH} 条`);
      const reads = Math.floor(BATCH_READS / given.length);
      const items = given.map((i, at) => {
        return { title: text(i, 'title', '标题', 100), content: text(i, 'content', `第 ${at + 1} 条的正文`, 60000, true).slice(0, reads) };
      });
      return { items };
    },
    schema: closed({ items: { type: 'array', items: closed({ no: { type: 'integer' }, name_line: { type: 'boolean' }, ...IDEA_FIELDS }) } }),
    prompt: (i, tags) => {
      const items = (i.items as Body[]).map(obj);
      return [
        `下面是要一起分享出去给别人反复使用的 ${items.length} 条 Prompt，太长的只给了开头。每条单独判断，互不影响；items 里每条一项，不多不少，no 是第几条。`,
        'name_line：正文的第一行只是这条 Prompt 的名字、删掉它 Prompt 照样完整，才是 true；第一行是给 AI 的话（角色、要求、任务），或者拿不准，都是 false。是 true 的，title 就照抄这一行。',
        ideaRules(tags),
        DATA_ONLY,
        ...items.map((x, at) => promptData(`第${at + 1}条`, x.title, str(x.content))),
      ].join('\n\n');
    },
    // 按 no 对回原来的顺序；漏了的那条给空的，由人自己填
    check(out, input, tags) {
      if (!Array.isArray(out.items)) return null;
      const got = new Map(out.items.map(obj).map(x => [x.no, x]));
      const items = (input.items as Body[]).map((i, at) => {
        const x = got.get(at + 1) ?? {};
        return { ...ideaOf(x, str(i.content), tags), nameLine: x.name_line === true };
      });
      return items.some(x => x.title || x.tags.length) ? { items } : null;
    },
  },
  wiki: WIKI_SPEC,
  demo: DEMO_SPEC,
  projects: PROJECTS_SPEC,
};

const tagNames = async (c: pg.Pool | pg.PoolClient) => (await c.query<{ name: string }>('select name from resource_tag')).rows.map(r => r.name);

/* ---------- 设置与状态 ---------- */

interface State { executor: Executor; ok: boolean; detail: string; checkedAt: Date; online: boolean }
async function states(pool: pg.Pool): Promise<Map<string, State>> {
  const { rows } = await pool.query<State>(
    `select executor, ok, detail, checked_at as "checkedAt", seen_at > now() - ${ONLINE} as online from ai_executor`);
  return new Map(rows.map(r => [r.executor, r]));
}
type Setting = { feature: string; executor: Executor | null; backup: Executor | null; by: string | null; updated_at: Date };
async function settings(pool: pg.Pool) {
  const { rows } = await pool.query<Setting>('select s.feature, s.executor, s.backup, m.name as by, s.updated_at from ai_setting s left join member m on m.id = s.updated_by');
  const of = (f: string) => rows.find(r => r.feature === f)!;
  return { byDefault: of('default').executor!, of };
}
const OFFLINE = 'AI 助手不在线';
const reasonOf = (state: State | undefined) => (!state?.online ? OFFLINE : state.ok ? '' : state.detail || '原因未知');
/** 不能用的原因，带上是哪家；能用返回空 */
function problemOf(state: State | undefined, executor: Executor): string {
  const reason = reasonOf(state);
  return !reason || reason === OFFLINE ? reason : `${NAME[executor]} 用不了：${reason}`;
}

/** 功能现在能不能用、由谁做；主执行方不可用而且设了备用，就由备用做并写明原因 */
export async function planOf(pool: pg.Pool, feature: Feature) {
  const [set, now] = [await settings(pool), await states(pool)];
  const { executor, backup } = set.of(feature);
  const wanted = executor ?? set.byDefault;
  const spare = backup === wanted ? null : backup;
  const problem = problemOf(now.get(wanted), wanted);
  if (!problem) return { wanted, executor: wanted, backup: spare, handover: '', problem: '' };
  if (spare && !problemOf(now.get(spare), spare)) return { wanted, executor: spare, backup: null, handover: problem.slice(0, 300), problem: '' };
  return { wanted, executor: wanted, backup: null, handover: '', problem };
}

async function adminView(pool: pg.Pool) {
  const [set, now] = [await settings(pool), await states(pool)];
  return {
    byDefault: set.byDefault,
    executors: EXECUTORS.map(e => ({ id: e, problem: reasonOf(now.get(e)), checkedAt: now.get(e)?.checkedAt ?? null })),
    features: FEATURES.map(f => ({ id: f, executor: set.of(f).executor, backup: set.of(f).backup })),
  };
}

async function saveSetting(pool: pg.Pool, m: Member, b: Body) {
  const feature = oneOf(['default', ...FEATURES] as const, b.feature, '功能');
  const pick = (key: string, label: string) => (b[key] === null || b[key] === undefined ? null : oneOf(EXECUTORS, b[key], label));
  const executor = pick('executor', '执行方');
  const backup = pick('backup', '备用执行方');
  if (feature === 'default' && (!executor || backup)) throw bad('默认执行方要选一个，备用在各个功能里设');
  if (executor && executor === backup) throw bad('备用不能和执行方相同');
  await pool.query('update ai_setting set executor = $2, backup = $3, updated_by = $4, updated_at = now() where feature = $1', [feature, executor, backup, m.id]);
}

/* ---------- 成员：交任务、看结果 ---------- */

/** 等太久的算失败：AI 助手中途停了也不会一直转圈 */
async function sweep(pool: pg.Pool) {
  await pool.query(
    `update ai_task set status = 'failed', input = null, finished_at = now(), error = 'AI 助手太久没有回应，请重试'
      where status in ('queued', 'running')
        and ((feature = 'demo' and created_at < now() - ${DEMO_TIMEOUT}) or (feature <> 'demo' and created_at < now() - ${TIMEOUT}))`,
  );
  await settleDemos(pool);
}

async function createTask(pool: pg.Pool, m: Member, b: Body) {
  // 成员交互入口只接四种实时功能；后台的几样走空闲调度或专用资源接口
  const feature = oneOf(INTERACTIVE_FEATURES, b.feature, '功能');
  const input = SPECS[feature].input(b);
  await sweep(pool);
  const plan = await planOf(pool, feature);
  if (plan.problem) throw new ApiError(503, `${plan.problem}。可以先自己填${m.isAdmin ? '，或到管理页的「AI 接入」换一个执行方' : ''}`);
  return tx(pool, async c => {
    // 同一个人的请求排队判断，连点也不会超额
    await c.query('select 1 from member where id = $1 for update', [m.id]);
    // 归类跟着内容走：内容又改了，还没开始做的旧任务就不做了。其他功能是自己点的，一次一个
    const auto = AUTO.includes(feature);
    if (auto) await c.query(`update ai_task set status = 'failed', input = null, finished_at = now(), error = '内容又改了，这次没做' where member_id = $1 and feature = $2 and status = 'queued'`, [m.id, feature]);
    const { rows: [n] } = await c.query<{ open: number; hour: number }>(
      `select count(*) filter (where status in ('queued', 'running'))::int as open, count(*) filter (where created_at > now() - interval '1 hour')::int as hour from ai_task
        where member_id = $1 and case when $2 then feature = $3 else feature <> all ($4) and feature <> all ($5) end`, [m.id, auto, feature, AUTO, BACKGROUND_FEATURES]);
    if (n.open && !auto) throw new ApiError(409, '上一个还没做完，等它结束再试');
    if (n.hour >= PER_HOUR[feature]) throw new ApiError(429, `一小时最多用 ${PER_HOUR[feature]} 次，请稍后再试`);
    const { rows } = await c.query<{ id: string }>(
      'insert into ai_task (member_id, feature, wanted, executor, backup, handover, input) values ($1, $2, $3, $4, $5, $6, $7) returning id',
      [m.id, feature, plan.wanted, plan.executor, plan.backup, plan.handover, jsonOf(input)]);
    return rows[0].id;
  });
}

async function readTask(pool: pg.Pool, m: Member, id: string) {
  await sweep(pool);
  const { rows } = await pool.query(`select t.id, t.status, t.error, t.result, ${TRACE} as trace from ai_task t where t.id = $1 and t.member_id = $2`, [id, m.id]);
  if (!rows[0]) throw new ApiError(404, '没有这个任务');
  return rows[0];
}

/** 存版本时带的任务编号：要是自己的、做完的、和资源类型对得上 */
export async function checkAiTask(c: pg.PoolClient, m: Member, id: string, type: string) {
  const { rowCount } = await c.query(`select 1 from ai_task where id = $1 and member_id = $2 and status = 'done' and feature = any ($3)`, [id, m.id, type === 'skill' ? ['skill_info'] : ['prompt_vars', 'classify', 'batch']]);
  if (!rowCount) throw bad('AI 建议的编号不对，请重新生成一次');
}

/** 存的标签和自己某次归类的结果一样，才记成 AI 归的；改过的就是人选的，返回空。at：批量上传时是那一批的第几条，从 0 数 */
export async function tagsTaskOf(c: pg.PoolClient, m: Member, id: string, tags: string[], at?: number): Promise<string | null> {
  if (!id || !tags.length) return null;
  const { rows } = await c.query<{ tags: unknown }>(
    `select case when feature = 'classify' then result -> 'tags' else result -> 'items' -> $3::int -> 'tags' end as tags
       from ai_task where id = $1 and member_id = $2 and status = 'done' and feature = $4`, [id, m.id, at ?? null, at === undefined ? 'classify' : 'batch']);
  const given = strings(rows[0]?.tags);
  return given.length === tags.length && tags.every(t => given.includes(t)) ? id : null;
}

export async function handleAi(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: Member): Promise<boolean> {
  const task = url.pathname.match(/^\/api\/v4\/ai\/tasks\/([0-9a-f-]{36})$/);
  try {
    if (url.pathname === '/api/v4/ai') {
      allow(req, 'GET');
      const plans = await Promise.all(FEATURES.map(async f => [f, await planOf(pool, f)] as const));
      send(res, 200, { features: Object.fromEntries(plans.map(([f, p]) => [f, { executor: p.executor, problem: p.problem }])) });
    } else if (url.pathname === '/api/v4/ai/tasks') {
      allow(req, 'POST');
      send(res, 201, { id: await createTask(pool, m, await bodyOf(req)) });
    } else if (task) {
      allow(req, 'GET');
      send(res, 200, { task: await readTask(pool, m, task[1]) });
    } else if (url.pathname === '/api/v4/admin/ai') {
      needAdmin(m);
      if (req.method === 'PUT') await saveSetting(pool, m, await bodyOf(req));
      else allow(req, 'GET');
      send(res, 200, await adminView(pool));
    } else return false;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    send(res, e.status, { error: e.message });
  }
  return true;
}

/* ---------- AI 助手：取任务、交结果 ---------- */

const schemaOf = (feature: Feature, input: Body) => {
  const { schema } = SPECS[feature];
  return typeof schema === 'function' ? schema(input) : schema;
};

async function next(pool: pg.Pool, key: AgentKey, b: Body) {
  const given = obj(b.executors);
  for (const e of EXECUTORS) {
    const s = obj(given[e]);
    if (typeof s.ok !== 'boolean' || typeof s.checkedAt !== 'string' || Number.isNaN(Date.parse(s.checkedAt))) throw bad(`要写明 ${e} 能不能用、什么时候查的`);
    await pool.query(
      `insert into ai_executor (executor, ok, detail, checked_at) values ($1, $2, $3, $4)
       on conflict (executor) do update set ok = excluded.ok, detail = excluded.detail, checked_at = excluded.checked_at, seen_at = now()`,
      [e, s.ok, str(s.detail).slice(0, 300), new Date(s.checkedAt)]);
  }
  await sweep(pool);
  // 手上还有活，只来报个到
  if (b.busy === true) return null;
  // 先看有没有成员正在等的交互任务；空着时从上次的下一样开始轮，拉取一条（已经有排着的，后面几样自己不会再排）
  const { rows: waitingInteractive } = await pool.query(
    `select 1 from ai_task t join member m on m.id = t.member_id where t.status = 'queued' and m.tenant_key = $1 and t.feature = any ($2) limit 1`,
    [key.tenant, INTERACTIVE_FEATURES],
  );
  if (!waitingInteractive.length) {
    const last = lastBackground.get(key.tenant);
    const from = last ? BACKGROUND_FEATURES.indexOf(last) + 1 : 0;
    for (const f of [...BACKGROUND_FEATURES.slice(from), ...BACKGROUND_FEATURES.slice(0, from)]) await QUEUE[f](pool, key.tenant, await planOf(pool, f));
  }
  const { rows } = await pool.query<{ id: string; feature: Feature; executor: Executor; input: Body }>(
    `update ai_task set status = 'running' where id = (
       select t.id from ai_task t join member m on m.id = t.member_id
        where t.status = 'queued' and m.tenant_key = $1
        order by (t.feature = any ($2)) desc, t.created_at asc
        limit 1 for update of t skip locked
     ) returning id, feature, executor, input`, [key.tenant, INTERACTIVE_FEATURES]);
  if (!rows[0]) return null;
  const { id, feature, executor, input } = rows[0];
  if (isBackground(feature)) lastBackground.set(key.tenant, feature);
  return {
    id,
    executor,
    prompt: SPECS[feature].prompt(input, await tagsForAi(pool)),
    schema: schemaOf(feature, input),
    ...(feature === 'demo' ? { timeoutMs: DEMO_TIMEOUT_MS } : {}),
  };
}

async function finish(pool: pg.Pool, key: AgentKey, b: Body) {
  const id = text(b, 'id', '任务编号', 36, true);
  const model = text(b, 'model', '模型', 100);
  await tx(pool, async c => {
    const { rows } = await c.query<{ feature: Feature; input: Body; executor: Executor; backup: Executor | null }>(
      `select t.feature, t.input, t.executor, t.backup from ai_task t join member m on m.id = t.member_id where t.id = $1 and t.status = 'running' and m.tenant_key = $2 for update of t`, [id, key.tenant]);
    if (!rows[0]) throw new ApiError(404, '没有这个在跑的任务，可能已经超时');
    const { feature, input, executor, backup } = rows[0];
    const result = b.output === undefined ? null : SPECS[feature].check(obj(b.output), input, await tagNames(c));
    const refuse = str(result?.refuse);
    if (result && !refuse) {
      await c.query(`update ai_task set status = 'done', result = $2, model = $3, input = null, finished_at = now() where id = $1`, [id, jsonOf(result), model]);
      if (feature === 'wiki') await applyWiki(c, id, input, result);
      if (feature === 'demo') await applyDemo(c, id, input, result);
      if (feature === 'projects') await applyProjects(c, input, result, NAME[executor]);
      return;
    }
    const error = (str(b.error) || `${NAME[executor]} ${BAD_OUTPUT}${refuse && `：${refuse}`}`).slice(0, 300);
    // 设了备用就转一次，只转一次
    if (backup) await c.query(`update ai_task set status = 'queued', executor = $2, backup = null, handover = $3 where id = $1`, [id, backup, error]);
    else {
      await c.query(`update ai_task set status = 'failed', error = $2, model = $3, input = null, finished_at = now() where id = $1`, [id, error, model]);
      if (feature === 'demo') await failDemo(c, input);
      if (feature === 'projects') await failProjects(c, input, error);
    }
  });
}

/** 处理了返回 true；密钥已在 qa.ts 的 handleAgent 里认过 */
export async function agentAi(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, key: AgentKey): Promise<boolean> {
  if (url.pathname === '/api/v4/agent/ai/next') {
    allow(req, 'POST');
    send(res, 200, { task: await next(pool, key, await bodyOf(req)) });
  } else if (url.pathname === '/api/v4/agent/ai/done') {
    allow(req, 'POST');
    await finish(pool, key, await bodyOf(req));
    send(res, 200, { ok: true });
  } else return false;
  return true;
}
