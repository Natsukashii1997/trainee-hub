// GitHub Tidings 下面的热门榜单：切 7 天和 30 天、展开收起、悬停简介、占比条与趋势线。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import type { Board, Project } from './api';
import { ProjectBoards } from './ProjectBoards';

const make = (source: string, over: Partial<Project> = {}): Project => ({
  source, name: source.split('/').at(-1)!, url: `https://github.com/${source}`, avatar: null, cover: null, line: '一句话', intro: '完整介绍', uses: [], kind: '', group: '',
  stars: null, gain: null, daily: [], installs: null, skills: null, ai: { by: 'Codex', at: '2026-12-18T02:00:00Z' }, ...over,
});
const d7: Board = { id: 'd7', day: '2026-12-18', items: Array.from({ length: 12 }, (_, i) => make(`a/week${i + 1}`, { gain: 1200 - i, stars: 23456, daily: Array(30).fill(5) })) };
const d30: Board = { id: 'd30', day: '2026-12-18', items: [make('b/month', { gain: 65000 }), d7.items[0]] };
const skills: Board = { id: 'skills', day: '2026-12-22', items: [
  make('vercel-labs/skills', { name: 'find-skills', url: 'https://www.skills.sh/vercel-labs/skills', installs: 4901459, skills: 1, avatar: '/api/v4/discover/avatars/vercel-labs' }),
  make('open.feishu.cn', { name: 'lark-doc', url: 'https://www.skills.sh/site/open.feishu.cn', installs: 1021570, skills: 28, line: '', intro: '', ai: null }),
] };

function Where() { return <output>{useLocation().search}</output>; }
const open = (boards: Board[], at = '/v4/discover/github') => render(<MemoryRouter initialEntries={[at]}><ProjectBoards boards={boards} /><Where /></MemoryRouter>);
const board = (name: string) => within(screen.getByRole('region', { name }));
const rows = (name: string) => board(name).queryAllByRole('link');
const animate = vi.fn();
Element.prototype.animate = animate;
afterEach(() => { cleanup(); animate.mockClear(); });

test('涨星榜先看近 7 天，可以切到近 30 天，刷新还在；悬停浮层不含内部说明文案', () => {
  open([d7, d30, skills]);
  expect(board('涨星榜').getByText('新增 Star')).toBeTruthy();
  expect(screen.queryByText(/简介由|数据到/)).toBeNull();
  expect(rows('涨星榜')[0].textContent).toBe('1Aweek1/ a一句话+1,200');
  fireEvent.mouseEnter(rows('涨星榜')[0], { clientX: 200, clientY: 200 });
  const tip = screen.getByRole('tooltip');
  expect(tip.textContent).toBe('a/week1 · 2.3 万 Star完整介绍');
  fireEvent.mouseLeave(rows('涨星榜')[0]);
  expect(screen.queryByRole('tooltip')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: '近 30 天' }));
  expect(rows('涨星榜').map(a => a.getAttribute('href'))).toEqual(['https://github.com/b/month', 'https://github.com/a/week1']);
  expect(rows('涨星榜')[0].textContent).toContain('+6.5万');
  expect(document.querySelector('output')!.textContent).toBe('?tab=d30');
  cleanup();
  open([d7, d30, skills], '/v4/discover/github?tab=hot');
  expect(screen.getByRole('button', { name: '近 7 天' }).getAttribute('aria-pressed')).toBe('true');
});

test('晚了一次更新以上的榜写明数据停在几号，别的榜不写', () => {
  open([{ ...d7, late: true }, d30, skills]);
  expect(board('涨星榜').getByText('数据停在 12.18')).toBeTruthy();
  expect(board('历史榜').queryByText(/数据停在/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '近 30 天' }));
  expect(screen.queryByText(/数据停在/)).toBeNull();
});

