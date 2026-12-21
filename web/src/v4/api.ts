// v4 前端调后端的一层（issue #114）：/api/v4/* 都从这里走。
// 失败抛 V4Error，message 是后端给的中文原因，页面直接显示；status 0 是连不上后端，401 是没登录或登录过期。

export type ResourceType = 'prompt' | 'skill';
export type ResourceStatus = 'draft' | 'published' | 'unpublished';

/** 用途标签（PRD v4.0 第 2 节），和后端 server/src/v4/resources.ts 的 TAGS 一致（api.test.ts 核对） */
export const TAGS = ['写作与表达', '调研与分析', '数据处理', '产品与设计', '编程与开发', '销售与营销', '办公与自动化', '日常与趣味'];
export const TYPE_TEXT: Record<ResourceType, string> = { prompt: 'Prompt', skill: 'Skill' };
export const STATUS_TEXT: Record<ResourceStatus, string> = { draft: '草稿', published: '已上架', unpublished: '已下架' };
export const MAX_TAGS = 3;
export const MAX_PACKAGE_MB = 10;

export interface Me { id: string; name: string; avatarUrl: string | null; isAdmin: boolean }
export interface LoginOptions { feishu: boolean; demo: { key: string; name: string; isAdmin: boolean }[] }

export interface ResourceSummary {
  id: string;
  type: ResourceType;
  title: string;
  summary: string;
  tags: string[];
  authorName: string;
  original: boolean;
  status: ResourceStatus;
  publishedAt: string | null;
  updatedAt: string;
  favorited: boolean;
  /** 当前版本效果样例（输出）的开头一段，可能为空 */
  example: string;
  isOwner: boolean;
  canManage: boolean;
}
export interface ResourceVersion {
  no: number;
  content: string;
  exampleInput: string;
  exampleOutput: string;
  changelog: string;
  createdAt: string;
  package: { name: string; size: number; sha256: string } | null;
}
export interface ResourceDetail extends ResourceSummary {
  version: ResourceVersion;
  versions: { no: number; changelog: string; createdAt: string }[];
  /** 已下架时：谁、什么时候、为什么 */
  unpublished: { by: string; reason: string; at: string } | null;
}
export interface InfoInput { title: string; summary: string; tags: string[]; original: boolean }
export interface VersionInput {
  content: string;
  exampleInput: string;
  exampleOutput: string;
  changelog: string;
  package?: { name: string; data: string };
}

export class V4Error extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : '出错了，请重试');

async function request(path: string, method = 'GET', body?: unknown): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`/api/v4${path}`, {
      method,
      credentials: 'same-origin',
      headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new V4Error(0, '连不上服务，请稍后重试');
  }
  if (res.ok) return res;
  const data = (await res.json().catch(() => ({}))) as { error?: unknown };
  // 代理在后端没起来时回 5xx 且没有 JSON 说明
  throw new V4Error(res.status, typeof data.error === 'string' ? data.error : `服务出错（${res.status}），请稍后重试`);
}
const json = async <T>(path: string, method?: string, body?: unknown) => (await (await request(path, method, body)).json()) as T;
const list = (path: string) => json<{ resources: ResourceSummary[] }>(path).then(r => r.resources);
const one = (path: string, method?: string, body?: unknown) => json<{ resource: ResourceDetail }>(path, method, body).then(r => r.resource);

export const FEISHU_LOGIN_URL = '/api/v4/auth/feishu/start';
export const fetchLoginOptions = () => json<LoginOptions>('/auth/options');
export const demoLogin = (key: string) => json('/auth/demo', 'POST', { key });
export const logout = () => json('/auth/logout', 'POST', {});
export const fetchMe = () => json<{ me: Me }>('/me').then(r => r.me);

export function fetchResources(filter: { type?: string; tag?: string; q?: string }) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(filter)) if (v) qs.set(k, v);
  return list(`/resources${qs.size ? `?${qs}` : ''}`);
}
export const fetchMine = () => list('/resources/mine');
export const fetchCommon = () => list('/me/common');
export const fetchUnpublished = () => list('/admin/unpublished');
export const fetchResource = (id: string) => one(`/resources/${id}`);
export const fetchVersion = (id: string, no: number) => json<{ version: ResourceVersion }>(`/resources/${id}/versions/${no}`).then(r => r.version);

export const createResource = (type: ResourceType, info: InfoInput, version: VersionInput) => one('/resources', 'POST', { type, ...info, ...version });
export const editResource = (id: string, info: InfoInput) => one(`/resources/${id}/edit`, 'POST', info);
export const addVersion = (id: string, version: VersionInput) => json<{ version: { no: number } }>(`/resources/${id}/versions`, 'POST', version);
export const changeStatus = (id: string, action: 'publish' | 'unpublish' | 'restore', reason = '') => one(`/resources/${id}/${action}`, 'POST', { reason });
export const setFavorite = (id: string, on: boolean) => json(`/favorites/${id}`, on ? 'PUT' : 'DELETE');

/** 从下载响应头取文件名：优先 UTF-8 那份 */
export function fileNameOf(disposition: string | null): string {
  const utf8 = disposition?.match(/filename\*=UTF-8''([^;]+)/)?.[1];
  if (utf8) {
    try {
      return decodeURIComponent(utf8);
    } catch { /* 编码坏了就用下面的 ASCII 名 */ }
  }
  return disposition?.match(/filename="([^"]+)"/)?.[1] ?? 'skill.zip';
}

/** 取用：Prompt 复制正文，Skill 下载 ZIP；都会记一次取用。返回给用户看的结果 */
export async function takeResource(r: { id: string; type: ResourceType }): Promise<string> {
  if (r.type === 'prompt') {
    const { content } = await json<{ content: string }>(`/resources/${r.id}/use`, 'POST', { method: 'copy' });
    await copyText(content);
    return '已复制，去你常用的 AI 里粘贴';
  }
  const res = await request(`/resources/${r.id}/download`, 'POST', {});
  const name = fileNameOf(res.headers.get('content-disposition'));
  const href = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return `已下载 ${name}`;
}

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    throw new V4Error(0, '浏览器没让复制，请打开详情页手动选中正文复制');
  }
}

/** 选中的 ZIP 转成接口要的样子；不合格抛中文原因（后端还会再查一遍结构） */
export async function readPackage(file: File): Promise<{ name: string; data: string }> {
  const problem = packageProblem(file);
  if (problem) throw new V4Error(400, problem);
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new V4Error(0, '读不了这个文件，请重新选择'));
    reader.readAsDataURL(file);
  });
  return { name: file.name, data: url.slice(url.indexOf(',') + 1) };
}
export function packageProblem(file: File): string | null {
  if (!/\.zip$/i.test(file.name)) return '只收 ZIP：先把 Skill 文件夹压缩成 .zip 再传';
  if (file.size === 0) return '这个文件是空的';
  if (file.size > MAX_PACKAGE_MB * 1024 * 1024) return `文件最大 ${MAX_PACKAGE_MB} MB，这个有 ${sizeText(file.size)}`;
  return null;
}
export const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
