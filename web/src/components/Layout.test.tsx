// @vitest-environment jsdom
// 导航按 PRD v3.0 总纲第 8 节（#49）：第一阶段只有首页、项目、我带的人（带教）、成员与带教（管理）；
// 日程、待办、知识资料、AI 资产等冻结的入口不出现在侧栏和顶栏里。后端用 fetch 桩代替，只回演示身份。
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SessionProvider, ToastProvider } from './ui';
import { navGroups, Sheet, Sidebar } from './Layout';

const LIN = { id: 'u-lin', name: '林夏', role: 'trainee', isAdmin: false };
const ZHOU = { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true };

function backend(me: typeof LIN | typeof ZHOU) {
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (input === '/api/demo/identities') return ok({ identities: [LIN, ZHOU] });
    if (input === '/api/me') return ok({ me, demo: true });
    return new Response(JSON.stringify({ error: '测试里没有这个接口' }), { status: 404 });
  }));
}
const mount = () => render(
  <MemoryRouter initialEntries={['/']}>
    <SessionProvider><ToastProvider><div className="app"><Sidebar /><Sheet crumbs={[{ label: '首页' }]}><p>内容</p></Sheet></div></ToastProvider></SessionProvider>
  </MemoryRouter>,
);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const entries = (role: 'trainee' | 'mentor', isAdmin: boolean) => navGroups(role, isAdmin).flatMap(g => g.items.map(i => `${i.label} ${i.to}`));

test('侧栏入口只有第一阶段的页面（总纲第 8 节）', () => {
  expect(entries('trainee', false)).toEqual(['首页 /', '我的项目 /projects']);
  expect(entries('mentor', false)).toEqual(['首页 /', '项目 /projects', '我带的人 /growth/mentees']);
  expect(entries('mentor', true)).toEqual(['首页 /', '项目 /projects', '我带的人 /growth/mentees', '成员与带教 /admin/members']);
});

test('管培生：侧栏和顶栏都没有冻结页面的入口，底部身份不再链到成长档案', async () => {
  backend(LIN);
  mount();
  const side = await screen.findByRole('complementary', { name: '主导航' });
  const hrefs = within(side).getAllByRole('link').map(a => a.getAttribute('href'));
  expect(hrefs).toEqual(['/', '/', '/projects']); // 品牌标志、首页、我的项目
  expect(within(side).getByRole('link', { name: 'TraineeOS' }).getAttribute('href')).toBe('/');
  expect(within(side).getByText('林夏')).toBeTruthy();
  const top = screen.getByRole('banner');
  expect(within(top).getByRole('link', { name: 'TraineeOS' }).getAttribute('href')).toBe('/');
  expect(within(top).queryByRole('link', { name: /日程|待办/ })).toBeNull();
  expect(within(top).queryByText('日程')).toBeNull();
  expect(within(top).queryByText('待办')).toBeNull();
});

test('带教兼管理：多出我带的人和成员与带教，没有其他管理页', async () => {
  backend(ZHOU);
  mount();
  const side = await screen.findByRole('complementary', { name: '主导航' });
  const hrefs = within(side).getAllByRole('link').map(a => a.getAttribute('href'));
  expect(hrefs).toEqual(['/', '/', '/projects', '/growth/mentees', '/admin/members', '/growth/mentees']);
  for (const gone of ['日程', '待办', '知识资料', 'AI 资产', '路径总览', '工作日日历', 'AI 与接入']) expect(within(side).queryByText(gone)).toBeNull();
});
