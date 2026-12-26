// v4.0 资源库接口（issue #107）：解析路径、校验请求体，再交给 resources.ts。调用前已确认登录。
import type http from 'node:http';
import { finished } from 'node:stream/promises';
import type pg from 'pg';
import { readJson, send } from '../http.ts';
import { MAX_BATCH } from './ai.ts';
import { hideDemo, requestDemoRegenerate } from './demoAuto.ts';
import { sanitizeDemoContext } from './demoSpec.ts';
import { imageHeaders, parseImage } from './exampleImage.ts';
import { githubUrlOf } from './github.ts';
import {
  addVersion, ApiError, changeStatus, createPrompts, createResource, downloadPackage, editResource, getExampleImage, getResource, getVersion, helpedThisWeek, listAuthored, listCommon, listMine, listPublished,
  listUnpublished, PAINTS, removeHelp, type ResourceInput, setFavorite, setHelp, useResource, type VersionInput,
} from './resources.ts';
import { offsetOf, wordsOf } from './paging.ts';
import type { Member } from './session.ts';
import { downloadHeaders, parsePackage } from './skillPackage.ts';
import { takeSendSlot, takeUploadSlot, waitImageSlot } from './limits.ts';

type Body = Record<string, unknown>;
const bad = (message: string) => new ApiError(400, message);

function text(body: Body, key: string, label: string, max: number, required: boolean): string {
  const v = body[key] ?? '';
  if (typeof v !== 'string') throw bad(`${label}要是文字`);
  const s = v.trim();
  if (required && !s) throw bad(`${label}不能为空`);
  if (s.length > max) throw bad(`${label}最多 ${max} 个字`);
  return s;
}

function resourceInput(body: Body): ResourceInput {
  const tags = body.tags ?? [];
  if (!Array.isArray(tags) || tags.some(t => typeof t !== 'string')) throw bad('用途标签要是文字列表');
  const unique = [...new Set(tags as string[])];
  if (unique.length > 3) throw bad('用途标签最多选 3 个');
  const original = body.original ?? false;
  if (typeof original !== 'boolean') throw bad('原创标识要是 true 或 false');
  const paint = body.paint === undefined || body.paint === null ? null : PAINTS.find(p => p === body.paint);
  if (paint === undefined) throw bad(`卡片底色只能是 ${PAINTS.join('、')}`);
  return {
    title: text(body, 'title', '标题', 100, true), summary: text(body, 'summary', '一句话介绍', 300, false), tags: unique, original, paint,
    tagsTaskId: text(body, 'tagsTaskId', 'AI 归类的编号', 36, false),
  };
}

/** 版本内容：正文是否必填、要不要文件包按资源类型在 resources.ts 里查；这里只查格式 */
function versionInput(body: Body): VersionInput {
  const content = body.content ?? '';
  if (typeof content !== 'string') throw bad('正文要是文字');
  if (content.length > 50000) throw bad('正文最多 50000 个字');
  let pkg = null;
  if (body.package !== undefined) {
    const parsed = parsePackage(body.package);
    if (typeof parsed === 'string') throw bad(parsed);
    pkg = parsed;
  }
  const given = text(body, 'githubUrl', 'GitHub 仓库地址', 500, false);
  const githubUrl = given ? githubUrlOf(given) : null;
  if (given && !githubUrl) throw bad('GitHub 仓库地址不对，要像 https://github.com/owner/repo');
  let image: VersionInput['exampleImage'] = null;
  if (body.exampleImage === 'keep') image = 'keep';
  else if (body.exampleImage !== undefined && body.exampleImage !== null) {
    const parsed = parseImage(body.exampleImage);
    if (typeof parsed === 'string') throw bad(parsed);
    image = parsed;
  }
  const rawContext = text(body, 'demoContext', '使用示范参考说明', 6000, false);
  const demoContext = rawContext ? sanitizeDemoContext(rawContext) : null;
  return {
    content,
    package: pkg,
    githubUrl,
    demoContext,
    exampleInput: text(body, 'exampleInput', '效果样例的输入', 5000, false),
    exampleOutput: text(body, 'exampleOutput', '效果样例的输出', 20000, false),
    exampleImage: image,
    aiTaskId: text(body, 'aiTaskId', 'AI 建议的编号', 36, false),
    changelog: text(body, 'changelog', '更新说明', 500, false),
  };
}