test('换近 7 天、近 30 天：两边都在的从原来的名次滑过去，新进来的淡入；减少动态效果时直接换', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) { return [...this.parentElement!.children].indexOf(this) * 68; });
  open([d7, d30, skills]);
  expect(animate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '近 30 天' }));
  const moves = animate.mock.calls.map(([frames], i) => [(animate.mock.contexts[i] as Element).closest('li')!.dataset.key, frames[0].transform ?? frames[0].opacity ?? '线']);
  expect(moves).toEqual([['b/month/month', 0], ['a/week1/week1', 'translateY(-68px)'], ['a/week1/week1', '线']]);
  animate.mockClear();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  fireEvent.click(screen.getByRole('button', { name: '近 7 天' }));
  expect([rows('涨星榜').length, animate.mock.calls.length]).toEqual([10, 0]);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('第一次滚到眼前才画线与占比条', () => {
  let see = (_: { isIntersecting: boolean }[]) => {};
  vi.stubGlobal('IntersectionObserver', class { constructor(cb: typeof see) { see = cb; } observe() {} disconnect() {} });
  open([d7, d30, skills]);
  const drawn = () => document.querySelector('.v4-ranks')!.classList.contains('seen');
  act(() => see([{ isIntersecting: false }]));
  expect(drawn()).toBe(false);
  act(() => see([{ isIntersecting: true }]));
  expect(drawn()).toBe(true);
  vi.unstubAllGlobals();
});

test('先露出 10 个，点一下查看全部，再点收起；双击时第二下不算', () => {
  open([d7, d30, skills]);
  expect(rows('涨星榜')).toHaveLength(10);
  expect(board('历史榜').queryByRole('button')).toBeNull();
  const click = (el: Element, time: number) => fireEvent(el, Object.defineProperty(new MouseEvent('click', { bubbles: true, cancelable: true }), 'timeStamp', { value: time }));
  const button = (name: string) => screen.getByRole('button', { name });
  click(button('查看全部 12 个项目'), 1000);
  expect(rows('涨星榜')).toHaveLength(12);
  expect([click(rows('涨星榜')[10], 1180), click(rows('涨星榜')[10], 1500)]).toEqual([false, true]);
  click(button('收起'), 2000);
  expect(rows('涨星榜')).toHaveLength(10);
  click(button('查看全部 12 个项目'), 2180);
  expect(rows('涨星榜')).toHaveLength(10);
});

test('历史榜按 Skill 安装量展示占比条，点进去是 skills.sh；悬停看是哪个来源的和完整介绍', () => {
  open([d7, d30, skills]);
  expect(board('历史榜').getByText('Skill 累计安装')).toBeTruthy();
  const [first, second] = rows('历史榜');
  expect(first.textContent).toBe('1find-skills/ vercel-labs一句话490.1万');
  expect(first.getAttribute('href')).toBe('https://www.skills.sh/vercel-labs/skills');
  expect(first.querySelector<HTMLElement>('.v4-rank-bar-fill')!.style.width).toBe('100%');
  expect(second.textContent).toBe('2Olark-doc/ open.feishu.cn102.2万');
  expect(second.querySelector<HTMLElement>('.v4-rank-bar-fill')!.style.width).toBe('21%');
  fireEvent.mouseEnter(first, { clientX: 200, clientY: 200 });
  expect(screen.getByRole('tooltip').textContent).toBe('find-skills · vercel-labs/skills完整介绍');
  fireEvent.mouseLeave(first);
  // 没有介绍的不出浮层
  fireEvent.mouseEnter(second, { clientX: 200, clientY: 200 });
  expect(screen.queryByRole('tooltip')).toBeNull();
});

test('头像取不出来就换成首字母；少一个榜时说明没有数据', () => {
  open([skills]);
  const image = rows('历史榜')[0].querySelector('img')!;
  expect(image.getAttribute('src')).toBe('/api/v4/discover/avatars/vercel-labs');
  fireEvent.error(image);
  expect(rows('历史榜')[0].textContent).toContain('1Vfind-skills');
  expect(board('涨星榜').getByText('还没有数据。')).toBeTruthy();
});

test('热门榜单区头显示真实数量，历史榜右上角展示 TOP 数量而不重复「累计安装」', () => {
  open([d7, d30, skills]);
  expect(screen.getByText('12 个项目 · 2 个 Skill')).toBeTruthy();
  expect(board('历史榜').getByText('TOP 2')).toBeTruthy();
  expect(board('历史榜').queryByText('累计安装')).toBeNull();
});
