// 登录入口和没登上的原因（#150）。登录前后跳到哪一页，在 V4App.test.tsx「登录」一组。
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { LoginOptions } from './api';
import Login from './Login';
import { V4Provider } from './session';

let options: LoginOptions;
beforeEach(() => {
  options = { feishu: true, demo: [] };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('/auth/options')
    ? new Response(JSON.stringify(options), { status: 200 })
    : new Response(JSON.stringify({ error: '未登录' }), { status: 401 }))));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><V4Provider><Login /></V4Provider></MemoryRouter>);

// 码和后端 router.ts 的 LoginError 一一对应
test.each([
  ['not_configured', '飞书登录还没配置好，请联系管理员。'],
  ['denied', '你在飞书里取消了授权，要用的话请重新登录。'],
  ['bad_state', '登录链接过期了，或不是在这个浏览器里发起的，请重新登录。'],
  ['feishu_failed', '飞书那边没有返回登录信息，请稍后再试。'],
  ['wrong_tenant', '只有本公司的飞书成员能登录。'],
  ['disabled', '你的账号已停用，请联系管理员。'],
  ['以后新加的码', '登录没成功，请重试。'],
])('没登上的原因 %s 说成中文', async (code, text) => {
  open(`/v4/login?login_error=${code}`);
  expect((await screen.findByRole('alert')).textContent).toBe(text);
});

test('入口直接去飞书；飞书没配好时说清楚', async () => {
  const view = open('/v4/login');
  expect((await screen.findByRole('link', { name: /登录$/ })).getAttribute('href')).toBe('/api/v4/auth/feishu/start');
  expect(screen.queryByText(/还没配置好/)).toBeNull();
  view.unmount();
  options = { feishu: false, demo: [] };
  open('/v4/login');
  expect(await screen.findByText(/飞书登录还没配置好/)).toBeTruthy();
});
