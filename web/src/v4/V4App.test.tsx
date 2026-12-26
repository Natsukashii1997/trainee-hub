// v4 页面接真接口（issue #114）：门口和登录、列表筛选、取用、上传、详情里的状态操作、我的资源。
// 后端用一份内存替身，只模仿 /api/v4 的约定；真接口的规则由 server/src/v4/*.test.ts 管。
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { type Capture, fileNameOf, type KnowledgeCard, type KnowledgePage, packageProblem, type QaEntry, type ResourceDetail, type TagRow, type WikiAuto, type WikiScan, type WikiSource } from './api';
import { makeZip } from './skillFile';
import V4App from './V4App';

const LIN: { id: string; name: string; avatarUrl: string | null; isAdmin: boolean } = { id: 'm-lin', name: '林夏', avatarUrl: null, isAdmin: false };
const ZHOU = { id: 'm-zhou', name: '周颖', avatarUrl: null, isAdmin: true };
type Reply = { status?: number; body: unknown };
type Call = { method: string; path: string; body: Record<string, unknown> };

let me: typeof LIN | null;
let store: ResourceDetail[];
let calls: Call[];
/** 单条测试要改某个接口的回应时放这里；返回 undefined 就走默认 */
let override: (c: Call) => Reply | Promise<Reply> | undefined;
let copied: string[];

const make = (over: Partial<ResourceDetail> = {}): ResourceDetail => ({
  id: 'r1', type: 'prompt', title: '周报助手', summary: '一句话介绍', tags: ['写作与表达'], authorName: '林夏', original: true, status: 'published',
  publishedAt: '2026-12-20T02:00:00Z', updatedAt: '2026-12-20T02:00:00Z', favorited: false, example: '样例开头', fillable: false, helpCount: 0, useCount: 0, paint: null, excerpt: '', packageName: null, packageSize: null, githubUrl: null,
  help: { people: 0, week: { people: 0, noted: 0 }, mine: null, notes: [] }, isOwner: false, byMe: false, canManage: false, collected: null,
  version: { no: 1, content: '正文第一版', exampleInput: '', exampleOutput: '样例全文', changelog: '', createdAt: '2026-12-20T02:00:00Z', package: null },
  versions: [{ no: 1, changelog: '', createdAt: '2026-12-20T02:00:00Z' }], unpublished: null, ...over,
});

const TAGS = ['写作与表达', '调研与分析', '品牌与营销', '产品与设计', '编程与开发'];
function backend({ method, path, body }: Call): Reply {
  const [route, query = ''] = path.split('?');
  if (route === '/auth/options') return { body: { feishu: false, demo: [{ key: 'lin', name: '林夏', isAdmin: false }, { key: 'zhou', name: '周颖', isAdmin: true }] } };
  if (route === '/auth/demo') { me = body.key === 'zhou' ? ZHOU : LIN; return { body: { ok: true } }; }
  if (!me) return { status: 401, body: { error: '未登录：请先用飞书扫码登录' } };
  if (route === '/auth/logout') { me = null; return { body: { ok: true } }; }
  if (route === '/me') return { body: { me } };
  if (route === '/resources' && method === 'GET') {
    const q = new URLSearchParams(query);
    const hit = store.filter(r => r.status === 'published' && (!q.get('type') || r.type === q.get('type')) && (!q.get('q') || r.title.includes(q.get('q')!)));
    const from = Number(q.get('offset') ?? 0);
    return { body: { resources: hit.slice(from, from + 50), total: hit.length, favorites: hit.filter(r => r.favorited).length } };
  }
  if (route === '/ai/tasks') return { status: 503, body: { error: 'AI 助手不在线。可以先自己填' } };
  if (route === '/tags') return { body: { tags: TAGS, used: { prompt: TAGS, skill: TAGS } } };
  if (route === '/admin/tags') return { body: { tags: [] } };
  if (route === '/resources') {
    const made = make({ ...(body as object), id: 'r9', status: 'draft', publishedAt: null, isOwner: true, canManage: true });
    store.push(made);
    return { status: 201, body: { resource: made } };
  }
  if (route === '/resources/mine') return { body: { resources: store.filter(r => r.isOwner), helped: { people: 2, noted: 1 } } };
  if (route === '/me/common') return { body: { resources: store.filter(r => r.favorited) } };
  if (route === '/admin/unpublished') return { body: { resources: store.filter(r => r.status === 'unpublished') } };
  const [, kind, id, action] = route.split('/');
  const r = store.find(x => x.id === id);
  if (!r) return { status: 404, body: { error: '没有这个资源，或你没有权限查看' } };
  if (kind === 'favorites') { r.favorited = method === 'PUT'; return { body: { ok: true } }; }
  if (action === 'use') return { body: { content: r.version.content, versionNo: r.version.no } };
  if (action === 'help') {
    const mine = method === 'PUT' ? { note: String(body.note) } : null;
    r.help = { people: mine ? 1 : 0, week: { people: mine ? 1 : 0, noted: mine?.note ? 1 : 0 }, mine, notes: mine?.note ? [{ name: me.name, note: mine.note, at: '2026-12-21T02:00:00Z' }] : [] };
  }
  if (action === 'versions' && method === 'GET') return { body: { version: { ...r.version, no: 1, content: '正文第一版' } } };
  if (action === 'versions') return { status: 201, body: { version: { no: r.version.no + 1 } } };
  if (action === 'publish' || action === 'restore') { r.status = 'published'; r.unpublished = null; }
  if (action === 'unpublish') { r.status = 'unpublished'; r.unpublished = { by: me.name, reason: String(body.reason), at: '2026-12-21T02:00:00Z', byAuthor: false }; }
  if (action === 'edit') Object.assign(r, body);
  return { body: { resource: { ...r } } };
}

beforeEach(() => {
  me = LIN;
  store = [];
  calls = [];
  override = () => undefined;
  copied = [];
  sessionStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const c = { method: init?.method ?? 'GET', path: input.replace('/api/v4', ''), body: init?.body ? JSON.parse(init.body as string) : {} };
    calls.push(c);
    const { status = 200, body } = (await override(c)) ?? backend(c);
    return new Response(JSON.stringify(body), { status });
  }));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { copied.push(t); } } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname + loc.search}</p>;
}
const open = (path: string) => render(
  <MemoryRouter initialEntries={[path]}><Where /><Routes><Route path="/v4/*" element={<V4App />} /></Routes></MemoryRouter>,
);
const where = () => screen.getByTestId('where').textContent;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const sent = (method: string, path: string) => calls.filter(c => c.method === method && c.path === path);

/** 右上角（顶栏）里的东西；页面标题不算 */
const corner = () => within(screen.getByRole('banner'));

