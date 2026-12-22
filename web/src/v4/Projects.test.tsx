// GitHub Tidings 页：直接渲染 Projects，看没数据、读不出来、读坏了继续给上次的这三种情况怎么说。
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import Projects from './Projects';
import { V4Provider } from './session';

const day = '2026-12-18';
const item = {
  repo: 'a/tool', source: 'a/tool', name: 'tool', url: 'https://github.com/a/tool', avatar: null, intro: '中文简介', line: '一句话', uses: [], kind: '工具', lang: 'Rust',
  stars: 23456, gain: 1200, heat: null, installs: null, skills: null, daily: [], group: '', ai: { by: 'Codex', at: '2026-12-18T02:00:00Z' },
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
