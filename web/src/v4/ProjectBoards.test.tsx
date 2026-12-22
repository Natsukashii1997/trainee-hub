// GitHub Tidings 下面的两个榜（issue #144）：切 7 天和 30 天、看全部、点进去是哪里。
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, test } from 'vitest';
import type { Board, Project } from './api';
import { ProjectBoards } from './ProjectBoards';

const make = (source: string, over: Partial<Project> = {}): Project => ({
  source, name: source.split('/').at(-1)!, url: `https://github.com/${source}`, avatar: null, line: '一句话', intro: '完整介绍', uses: [], kind: '', group: '',
  stars: null, gain: null, daily: [], installs: null, skills: null, ai: { by: 'Codex', at: '2026-12-18T02:00:00Z' }, ...over,
});
const d7: Board = { id: 'd7', day: '2026-12-18', items: Array.from({ length: 12 }, (_, i) => make(`a/week${i + 1}`, { gain: 1200 - i, stars: 23456, daily: Array(30).fill(5) })) };
const d30: Board = { id: 'd30', day: '2026-12-18', items: [make('b/month', { gain: 65000 })] };
const skills: Board = { id: 'skills', day: '2026-12-22', items: [
  make('vercel-labs/skills', { name: 'find-skills', url: 'https://www.skills.sh/vercel-labs/skills', installs: 4901459, skills: 1, avatar: '/api/v4/discover/avatars/vercel-labs' }),
  make('open.feishu.cn', { name: 'lark-doc', url: 'https://www.skills.sh/site/open.feishu.cn', installs: 1021570, skills: 28, line: '', intro: '', ai: null }),
] };

function Where() { return <output>{useLocation().search}</output>; }
const open = (boards: Board[], at = '/v4/discover/github') => render(<MemoryRouter initialEntries={[at]}><ProjectBoards boards={boards} /><Where /></MemoryRouter>);
const board = (name: string) => within(screen.getByRole('region', { name }));
const rows = (name: string) => board(name).queryAllByRole('link');
afterEach(cleanup);

test('涨星榜先看近 7 天，可以切到近 30 天，刷新还在；以前的榜单地址落到近 7 天', () => {
  open([d7, d30, skills]);
  expect(board('涨星榜').getByText('按新增 Star 排 · 数据到 12.18')).toBeTruthy();
  expect(rows('涨星榜')[0].textContent).toBe('1Aweek1 a一句话+1,200共 2.3 万');
  fireEvent.click(screen.getByRole('button', { name: '近 30 天' }));
  expect(rows('涨星榜').map(a => a.getAttribute('href'))).toEqual(['https://github.com/b/month']);
  expect(rows('涨星榜')[0].textContent).toContain('+6.5 万');
  expect(document.querySelector('output')!.textContent).toBe('?tab=d30');
  cleanup();
  open([d7, d30, skills], '/v4/discover/github?tab=hot');
  expect(screen.getByRole('button', { name: '近 7 天' }).getAttribute('aria-pressed')).toBe('true');
});

test('先露出 10 个，点一下看全部，再点收起', () => {
  open([d7, d30, skills]);
  expect(rows('涨星榜')).toHaveLength(10);
  expect(board('历史榜').queryByRole('button')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '看全部 12 个' }));
  expect(rows('涨星榜')).toHaveLength(12);
  fireEvent.click(screen.getByRole('button', { name: '收起' }));
  expect(rows('涨星榜')).toHaveLength(10);
});

test('历史榜按 Skill 安装量，点进去是 skills.sh；悬停看来源、完整介绍和简介是谁写的', () => {
  open([d7, d30, skills]);
  expect(board('历史榜').getByText('按 Skill 累计安装量排 · 数据到 12.22')).toBeTruthy();
  const [first, second] = rows('历史榜');
  expect(first.textContent).toBe('1find-skills vercel-labs一句话490.1 万');
  expect(first.getAttribute('href')).toBe('https://www.skills.sh/vercel-labs/skills');
  expect(first.getAttribute('title')).toBe('find-skills · vercel-labs/skills\n完整介绍\n简介由 Codex 写于 12.18');
  expect(second.textContent).toBe('2Olark-doc open.feishu.cn102.2 万');
  expect(second.getAttribute('title')).toBe('lark-doc · open.feishu.cn\n这个来源有 28 个 Skill 上榜，这里是装得最多的');
});

test('头像取不出来就换成首字母；少一个榜时说明没有数据', () => {
  open([skills]);
  const image = rows('历史榜')[0].querySelector('img')!;
  expect(image.getAttribute('src')).toBe('/api/v4/discover/avatars/vercel-labs');
  fireEvent.error(image);
  expect(rows('历史榜')[0].textContent).toContain('1Vfind-skills');
  expect(board('涨星榜').getByText('还没有数据。')).toBeTruthy();
});