describe('登录', () => {
  // 首页的点阵在 jsdom 里没有画布，直接不画
  beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); });
  afterEach(() => { vi.restoreAllMocks(); });

  test('没登录先落在首页，登录后回到原来要去的地址（连筛选条件一起）', async () => {
    me = null;
    store = [make()];
    open('/v4/share?type=prompt');
    fireEvent.click(await screen.findByRole('button', { name: '登录' }));
    expect(where()).toBe('/v4');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('一个人的探索，一群人的起点。');
    click('林夏');
    // 首页滚动带的占位里也有「周报助手」，先等地址变
    await waitFor(() => expect(where()).toBe('/v4/share?type=prompt'));
    expect(await screen.findByRole('link', { name: '周报助手' })).toBeTruthy();
    expect(sessionStorage.getItem('v4.return')).toBeNull(); // 用过就忘，下次登录不再被送来这里
  });

  test('飞书登录失败跳回来还是首页，原因写在登录按钮下面；要去的那一页还记着', async () => {
    me = null;
    sessionStorage.setItem('v4.return', '/v4/discover');
    open('/v4/login?login_error=wrong_tenant');
    expect((await screen.findByRole('alert')).textContent).toBe('这个飞书账号不在允许登录的范围里。');
    expect(where()).toBe('/v4?login_error=wrong_tenant');
    expect(sessionStorage.getItem('v4.return')).toBe('/v4/discover');
  });

  test('首页右上角：没登录是「登录」，点了直接去飞书；直接打开首页的不多说话，被送回来的说一句', async () => {
    me = null;
    override = c => (c.path === '/auth/options' ? { body: { feishu: true, demo: [] } } : undefined);
    const plain = open('/v4');
    expect((await screen.findByRole('link', { name: '登录' })).getAttribute('href')).toBe('/api/v4/auth/feishu/start');
    expect(screen.queryByText('登录后打开刚才那一页。')).toBeNull();
    plain.unmount();
    open('/v4/share/r1');
    expect(await screen.findByText('登录后打开刚才那一页。')).toBeTruthy();
    expect(where()).toBe('/v4');
  });

  test('没登录时点首页上的入口：先去飞书登录，要去的那一页记着；开新标签照常放行', async () => {
    me = null;
    override = c => (c.path === '/auth/options' ? { body: { feishu: true, demo: [] } } : undefined);
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    open('/v4');
    await screen.findByRole('link', { name: '登录' });
    const goes = (act: () => void, to: string) => {
      sessionStorage.clear();
      assign.mockClear();
      act();
      expect(assign.mock.calls).toEqual([['/api/v4/auth/feishu/start']]);
      expect(sessionStorage.getItem('v4.return')).toBe(to);
      expect(where()).toBe('/v4');
    };
    goes(() => fireEvent.click(screen.getByRole('link', { name: '发现' })), '/v4/discover');
    goes(() => fireEvent.click(screen.getByRole('link', { name: '逛逛分享' })), '/v4/share');
    goes(() => fireEvent.click(screen.getByRole('link', { name: '分享' })), '/v4/share');
    goes(() => fireEvent.click(screen.getByRole('link', { name: '上传一个' })), '/v4/share/new');
    const input = screen.getByLabelText('搜索 Prompt、Skill 或知识');
    fireEvent.change(input, { target: { value: '周报' } });
    goes(() => fireEvent.submit(input.closest('form')!), `/v4/search?q=${encodeURIComponent('周报')}`);

    assign.mockClear();
    fireEvent.click(screen.getByRole('link', { name: '首页' }));
    fireEvent.click(screen.getByRole('link', { name: '逛逛分享' }), { metaKey: true });
    expect(assign).not.toHaveBeenCalled();
  });

  test('登录后右上角换成头像和名字，首页和其他页一样；头像图坏了换成姓；没有特别要去的就留在首页', async () => {
    me = { ...LIN, avatarUrl: 'https://example.com/a.png' };
    open('/v4/login');
    const account = await screen.findByRole('button', { name: '账号：林夏' });
    await waitFor(() => expect(where()).toBe('/v4'));
    expect(account.textContent).toBe('林夏');
    expect(corner().queryByRole('link', { name: '登录' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: '分享' }));
    await screen.findByText('还没有人分享。');
    const same = screen.getByRole('button', { name: '账号：林夏' });
    fireEvent.error(same.querySelector('img')!);
    expect(same.textContent).toBe('林林夏');
  });

  test('所有页面右上角都没有「上传分享」（常浩 2026-12-23）；上传从分享页的按钮进，在分享里时顶栏「分享」是当前栏', async () => {
    for (const path of ['/v4', '/v4/share', '/v4/discover/github', '/v4/knowledge', '/v4/me']) {
      const view = open(path);
      await screen.findByRole('button', { name: '账号：林夏' });
      expect(corner().queryByRole('link', { name: /^上传分享/ }), path).toBeNull();
      expect(corner().getByRole('link', { name: '分享' }).getAttribute('aria-current'), path).toBe(path === '/v4/share' ? 'true' : null);
      if (path === '/v4/share') expect(screen.getByRole('link', { name: '上传分享' }).getAttribute('href')).toBe('/v4/share/new');
      view.unmount();
    }
  });

  test('退出后回到首页；连不上后端时显示原因，可以重试', async () => {
    sessionStorage.setItem('v4.return', '/v4/knowledge'); // 之前没登录时想去的页面，退出时一起清掉
    const view = open('/v4/share');
    fireEvent.click(await screen.findByRole('button', { name: '账号：林夏' }));
    click('退出登录');
    expect(await screen.findByRole('button', { name: '登录' })).toBeTruthy();
    expect(where()).toBe('/v4');
    expect(screen.queryByText('登录后打开刚才那一页。')).toBeNull();
    expect(sessionStorage.getItem('v4.return')).toBeNull();
    expect(me).toBeNull();
    view.unmount();

    // 自己退出的，下一个登录的人不被送到上一个人的页面；登录过期的才送回原处（第一条测过）
    me = LIN;
    const again = open('/v4/share/gone');
    expect((await screen.findByRole('link', { name: '去分享页' })).getAttribute('href')).toBe('/v4/share');
    click('账号：林夏');
    click('退出登录');
    fireEvent.click(await screen.findByRole('button', { name: '登录' }));
    click('周颖（管理者）');
    expect(await screen.findByRole('button', { name: '账号：周颖' })).toBeTruthy();
    await waitFor(() => expect(where()).toBe('/v4'));
    again.unmount();

    let down = true;
    override = () => (down ? { status: 502, body: {} } : undefined);
    me = LIN;
    const home = open('/v4');
    expect((await screen.findByRole('alert')).textContent).toContain('服务出错（502）');
    down = false;
    click('重试');
    expect(await screen.findByRole('button', { name: '账号：林夏' })).toBeTruthy();
    home.unmount();
    down = true;
    open('/v4/share');
    expect((await screen.findByRole('alert')).textContent).toContain('服务出错（502）');
    down = false;
    click('重试');
    expect(await screen.findByText('还没有人分享。')).toBeTruthy();
  });

  test('在首页退出：滚动带不留着登录时取到的标题；再点入口会提示先登录', async () => {
    store = ['甲', '乙', '丙', '丁'].map((title, i) => make({ id: `h${i}`, title: `内部资源${title}` }));
    override = c => (c.path === '/home/latest' ? (me ? { body: { resources: store } } : { status: 401, body: { error: '未登录' } }) : undefined);
    open('/v4');
    await screen.findAllByText('内部资源甲');
    click('账号：林夏');
    click('退出登录');
    expect(await screen.findByRole('button', { name: '登录' })).toBeTruthy();
    expect(screen.queryAllByText('内部资源甲')).toHaveLength(0);

    // 演示模式没有飞书可去：点入口留在首页，提示先登录，登录后到那一页
    fireEvent.click(screen.getByRole('link', { name: '发现' }));
    expect(await screen.findByText('登录后打开刚才那一页。')).toBeTruthy();
    expect(where()).toBe('/v4');
    click('登录');
    click('林夏');
    await waitFor(() => expect(where()).toBe('/v4/discover'));
  });

  test('没有的地址说清楚，能回首页', async () => {
    open('/v4/nothing');
    expect(await screen.findByText('没有这个页面。')).toBeTruthy();
    expect(screen.getByRole('link', { name: '回首页' }).getAttribute('href')).toBe('/v4');
  });
});

describe('分享列表', () => {
  test('类型、标签、关键词都进请求和地址；没结果时能清空条件', async () => {
    store = [make()];
    open('/v4/share');
    await screen.findByRole('link', { name: '周报助手' });
    click('Skill');
    expect(await screen.findByText('没有符合条件的资源。')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: '品牌与营销' }));
    type('搜索资源', ' 周报 ');
    fireEvent.submit(screen.getByRole('search'));
    await waitFor(() => expect(decodeURIComponent(calls.at(-1)!.path)).toBe('/resources?type=skill&tag=品牌与营销&q=周报'));
    expect(decodeURIComponent(where()!)).toBe('/v4/share?type=skill&tag=品牌与营销&q=周报');
    fireEvent.click(await screen.findByRole('button', { name: '清空条件' }));
    expect(await screen.findByRole('link', { name: '周报助手' })).toBeTruthy();
  });

  test('先发出的请求后回来，不会盖掉新条件的结果', async () => {
    store = [make(), make({ id: 'r2', type: 'skill', title: '数据清洗包' })];
    let release = () => {};
    override = c => (c.path === '/resources?type=prompt' ? new Promise(resolve => { release = () => resolve(backend(c)); }) : undefined);
    open('/v4/share?type=prompt');
    await waitFor(() => expect(sent('GET', '/resources?type=prompt').length).toBeGreaterThan(0));
    click('Skill');
    await screen.findByRole('link', { name: '数据清洗包' });
    await act(async () => release());
    expect(screen.queryByRole('link', { name: '周报助手' })).toBeNull();
  });

  test('卡片上能复制和收藏；浏览器不让复制时说清怎么办', async () => {
    store = [make()];
    open('/v4/share');
    fireEvent.click(await screen.findByRole('button', { name: '复制「周报助手」' }));
    await waitFor(() => expect(copied).toEqual(['正文第一版']));
    click('收藏「周报助手」');
    await waitFor(() => expect(screen.getByRole('button', { name: '收藏「周报助手」' }).getAttribute('aria-pressed')).toBe('true'));
    expect(store[0].favorited).toBe(true);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied'); } } });
    click('复制「周报助手」');
    expect(await screen.findByText(/浏览器没让复制/)).toBeTruthy();
  });
});

