// 分享页（issue #140）：直接渲染 Share，看条件怎么进请求、收藏筛选、卡片结构与交互。
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ResourceSummary } from './api';
import { FavoriteButton, TakeButton } from './parts';
import { V4Provider } from './session';
import Share from './Share';
import { dropMotion, fakeMotion } from './motion.fake';

const make = (over: Partial<ResourceSummary> = {}): ResourceSummary => ({
  id: 'r1', type: 'prompt', title: '周报助手', summary: '一句话介绍', tags: ['写作与表达'], authorName: '林夏', original: true, status: 'published',
  publishedAt: '2026-12-20T02:00:00Z', updatedAt: '2026-12-20T02:00:00Z', favorited: false, example: '样例开头', exampleImage: null, fillable: false, helpCount: 3, useCount: 0, paint: null, excerpt: '', packageName: null, packageSize: null, githubUrl: null,
  isOwner: false, byMe: false, canManage: false, ...over,
});

let store: ResourceSummary[];
let calls: string[];
/** 服务端说我收藏了几个，可以比这一页里的多 */
let favorites: number;

beforeEach(() => {
  store = [];
  calls = [];
  favorites = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const path = decodeURIComponent(input.replace('/api/v4', ''));
    calls.push(`${init?.method ?? 'GET'} ${path}`);
    if (path.startsWith('/resources/')) {
      const id = path.slice('/resources/'.length);
      const item = store.find(r => r.id === id) ?? store[0] ?? make({ id });
      return new Response(JSON.stringify({
        resource: {
          ...item,
          authorId: 'm',
          publishedAt: item.publishedAt,
          version: {
            no: 1, content: '完整正文内容', exampleInput: '用户输入示例', exampleOutput: 'AI 输出示例', exampleImage: null,
            changelog: '', variables: [], package: null, githubUrl: item.githubUrl, ai: null, createdAt: item.updatedAt,
          },
          versions: [{ no: 1, changelog: '', createdAt: item.updatedAt }],
          tagsAi: null, collected: null, helped: false, helpers: [], unpublished: null,
        },
      }));
    }
    if (path.startsWith('/resources')) return new Response(JSON.stringify({ resources: path.includes('fav=1') ? store.filter(r => r.favorited) : store, total: path.includes('fav=1') ? favorites : store.length, favorites }));
    if (path === '/tags') return new Response(JSON.stringify({ tags: ['写作与表达', '编程与开发', '品牌与营销'], used: { prompt: ['写作与表达'], skill: ['编程与开发'] } }));
    if (path === '/me') return new Response(JSON.stringify({ me: { id: 'm', name: '林夏', avatarUrl: null, isAdmin: false } }));
    return new Response(JSON.stringify({ ok: true }));
  }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); dropMotion(); });

const open = (path = '/v4/share') => render(<MemoryRouter initialEntries={[path]}><V4Provider><Share /></V4Provider></MemoryRouter>);

