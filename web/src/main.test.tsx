// @vitest-environment jsdom
// 打开网站就是首页（#176）：根地址、旧登录地址、没登录时打开的老页面、不存在的地址，都到 v4.0 首页，没有单独的登录页。
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

let identities: object | null;
beforeEach(() => {
  vi.resetModules(); // main.tsx 一加载就渲染，每条测试重新加载一次
  document.body.innerHTML = '<div id="root"></div>';
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/auth/options')) return new Response(JSON.stringify({ feishu: true, demo: [] }));
    if (url.startsWith('/api/demo')) return identities ? new Response(JSON.stringify(identities)) : new Response('{}', { status: 404 });
    return new Response(JSON.stringify({ error: '未登录' }), { status: 401 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const home = async (path: string) => {
  await waitFor(() => expect(window.location.pathname, `打开 ${path}`).toBe('/v4'), { timeout: 5000 });
  expect(await screen.findByRole('link', { name: '登录' }, { timeout: 5000 })).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/选一个示例身份|未开放/);
};

test.each([['正式环境', null], ['演示模式', { identities: [] }]])('%s没登录，打开哪个旧地址看到的都是首页', async (_mode, given) => {
  identities = given;
  window.history.replaceState(null, '', '/');
  await act(async () => { await import('./main'); });
  await home('/');
  for (const path of ['/login', '/todo', '/growth/path', '/no-such-page']) {
    await act(async () => {
      window.history.pushState(null, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await home(path);
  }
});