describe('上传', () => {
  const fill = () => {
    type(/^Prompt 内容/, '分析{{竞品}}');
    type(/^标题/, '竞品速览');
    type(/^一句话介绍/, '十分钟看懂竞品');
  };

  test('缺必填项当场说明、不发请求；一句话介绍可留空直接发布', async () => {
    open('/v4/share/new');
    await screen.findByRole('heading', { name: '上传分享' });
    click('发布分享');
    expect(screen.getByRole('alert').textContent).toBe('请先粘贴 Prompt 内容');
    type(/^Prompt 内容/, '分析{{竞品}}');
    click('发布分享');
    expect(screen.getByRole('alert').textContent).toBe('标题还没填');
    expect(sent('POST', '/resources')).toHaveLength(0);
    type(/^标题/, '竞品速览');
    // 还在归类时先不发；AI 助手不在线就说明，标签可以空着
    click('发布分享');
    expect(screen.getByRole('alert').textContent).toMatch(/AI 正在归类/);
    expect(sent('POST', '/resources')).toHaveLength(0);
    expect(await screen.findByText('AI 助手不在线，请自己选标签')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    // 在标题里按回车不发布，只有点按钮才公开
    fireEvent.submit(document.querySelector('.v4-studio-form')!);
    expect(sent('POST', '/resources')).toHaveLength(0);
    expect((screen.getByRole('button', { name: '发布分享' }) as HTMLButtonElement).type).toBe('button');
    click('发布分享');
    expect(await screen.findByText('已发布，全员可见')).toBeTruthy();
    expect(sent('POST', '/resources')[0].body).toMatchObject({ summary: '', tags: [], exampleOutput: '' });
    expect(sent('POST', '/resources/r9/publish')).toHaveLength(1);
  });

  test('管理者看到的离线说明多半句「换一个执行方」，提示里照样通顺', async () => {
    override = c => (c.path === '/ai/tasks' ? { status: 503, body: { error: 'AI 助手不在线。可以先自己填，或到管理页的「AI 接入」换一个执行方' } } : undefined);
    open('/v4/share/new');
    await screen.findByRole('heading', { name: '上传分享' });
    type(/^Prompt 内容/, '分析{{竞品}}');
    expect(await screen.findByText('AI 助手不在线，请自己选标签', {}, { timeout: 4000 })).toBeTruthy();
  });

  test('填全后发布：先建再上架，送去详情页', async () => {
    open('/v4/share/new');
    await screen.findByRole('heading', { name: '上传分享' });
    fill();
    fireEvent.click(await screen.findByRole('button', { name: '调研与分析' }));
    click('色卡：云雾丁香');
    click('发布分享');
    expect(await screen.findByText('已发布，全员可见')).toBeTruthy();
    expect(sent('POST', '/resources')[0].body).toEqual({
      type: 'prompt', title: '竞品速览', summary: '十分钟看懂竞品', tags: ['调研与分析'], original: false, paint: 'violet', content: '分析{{竞品}}', exampleInput: '', exampleOutput: '', changelog: '',
    });
    expect(store[0].status).toBe('published');
  });

  test('建好了但上架失败：说明已存成草稿，离开表单，不会重复建', async () => {
    override = c => (c.path.endsWith('/publish') ? { status: 409, body: { error: '上架失败' } } : undefined);
    open('/v4/share/new');
    await screen.findByRole('heading', { name: '上传分享' });
    fill();
    fireEvent.click(await screen.findByRole('button', { name: '写作与表达' }));
    click('发布分享');
    expect(await screen.findByText('已存成草稿，但没上架成功：上架失败')).toBeTruthy();
    const left = screen.queryByRole('button', { name: '发布分享' });
    if (left) fireEvent.click(left);
    await waitFor(() => expect(where()).toBe('/v4/share/r9'));
    expect(await screen.findByText('这是草稿，其他成员看不到。')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '发布分享' })).toBeNull();
    expect(sent('POST', '/resources')).toHaveLength(1);
  });

  test('提交时登录过期：留在表单、内容不丢', async () => {
    open('/v4/share/new');
    await screen.findByRole('heading', { name: '上传分享' });
    await screen.findByRole('button', { name: '写作与表达' });
    fill();
    click('写作与表达');
    me = null;
    click('发布分享');
    expect(await screen.findByText(/登录已过期/)).toBeTruthy();
    expect((screen.getByLabelText(/^Prompt 内容/) as HTMLTextAreaElement).value).toBe('分析{{竞品}}');
  });

  test('Skill：不是 ZIP 当场拒绝；ZIP 转成 base64 发出去；支持切换 GitHub 地址解析', async () => {
    open('/v4/share/new?type=skill');
    const input = await screen.findByLabelText('选择 Skill 的 ZIP');
    fireEvent.change(input, { target: { files: [new File(['x'], '周报.rar')] } });
    expect((await screen.findByRole('alert')).textContent).toContain('只收 ZIP');
    fireEvent.change(input, { target: { files: [new File(['PK-test'], '周报.zip')] } });
    expect(await screen.findByText(/没读出包里的信息/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    type(/^标题/, '周报');
    type(/^一句话介绍/, '写周报');
    click('品牌与营销');
    click('发布分享');
    await waitFor(() => expect(sent('POST', '/resources')).toHaveLength(1));
    expect(sent('POST', '/resources')[0].body.package).toEqual({ name: '周报.zip', data: btoa('PK-test') });
    cleanup();

    open('/v4/share/new?type=skill');
    fireEvent.click(await screen.findByRole('button', { name: 'GitHub 地址' }));
    type('GitHub 仓库地址', 'https://github.com/vercel-labs/agent-skills');
    expect(await screen.findByText('vercel-labs/agent-skills', { selector: 'code' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /在 GitHub 打开/ }).getAttribute('href')).toBe('https://github.com/vercel-labs/agent-skills');
    // 标题跟着仓库名走，手改过就不动
    type('GitHub 仓库地址', 'https://github.com/obra/superpowers.git');
    expect((screen.getByLabelText(/^标题/) as HTMLInputElement).value).toBe('superpowers');
    click('编程与开发');
    click('发布分享');
    await waitFor(() => expect(sent('POST', '/resources')).toHaveLength(2));
    expect(sent('POST', '/resources')[1].body).toMatchObject({ type: 'skill', title: 'superpowers', githubUrl: 'https://github.com/obra/superpowers', tags: ['编程与开发'] });
    expect(sent('POST', '/resources')[1].body.package).toBeUndefined();
  });
});

describe('用途标签由 AI 归类（issue #158）', () => {
  const trace = { executor: 'claude', wanted: 'claude', model: 'claude-x', handover: '', at: '2026-12-24T02:00:00Z' };
  /** 每次排的任务要归的内容；answers 里有才算做完 */
  let asked: string[];
  let answers: Record<string, string[]>;
  beforeEach(() => {
    asked = [];
    answers = {};
    override = c => {
      if (c.path === '/ai/tasks') { asked.push(String(c.body.content)); return { status: 201, body: { id: `t${asked.length - 1}` } }; }
      const id = c.path.match(/^\/ai\/tasks\/t(\d)$/)?.[1];
      if (!id) return undefined;
      const tags = answers[asked[Number(id)]];
      return { body: { task: tags ? { id: `t${id}`, status: 'done', error: '', result: { tags }, trace } : { id: `t${id}`, status: 'running', error: '', result: null, trace } } };
    };
  });
  const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

  test('归好的标签自己选上，底色跟着走，发布时带上是哪次归的；点「重新识别」再问一次', async () => {
    answers = { 做周报: ['品牌与营销', '写作与表达'] };
    open('/v4/share/new');
    await screen.findByRole('button', { name: '品牌与营销' });
    type(/^Prompt 内容/, '做周报');
    expect(await screen.findByText(/AI 已自动填充/)).toBeTruthy();
    expect([pressed('品牌与营销'), pressed('写作与表达')]).toEqual(['true', 'true']);
    expect(pressed('色卡：冰川雾蓝')).toBe('true');
    click('重新识别');
    await waitFor(() => expect(asked).toEqual(['做周报', '做周报']));
    expect(await screen.findByText(/AI 已自动填充/)).toBeTruthy();
    type(/^标题/, '周报');
    await waitFor(() => expect(asked).toHaveLength(3));
    expect(await screen.findByText(/AI 已自动填充/)).toBeTruthy();
    click('发布分享');
    await waitFor(() => expect(sent('POST', '/resources')).toHaveLength(1));
    expect(sent('POST', '/resources')[0].body).toMatchObject({ tags: ['品牌与营销', '写作与表达'], tagsTaskId: 't2', paint: 'sky' });
  });

  test('内容改了，旧内容迟到的结果不算；自己选了标签，AI 不再改，发布也不算 AI 归的', async () => {
    open('/v4/share/new');
    await screen.findByRole('button', { name: '品牌与营销' });
    type(/^Prompt 内容/, '旧内容');
    await waitFor(() => expect(asked).toEqual(['旧内容']));
    type(/^Prompt 内容/, '新内容');
    answers = { 旧内容: ['品牌与营销'], 新内容: ['产品与设计'] };
    expect(await screen.findByText(/AI 已自动填充/)).toBeTruthy();
    expect(pressed('产品与设计')).toBe('true');
    expect(pressed('品牌与营销')).toBe('false');
    click('写作与表达');
    expect([pressed('产品与设计'), pressed('写作与表达')]).toEqual(['true', 'true']);
    expect(screen.queryByText(/AI 已自动填充/)).toBeNull();
    type(/^标题/, '标题');
    click('发布分享');
    await waitFor(() => expect(sent('POST', '/resources')).toHaveLength(1));
    expect(sent('POST', '/resources')[0].body.tagsTaskId).toBeUndefined();
    expect(asked).toHaveLength(2);
  });

  test('Prompt：AI 一起写标题、介绍，占位换成空；自己写过的不动；AI 填的不会让它再问一遍（#176）', async () => {
    const idea = (over: object) => ({ title: '近期 PR 分析', summary: '找出最慢的几个', tags: ['品牌与营销'], blanks: [], ...over });
    const results: Record<string, object> = {
      '看最近XX天的 PR': idea({ blanks: [{ at: 3, text: 'XX', name: '天数', multiline: false }] }), 换了一条: idea({ title: '另一条', summary: '另一句' }) };
    const plain = override;
    override = c => {
      const id = c.path.match(/^\/ai\/tasks\/t(\d)$/)?.[1];
      return id ? { body: { task: { id: `t${id}`, status: 'done', error: '', result: results[asked[Number(id)]] ?? idea({ title: '改过以后的' }), trace } } } : plain(c);
    };
    const value = (label: RegExp) => (screen.getByLabelText(label) as HTMLInputElement).value;
    open('/v4/share/new');
    await screen.findByRole('button', { name: '品牌与营销' });
    // 贴进来的前面有空行，位置照样对得上
    type(/^Prompt 内容/, '\n看最近XX天的 PR');
    await waitFor(() => expect(value(/^Prompt 内容/)).toBe('\n看最近{{天数}}天的 PR'));
    expect([value(/^标题/), value(/^一句话介绍/)]).toEqual(['近期 PR 分析', '找出最慢的几个']);
    click('还原');
    expect(value(/^Prompt 内容/)).toBe('\n看最近XX天的 PR');
    click('重新标上');
    await new Promise(done => setTimeout(done, 1500));
    expect(asked).toEqual(['看最近XX天的 PR']);
    type(/^一句话介绍/, '我写的');
    type(/^Prompt 内容/, '换了一条');
    await waitFor(() => expect(value(/^标题/)).toBe('另一条'));
    expect(value(/^一句话介绍/)).toBe('我写的');
    type(/^Prompt 内容/, '');
    await waitFor(() => expect(value(/^标题/)).toBe(''));
    type(/^Prompt 内容/, '看最近XX天的 PR');
    await waitFor(() => expect(value(/^Prompt 内容/)).toBe('看最近{{天数}}天的 PR'));
    click('发布分享');
    await waitFor(() => expect(sent('POST', '/resources')).toHaveLength(1));
    const { body } = sent('POST', '/resources')[0];
    expect(body).toMatchObject({ title: '近期 PR 分析', summary: '我写的', content: '看最近{{天数}}天的 PR' });
    expect(body.aiTaskId).toMatch(/^t\d$/);
  }, 15000);

  test('Prompt：自己写的标题、介绍，AI 照抄一遍也不会变成它的；清空正文、切去 Skill 只清 AI 写的（#176）', async () => {
    const given: { title: string; summary: string; type: string }[] = [];
    const plain = override;
    override = c => {
      if (c.path === '/ai/tasks') given.push(c.body as (typeof given)[number]);
      const id = c.path.match(/^\/ai\/tasks\/t(\d+)$/)?.[1];
      if (!id) return plain(c);
      const about = given[Number(id)];
      return { body: { task: { id: `t${id}`, status: 'done', error: '', result: about.type === 'skill' ? { tags: [] } : { title: about.title || 'AI 起的', summary: about.summary || 'AI 写的', tags: ['品牌与营销'], blanks: [] }, trace } } };
    };
    const value = (label: RegExp) => (screen.getByLabelText(label) as HTMLInputElement).value;
    const both = () => [value(/^标题/), value(/^一句话介绍/)];
    const settle = async (n: number) => { await waitFor(() => expect(given).toHaveLength(n), { timeout: 3000 }); await screen.findByText(/AI 已自动填充/); };
    open('/v4/share/new');
    await screen.findByRole('button', { name: '品牌与营销' });
    // 先写标题，再贴正文
    type(/^标题/, '我的标题');
    type(/^Prompt 内容/, '写周报');
    await settle(1);
    expect(both()).toEqual(['我的标题', 'AI 写的']);
    // AI 写过之后再改
    type(/^标题/, '又改了');
    type(/^一句话介绍/, '我的介绍');
    await settle(2);
    await new Promise(done => setTimeout(done, 1500));
    expect(both()).toEqual(['又改了', '我的介绍']);
    expect(given.map(g => [g.title, g.summary])).toEqual([['我的标题', ''], ['又改了', '我的介绍']]);
    // 介绍不想要就空着，改正文也不再填
    type(/^一句话介绍/, '');
    type(/^Prompt 内容/, '写月报');
    await settle(3);
    expect(both()).toEqual(['又改了', '']);
    type(/^Prompt 内容/, '');
    expect(value(/^标题/)).toBe('又改了');
    // 标题删空了，AI 再起；切去 Skill 不带过去
    type(/^标题/, '');
    type(/^Prompt 内容/, '写季报');
    await settle(4);
    expect(value(/^标题/)).toBe('AI 起的');
    click('Skill');
    expect(value(/^标题/)).toBe('');
    click('Prompt');
    await waitFor(() => expect(value(/^标题/)).toBe('AI 起的'));
    expect(given).toHaveLength(4);
  }, 20000);
});

describe('放在 GitHub 上的 Skill（issue #158）', () => {
  const githubUrl = 'https://github.com/obra/superpowers';
  const skill = () => make({ type: 'skill', title: '超能力', githubUrl, isOwner: true, canManage: true, tagsAi: { executor: 'claude', wanted: 'claude', model: 'claude-x', handover: '', at: '2026-12-24T02:00:00Z' }, version: { ...make().version, content: '', exampleOutput: '', githubUrl } });

  test('详情页：按钮去仓库并记一次取用；版本弹层写明标签是 AI 归的', async () => {
    store = [skill()];
    open('/v4/share/r1');
    const go = await screen.findByRole('link', { name: '前往 GitHub 下载「超能力」' });
    expect(go.getAttribute('href')).toBe(githubUrl);
    fireEvent.click(go);
    await waitFor(() => expect(sent('POST', '/resources/r1/use')[0].body).toEqual({ method: 'github' }));
    expect(within(screen.getByRole('region', { name: 'GitHub 仓库' })).getByRole('link').getAttribute('href')).toBe(githubUrl);
    // AI 留痕收在底栏版本弹层里，默认不展开
    expect(screen.queryByText(/用途标签由 AI 归类/)).toBeNull();
    click('版本记录');
    expect(await screen.findByText(/用途标签由 AI 归类：Claude（claude-x）/)).toBeTruthy();
  });

  test('发新版本：改的是地址，不要求 ZIP；地址不对当场说明', async () => {
    store = [skill()];
    open('/v4/share/r1/version');
    const box = await screen.findByLabelText(/^GitHub 仓库地址/);
    expect(screen.queryByLabelText('选择 Skill 的 ZIP')).toBeNull();
    fireEvent.change(box, { target: { value: 'https://evil.com/a/b' } });
    click('保存新版本');
    expect(screen.getByRole('alert').textContent).toContain('有效的 GitHub 仓库地址');
    fireEvent.change(box, { target: { value: `${githubUrl}/tree/main/skills` } });
    click('保存新版本');
    await waitFor(() => expect(sent('POST', '/resources/r1/versions')[0].body).toMatchObject({ githubUrl: `${githubUrl}/tree/main/skills` }));
  });
});

describe('详情', () => {
  test('别人的资源只有取用和收藏；自己的能编辑、发新版本、下架并写原因、再恢复', async () => {
    store = [make()];
    const other = open('/v4/share/r1');
    await screen.findByRole('heading', { name: '周报助手' });
    expect(screen.queryByRole('link', { name: '编辑' })).toBeNull();
    expect(screen.queryByRole('button', { name: '更多操作' })).toBeNull();
    other.unmount();

    store = [make({ isOwner: true, canManage: true })];
    open('/v4/share/r1');
    expect((await screen.findByRole('link', { name: '编辑' })).getAttribute('href')).toBe('/v4/share/r1/edit');
    click('更多操作');
    expect(screen.getByRole('menuitem', { name: '发新版本' }).getAttribute('href')).toBe('/v4/share/r1/version');
    fireEvent.click(screen.getByRole('menuitem', { name: '下架' }));
    expect(sent('POST', '/resources/r1/unpublish')).toHaveLength(0);
    type('下架原因（可不填）', '内容过期');
    click('确认下架');
    expect(await screen.findByText(/原因：内容过期/)).toBeTruthy();
    click('更多操作');
    fireEvent.click(screen.getByRole('menuitem', { name: '恢复上架' }));
    await waitFor(() => expect(screen.queryByText(/原因：内容过期/)).toBeNull());
  });

  test('看旧版本时写明拿到的还是当前版本，能回到当前版本', async () => {
    const at = '2026-12-20T02:00:00Z';
    store = [make({ version: { ...make().version, no: 2, content: '正文第二版' }, versions: [{ no: 2, changelog: '更短', createdAt: at }, { no: 1, changelog: '', createdAt: at }] })];
    open('/v4/share/r1');
    const body = await screen.findByRole('region', { name: '正文' });
    click('版本记录');
    fireEvent.click(screen.getByRole('button', { name: /第 1 版/ }));
    await waitFor(() => expect(body.textContent).toContain('正文第一版'));
    expect(screen.getByText(/拿到的是当前的第 2 版/)).toBeTruthy();
    click('回到当前版本');
    expect(body.textContent).toContain('正文第二版');
  });

  test('发新版本带着上一版内容；不是自己的不能进编辑页', async () => {
    store = [make({ isOwner: true, canManage: true }), make({ id: 'r2' })];
    const mine = open('/v4/share/r1/version');
    expect(((await screen.findByLabelText(/^Prompt 正文/)) as HTMLTextAreaElement).value).toBe('正文第一版');
    type(/^Prompt 正文/, '正文第二版');
    type('更新说明', '更短');
    click('保存新版本');
    expect(await screen.findByText('第 2 版已保存')).toBeTruthy();
    expect(sent('POST', '/resources/r1/versions')[0].body).toMatchObject({ content: '正文第二版', exampleOutput: '样例全文', changelog: '更短' });
    mine.unmount();
    open('/v4/share/r2/edit');
    expect(await screen.findByText('只有上传的人能改。')).toBeTruthy();
  });
});

describe('填表、帮到我了、Skill 自动读信息（issue #116）', () => {
  test('填表：必填没填不生成；生成记一次填表取用，复制的是填好的全文；改了内容要重新生成', async () => {
    store = [make({ fillable: true, version: { ...make().version, content: '分析{{对象:required}}，要求：{{要求 | textarea}}。' } })];
    open('/v4/share/r1');
    const form = await screen.findByRole('region', { name: '填表使用' });
    click('生成');
    expect(within(form).getByRole('alert').textContent).toBe('还没填：对象');
    expect(sent('POST', '/resources/r1/use')).toHaveLength(0);
    type(/^对象/, '竞品');
    type('要求', '一页纸');
    click('生成');
    fireEvent.click(await screen.findByRole('button', { name: '复制结果' }));
    await waitFor(() => expect(copied).toEqual(['分析竞品，要求：一页纸。']));
    expect(sent('POST', '/resources/r1/use').map(c => c.body)).toEqual([{ method: 'form' }]);
    type('要求', '三页');
    expect(screen.queryByRole('region', { name: '生成结果' })).toBeNull();
  });

  test('填表时作者发了新版本：不拿旧表单硬套，换成新表单', async () => {
    store = [make({ fillable: true, version: { ...make().version, content: '分析{{对象}}' } })];
    open('/v4/share/r1');
    await screen.findByLabelText('对象');
    store[0] = { ...store[0], version: { ...store[0].version, no: 2, content: '比较{{甲方}}' } };
    click('生成');
    expect(await screen.findByLabelText('甲方')).toBeTruthy();
    expect(screen.getByText(/作者刚发了新版本/)).toBeTruthy();
    expect(screen.queryByRole('region', { name: '生成结果' })).toBeNull();
  });

  test('详情面板已移除「帮到我了」与「帮到了谁」（issue #190）', async () => {
    store = [make()];
    open('/v4/share/r1');
    await screen.findByRole('heading', { name: '周报助手' });
    expect(screen.queryByRole('button', { name: '帮到我了' })).toBeNull();
    expect(screen.queryByText(/帮到了谁/)).toBeNull();
  });

  test('放进 Skill 包：自动填标题和介绍、列出文件；换包时作者改过的不覆盖', async () => {
    const zip = (name: string, description: string) => makeZip(name, [
      { path: `${name}/SKILL.md`, data: new TextEncoder().encode(`---\nname: ${name}\ndescription: ${description}\nallowed-tools: Read Bash\n---\n正文`) },
    ]);
    const value = (label: RegExp) => (screen.getByLabelText(label) as HTMLInputElement).value;
    open('/v4/share/new?type=skill');
    const input = await screen.findByLabelText('选择 Skill 的 ZIP');
    fireEvent.change(input, { target: { files: [zip('weekly', '写周报')] } });
    expect(await screen.findByText(/包含 1 个文件/)).toBeTruthy();
    expect([value(/^标题/), value(/^一句话介绍/)]).toEqual(['weekly', '写周报']);
    type(/^标题/, '周报生成器');
    const replaceInput = await screen.findByLabelText('选择 Skill 的 ZIP');
    fireEvent.change(replaceInput, { target: { files: [zip('weekly2', '写周报和月报')] } });
    await waitFor(() => expect(value(/^一句话介绍/)).toBe('写周报和月报'));
    expect(value(/^标题/)).toBe('周报生成器');
  });
});

describe('截图、包内文件、填表类型、AI（issue #132）', () => {
  const ai = (problem = '') => ({ body: { features: { skill_info: { executor: 'codex', problem }, prompt_vars: { executor: 'codex', problem } } } });
  const trace = { executor: 'codex', model: 'gpt-x', at: '2026-12-21T06:17:00.000Z', wanted: 'codex', handover: '' };
  const done = (result: unknown, over = {}) => ({ body: { task: { id: 't1', status: 'done', error: '', result, trace: { ...trace, ...over } } } });

  test('发新版本沿用上一版的截图，去掉就不带；不是图片的当场拒绝；新选的有预览、跟着发出去', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    store = [make({ isOwner: true, canManage: true, version: { ...make().version, exampleImage: '/api/v4/resources/r1/versions/1/image' } })];
    for (const [drop, want] of [[false, 'keep'], [true, undefined]] as const) {
      calls = [];
      open('/v4/share/r1/version');
      expect((await screen.findByAltText('选好的截图')).getAttribute('src')).toBe('/api/v4/resources/r1/versions/1/image');
      if (drop) click('去掉截图');
      click('保存新版本');
      await waitFor(() => expect(sent('POST', '/resources/r1/versions')).toHaveLength(1));
      expect(sent('POST', '/resources/r1/versions')[0].body.exampleImage).toBe(want);
      cleanup();
    }
    open('/v4/share/r1/version');
    await screen.findByAltText('选好的截图');
    click('去掉截图');
    fireEvent.change(screen.getByLabelText('选择效果样例截图'), { target: { files: [new File(['x'], 'a.gif', { type: 'image/gif' })] } });
    expect((await screen.findByRole('alert')).textContent).toContain('只收 PNG、JPEG、WebP');
    fireEvent.change(screen.getByLabelText('选择效果样例截图'), { target: { files: [new File(['图'], 'a.png', { type: 'image/png' })] } });
    expect((await screen.findByAltText('选好的截图')).getAttribute('src')).toBe('blob:x');
    calls = [];
    click('保存新版本');
    await waitFor(() => expect(sent('POST', '/resources/r1/versions')).toHaveLength(1));
    expect(sent('POST', '/resources/r1/versions')[0].body.exampleImage).toBe('5Zu+');
  });

  test('详情：显示样例截图、包里的文件、AI 留痕；分享页卡片统一采用设计色卡形态', async () => {
    const image = '/api/v4/resources/r1/versions/1/image';
    store = [make({ type: 'skill', exampleImage: image, version: { ...make().version, exampleImage: image, ai: { ...trace, executor: 'codex', wanted: 'claude', handover: '额度用尽' } as never, package: { name: 'a.zip', size: 10, sha256: 'x', files: ['a/SKILL.md', 'a/run.py'] } } })];
    open('/v4/share/r1');
    expect((await screen.findByAltText('效果样例截图，点开看原图')).getAttribute('src')).toBe(image);
    expect(screen.getByText('包里有 2 个文件')).toBeTruthy();
    expect(screen.getByText('a/run.py')).toBeTruthy();
    click('版本记录');
    expect(await screen.findByText(/使用说明由 AI 起草：Codex（gpt-x），经本机 CLI，.*原定 Claude，因「额度用尽」转交.*上传的人确认后保存/)).toBeTruthy();
    cleanup();
    open('/v4/share');
    expect(await screen.findByRole('link', { name: '周报助手' })).toBeTruthy();
    expect(screen.queryByAltText('「周报助手」的效果样例')).toBeNull();
  });

  test('填表：下拉只能选给的，日期和数字用对应的框', async () => {
    store = [make({ fillable: true, version: { ...make().version, content: '{{语气 | select:正式,活泼}}｜{{哪天 | date}}｜{{字数 | number}}' } })];
    open('/v4/share/r1');
    const tone = (await screen.findByLabelText('语气')) as HTMLSelectElement;
    expect([...tone.options].map(o => o.text)).toEqual(['请选择', '正式', '活泼']);
    expect([(screen.getByLabelText('哪天') as HTMLInputElement).type, (screen.getByLabelText('字数') as HTMLInputElement).type]).toEqual(['date', 'number']);
    type('语气', '活泼');
    type('哪天', '2026-12-25');
    type('字数', '300');
    click('生成');
    fireEvent.click(await screen.findByRole('button', { name: '复制结果' }));
    await waitFor(() => expect(copied).toEqual(['活泼｜2026-12-25｜300']));
  });

  test('发新版本变量建议：先不动正文，点了只换勾选的；存的时候带上任务编号', async () => {
    const variables = [{ text: '小米', name: '公司', multiline: false, required: true }, { text: '三页', name: '篇幅', multiline: false, required: false }];
    store = [make({ isOwner: true, canManage: true, version: { ...make().version, content: '分析小米，写三页', exampleOutput: '结论' } })];
    override = c => (c.path === '/ai' ? ai() : c.path === '/ai/tasks' ? { status: 201, body: { id: 't1' } } : c.path === '/ai/tasks/t1' ? done({ variables }) : undefined);
    open('/v4/share/r1/version');
    fireEvent.click(await screen.findByRole('button', { name: '让 AI 找出该变成空格的地方' }));
    const box = await screen.findByRole('region', { name: 'AI 建议' });
    const body = () => (screen.getByLabelText(/^Prompt 正文/) as HTMLTextAreaElement).value;
    expect(body()).toBe('分析小米，写三页');
    expect(box.textContent).toContain('Codex（gpt-x），经本机 CLI');
    fireEvent.click(within(box).getAllByRole('checkbox')[1]);
    click('换掉勾选的');
    expect(body()).toBe('分析{{公司 | text:required}}，写三页');
    click('保存新版本');
    await waitFor(() => expect(sent('POST', '/resources/r1/versions')).toHaveLength(1));
    expect(sent('POST', '/resources/r1/versions')[0].body.aiTaskId).toBe('t1');
    expect(sent('POST', '/ai/tasks')[0].body).toEqual({ feature: 'prompt_vars', content: '分析小米，写三页' });
  });

  test('发新版本 Skill 起草：读包里的说明和依赖交过去；用了才写进使用说明；失败写明原因', async () => {
    let reply: Reply = { body: { task: { id: 't1', status: 'failed', error: 'Codex 没跑成：额度用尽', result: null, trace } } };
    store = [make({ type: 'skill', isOwner: true, canManage: true, version: { ...make().version, content: '' } })];
    override = c => (c.path === '/ai' ? ai() : c.path === '/ai/tasks' ? { status: 201, body: { id: 't1' } } : c.path === '/ai/tasks/t1' ? reply : undefined);
    open('/v4/share/r1/version');
    const bytes = (s: string) => new TextEncoder().encode(s);
    const skill = '---\nname: weekly\nallowed-tools: Read Bash\n---\n写周报';
    const zip = makeZip('weekly', [{ path: 'weekly/SKILL.md', data: bytes(skill) }, { path: 'weekly/run.py', data: bytes('import pandas\n') }]);
    fireEvent.change(await screen.findByLabelText('选择 Skill 的 ZIP'), { target: { files: [zip] } });
    expect(await screen.findByText(/脚本里用到：pandas/)).toBeTruthy();
    expect(screen.getByText(/包里有 2 个文件，声明要用的工具：Read、Bash/)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: '让 AI 起草使用说明' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Codex 没跑成：额度用尽');
    expect(sent('POST', '/ai/tasks')[0].body).toEqual({ feature: 'skill_info', skill, needs: ['pandas'], files: ['weekly/SKILL.md', 'weekly/run.py'] });
    reply = done({ usage: '适合什么时候用：写周报', tags: ['品牌与营销'] });
    click('让 AI 起草使用说明');
    fireEvent.click(await screen.findByRole('button', { name: '用这份' }));
    expect((screen.getByLabelText(/^使用说明/) as HTMLTextAreaElement).value).toBe('适合什么时候用：写周报');
  });

  test('发新版本 AI 用不了：写明原因、按钮不能点，照样能自己填', async () => {
    store = [make({ isOwner: true, canManage: true })];
    override = c => (c.path === '/ai' ? ai('AI 助手不在线') : undefined);
    open('/v4/share/r1/version');
    expect(await screen.findByText('AI 助手不在线，可以先自己填。')).toBeTruthy();
    expect((screen.getByRole('button', { name: '让 AI 找出该变成空格的地方' }) as HTMLButtonElement).disabled).toBe(true);
  });

  test('管理页 AI 接入：看得到两家状态；换默认、单独指定、设备用都马上存', async () => {
    me = ZHOU;
    const view = { byDefault: 'codex', executors: [{ id: 'claude', problem: '没有登录', checkedAt: trace.at }, { id: 'codex', problem: '', checkedAt: trace.at }], features: [{ id: 'skill_info', executor: null, backup: null }, { id: 'prompt_vars', executor: null, backup: null }, { id: 'classify', executor: null, backup: null }] };
    override = c => {
      if (c.path !== '/admin/ai') return undefined;
      if (c.method === 'PUT') { if (c.body.feature === 'default') view.byDefault = String(c.body.executor); else Object.assign(view.features.find(f => f.id === c.body.feature)!, c.body); }
      return { body: structuredClone(view) };
    };
    open('/v4/admin');
    const box = await screen.findByRole('region', { name: 'AI 接入' });
    expect(await within(box).findByText(/Claude：没有登录/)).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'Claude' }));
    await waitFor(() => expect(within(box).getByRole('button', { name: 'Claude' }).getAttribute('aria-pressed')).toBe('true'));
    expect(within(box).getByLabelText('「用途标签归类」的执行方')).toBeTruthy();
    const backup = within(box).getByLabelText('「Prompt 变量建议」的备用执行方') as HTMLSelectElement;
    expect([...backup.options].map(o => o.text)).toEqual(['不设', 'Codex']);
    fireEvent.change(backup, { target: { value: 'codex' } });
    await waitFor(() => expect(sent('PUT', '/admin/ai').map(c => c.body)).toEqual([
      { feature: 'default', executor: 'claude', backup: null }, { feature: 'prompt_vars', executor: null, backup: 'codex' },
    ]));
  });
});

