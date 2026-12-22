// 分享页（issue #140）：直接渲染 Share，看条件怎么进请求、卡片给出哪些东西。登录、翻页、取用的整条流程在 V4App.test.tsx。
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ResourceSummary } from './api';
import { FavoriteButton, TakeButton } from './parts';
import { V4Provider } from './session';
import Share, { groupsOf } from './Share';

const make = (over: Partial<ResourceSummary> = {}): ResourceSummary => ({
  id: 'r1', type: 'prompt', title: '周报助手', summary: '一句话介绍', tags: ['写作与表达'], authorName: '林夏', original: true, status: 'published',
  publishedAt: '2026-12-20T02:00:00Z', updatedAt: '2026-12-20T02:00:00Z', favorited: false, example: '样例开头', exampleImage: null, fillable: false, helpCount: 3,
  isOwner: false, byMe: false, canManage: false, ...over,
});

let store: ResourceSummary[];
let calls: string[];

beforeEach(() => {
  store = [];
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const path = decodeURIComponent(input.replace('/api/v4', ''));
    calls.push(`${init?.method ?? 'GET'} ${path}`);
    if (path.startsWith('/resources')) return new Response(JSON.stringify({ resources: store, total: store.length }));
    if (path === '/tags') return new Response(JSON.stringify({ tags: ['写作与表达', '数据处理'] }));
    if (path === '/me') return new Response(JSON.stringify({ me: { id: 'm', name: '林夏', avatarUrl: null, isAdmin: false } }));
    return new Response(JSON.stringify({ ok: true }));
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const open = (path = '/v4/share') => render(<MemoryRouter initialEntries={[path]}><V4Provider><Share /></V4Provider></MemoryRouter>);

describe('分享页', () => {
  test('地址里的条件进请求；空列表按有没有条件给不同的出口', async () => {
    open('/v4/share?type=skill&tag=数据处理&q=清洗');
    expect(await screen.findByText('没有符合条件的资源。')).toBeTruthy();
    expect(calls).toContain('GET /resources?type=skill&tag=数据处理&q=清洗');
    cleanup();
    open();
    expect((await screen.findByRole('link', { name: '上传第一个' })).getAttribute('href')).toBe('/v4/share/new');
  });

  test('卡片：标题进详情，能取用、填表、收藏，带作者、标签和帮到几人', async () => {
    store = [make({ fillable: true }), make({ id: 'r2', type: 'skill', title: '数据清洗包', example: '', helpCount: 0 })];
    open();
    const [prompt, skill] = await screen.findAllByRole('article');
    expect(within(prompt).getByRole('link', { name: '周报助手' }).getAttribute('href')).toBe('/v4/share/r1');
    expect(within(prompt).getByRole('button', { name: '复制「周报助手」' })).toBeTruthy();
    expect(within(prompt).getByRole('link', { name: '填表使用「周报助手」' })).toBeTruthy();
    expect(prompt.textContent).toContain('样例开头');
    expect(prompt.textContent).toContain('林夏 · 原创 · 写作与表达 · 帮到 3 人');
    expect(within(skill).getByRole('button', { name: '下载「数据清洗包」' })).toBeTruthy();
    expect(skill.textContent).toContain('一句话介绍');
    fireEvent.click(within(prompt).getByRole('button', { name: '收藏「周报助手」' }));
    await waitFor(() => expect(within(prompt).getByRole('button', { name: '收藏「周报助手」' }).getAttribute('aria-pressed')).toBe('true'));
    expect(calls).toContain('PUT /favorites/r1');
  });

  test('有截图的卡片放截图', async () => {
    store = [make({ exampleImage: '/api/v4/resources/r1/versions/1/image' })];
    open();
    expect((await screen.findByRole('img', { name: '「周报助手」的效果样例' })).getAttribute('src')).toBe('/api/v4/resources/r1/versions/1/image');
  });
});

describe('瀑布流卡片（issue #140）', () => {
  test('截图加载失败换成文字封面；读不到颜色时用默认的深色标题层', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    store = [make({ exampleImage: '/img', imageRatio: 3 })];
    open();
    const img = await screen.findByRole('img', { name: '「周报助手」的效果样例' });
    const card = screen.getByRole('article');
    expect(card.style.aspectRatio).toBe('0.75 / 1');
    fireEvent.load(img);
    expect(card.dataset.tone).toBeUndefined();
    fireEvent.error(img);
    expect(screen.queryByRole('img', { name: '「周报助手」的效果样例' })).toBeNull();
    expect(card.textContent).toContain('样例开头');
    expect(card.dataset.paint).toBeTruthy();
  });

  test('分组：满 8 个另起一组，不满就把后面的并进来、名字变宽；搜索结果不分组', async () => {
    const now = '2026-12-22T04:00:00Z'; // 周二
    const at = (iso: string, n: number) => Array.from({ length: n }, (_, i) => make({ id: `${iso}-${i}`, publishedAt: iso }));
    const names = (rows: ResourceSummary[]) => groupsOf(rows, now).map(g => `${g.name} ${g.rows.length}`);
    const today = '2026-12-22T01:00:00Z';
    const monday = '2026-12-21T01:00:00Z';
    const early = '2026-12-02T01:00:00Z';
    const november = '2026-11-20T01:00:00Z';
    expect(names([...at(today, 8), ...at(monday, 2), ...at(early, 1)])).toEqual(['今天 8', '本月 3']);
    expect(names([...at(today, 2), ...at(monday, 6), ...at(november, 1)])).toEqual(['本周 8', '11 月 1']);
    expect(names([...at(today, 2), ...at(november, 3)])).toEqual(['最近 5']);
    // 每个月都不满 8 个：只有第一组叫「最近」，后面的写起止，不重名
    const month = (m: number, n: number) => at(`2026-${String(m).padStart(2, '0')}-20T01:00:00Z`, n);
    expect(names([...at(today, 2), ...month(11, 6), ...month(10, 2), ...month(9, 1)])).toEqual(['最近 8', '9 月 – 10 月 3']);
    expect(names([...at(today, 8), ...month(11, 3), ...month(10, 6), ...month(9, 2), ...month(8, 1)])).toEqual(['今天 8', '10 月 – 11 月 9', '8 月 – 9 月 3']);
    expect(names([...at(today, 8), ...at(monday, 2), ...month(11, 6), ...month(10, 1)])).toEqual(['今天 8', '更早 8', '10 月 1']);
    store = [make()];
    open('/v4/share?q=周报');
    await screen.findByRole('article');
    expect(screen.getByRole('region', { name: '搜索结果' }).textContent).not.toMatch(/最近|今天|本月/);
  });
});

test('加载更多让最后一组改了名，已经在页面上的卡片不重建', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T04:00:00Z') });
  const all = [make({ publishedAt: '2026-12-22T01:00:00Z' }), make({ id: 'r2', title: '第二个', publishedAt: '2026-12-21T01:00:00Z' })];
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    if (!input.includes('/resources')) return new Response(JSON.stringify({ tags: [], me: null }));
    return new Response(JSON.stringify({ resources: input.includes('offset') ? all.slice(1) : all.slice(0, 1), total: 2 }));
  }));
  open();
  const card = await screen.findByRole('article');
  expect(screen.getByRole('region', { name: '今天' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /加载更多/ }));
  expect(await screen.findByRole('region', { name: '本周' })).toBeTruthy();
  expect(screen.getAllByRole('article')[0]).toBe(card);
});

describe('取用和收藏按钮', () => {
  test('默认带文字', () => {
    render(<MemoryRouter><V4Provider><TakeButton resource={make()} /><FavoriteButton id="r1" title="周报助手" on onChange={() => {}} /></V4Provider></MemoryRouter>);
    expect(screen.getByRole('button', { name: '复制「周报助手」' }).textContent).toBe('复制');
    expect(screen.getByRole('button', { name: '收藏「周报助手」' }).textContent).toBe('已收藏');
  });
});
