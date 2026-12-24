// GitHub Tidings 页：精选切分类，没数据、读不出来、读坏了继续给上次的这三种情况怎么说。卡片和榜单各有自己的测试。
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import type { Project } from './api';
import Projects from './Projects';
import { V4Provider } from './session';

const day = '2026-12-18';
const item: Project = {
  source: 'a/tool', name: 'tool', url: 'https://github.com/a/tool', avatar: null, cover: null, intro: '中文简介', line: '一句话', uses: [], kind: '工具',
  stars: 23456, gain: 1200, installs: null, skills: null, daily: [], group: '', ai: { by: 'Codex', at: '2026-12-18T02:00:00Z' },
};

function open(body: object) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).endsWith('/discover/projects') ? Response.json(body) : Response.json({ error: '未登录' }, { status: 401 }))));
  render(<MemoryRouter initialEntries={['/v4/discover/github']}><V4Provider><Projects /></V4Provider></MemoryRouter>);
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test('还没有数据，和数据读不出来，说法不一样', async () => {
  open({ boards: [], failed: false });
  expect(await screen.findByText('还没有项目数据。')).toBeTruthy();
  cleanup();
  open({ boards: [], failed: true });
  expect(await screen.findByText('项目数据读不出来，请联系管理者。')).toBeTruthy();
});

test('新数据坏了：照样显示上一次的，并说明', async () => {
  open({ boards: [{ id: 'd7', day, items: [item] }], failed: true });
  expect(await screen.findByText('最新的数据没读出来，现在显示的是上一次的。')).toBeTruthy();
  expect(screen.getByRole('link', { name: /tool/ }).getAttribute('href')).toBe('https://github.com/a/tool');
});

test('精选按分类看；换分类从第一张开始，且对外界面不暴露内部说明文案', async () => {
  const pick = (name: string, group: string): Project => ({ ...item, source: `p/${name}`, name, group });
  open({ boards: [{ id: 'picks', day, items: [pick('one', '写代码'), pick('two', '写代码'), pick('three', '做设计')] }, { id: 'd7', day: '2026-12-22', items: [item] }, { id: 'skills', day: '2026-12-20', items: [item] }], failed: false });
  const middle = () => document.querySelector('.v4-flow-card.on h2')!.textContent;
  fireEvent.click(await screen.findByRole('button', { name: '第 2 个：two' }));
  expect(middle()).toBe('two');
  fireEvent.click(screen.getByRole('button', { name: '做设计' }));
  expect(middle()).toBe('three');
  fireEvent.click(screen.getByRole('button', { name: '写代码' }));
  expect(middle()).toBe('one');
  expect(screen.queryByText(/简介由/)).toBeNull();
  // 几个榜日期不同时写最新的那天
  expect(screen.getByText('12.22 更新')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /自动播放/ })).toBeNull();
});

test('系统设了减少动态效果，不自动轮播，但圆点和左右按钮照样能换', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
  open({ boards: [{ id: 'picks', day, items: [item, { ...item, source: 'b/more', name: 'more' }] }], failed: false });
  await vi.waitFor(() => expect(screen.getByRole('button', { name: '第 2 个：more' })).toBeTruthy());
  vi.advanceTimersByTime(10000);
  expect(document.querySelector('.v4-flow-card.on h2')!.textContent).toBe('tool');
  fireEvent.click(screen.getByRole('button', { name: '第 2 个：more' }));
  expect(document.querySelector('.v4-flow-card.on h2')!.textContent).toBe('more');
  vi.useRealTimers();
});