describe('发现（issue #117）', () => {
  const at = '2026-12-21T06:17:00.000Z';
  const item = { id: 'a1', title: '一条资讯', summary: '摘要', source: 'IT之家', aihot: 'https://aihot.news/items/a1', original: 'https://example.com/1', publishedAt: at, category: 'industry', score: 80, reason: '', story: null, more: 0 };

  test('只显示精选，能去 AIHOT 和原文；没更新成功时写明是什么时候的内容', async () => {
    override = c => (c.path === '/discover/news' ? { body: { selected: { data: [item], checkedAt: at, failed: true } } } : undefined);
    open('/v4/discover');
    expect((await screen.findByRole('link', { name: '一条资讯' })).getAttribute('href')).toBe(item.aihot);
    expect(screen.getAllByRole('link', { name: /看原文/ })[0].getAttribute('href')).toBe(item.original);
    expect(screen.getByText(/没更新成功，现在显示的是 12.21 14:17 的内容/)).toBeTruthy();
    // 只有精选，没有切换（常浩 2026-12-22 定）
    expect(screen.queryByRole('button', { name: /精选|日报/ })).toBeNull();
  });

  test('一次都没取到：说明原因，能重试', async () => {
    override = c => (c.path === '/discover/news' ? { body: { selected: { data: null, checkedAt: null, failed: true } } } : undefined);
    open('/v4/discover');
    expect(await screen.findByText('暂时取不到 AIHOT 的内容。')).toBeTruthy();
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy();
  });
});