/** 批量上传：每条是标题、介绍、标签、底色、正文；tagsAt 是 AI 归类时的第几条；正文里的空是 AI 标的，另带 aiTaskId */
function promptInput(raw: unknown, no: number, tagsTaskId: string): { info: ResourceInput; version: VersionInput } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw bad(`第 ${no} 条要是 JSON 对象`);
  const body = raw as Body;
  try {
    const { tagsAt } = body;
    if (tagsAt !== undefined && !(Number.isInteger(tagsAt) && (tagsAt as number) >= 0 && (tagsAt as number) < MAX_BATCH)) throw bad('AI 归类的序号不对');
    const version = versionInput({ content: body.content, aiTaskId: body.aiTaskId });
    if (!version.content.trim()) throw bad('正文不能为空');
    return { info: { ...resourceInput(body), ...(tagsAt === undefined ? { tagsTaskId: '' } : { tagsTaskId, tagsAt: tagsAt as number }) }, version };
  } catch (e) {
    throw e instanceof ApiError ? new ApiError(e.status, `第 ${no} 条：${e.message}`) : e;
  }
}

/** 带文件包的请求（新建、发版本）最大 19 MB（10 MB 的 ZIP 加 3 MB 的截图，转 base64 约 17.4 MB；deploy/Caddyfile 的上限要比它大），其余 256 KB */
async function bodyOf(req: http.IncomingMessage, big = false): Promise<Body> {
  const body = await readJson(req, big ? 19 * 1024 * 1024 : 256 * 1024);
  if (!body) throw bad(`请求体要是 JSON 对象，最大 ${big ? '19 MB' : '256 KB'}`);
  return body;
}

async function listFilter(pool: pg.Pool, url: URL, limit: number) {
  const type = url.searchParams.get('type') ?? undefined;
  const tag = url.searchParams.get('tag') ?? undefined;
  if (type && type !== 'prompt' && type !== 'skill') throw bad('类型只能是 prompt 或 skill');
  if (tag && !(await pool.query('select 1 from resource_tag where name = $1', [tag])).rowCount) throw bad(`没有「${tag}」这个用途标签`);
  return { type, tag, words: wordsOf(url), favorited: url.searchParams.get('fav') === '1', limit, offset: offsetOf(url) };
}

/** 对方这么久一点都没收，就断开 */
const SEND_IDLE_MS = 60_000;
/** 等对方收完或断开才返回：名额要占到那时候 */
export async function sendFile(res: http.ServerResponse, headers: http.OutgoingHttpHeaders, data: Buffer, idleMs = SEND_IDLE_MS) {
  res.setTimeout(idleMs, () => res.destroy());
  res.writeHead(200, headers);
  res.end(data);
  await finished(res).catch(() => {});
}

/** 对方断开连接时触发 */
function leaving(res: http.ServerResponse): AbortSignal {
  const left = new AbortController();
  if (res.destroyed) left.abort();
  res.once('close', () => left.abort());
  return left.signal;
}

const ID = '([0-9a-f-]{36})';
const ROUTES: [string, RegExp][] = [
  ['list', /^\/api\/v4\/resources$/],
  ['batch', /^\/api\/v4\/resources\/batch$/],
  ['mine', /^\/api\/v4\/resources\/mine$/],
  ['latest', /^\/api\/v4\/home\/latest$/],
  ['authored', /^\/api\/v4\/me\/authored$/],
  ['common', /^\/api\/v4\/me\/common$/],
  ['unpublished', /^\/api\/v4\/admin\/unpublished$/],
  ['one', new RegExp(`^/api/v4/resources/${ID}$`)],
  ['action', new RegExp(`^/api/v4/resources/${ID}/(publish|unpublish|restore|edit|versions|use|download)$`)],
  ['version', new RegExp(`^/api/v4/resources/${ID}/versions/(\\d{1,6})$`)],
  ['image', new RegExp(`^/api/v4/resources/${ID}/versions/(\\d{1,6})/image$`)],
  ['help', new RegExp(`^/api/v4/resources/${ID}/help$`)],
  ['demo', new RegExp(`^/api/v4/resources/${ID}/demo$`)],
  ['favorite', new RegExp(`^/api/v4/favorites/${ID}$`)],
];

