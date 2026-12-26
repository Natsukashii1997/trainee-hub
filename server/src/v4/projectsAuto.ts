// GitHub Tidings 的中文简介和精选分类（issue #216，PRD v4.0 第 11 节）：AI 助手空闲时自动做，一次一个任务，结果直接用在发现页。
// 原料由 server/src/projects/ 取好存在 project_repo。没做成的隔一会儿再排，不限次数，最多隔一天。
// 派出去的时候就把下次再排的时间往后推，所以超时、助手中途停掉都不用另外收拾。
import type pg from 'pg';
import { MAX_TAGS, TAGS } from '../projects/boards.ts';
import type { Intro } from '../projects/store.ts';
import { closed, data, DATA_ONLY, obj, type Spec, str, strings } from './aiSpec.ts';
import { type Body, jsonOf } from './input.ts';
import { tx } from './resources.ts';

const LOCK = 9_482_722;
export const PROJECTS_PER_HOUR = 60;
/** 一次给这么多个项目归类 */
const BATCH = 40;
/** 简介写了这么久、README 又变了，才重写：热门项目几乎天天改 README */
const REWRITE_DAYS = 30;
const TYPES = ['Skill', 'MCP', 'Agent', 'AI 应用', '插件', '框架', '工具', '应用', '内容'];
const LINE_MAX = 30;

type Plan = { wanted: string; executor: string; backup: string | null; handover: string; problem: string };
const wait = (tries: string) => `now() + least(interval '10 minutes' * power(2, least(${tries}, 8)), interval '1 day')`;

export async function queueProjects(pool: pg.Pool, tenant: string, plan: Plan): Promise<void> {
  if (plan.problem) return;
  await tx(pool, async c => {
    if (!(await c.query<{ ok: boolean }>('select pg_try_advisory_xact_lock($1) as ok', [LOCK])).rows[0].ok) return;
    if ((await c.query(`select 1 from ai_task where status = 'queued' or (feature = 'projects' and status = 'running') limit 1`)).rowCount) return;
    const { rows: [n] } = await c.query<{ hour: number }>(`select count(*)::int as hour from ai_task where feature = 'projects' and created_at > now() - interval '1 hour'`);
    if (n.hour >= PROJECTS_PER_HOUR) return;
    // 任务要记在一个人名下：没有人点，记在管理者名下
    const { rows: [owner] } = await c.query<{ id: string }>('select id from member where tenant_key = $1 and is_admin and disabled_at is null order by created_at limit 1', [tenant]);
    if (!owner) return;
    const input = await pickIntro(c) ?? await pickTags(c);
    if (!input) return;
    await c.query(`insert into ai_task (member_id, feature, wanted, executor, backup, handover, input) values ($1, 'projects', $2, $3, $4, $5, $6)`,
      [owner.id, plan.wanted, plan.executor, plan.backup, plan.handover, jsonOf(input)]);
  });
}

/** 页面上看得到、还没有简介的先写；写了很久、README 又变了的后写 */
async function pickIntro(c: pg.PoolClient): Promise<Body | null> {
  const { rows: [r] } = await c.query<{ id: number; name: string; description: string; topics: string[]; readme: string; hash: string }>(
    `update project_repo set intro_tries = intro_tries + 1, intro_next_at = ${wait('intro_tries')} where id = (
       select id from project_repo where listed and readme_at is not null and intro_next_at <= now()
          -- 没有 README、介绍也没几个字的写不出东西，就显示原文
          and length(readme) + length(description) >= 40
          and (intro is null or (intro_hash <> readme_hash and (intro ->> 'at')::timestamptz < now() - $1 * interval '1 day'))
        order by (intro is null) desc, stars desc nulls last limit 1 for update skip locked)
     returning id::float8 as id, full_name as name, description, topics, readme, readme_hash as hash`, [REWRITE_DAYS]);
  return r ? { do: 'intro', ...r } : null;
}
async function pickTags(c: pg.PoolClient): Promise<Body | null> {
  const { rows } = await c.query<{ id: number; name: string; description: string; topics: string[] }>(
    `with picked as (update project_repo set tags_tries = tags_tries + 1, tags_next_at = ${wait('tags_tries')} where id in (
       select id from project_repo where in_pool and tags is null and tags_next_at <= now() order by stars desc nulls last limit $1 for update skip locked)
     returning id::float8 as id, full_name as name, left(description, 300) as description, topics[1:20] as topics, stars)
     select id, name, description, topics from picked order by stars desc nulls last`, [BATCH]);
  return rows.length ? { do: 'tags', items: rows } : null;
}

const INTRO = closed({ line: { type: 'string' }, what: { type: 'string' }, uses: { type: 'array', items: { type: 'string' } }, type: { type: 'string', enum: TYPES } });
const GROUPS = closed({ results: { type: 'array', items: closed({ no: { type: 'integer' }, tags: { type: 'array', items: { type: 'string', enum: TAGS.map(t => t.name) } } }) } });