describe('问答、搜索、管理（issue #119）', () => {
  const at = '2026-12-21T02:30:00Z';
  const qa: QaEntry = { id: 'q1', agent: '亚古兽', model: 'gpt', question: '退费流程怎么走', answer: '先提审批', sources: [{ title: '退费手册', url: 'https://example.com/a' }], feedback: 'useless', askedAt: at, resolution: null, collected: null };

  test('FAQ：普通成员没有处理结果输入框，管理者能写', async () => {
    override = c => (c.path.startsWith('/qa?') || c.path === '/qa' ? { body: { entries: [qa], total: 1 } }
      : c.path === '/qa/q1/resolution' ? { body: { entry: { ...qa, resolution: { text: c.body.text, by: '周颖', at } } } } : undefined);
    const member = open('/v4/knowledge/qa');
    fireEvent.click(await screen.findByText('退费流程怎么走'));
    expect((await screen.findByRole('link', { name: '退费手册' })).getAttribute('href')).toBe('https://example.com/a');
    // 问答接口不核实实际模型，不写（issue #188）
    // 不是今年的记录会多写年份，跨年以后这条也要能过
    expect(screen.getByText(/^提问人未记录 · (2026\.)?12\.21 10:30$/)).toBeTruthy();
    expect(screen.getByText('机器人原答 · 亚古兽')).toBeTruthy();
    expect(screen.queryByLabelText('处理结果', { selector: 'input' })).toBeNull();
    member.unmount();
    me = ZHOU;
    open('/v4/knowledge/qa');
    fireEvent.click(await screen.findByText('退费流程怎么走'));
    fireEvent.change(await screen.findByLabelText('处理结果', { selector: 'input' }), { target: { value: '已补进手册' } });
    click('保存');
    expect(await screen.findByText('已处理')).toBeTruthy();
  });

  test('搜索分三组；一组没有也说明', async () => {
    override = c => (c.path.startsWith('/search') ? { body: { knowledge: [], knowledgeTotal: 0, tools: [make()], toolTotal: 8, qa: [], qaTotal: 0 } } : undefined);
    open('/v4/search?q=周报');
    expect(within(await screen.findByRole('region', { name: '工具' })).getByRole('link', { name: '周报助手' })).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'FAQ' })).getByText('没有相关的问答。')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: '知识库' })).getByText('没有相关的页面。')).toBeTruthy();
  });

  test('管理页：普通成员进不去；密钥只显示一次', async () => {
    const member = open('/v4/admin');
    expect(await screen.findByText('只有管理者能看这一页。')).toBeTruthy();
    expect(calls.some(c => c.path.startsWith('/admin'))).toBe(false);
    member.unmount();
    me = ZHOU;
    const key = { id: 'k1', name: '亚古兽', purpose: 'feishu', createdBy: '周颖', createdAt: at, lastUsedAt: null, revokedAt: null };
    override = c => (c.path === '/admin/usage' ? { body: { members: 4, weeks: [{ week: '2026-12-21', opened: 1, uses: 2, helps: 3, published: 4, publishers: 5, asked: 0, useless: 0 }] } }
      : c.path === '/admin/agent-keys' ? { body: c.method === 'POST' ? { token: 'th_agent_once', keys: [key] } : { keys: [] } } : undefined);
    open('/v4/admin');
    expect(await screen.findByText('1（25%）')).toBeTruthy();
    fireEvent.change(await screen.findByLabelText('Agent 名字'), { target: { value: '亚古兽' } });
    expect((screen.getByLabelText('给谁用') as HTMLSelectElement).value).toBe('feishu');
    fireEvent.change(screen.getByLabelText('给谁用'), { target: { value: 'ai' } });
    click('生成密钥');
    expect(await screen.findByText('th_agent_once')).toBeTruthy();
    expect(calls.find(c => c.path === '/admin/agent-keys' && c.method === 'POST')?.body).toEqual({ name: '亚古兽', purpose: 'ai' });
    click('我已保存');
    expect(screen.queryByText('th_agent_once')).toBeNull();
    expect(screen.getByRole('button', { name: '停用「亚古兽」的密钥' })).toBeTruthy();
  });
});

