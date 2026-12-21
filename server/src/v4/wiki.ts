// 飞书知识库的只读接口（PRD v4.0 第 5.3 节，issue #127），用应用身份（tenant_access_token）。
// 接口依据飞书开放平台文档（2026-12-21 读取）：
//   应用令牌 POST /open-apis/auth/v3/tenant_access_token/internal
//   空间列表 GET  /open-apis/wiki/v2/spaces（应用没被加进任何空间时返回空列表，不报错；100 次/分钟）
//   子节点   GET  /open-apis/wiki/v2/spaces/:space_id/nodes（100 次/分钟，一页最多 50）
//   纯文本   GET  /open-apis/docx/v1/documents/:document_id/raw_content（每秒 5 次）
// 要的权限和怎么把应用加进空间：docs/飞书知识库.md。令牌只在内存里，不写日志。
import type { FeishuConfig } from './feishu.ts';

const BASE = 'https://open.feishu.cn/open-apis';
const TIMEOUT_MS = 15_000;
/** 两次请求至少隔这么久：知识库接口一分钟 100 次，读正文一秒 5 次 */
const WIKI_GAP = 650;
const TEXT_GAP = 220;
const MAX_RETRY = 3;

export interface WikiSpace { id: string; name: string; isPublic: boolean }
export interface WikiNode {
  token: string; docToken: string; kind: string; title: string; url: string; hasChild: boolean; editedAt: Date | null;
  /** 指向别处文档的快捷方式 */
  isShortcut: boolean;
}
export interface WikiClient {
  spaces(): Promise<WikiSpace[]>;
  /** parent 为空是最外层 */
  children(spaceId: string, parent: string): Promise<WikiNode[]>;
  /** 新版文档的纯文本 */
  text(docToken: string): Promise<string>;
}

/** message 是给管理者看的中文，不含令牌。denied：应用对这个对象没有权限；noScope：应用没开这个接口的权限 */
export class WikiError extends Error {
  readonly denied: boolean;
  readonly noScope: boolean;
  constructor(message: string, kind: { denied?: boolean; noScope?: boolean } = {}) {
    super(message);
    this.denied = kind.denied ?? false;
    this.noScope = kind.noScope ?? false;
  }
}
const NO_SCOPE = 99991672;
const TOO_FAST = 99991400;
/** 131006：知识空间或节点没有权限；1770032：文档没有权限 */
const DENIED = new Set([131006, 1770032]);

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');

function toNode(raw: unknown): WikiNode | null {
  const r = obj(raw);
  const token = str(r.node_token);
  if (!token) return null;
  const at = Number(str(r.obj_edit_time)) * 1000;
  return {
    token, docToken: str(r.obj_token), kind: str(r.obj_type) || 'unknown', title: str(r.title).trim(),
    url: str(r.url).startsWith('https://') ? str(r.url) : `https://feishu.cn/wiki/${encodeURIComponent(token)}`,
    hasChild: r.has_child === true, editedAt: at > 0 ? new Date(at) : null, isShortcut: r.node_type === 'shortcut',
  };
}

export function createWikiClient(
  config: Pick<FeishuConfig, 'appId' | 'appSecret'>, get: typeof fetch = fetch,
  sleep: (ms: number) => Promise<void> = ms => new Promise(resolve => { setTimeout(resolve, ms); }), now: () => number = Date.now,
): WikiClient {
  let token = '';
  let tokenUntil = 0;
  let nextAt = 0;

  async function call(path: string, init?: RequestInit): Promise<{ status: number; body: Obj }> {
    let res: Response;
    try {
      res = await get(BASE + path, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new WikiError('连不上飞书');
    }
    return { status: res.status, body: obj(await res.json().catch(() => null)) };
  }

  async function tokenOf(): Promise<string> {
    if (token && now() < tokenUntil) return token;
    const { status, body } = await call('/auth/v3/tenant_access_token/internal', {
      method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ app_id: config.appId, app_secret: config.appSecret }),
    });
    if (body.code !== 0 || !str(body.tenant_access_token)) throw new WikiError(`飞书没有给出应用令牌（${body.code ?? status}）`);
    token = str(body.tenant_access_token);
    // 提前五分钟换新的
    tokenUntil = now() + (Number(body.expire) - 300) * 1000;
    return token;
  }

  async function read(path: string, gap: number): Promise<Obj> {
    for (let tried = 0; ; tried++) {
      const authorization = `Bearer ${await tokenOf()}`;
      const wait = nextAt - now();
      if (wait > 0) await sleep(wait);
      nextAt = now() + gap;
      const { status, body } = await call(path, { headers: { authorization } });
      if (body.code === 0) return obj(body.data);
      const code = Number(body.code ?? 0);
      if ((status === 429 || code === TOO_FAST) && tried < MAX_RETRY) {
        await sleep(2000 * 2 ** tried);
        continue;
      }
      if (code === NO_SCOPE) throw new WikiError('飞书应用没开这个接口的权限', { noScope: true });
      throw new WikiError(`飞书返回错误（${code || `HTTP ${status}`}）`, { denied: DENIED.has(code) });
    }
  }

  async function pages(path: string, params: Record<string, string> = {}): Promise<unknown[]> {
    const items: unknown[] = [];
    let page = '';
    do {
      const data = await read(`${path}?${new URLSearchParams({ page_size: '50', ...params, ...(page && { page_token: page }) })}`, WIKI_GAP);
      if (Array.isArray(data.items)) items.push(...data.items);
      const next = data.has_more === true ? str(data.page_token) : '';
      // 翻页标记没变就停，免得一直翻同一页
      page = next === page ? '' : next;
    } while (page);
    return items;
  }

  return {
    async spaces() {
      return (await pages('/wiki/v2/spaces')).map(obj).filter(s => str(s.space_id) && str(s.name))
        .map(s => ({ id: str(s.space_id), name: str(s.name), isPublic: s.visibility === 'public' }));
    },
    async children(spaceId, parent) {
      const items = await pages(`/wiki/v2/spaces/${encodeURIComponent(spaceId)}/nodes`, parent ? { parent_node_token: parent } : {});
      return items.map(toNode).filter(n => n !== null);
    },
    async text(docToken) {
      return str((await read(`/docx/v1/documents/${encodeURIComponent(docToken)}/raw_content`, TEXT_GAP)).content);
    },
  };
}
