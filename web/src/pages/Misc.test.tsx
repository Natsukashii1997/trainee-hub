// @vitest-environment jsdom
// 老版（v3.0，已冻结）还没做的页面和二期占位页：标题、说明照常显示。
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { SessionProvider, ToastProvider } from '../components/ui';
import { Pending, Soon } from './Misc';

beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ demo: false, me: null, identities: [] })))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const show = (page: React.ReactNode) => render(<MemoryRouter><SessionProvider><ToastProvider>{page}</ToastProvider></SessionProvider></MemoryRouter>);

test('还没做的页面写明编号和在哪张 issue；第一阶段不做的说清楚', async () => {
  show(<Pending page="P1" />);
  expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('项目列表');
  expect(screen.getByText('这一页在 #74 实现')).toBeTruthy();
  cleanup();
  show(<Pending page="K5" />);
  expect(await screen.findByText('第一阶段不做这一页')).toBeTruthy();
});

test('二期占位页：每个功能一张卡，写着哪一期', async () => {
  show(<Soon which="admin" />);
  expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('内容与系统：二期开放');
  for (const name of ['公告发布', '标签维护', '知识库同步', '积分规则与加权']) expect(screen.getByRole('region', { name })).toBeTruthy();
});