describe('我的资源', () => {
  test('普通成员没有「全部已下架」；管理者能看到并恢复', async () => {
    store = [make({ status: 'unpublished', canManage: true })];
    const member = open('/v4/me?tab=unpublished');
    expect(await screen.findByText('你还没有上传过资源。')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '全部已下架' })).toBeNull();
    expect(sent('GET', '/admin/unpublished')).toHaveLength(0);
    member.unmount();

    me = ZHOU;
    open('/v4/me?tab=unpublished');
    fireEvent.click(await screen.findByRole('button', { name: '恢复上架「周报助手」' }));
    expect(await screen.findByText('没有已下架的资源。')).toBeTruthy();
    expect(store[0].status).toBe('published');
  });

  test('我上传的显示状态', async () => {
    store = [make({ isOwner: true, status: 'draft' })];
    open('/v4/me');
    const card = (await screen.findByRole('link', { name: '周报助手' })).closest('article')!;
    expect(within(card).getByText('草稿')).toBeTruthy();
    expect(screen.getByText('你分享的资源本周帮助了 2 位朋友，其中 1 位留了心得')).toBeTruthy();
  });
});

test('下载文件名优先用中文那份；文件检查', () => {
  expect(fileNameOf(`attachment; filename="____.zip"; filename*=UTF-8''${encodeURIComponent('周报助手.zip')}`)).toBe('周报助手.zip');
  expect(fileNameOf(null)).toBe('skill.zip');
  expect(packageProblem(new File([], 'a.zip'))).toBe('这个文件是空的');
  expect(packageProblem(new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'a.zip'))).toContain('文件最大 10 MB');
});

describe('翻页、标签管理、GitHub 项目（issue #123）', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => make({ id: `m${i}`, title: `资源${i}` }));

  test('分享页：显示总数，加载更多接在后面，取完按钮消失；换条件从头来，迟到的那页不混进来', async () => {
    store = many(60);
    open('/v4/share');
    expect(await screen.findByText('共 60 个')).toBeTruthy();
    expect(screen.getAllByRole('article')).toHaveLength(50);
    click('加载更多（还有 10 条）');
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(60));
    expect(screen.queryByRole('button', { name: /加载更多/ })).toBeNull();
    cleanup();

    let late!: (r: Reply) => void;
    override = c => (c.path.includes('offset=50') ? new Promise<Reply>(resolve => { late = resolve; }) : undefined);
    open('/v4/share');
    fireEvent.click(await screen.findByRole('button', { name: '加载更多（还有 10 条）' }));
    type('搜索资源', '资源59');
    fireEvent.submit(screen.getByRole('search'));
    expect(await screen.findByText('共 1 个')).toBeTruthy();
    await act(async () => { late({ body: { resources: many(60).slice(50), total: 60 } }); });
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  test('翻页途中有人新上架：后移过来的那条不重复显示', async () => {
    store = many(60);
    open('/v4/share');
    await screen.findByText('共 60 个');
    store = [make({ id: 'new', title: '刚上架' }), ...store];
    click('加载更多（还有 10 条）');
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(60));
    expect(screen.getAllByRole('link', { name: '资源49' })).toHaveLength(1);
  });

  test('标签没取到：分享页照常看列表，上传页能重试', async () => {
    store = [make()];
    override = c => (c.path === '/tags' ? { status: 500, body: { error: '坏了' } } : undefined);
    open('/v4/share');
    expect(await screen.findByRole('link', { name: '周报助手' })).toBeTruthy();
    cleanup();
    open('/v4/share/new');
    const retry = await screen.findByRole('button', { name: '标签没取到，重试' });
    override = () => undefined;
    fireEvent.click(retry);
    expect(await screen.findByRole('button', { name: '品牌与营销' })).toBeTruthy();
  });

  test('标签管理：新增、改名、排序；在用的要选并入哪个才能删', async () => {
    me = ZHOU;
    let rows: TagRow[] = [{ name: '写作', about: '写文章', used: 2 }, { name: '数据', about: '算数', used: 0 }];
    override = c => {
      if (c.path === '/admin/usage') return { body: { members: 1, weeks: [] } };
      if (c.path === '/admin/agent-keys') return { body: { keys: [] } };
      if (!c.path.startsWith('/admin/tags')) return undefined;
      if (c.path.endsWith('/rename')) rows = rows.map(r => (r.name === c.body.from ? { ...r, name: String(c.body.to), about: String(c.body.about) } : r));
      else if (c.path.endsWith('/remove')) rows = rows.filter(r => r.name !== c.body.name);
      else if (c.path.endsWith('/order')) rows = (c.body.names as string[]).map(n => rows.find(r => r.name === n)!);
      else if (c.method === 'POST') rows = [...rows, { name: String(c.body.name), about: '', used: 0 }];
      return { body: { tags: rows } };
    };
    open('/v4/admin');
    await screen.findByRole('button', { name: '修改「写作」' });
    expect((screen.getByRole('button', { name: '上移「写作」' }) as HTMLButtonElement).disabled).toBe(true);
    type('新标签', ' 留学 ');
    click('新增标签');
    await screen.findByRole('button', { name: '修改「留学」' });
    expect((screen.getByLabelText('新标签') as HTMLInputElement).value).toBe('');
    click('上移「留学」');
    await waitFor(() => expect(sent('POST', '/admin/tags/order').at(-1)?.body).toEqual({ names: ['写作', '留学', '数据'] }));
    await waitFor(() => expect((screen.getByRole('button', { name: '修改「写作」' }).closest('table')!.textContent)).toMatch(/写作.*留学.*数据/));
    click('修改「数据」');
    expect((screen.getByRole('button', { name: '保存' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText(/这一类放什么/) as HTMLTextAreaElement).value).toBe('算数');
    type(/这一类放什么/, ' 整理表格 ');
    type('标签名', '表格');
    click('保存');
    await waitFor(() => expect(sent('POST', '/admin/tags/rename').at(-1)?.body).toEqual({ from: '数据', to: '表格', about: '整理表格' }));
    await screen.findByRole('button', { name: '修改「表格」' });

    click('删除「写作」');
    expect((screen.getByRole('button', { name: '确认删除' }) as HTMLButtonElement).disabled).toBe(true);
    type('并入哪个标签', '留学');
    click('确认删除');
    await waitFor(() => expect(sent('POST', '/admin/tags/remove').at(-1)?.body).toEqual({ name: '写作', into: '留学' }));
    fireEvent.click(await screen.findByRole('button', { name: '删除「表格」' }));
    expect(screen.queryByLabelText('并入哪个标签')).toBeNull();
    await waitFor(() => expect((screen.getByRole('button', { name: '确认删除' }) as HTMLButtonElement).disabled).toBe(false));
    click('确认删除');
    await waitFor(() => expect(sent('POST', '/admin/tags/remove').at(-1)?.body).toEqual({ name: '表格', into: null }));
  });

  test('GitHub Tidings：从地址进来，上面是精选，下面是两个榜', async () => {
    const p = { source: 'a/tool', name: 'tool', url: 'https://github.com/a/tool', avatar: null, cover: null, line: '一句话', intro: '中文简介', uses: [], kind: '', group: '写代码', stars: 23456, gain: 1200, daily: [], installs: null, skills: null, ai: null };
    override = c => (c.path === '/discover/projects' ? { body: { boards: [{ id: 'picks', day: '2026-12-20', items: [p] }, { id: 'd30', day: '2026-12-18', items: [p] }], failed: false } } : undefined);
    open('/v4/discover/github?tab=d30');
    expect(await screen.findByRole('region', { name: '精选项目' })).toBeTruthy();
    expect(within(screen.getByRole('region', { name: '涨星榜' })).getByRole('link').getAttribute('href')).toBe('https://github.com/a/tool');
    expect(screen.getByRole('region', { name: '历史榜' })).toBeTruthy();
  });
});