describe('分享页', () => {
  test('地址里的条件进请求；空列表按有没有条件给不同的出口；工具栏常驻上传入口', async () => {
    open('/v4/share?type=skill&tag=品牌与营销&q=清洗');
    expect(await screen.findByText('没有符合条件的资源。')).toBeTruthy();
    expect(calls).toContain('GET /resources?type=skill&tag=品牌与营销&q=清洗');
    expect(screen.getByRole('link', { name: '上传分享' }).getAttribute('href')).toBe('/v4/share/new?type=skill');
    cleanup();
    open();
    expect((await screen.findByRole('link', { name: '上传第一个' })).getAttribute('href')).toBe('/v4/share/new');
    expect(screen.getByRole('link', { name: '上传分享' }).getAttribute('href')).toBe('/v4/share/new');
  });

  test('用途只显示有内容的，跟着 Prompt / Skill 走；正选着的一直在（常浩 2026-12-25，#176）', async () => {
    const shown = () => within(screen.getByRole('group', { name: '用途标签' })).getAllByRole('button').map(b => b.textContent);
    store = [make()];
    open();
    await waitFor(() => expect(shown()).toEqual(['全部用途', '写作与表达', '编程与开发']));
    fireEvent.click(screen.getByRole('button', { name: 'Skill' }));
    await waitFor(() => expect(shown()).toEqual(['全部用途', '编程与开发']));
    cleanup();
    open('/v4/share?tag=品牌与营销');
    await waitFor(() => expect(shown()).toEqual(['全部用途', '写作与表达', '编程与开发', '品牌与营销']));
  });

  test('搜索提交进请求，清空按钮取消搜索', async () => {
    store = [make()];
    open();
    await screen.findByRole('article');
    const box = screen.getByLabelText('搜索资源');
    fireEvent.change(box, { target: { value: ' 周报 ' } });
    fireEvent.submit(screen.getByRole('search'));
    await waitFor(() => expect(calls.at(-1)).toBe('GET /resources?q=周报'));
    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
    await waitFor(() => expect(calls.at(-1)).toBe('GET /resources'));
  });

  test('没有结果时「清空条件」连没提交的字一起清掉', async () => {
    store = [];
    open('/v4/share?q=没有的词');
    const clear = await screen.findByRole('button', { name: '清空条件' });
    fireEvent.change(screen.getByLabelText('搜索资源'), { target: { value: 'abc' } });
    fireEvent.click(clear);
    await waitFor(() => expect(calls.at(-1)).toBe('GET /resources'));
    expect(screen.getByLabelText<HTMLInputElement>('搜索资源').value).toBe('');
  });

  test('卡片：Prompt 带引号文摘、Skill 工具铭牌、不显示上传人、只留 AI 标签与一体取用计数', async () => {
    store = [make({ fillable: true, useCount: 7, paint: 'violet' }), make({ id: 'r2', type: 'skill', title: '数据清洗包', summary: '丢进表格自动清洗', example: '', tags: ['品牌与营销'], useCount: 5, packageName: 'clean-v2.zip', packageSize: 20480 })];
    open();
    const [prompt, skill] = await screen.findAllByRole('article');
    expect(within(prompt).getByRole('link', { name: '周报助手' }).getAttribute('href')).toBe('/v4/share/r1');
    expect(within(prompt).getByRole('button', { name: '复制「周报助手」' }).textContent).toContain('7');
    expect(prompt.dataset.paint).toBe('violet');
    expect(prompt.querySelector('.v4-tile-quote')?.textContent).toBe('“');
    expect(prompt.textContent).toContain('样例开头');
    expect(prompt.textContent).toContain('写作与表达');
    expect(prompt.textContent).not.toContain('林夏');

    expect(within(skill).getByRole('link', { name: '数据清洗包' }).getAttribute('href')).toBe('/v4/share/r2');
    expect(within(skill).getByRole('button', { name: '下载「数据清洗包」' }).textContent).toContain('5');
    expect(skill.textContent).toContain('clean-v2.zip');
    expect(skill.textContent).toContain('20 KB');
    expect(skill.textContent).toContain('丢进表格自动清洗');
    expect(skill.textContent).toContain('品牌与营销');
    expect(skill.textContent).not.toContain('林夏');

    fireEvent.click(within(prompt).getByRole('button', { name: '收藏「周报助手」' }));
    await waitFor(() => expect(within(prompt).getByRole('button', { name: '收藏「周报助手」' }).getAttribute('aria-pressed')).toBe('true'));
    expect(calls).toContain('PUT /favorites/r1');
  });

  test('GitHub 上的 Skill：点「去下载」开仓库并记一次取用，记上了数字才加一（#158）', async () => {
    store = [make({ id: 'r2', type: 'skill', title: '超能力', example: '', useCount: 9, githubUrl: 'https://github.com/obra/superpowers' })];
    open();
    const card = await screen.findByRole('article');
    expect(card.textContent).toContain('obra/superpowers');
    const go = within(card).getByRole('link', { name: '前往 GitHub 下载「超能力」' });
    expect(go.getAttribute('href')).toBe('https://github.com/obra/superpowers');
    fireEvent.click(go);
    await waitFor(() => expect(go.textContent).toContain('10'));
    expect(calls).toContain('POST /resources/r2/use');
  });

  test('我的收藏由服务端筛，数量是全部收藏；取消收藏当场拿掉（#158）', async () => {
    favorites = 60;
    store = [make({ id: 'r1', title: '已藏Prompt', favorited: true }), make({ id: 'r2', title: '未藏Skill', type: 'skill', favorited: false })];
    open();
    await screen.findAllByRole('article');
    const button = screen.getByRole('button', { name: /我的收藏/ });
    expect(button.textContent).toContain('60');
    fireEvent.click(button);
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));
    expect(calls).toContain('GET /resources?fav=1');
    expect(screen.getByRole('link', { name: '已藏Prompt' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: '未藏Skill' })).toBeNull();
    expect(screen.getByText('60 篇已收藏')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '收藏「已藏Prompt」' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: '已藏Prompt' })).toBeNull());
    expect(button.textContent).toContain('59');
  });

  test('点卡片在原页展开 920×606 详情弹窗，里面收藏会同步回列表，按 Esc 关闭（#190）', async () => {
    store = [make({ id: 'r1', title: '周报助手', favorited: false })];
    open();
    const link = await screen.findByRole('link', { name: '周报助手' });
    fireEvent.click(link);
    const dialog = await screen.findByRole('dialog', { name: '资源详情' });
    expect(await within(dialog).findByText('完整正文内容')).toBeTruthy();
    expect(within(dialog).getByText('AI 输出示例')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '收藏「周报助手」' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '收藏「周报助手」' }).getAttribute('aria-pressed')).toBe('true'));
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: '收藏「周报助手」' }).getAttribute('aria-pressed')).toBe('true');
  });

  test('弹窗打开时焦点进去，Tab 只在里面转；关闭先缩回原来的卡片，缩完焦点还给它（#206、#208）', async () => {
    const { finish } = fakeMotion();
    store = [make({ id: 'r1', title: '周报助手' })];
    open();
    const link = await screen.findByRole('link', { name: '周报助手' });
    link.focus();
    fireEvent.click(link);
    const dialog = await screen.findByRole('dialog', { name: '资源详情' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    // 卡片变成了弹窗：原位留空，正文没到时先有标题
    const card = document.querySelector<HTMLElement>('.v4-masonry > .v4-tile')!;
    expect(card.style.visibility).toBe('hidden');
    expect(within(dialog).getByRole('heading', { name: '周报助手' })).toBeTruthy();
    await within(dialog).findByText('完整正文内容');
    const buttons = within(dialog).getAllByRole('button');
    buttons.at(-1)!.focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(buttons[0]);
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(buttons.at(-1));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    await finish();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(link);
    expect(card.style.visibility).toBe('');
  });

  test('正文没到就按 Esc、关闭途中再按：都能关，只关一次，卡片回到原位（#208）', async () => {
    const { finish } = fakeMotion();
    store = [make({ id: 'r1', title: '周报助手' }), make({ id: 'r2', title: '第二个' })];
    open();
    fireEvent.click(await screen.findByRole('link', { name: '周报助手' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyDown(window, { key: 'Escape' });
    await finish();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect([...document.querySelectorAll<HTMLElement>('.v4-tile')].map(t => t.style.visibility)).toEqual(['', '']);
    fireEvent.click(screen.getByRole('link', { name: '第二个' }));
    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: '第二个' })).toBeTruthy();
  });

  test('正文取不到：弹窗里说原因，Esc 照样能关（#208）', async () => {
    store = [make()];
    open();
    const link = await screen.findByRole('link', { name: '周报助手' });
    vi.mocked(fetch).mockImplementationOnce(async () => new Response(JSON.stringify({ error: '取不到' }), { status: 500 }));
    fireEvent.click(link);
    expect((await within(screen.getByRole('dialog')).findByRole('alert')).textContent).toBe('取不到');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('换筛选等结果时，卡片墙不变淡、不加残影（常浩 2026-12-26 锁定，#208）', async () => {
    const { played } = fakeMotion();
    store = [make(), make({ id: 'r2', title: '第二个' })];
    open();
    await screen.findAllByRole('article');
    let give!: (r: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise(done => { give = done; }));
    fireEvent.click(screen.getByRole('button', { name: 'Prompt' }));
    const wall = document.querySelector<HTMLElement>('.v4-wall')!;
    expect(wall.getAttribute('aria-busy')).toBe('true');
    expect([wall.closest('[data-stale]'), wall.querySelector('[data-stale]'), wall.getAttribute('style')]).toEqual([null, null, null]);
    give(new Response(JSON.stringify({ resources: store.slice(1), total: 1, favorites: 0 })));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));
    expect(document.querySelector('.v4-ghosts')).toBeNull();
    expect(played).toHaveLength(0);
  });

  test('点收藏图标马上变，没存上就退回去（#208）', async () => {
    store = [make()];
    open();
    const button = await screen.findByRole('button', { name: '收藏「周报助手」' });
    const on = () => button.querySelector('.v4-bk')!.classList.contains('on');
    let fail!: (r: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise(done => { fail = done; }));
    fireEvent.click(button);
    expect(on()).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fail(new Response(JSON.stringify({ error: '没存上' }), { status: 500 }));
    await waitFor(() => expect(on()).toBe(false));
  });
});

