// Knowledge.tsx：知识库列表的搜索、主题、清空条件、加载更多和出错重试
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Knowledge from './Knowledge';
import { V4Provider } from './session';

const card = (n: number) => ({ id: `p${n}`, title: `第 ${n} 页`, summary: '一句摘要', topic: '方法', space: '空间', url: 'https://example.com', status: 'published', updatedAt: '2026-12-20T02:00:00Z', editedAt: '2026-12-20T02:00:00Z' });
const topics = [{ name: '方法', count: 2 }];
let total: number;
/** 主题列表取不取得到 */
let broken: boolean;
let asked: URLSearchParams[];

beforeEach(() => {
  total = 1; broken = false; asked = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    const url = new URL(input, 'http://x');
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.pathname.endsWith('/me')) return reply({ me: { id: 'm', name: '林夏', avatarUrl: null, isAdmin: false } });
    if (/\/knowledge\/(spaces|topics)$/.test(url.pathname)) return broken ? reply({ error: '服务内部出错' }, 500) : reply({ topics, spaces: [{ id: 's', name: '空间', count: 2, topics }] });
    asked.push(url.searchParams);
    const from = Number(url.searchParams.get('offset') ?? 0);
    return reply({ cards: total ? [card(from + 1)] : [], total });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const open = (path = '/v4/knowledge') => render(<MemoryRouter initialEntries={[path]}><V4Provider><Knowledge /></V4Provider></MemoryRouter>);
const last = (key: string) => asked.at(-1)?.get(key) ?? '';

test('搜索词去掉首尾空格，换主题时保留搜索词', async () => {
  open();
  expect(await screen.findByText('第 1 页')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('搜索知识库'), { target: { value: ' 目标 ' } });
  fireEvent.submit(screen.getByRole('search'));
  await waitFor(() => expect(last('q')).toBe('目标'));
  fireEvent.change(await screen.findByLabelText('主题'), { target: { value: '方法' } });
  await waitFor(() => expect([last('q'), last('topic')]).toEqual(['目标', '方法']));
});

test('没有符合条件的：说清楚，点清空条件回到全部', async () => {
  total = 0;
  open('/v4/knowledge?q=没有的词');
  expect(await screen.findByText(/^没有符合条件的/)).toBeTruthy();
  expect((screen.getByLabelText('搜索知识库') as HTMLInputElement).value).toBe('没有的词');
  fireEvent.click(screen.getByRole('button', { name: '清空条件' }));
  expect(await screen.findByText(/^知识库里还没有/)).toBeTruthy();
  expect(last('q')).toBe('');
});

test('一次取不完的，能接着往下取', async () => {
  total = 2;
  open();
  await screen.findByText('第 1 页');
  fireEvent.click(screen.getByRole('button', { name: /更多/ }));
  expect(await screen.findByText('第 2 页')).toBeTruthy();
  expect(screen.getByText('第 1 页')).toBeTruthy();
});

test('主题没取到：列表照样看，点重试能补上', async () => {
  broken = true;
  open();
  expect(await screen.findByText('第 1 页')).toBeTruthy();
  const retry = await screen.findByRole('button', { name: /没取到，重试/ });
  expect(screen.queryByLabelText('主题')).toBeNull();
  broken = false;
  fireEvent.click(retry);
  expect(await screen.findByLabelText('主题')).toBeTruthy();
});