describe('知识库', () => {
  const at = '2026-12-20T02:00:00Z';
  const card: KnowledgeCard = { id: 'p1', title: '怎样提问', summary: '先说目标', topic: '方法', status: 'published', updatedAt: at };
  const page: KnowledgePage = {
    ...card, version: 3, ai: null, links: { 给材料: 'p2' }, sources: [{ title: '公开文章', url: 'https://example.com/a' }], changes: [{ on: '2026-12-20', text: '价格从 2000 元改成 1000 元' }], merged: [],
    content: '## 做法\n先说**目标**，见 [[给材料]] 和 [[没有的页]]。\n\n- 第一条\n- 第二条\n\n<img src=x onerror=alert(1)> [坏链接](javascript:alert(1)) [好链接](https://example.com/b)',
  };
  const asked = () => decodeURIComponent(calls.filter(c => c.path.startsWith('/knowledge') && c.path !== '/knowledge/topics').at(-1)!.path);
  const wiki = (more: (c: Call) => Reply | undefined = () => undefined) => {
    override = c => more(c) ?? (c.path === '/knowledge/topics' ? { body: { topics: [{ name: '方法', count: 1 }] } }
      : c.path === '/knowledge/pages/p1' ? { body: { page } }
        : c.path === '/knowledge/scan' ? { body: scan() }
        : c.path.startsWith('/knowledge') ? { body: { cards: [card], total: 1 } } : undefined);
  };

  test('按主题和关键词看，点开是站内的页面；全部和 WIKI 现在内容一样，切换时条件留着；普通成员没有更新记录和草稿', async () => {
    wiki();
    open('/v4/knowledge');
    expect((await screen.findByRole('link', { name: '怎样提问' })).getAttribute('href')).toBe('/v4/knowledge/p1');
    fireEvent.change(await screen.findByLabelText('主题'), { target: { value: '方法' } });
    type('搜索知识库', ' 目标 ');
    fireEvent.submit(screen.getByRole('search'));
    await waitFor(() => expect(asked()).toBe('/knowledge?q=目标&topic=方法'));
    expect(screen.queryByRole('link', { name: '更新记录' })).toBeNull();
    const range = within(screen.getByRole('group', { name: '范围' }));
    expect(range.getAllByRole('button').map(b => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['全部', 'true'], ['WIKI', 'false']]);
    fireEvent.click(range.getByRole('button', { name: 'WIKI' }));
    expect(range.getByRole('button', { name: 'WIKI' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('link', { name: '怎样提问' })).toBeTruthy();
    expect([(screen.getByLabelText('主题') as HTMLSelectElement).value, (screen.getByLabelText('搜索知识库') as HTMLInputElement).value]).toEqual(['方法', '目标']);
    expect(asked()).toBe('/knowledge?q=目标&topic=方法');
  });

  test('草稿在更新记录里，只有管理者看得到；没有草稿就不出现这一块（#198）', async () => {
    me = ZHOU;
    let drafts = [{ ...card, id: 'd1', title: '没写完的', status: 'draft' as const }];
    wiki(c => (c.path === '/knowledge/sources' ? { body: { sources: [] } } : c.path === '/knowledge/auto' ? { body: auto() } : c.path === '/knowledge?status=draft' ? { body: { cards: drafts, total: drafts.length } } : undefined));
    open('/v4/knowledge/updates');
    expect(within(await screen.findByRole('region', { name: '草稿' })).getByRole('link', { name: '没写完的' }).getAttribute('href')).toBe('/v4/knowledge/d1');
    cleanup();
    drafts = [];
    open('/v4/knowledge/updates');
    await screen.findByRole('region', { name: '来源' });
    await waitFor(() => expect(calls.filter(c => c.path === '/knowledge?status=draft')).toHaveLength(2));
    expect(screen.queryByRole('region', { name: '草稿' })).toBeNull();
    cleanup();
    me = LIN;
    calls.length = 0;
    open('/v4/knowledge/updates');
    expect(await screen.findByText('只有管理者能改知识库。')).toBeTruthy();
    expect(calls.some(c => c.path.startsWith('/knowledge'))).toBe(false);
  });

  test('页面：标题互链、列表照样显示；没有的页只留文字；夹带的标签和脚本链接不生效', async () => {
    wiki();
    const { container } = open('/v4/knowledge/p1');
    expect((await screen.findByRole('link', { name: '给材料' })).getAttribute('href')).toBe('/v4/knowledge/p2');
    expect(screen.queryByRole('link', { name: '没有的页' })).toBeNull();
    expect(container.querySelectorAll('.v4-md li').length).toBe(2);
    expect(container.querySelector('.v4-md img')).toBeNull();
    expect(screen.queryByRole('link', { name: '坏链接' })).toBeNull();
    expect(screen.getByRole('link', { name: '好链接' }).getAttribute('href')).toBe('https://example.com/b');
    expect(within(screen.getByRole('region', { name: '最近变化' })).getByText('2026.12.20 周日 价格从 2000 元改成 1000 元')).toBeTruthy();
    expect(screen.getByRole('link', { name: '公开文章' }).getAttribute('href')).toBe('https://example.com/a');
    expect(screen.queryByRole('link', { name: '编辑' })).toBeNull();
  });

  test('AI 整理的页面：署名收在页面最底下，默认不展开；不是 AI 整理的不出现（#176）', async () => {
    let ai: KnowledgePage['ai'] = { executor: 'claude', wanted: 'claude', model: 'claude-x', handover: '', at };
    wiki(c => (c.path === '/knowledge/pages/p1' ? { body: { page: { ...page, ai } } } : undefined));
    open('/v4/knowledge/p1');
    const trace = (await screen.findByText('AI 参与记录')).closest('details')!;
    expect([trace.open, /由 AI 整理：Claude（claude-x）.*自动发布/.test(trace.textContent!), trace.closest('article')!.lastElementChild === trace]).toEqual([false, true, true]);
    cleanup();
    ai = null;
    open('/v4/knowledge/p1');
    await screen.findByRole('link', { name: '给材料' });
    expect(screen.queryByText('AI 参与记录')).toBeNull();
  });

  const auto = (over: Partial<WikiAuto> = {}): WikiAuto => ({ paused: false, waiting: 0, running: false, toCheck: 0, failed: 0, stuck: [], restUntil: null, problem: '', log: [], ...over });
  const scan = (over: Partial<WikiScan> = {}): WikiScan => ({ configured: true, running: false, last: { finishedAt: at, ok: true, message: '飞书应用没开读电子表格的权限，这 1 篇没收：通讯名录', docs: 146, changed: 3 }, ...over });
  const source = (over: Partial<WikiSource> = {}): WikiSource => ({ id: 's1', title: '产品SKU标准档案', url: 'https://x.feishu.cn/wiki/a', place: '04｜产品与服务体系', size: 12, editedAt: at, status: 'waiting', note: '', fromQa: false, pages: [], ...over });

  test('更新记录：写明上次扫了多少、哪些没读到；能马上扫一遍，扫的时候按钮不能点，扫完自动更新；来源列出飞书文档和用在哪几页，没有手动加内容的地方', async () => {
    me = ZHOU;
    let running = false;
    let ended: WikiScan['last'] = null;
    wiki(c => {
      if (c.path === '/knowledge/scan') { running ||= c.method === 'POST'; return { status: c.method === 'POST' ? 202 : 200, body: scan({ running, ...(ended && { last: ended }) }) }; }
      if (c.path === '/knowledge/sources') return { body: { sources: [source(), source({ id: 's2', title: '怎样提问？', url: '', status: 'done', fromQa: true, pages: [{ id: 'p1', title: '怎样提问' }] })] } };
      return c.path === '/knowledge/auto' ? { body: auto({ waiting: 1 }) } : undefined;
    });
    open('/v4/knowledge/updates');
    expect(await screen.findByText('上次 12.20 10:00，看了 146 篇，3 篇有变化。')).toBeTruthy();
    expect(screen.getByText('飞书应用没开读电子表格的权限，这 1 篇没收：通讯名录')).toBeTruthy();
    expect(screen.getByText('排队中，1 段内容等着整理。')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    const list = within(screen.getByRole('region', { name: '来源' }));
    expect(list.getByRole('link', { name: '产品SKU标准档案' }).getAttribute('href')).toBe('https://x.feishu.cn/wiki/a');
    expect(list.getByText('排队中 · 04｜产品与服务体系 · 12.20 10:00 修改 · 12 字')).toBeTruthy();
    expect(list.getByText(/^已整理 · 来自 FAQ · /)).toBeTruthy();
    expect(list.getByRole('link', { name: '怎样提问' }).getAttribute('href')).toBe('/v4/knowledge/p1');
    click('现在扫一遍');
    expect(await screen.findByText('正在扫，要几分钟。')).toBeTruthy();
    expect(sent('POST', '/knowledge/scan').length).toBe(1);
    expect((screen.getByRole('button', { name: '现在扫一遍' }) as HTMLButtonElement).disabled).toBe(true);
    // 扫完不用刷新页面，自己更新。页面 5 秒看一次，多等一会儿
    running = false;
    ended = { finishedAt: '2026-12-24T07:00:00Z', ok: true, message: '', docs: 147, changed: 0 };
    expect(await screen.findByText('上次 12.24 15:00，看了 147 篇，没有变化。', {}, { timeout: 15_000 })).toBeTruthy();
    await waitFor(() => expect((screen.getByRole('button', { name: '现在扫一遍' }) as HTMLButtonElement).disabled).toBe(false));
  });

  test.each([
    [{ configured: false, last: null }, '服务端没配飞书应用或知识库编号，扫不了。'],
    [{ last: null }, '还没扫过。'],
    [{ last: { finishedAt: at, ok: false, message: '飞书应用没有权限读这个知识库', docs: 0, changed: 0 } }, '上次 12.20 10:00 没扫成：飞书应用没有权限读这个知识库。一小时后再试。'],
    [{ last: { finishedAt: at, ok: true, message: '', docs: 146, changed: 0 } }, '上次 12.20 10:00，看了 146 篇，没有变化。'],
  ])('扫描的几种情况都说明白 %#', async (over, words) => {
    me = ZHOU;
    wiki(c => (c.path === '/knowledge/scan' ? { body: scan(over) } : c.path === '/knowledge/sources' ? { body: { sources: [] } } : c.path === '/knowledge/auto' ? { body: auto() } : undefined));
    open('/v4/knowledge/updates');
    expect(await screen.findByText(words)).toBeTruthy();
  });

  test('自动整理：看得到 AI 改了什么、为什么；能退回上一版、暂停；没整理成的能再试', async () => {
    me = ZHOU;
    let paused = false;
    wiki(c => {
      if (c.path === '/knowledge/sources') return { body: { sources: [source({ status: 'failed', note: '额度用完了' })] } };
      if (c.path === '/knowledge/auto') {
        if (c.method === 'PUT') paused = c.body.paused === true;
        return { body: auto({ paused, toCheck: 2, failed: 1, stuck: [{ id: 'p5', title: '太长的一页', note: 'Claude 返回的内容不合格式' }], problem: 'AI 助手不在线', log: [
          { pageId: 'p1', version: 3, title: '怎样提问', action: 'edit', why: '补了一条', at, by: null, canUndo: true, into: null },
          { pageId: 'p9', version: 2, title: '如何提问', action: 'merge', why: '讲的是同一件事', at, by: null, canUndo: false, into: '怎样提问' }] }) };
      }
      return c.method === 'POST' ? { body: { ok: true, versions: [] } } : undefined;
    });
    open('/v4/knowledge/updates');
    expect(await screen.findByText('AI 助手不在线，恢复后会接着做：2 页等着自查。1 段内容没整理成，在下面点「再试一次」。')).toBeTruthy();
    expect(screen.getByRole('link', { name: '太长的一页' }).parentElement!.textContent).toMatch(/返回的内容不合格式）$/);
    expect(screen.getByText(/^AI · .* · 补了一条$/)).toBeTruthy();
    expect(screen.getByText(/并进「怎样提问」/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '退回「如何提问」的上一版' })).toBeNull();
    click('退回「怎样提问」的上一版');
    await waitFor(() => expect(sent('POST', '/knowledge/pages/p1/versions').map(c => c.body)).toEqual([{ version: 2, current: 3 }]));
    expect(screen.getByText('额度用完了')).toBeTruthy();
    await waitFor(() => expect((screen.getByRole('button', { name: '再试一次「产品SKU标准档案」' }) as HTMLButtonElement).disabled).toBe(false));
    click('再试一次「产品SKU标准档案」');
    await waitFor(() => expect(sent('POST', '/knowledge/sources/s1/retry').length).toBe(1));
    await waitFor(() => expect((screen.getByRole('button', { name: '暂停' }) as HTMLButtonElement).disabled).toBe(false));
    click('暂停');
    expect(await screen.findByText(/^已暂停，2 页等着自查。/)).toBeTruthy();
    expect(sent('PUT', '/knowledge/auto').map(c => c.body)).toEqual([{ paused: true }]);
    expect(screen.getByRole('button', { name: '继续' })).toBeTruthy();
  });

  test('歇着的时候写明歇到几点', async () => {
    me = ZHOU;
    wiki(c => (c.path === '/knowledge/sources' ? { body: { sources: [source()] } } : c.path === '/knowledge/auto' ? { body: auto({ waiting: 1, restUntil: '2026-12-24T07:30:00Z' }) } : undefined));
    open('/v4/knowledge/updates');
    expect(await screen.findByText('连着三次没做成，歇到 12.24 15:30 再接着做：1 段内容等着整理。')).toBeTruthy();
  });

  test('历史版本只给管理者，能恢复；并掉的页面自动转到留下的那一页', async () => {
    wiki(c => (c.path === '/knowledge/pages/old' ? { body: { page } }
      : c.path === '/knowledge/pages/p1/versions' ? { body: { versions: [{ version: 3, title: '怎样提问', action: 'edit', why: '', at, by: null, current: true }, { version: 2, title: '怎样提问', action: 'create', why: '', at, by: '周宁', current: false }] } } : undefined));
    open('/v4/knowledge/old');
    await waitFor(() => expect(where()).toBe('/v4/knowledge/p1'));
    await screen.findByRole('heading', { name: '怎样提问' });
    expect(screen.queryByRole('button', { name: '历史版本' })).toBeNull();
    cleanup();
    me = ZHOU;
    open('/v4/knowledge/p1');
    fireEvent.click(await screen.findByRole('button', { name: '历史版本' }));
    fireEvent.click(await screen.findByRole('button', { name: '恢复到第 2 版' }));
    expect(screen.queryByRole('button', { name: '恢复到第 3 版' })).toBeNull();
    await waitFor(() => expect(sent('POST', '/knowledge/pages/p1/versions').map(c => c.body)).toEqual([{ version: 2, current: 3 }]));
  });

  test('并进来的页面：管理者能在留下的那一页把它恢复成单独一页', async () => {
    me = ZHOU;
    wiki(c => (c.path === '/knowledge/pages/p1' ? { body: { page: { ...page, merged: [{ id: 'p9', title: '如何提问', version: 2 }] } } } : c.method === 'POST' ? { body: { versions: [] } } : undefined));
    open('/v4/knowledge/p1');
    fireEvent.click(await screen.findByRole('button', { name: '恢复成单独一页「如何提问」' }));
    await waitFor(() => expect(sent('POST', '/knowledge/pages/p9/versions').map(c => c.body)).toEqual([{ version: 2, current: 2 }]));
  });

  test('编辑：输入框里回车不会发布；点了按钮才存，带着版本号', async () => {
    me = ZHOU;
    wiki();
    open('/v4/knowledge/p1/edit');
    fireEvent.submit((await screen.findByLabelText('标题')).closest('form')!);
    expect(sent('PUT', '/knowledge/pages/p1')).toEqual([]);
    type('标题', '新标题');
    click('撤回成草稿');
    await waitFor(() => expect(sent('PUT', '/knowledge/pages/p1').map(c => c.body)).toEqual([
      { title: '新标题', topic: '方法', summary: '先说目标', content: page.content, publish: false, version: 3 }]));
    await waitFor(() => expect(where()).toBe('/v4/knowledge/p1'));
  });

  test('自己写一页：不经过 AI 也能新建', async () => {
    me = ZHOU;
    wiki(c => (c.path === '/knowledge/pages' ? { status: 201, body: { page } } : undefined));
    open('/v4/knowledge/new');
    fireEvent.change(await screen.findByLabelText('标题'), { target: { value: '手写的' } });
    type(/^正文/, '内容');
    click('发布');
    await waitFor(() => expect(sent('POST', '/knowledge/pages').map(c => c.body)).toEqual([{ title: '手写的', topic: '', summary: '', content: '内容', publish: true }]));
  });

  test('普通成员打开写入的地址，只看到说明', async () => {
    wiki();
    open('/v4/knowledge/updates');
    expect(await screen.findByText('只有管理者能改知识库。')).toBeTruthy();
    expect(sent('GET', '/knowledge/sources')).toEqual([]);
  });
});

describe('从飞书收录（issue #128）', () => {
  const at = '2026-12-21T02:30:00Z';
  const cap: Capture = { id: 'c1', agent: '亚古兽', model: 'gpt', messageUrl: 'https://applink.feishu.cn/m/1', authorName: '许诺', destination: 'share', title: '周报提示词', summary: '三句话写周报', content: '把事项写成周报', target: null, createdAt: at };
  let rows: Capture[];
  beforeEach(() => {
    rows = [cap];
    override = c => {
      if (c.path === '/captures') return { body: { captures: rows } };
      if (c.path === '/captures/c1/confirm') { store = [make({ id: 'r7', status: 'draft', isOwner: true })]; return { body: { resourceId: c.body.destination === 'faq' ? null : 'r7', qaId: null } }; }
      return c.path === '/captures/c1/dismiss' ? { body: { ok: true } } : undefined;
    };
  });

  test('改好再确认并上架：没样例先拦住；写明由谁提取、署谁的名', async () => {
    open('/v4/me?tab=captures');
    expect((await screen.findByText(/许诺说的/)).textContent).toBe('许诺说的 · 由 亚古兽、gpt 提取于 12.21 10:30 · 飞书原消息');
    click('处理「周报提示词」');
    expect(screen.queryByLabelText('这是我原创的')).toBeNull();
    expect(screen.getByText('上架后署名 许诺，对方可以随时撤下。')).toBeTruthy();
    click('确认并上架');
    expect(screen.getByRole('alert').textContent).toBe('上架要有效果样例；还没有的话先存草稿');
    expect(sent('POST', '/captures/c1/confirm')).toHaveLength(0);
    type(/^正文/, '改过的正文');
    type('效果样例', '本周完成三件事');
    fireEvent.click(await screen.findByRole('button', { name: '写作与表达' }));
    click('确认并上架');
    await waitFor(() => expect(where()).toBe('/v4/share/r7'));
    expect(sent('POST', '/captures/c1/confirm')[0].body).toEqual({ destination: 'share', title: '周报提示词', summary: '三句话写周报', tags: ['写作与表达'], content: '改过的正文', exampleOutput: '本周完成三件事' });
    expect(store[0].status).toBe('published');
  });

  test('改成常见问题：只问问题和答案，确认后从列表里消失', async () => {
    open('/v4/me?tab=captures');
    fireEvent.click(await screen.findByRole('button', { name: '处理「周报提示词」' }));
    click('收为常见问题');
    expect(screen.queryByLabelText(/^一句话介绍/)).toBeNull();
    type(/^问题/, '周报什么时候交？');
    click('收进 FAQ');
    expect(await screen.findByText('没有待确认的收录。')).toBeTruthy();
    expect(sent('POST', '/captures/c1/confirm')[0].body).toMatchObject({ destination: 'faq', title: '周报什么时候交？', content: '把事项写成周报' });
  });

  test('说的是平台已有资源就直接收藏；不要的点一下就没了', async () => {
    rows = [{ ...cap, destination: 'favorite', target: { id: 'r1', title: '周报助手' } }];
    const view = open('/v4/me?tab=captures');
    fireEvent.click(await screen.findByRole('button', { name: '处理「周报助手」' }));
    expect(screen.queryByLabelText(/^标题/)).toBeNull();
    click('收藏');
    expect(await screen.findByText('没有待确认的收录。')).toBeTruthy();
    view.unmount();
    rows = [cap];
    open('/v4/me?tab=captures');
    fireEvent.click(await screen.findByRole('button', { name: '不要「周报提示词」' }));
    expect(await screen.findByText('没有待确认的收录。')).toBeTruthy();
    expect(sent('POST', '/captures/c1/dismiss')).toHaveLength(1);
  });

  test('详情写明来历；原作者撤下的，所有者看到原因、没有恢复按钮；署我名字的有下架权限', async () => {
    const collected = { messageUrl: 'https://applink.feishu.cn/m/1', agent: '亚古兽', model: 'gpt', by: '林夏', at, ofOthers: true };
    store = [
      make({ isOwner: true, status: 'unpublished', collected, unpublished: { by: '许诺', reason: '', at, byAuthor: true } }),
      make({ id: 'r2', title: '署我名字', byMe: true, canManage: true, collected }),
    ];
    const view = open('/v4/share/r1');
    expect(await screen.findByText(/这是原作者撤下的，只有原作者能恢复。/)).toBeTruthy();
    click('更多操作');
    expect(screen.queryByRole('menuitem', { name: '恢复上架' })).toBeNull();
    expect(screen.getByRole('link', { name: '飞书原消息' }).getAttribute('href')).toBe('https://applink.feishu.cn/m/1');
    view.unmount();
    open('/v4/share/r2');
    await screen.findByRole('heading', { name: '署我名字' });
    click('更多操作');
    expect(screen.getByRole('menuitem', { name: '下架' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '帮到我了' })).toBeNull();
  });
});