describe('瀑布流卡片（issue #140）', () => {
  test('不同日期上架的排在同一片里，不分段、不显示日期', async () => {
    store = ['2026-12-22', '2026-12-02', '2025-11-20'].map((d, i) => make({ id: `r${i}`, title: `第${i}个`, publishedAt: `${d}T01:00:00Z` }));
    const { container } = open();
    const cards = await screen.findAllByRole('article');
    expect(cards.map(c => within(c).getByRole('heading').textContent)).toEqual(['第0个', '第1个', '第2个']);
    expect(new Set(cards.map(c => c.closest('.v4-masonry'))).size).toBe(1);
    expect(screen.getAllByRole('heading').map(h => h.tagName)).toEqual(['H1', 'H2', 'H2', 'H2']);
    expect(container.textContent).not.toMatch(/今天|本周|本月|最近|更早|\d+ 月|202[56]/);
  });

  test('加载更多接在同一片后面，已经在页面上的卡片不重建', async () => {
    const all = [make(), make({ id: 'r2', title: '第二个', publishedAt: '2026-11-21T01:00:00Z' })];
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      if (!input.includes('/resources')) return new Response(JSON.stringify({ tags: [], used: { prompt: [], skill: [] }, me: null }));
      return new Response(JSON.stringify({ resources: input.includes('offset') ? all.slice(1) : all.slice(0, 1), total: 2 }));
    }));
    open();
    const card = await screen.findByRole('article');
    fireEvent.click(screen.getByRole('button', { name: /加载更多/ }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));
    const [first, second] = screen.getAllByRole('article');
    expect(first).toBe(card);
    expect(second.closest('.v4-masonry')).toBe(card.closest('.v4-masonry'));
  });
});

describe('取用和收藏按钮', () => {
  test('默认带文字', () => {
    render(<MemoryRouter><V4Provider><TakeButton resource={make()} /><FavoriteButton id="r1" title="周报助手" on onChange={() => {}} /></V4Provider></MemoryRouter>);
    expect(screen.getByRole('button', { name: '复制「周报助手」' }).textContent).toBe('复制');
    expect(screen.getByRole('button', { name: '收藏「周报助手」' }).textContent).toBe('已收藏');
  });
});
