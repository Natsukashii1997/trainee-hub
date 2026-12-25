// Admin.tsx：管理页有哪些内容、谁能看，生成密钥只显示一次
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Admin from './Admin';
import { V4Provider } from './session';

let isAdmin: boolean;
let sent: { path: string; body: unknown }[];
beforeEach(() => {
  isAdmin = true; sent = [];
  const key = { id: 'k1', name: '机器人', purpose: 'ai', createdBy: '周颖', createdAt: '2026-12-20T02:00:00Z', lastUsedAt: null, revokedAt: null };
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const path = input.replace('/api/v4', '');
    if (init?.method && init.method !== 'GET') sent.push({ path, body: JSON.parse(String(init.body)) });
    const body = path === '/me' ? { me: { id: 'm', name: '周颖', avatarUrl: null, isAdmin } }
      : path === '/admin/usage' ? { members: 4, weeks: [{ week: '2026-12-21', opened: 1, uses: 5, helps: 0, published: 0, publishers: 0, asked: 0, useless: 0 }] }
        : path === '/admin/tags' ? { tags: [{ name: '写作与表达', about: '', used: 3 }] }
          : path === '/admin/ai' ? { byDefault: 'claude', executors: [], features: [] }
            : path === '/admin/agent-keys' ? (init?.method === 'POST' ? { token: 'demo-token', keys: [key] } : { keys: [] })
              : { configured: false, running: false, cards: 0, last: null };
    return new Response(JSON.stringify(body));
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const open = () => render(<MemoryRouter><V4Provider><Admin /></V4Provider></MemoryRouter>);

test('管理者看得到使用数据、用途标签、AI 接入、密钥和下架的资源', async () => {
  open();
  expect(await screen.findByText('1（25%）')).toBeTruthy();
  expect(await screen.findByText('写作与表达')).toBeTruthy();
  for (const name of ['使用数据', '用途标签', 'AI 接入', 'Agent 密钥', '下架的资源']) expect(screen.getByRole('region', { name })).toBeTruthy();
  expect(screen.getByRole('link', { name: '查看全部已下架' }).getAttribute('href')).toBe('/v4/me?tab=unpublished');
});

test('不是管理者：只有一句说明，不去取管理数据', async () => {
  isAdmin = false;
  open();
  expect(await screen.findByText('只有管理者能看这一页。')).toBeTruthy();
  expect(vi.mocked(fetch).mock.calls.some(c => String(c[0]).includes('/admin/'))).toBe(false);
});

test('生成密钥：带上名字和用途；密钥只显示这一次，点我已保存就收起', async () => {
  open();
  const box = await screen.findByRole('region', { name: 'Agent 密钥' });
  await within(box).findByText('还没有密钥。');
  fireEvent.change(within(box).getByLabelText('Agent 名字'), { target: { value: ' 机器人 ' } });
  fireEvent.change(within(box).getByLabelText('给谁用'), { target: { value: 'ai' } });
  fireEvent.click(within(box).getByRole('button', { name: '生成密钥' }));
  expect(await within(box).findByText('demo-token')).toBeTruthy();
  expect(sent).toEqual([{ path: '/admin/agent-keys', body: { name: '机器人', purpose: 'ai' } }]);
  fireEvent.click(within(box).getByRole('button', { name: '我已保存' }));
  expect(within(box).queryByText('demo-token')).toBeNull();
});
