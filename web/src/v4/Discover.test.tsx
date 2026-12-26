// AI News 页：直接渲染 Discover，看精选、来源链接、没更新成功和一次都没取到时的状态表现。
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import Discover from './Discover';
import { V4Provider } from './session';

const at = '2026-12-21T06:17:00.000Z';
const item = { id: 'a1', title: '一条资讯', summary: '摘要', source: 'IT之家', aihot: 'https://aihot.news/items/a1', original: 'https://example.com/1', publishedAt: at, category: 'industry', score: 80, reason: '', story: null, more: 0 };
const none = { data: null, checkedAt: null, failed: true };

/** 依次给出每次取资讯的结果，最后一份一直沿用 */
function open(...replies: object[]) {
  let asked = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).endsWith('/discover/news')
    ? Response.json(replies[Math.min(asked++, replies.length - 1)])
    : Response.json({ error: '未登录' }, { status: 401 }))));
  render(<MemoryRouter initialEntries={['/v4/discover']}><V4Provider><Discover /></V4Provider></MemoryRouter>);
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test('显示精选、总数和 AIHOT 来源；更新成功时不出提示', async () => {
  open({ selected: { data: [item], checkedAt: at, failed: false } });
  expect((await screen.findByRole('link', { name: '一条资讯' })).getAttribute('href')).toBe(item.aihot);
  expect(screen.getByText('1 篇精选')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'AIHOT' }).getAttribute('href')).toBe('https://aihot.news');
  expect(screen.queryByText(/没更新成功/)).toBeNull();
});

test('没更新成功：照样显示上次的内容，写明是什么时候的', async () => {
  open({ selected: { data: [item], checkedAt: at, failed: true } });
  expect(await screen.findByText('没更新成功，现在显示的是 12.21 14:17 的内容。')).toBeTruthy();
  expect(screen.getByRole('link', { name: '一条资讯' })).toBeTruthy();
});

test('一次都没取到：说明原因，点重试能取回来', async () => {
  open({ selected: none }, { selected: { data: [item], checkedAt: at, failed: false } });
  expect(await screen.findByText('暂时取不到 AIHOT 的内容。')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(await screen.findByRole('link', { name: '一条资讯' })).toBeTruthy();
});

test('更新日期胶囊按北京时间显示（含跨日），非法或空日期不崩溃也不显示胶囊（#214）', async () => {
  open({ selected: { data: [item], checkedAt: '2026-12-25T16:30:00.000Z', failed: false } });
  expect(await screen.findByText('12.26 更新')).toBeTruthy();
  cleanup();

  open({ selected: { data: [{ ...item, publishedAt: '刚刚' }], checkedAt: 'invalid-date', failed: false } });
  expect(await screen.findByRole('link', { name: '一条资讯' })).toBeTruthy();
  expect(document.querySelector('.v4-date-pill')).toBeNull();
  cleanup();

  open({ selected: { data: [{ ...item, publishedAt: null }], checkedAt: null, failed: false } });
  expect(await screen.findByRole('link', { name: '一条资讯' })).toBeTruthy();
  expect(document.querySelector('.v4-date-pill')).toBeNull();
});