export const PROJECTS_SPEC: Spec = {
  input: () => ({}),
  schema: (i: Body) => (i.do === 'intro' ? INTRO : GROUPS),
  prompt: i => (i.do === 'intro' ? [
    '你在给一个介绍开源项目的网站写项目简介。只依据下面的资料，用简体中文写，资料里没写的功能和场景不要编。中文和英文、数字之间加一个空格。',
    [
      'line：卡片上加粗显示的一句话，说清它是什么、帮人做成什么，10 到 20 个字，口语化，不加句号，不堆形容词。例：「把一个应用拆开，看它怎么实现的」「边解压边腾出磁盘空间」。',
      'what：一句话说清这个项目是干什么的，不超过 60 个字。作者自己说的、资料里没给出依据的效果（速度、准确率、「最好」「领先」之类）写成「作者称……」。',
      'uses：主要用途，2 到 3 条，每条一个短句，不超过 25 个字，写它具体能做的事，不重复 line。',
      'type：它是什么，选最能说明人们拿它来干什么的一种。Skill：主要内容是给 AI 用的能力包；MCP：让 AI 调用工具的 MCP 服务器；Agent：智能体本身，或它的运行底座、记忆、调度；AI 应用：核心功能靠 AI 模型的成品软件；插件：装进某个软件里用的扩展；框架：写程序用的库或框架；工具：命令行工具、脚本等单一用途的小工具；应用：核心功能不靠 AI 的成品软件；内容：教程、清单、资料或提示词合集。',
    ].join('\n'),
    DATA_ONLY,
    data('项目', `名字：${str(i.name)}\nGitHub 上的介绍：${str(i.description) || '（无）'}\nTopics：${strings(i.topics).join('、') || '（无）'}`), data('README', str(i.readme) || '（没有）'),
  ] : [
    '你在给一个介绍开源项目的网站的精选栏目归类。',
    `每个项目选 0 到 ${MAX_TAGS} 个最贴切的分类，最贴切的放前面；和哪一类都不怎么相关就给空数组，宁缺毋滥。只能从下面这些里选，冒号后面是这一类收什么，按说明判断，不只看名字：\n${TAGS.map(t => `${t.name}：${t.note}`).join('\n')}`,
    'results 里每个项目一项，不多不少，no 是编号。每行是：编号 | 名字 | GitHub 上的介绍 | Topics。',
    DATA_ONLY,
    data('项目', listOf(i).map((x, at) => `${at + 1} | ${str(x.name)} | ${str(x.description).replace(/\s+/g, ' ') || '（无）'} | ${strings(x.topics).join('、') || '（无）'}`).join('\n')),
  ]).join('\n\n'),
  check(out, i) {
    if (i.do === 'intro') {
      const [line, what] = [str(out.line).replace(/[。.]$/, ''), str(out.what)];
      if (!line || !what) return null;
      if ([...line].length > LINE_MAX) return { refuse: `一句话超过 ${LINE_MAX} 个字` };
      return { line, what: what.slice(0, 200), uses: strings(out.uses).map(u => str(u).slice(0, 60)).filter(Boolean).slice(0, 3), type: TYPES.includes(str(out.type)) ? str(out.type) : '' };
    }
    if (!Array.isArray(out.results)) return null;
    // 漏掉的不写，下次再归
    const items = listOf(i);
    const results = out.results.map(obj).flatMap(r => {
      const item = items[Number(r.no) - 1];
      return item && Array.isArray(r.tags) ? [{ id: item.id, tags: [...new Set(strings(r.tags))].filter(t => TAGS.some(x => x.name === t)).slice(0, MAX_TAGS) }] : [];
    });
    return results.length ? { results } : null;
  },
};
const listOf = (i: Body) => (Array.isArray(i.items) ? i.items.map(obj) : []);

/** by 是哪个 AI 做的，页面上看得到 */
export async function applyProjects(c: pg.PoolClient, input: Body, result: Body, by: string): Promise<void> {
  if (input.do === 'intro') {
    const intro = { ...result, by, at: new Date().toISOString() } as unknown as Intro;
    await c.query(`update project_repo set intro = $2, intro_hash = $3, intro_tries = 0, intro_next_at = now(), intro_note = '' where id = $1`, [input.id, JSON.stringify(intro), input.hash]);
    return;
  }
  for (const r of result.results as Body[]) await c.query('update project_repo set tags = $2, tags_tries = 0 where id = $1', [r.id, r.tags]);
}
/** 只记原因，什么时候再试派出去时就定了 */
export async function failProjects(c: pg.PoolClient, input: Body, error: string): Promise<void> {
  if (input.do === 'intro') await c.query('update project_repo set intro_note = $2 where id = $1', [input.id, error]);
}