/** 处理了返回 true；路径不归资源库管返回 false（由上层回 404） */
export async function handleResources(pool: pg.Pool, req: http.IncomingMessage, res: http.ServerResponse, url: URL, member: Member): Promise<boolean> {
  const method = req.method ?? 'GET';
  let name = '';
  let match: RegExpMatchArray | null = null;
  for (const [n, re] of ROUTES) {
    match = url.pathname.match(re);
    if (match) {
      name = n;
      break;
    }
  }
  if (!match) {
    // 不像编号的资源路径当作不存在，不交给数据库
    if (/^\/api\/v4\/(resources|favorites)\//.test(url.pathname)) {
      send(res, 404, { error: '没有这个资源，或你没有权限查看' });
      return true;
    }
    return false;
  }
  const allow = (...methods: string[]) => {
    if (!methods.includes(method)) throw new ApiError(405, `只支持 ${methods.join('、')}`);
  };
  // 带文件包的请求（新建、发版本）、下载先占名额，满了回 503；截图满了排队等
  const upload = method === 'POST' && (name === 'list' || name === 'batch' || (name === 'action' && match[2] === 'versions'));
  const release = upload ? takeUploadSlot(member.id)
    : name === 'action' && match[2] === 'download' ? takeSendSlot(member.id)
    : name === 'image' ? await waitImageSlot(member.id, leaving(res))
    : () => {};
  if (!release) {
    send(res, 503, { error: upload ? '同时上传的太多，请稍后再试' : '同时下载的太多，请稍后再试' });
    return true;
  }
  try {
    const id = match[1];
    switch (name) {
      case 'list':
        if (method === 'POST') {
          const body = await bodyOf(req, true);
          if (body.type !== 'prompt' && body.type !== 'skill') throw bad('类型只能是 prompt 或 skill');
          send(res, 201, { resource: await createResource(pool, member, body.type, resourceInput(body), versionInput(body)) });
          break;
        }
        allow('GET');
        send(res, 200, await listPublished(pool, member, await listFilter(pool, url, 50)));
        break;
      case 'batch': {
        allow('POST');
        const body = await bodyOf(req, true);
        if (!Array.isArray(body.items) || !body.items.length || body.items.length > MAX_BATCH) throw bad(`一次要有 1 到 ${MAX_BATCH} 条`);
        const task = text(body, 'tagsTaskId', 'AI 归类的编号', 36, false);
        send(res, 201, { ids: await createPrompts(pool, member, body.items.map((x, i) => promptInput(x, i + 1, task))) });
        break;
      }
      case 'mine':
        allow('GET');
        send(res, 200, { resources: await listMine(pool, member), helped: await helpedThisWeek(pool, member) });
        break;
      case 'latest':
        allow('GET');
        send(res, 200, { resources: (await listPublished(pool, member, { limit: 12 })).resources });
        break;
      case 'authored':
        allow('GET');
        send(res, 200, { resources: await listAuthored(pool, member) });
        break;
      case 'common':
        allow('GET');
        send(res, 200, { resources: await listCommon(pool, member) });
        break;
      case 'unpublished':
        allow('GET');
        send(res, 200, { resources: await listUnpublished(pool, member) });
        break;
      case 'one':
        allow('GET');
        send(res, 200, { resource: await getResource(pool, member, id) });
        break;
      case 'version':
        allow('GET');
        send(res, 200, { version: await getVersion(pool, member, id, Number(match[2])) });
        break;
      case 'image': {
        allow('GET');
        const image = await getExampleImage(pool, member, id, Number(match[2]));
        await sendFile(res, imageHeaders(image), image.data);
        break;
      }
      case 'help':
        allow('PUT', 'DELETE');
        send(res, 200, { resource: method === 'PUT' ? await setHelp(pool, member, id, text(await bodyOf(req), 'note', '心得', 500, false)) : await removeHelp(pool, member, id) });
        break;
      case 'demo':
        allow('POST', 'DELETE');
        if (method === 'POST') await requestDemoRegenerate(pool, member, id);
        else await hideDemo(pool, member, id);
        send(res, 200, { resource: await getResource(pool, member, id) });
        break;
      case 'favorite':
        allow('PUT', 'DELETE');
        await setFavorite(pool, member, id, method === 'PUT');
        send(res, 200, { ok: true });
        break;
      case 'action': {
        allow('POST');
        const action = match[2];
        const body = await bodyOf(req, action === 'versions');
        if (action === 'download') {
          const file = await downloadPackage(pool, member, id);
          await sendFile(res, downloadHeaders(file.name, file.data.length), file.data);
        } else if (action === 'versions') send(res, 201, { version: await addVersion(pool, member, id, versionInput(body)) });
        else if (action === 'edit') send(res, 200, { resource: await editResource(pool, member, id, resourceInput(body)) });
        else if (action === 'use') {
          if (body.method !== 'copy' && body.method !== 'form' && body.method !== 'github') throw bad('取用方式只能是 copy、form 或 github');
          send(res, 200, await useResource(pool, member, id, body.method));
        } else {
          const reason = action === 'unpublish' ? text(body, 'reason', '下架原因', 500, false) : '';
          send(res, 200, { resource: await changeStatus(pool, member, id, action as 'publish' | 'unpublish' | 'restore', reason) });
        }
        break;
      }
    }
  } catch (e) {
    if (e instanceof ApiError) send(res, e.status, { error: e.message });
    else throw e;
  } finally {
    release();
  }
  return true;
}
