// GitHub Tidings 上面的卡片切换（issue #144）：怎么换、什么时候自动换、中间那张写了什么。
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import type { Project } from './api';
import { offset, ProjectFlow } from './ProjectFlow';

const make = (name: string, over: Partial<Project> = {}): Project => ({
  source: `someone/${name}`, name, url: `https://github.com/someone/${name}`, avatar: null, line: `${name} 的一句话`, intro: `${name} 的介绍`, uses: [], kind: '工具', group: '写代码',
  stars: 23456, gain: 1200, daily: [100, null, 300], installs: null, skills: null, ai: { by: 'Codex', at: '2026-12-18T02:00:00Z' }, ...over,
});
const seven = 'abcdefg'.split('').map(n => make(n));

function Flow({ items }: { items: Project[] }) {
  const [playing, setPlaying] = useState(true);
  return <ProjectFlow items={items} paint="sky" playing={playing} onPlaying={setPlaying} />;
}
const card = () => document.querySelector('.v4-flow-card.on')!;
const middle = () => card().querySelector('h2')!.textContent;
const ring = () => document.querySelector('.v4-flow-dots .run circle + circle');
const press = (key: string, init = {}, target: Element | Window = window) => fireEvent.keyDown(target, { key, ...init });
afterEach(cleanup);

test('七张首尾相接：两边各三张；不到七张不接，免得卡片从一头飞到另一头', () => {
  expect([0, 1, 2, 3, 4, 5, 6].map(i => offset(i, 0, 7))).toEqual([0, 1, 2, 3, -3, -2, -1]);
  expect(offset(0, 6, 7)).toBe(1);
  expect([0, 1, 2, 3].map(i => offset(i, 0, 4))).toEqual([0, 1, 2, 3]);
  expect(offset(0, 3, 4)).toBe(-3);
});

describe('换卡片', () => {
  test('点两侧的卡、点圆点、按左右键都能换，两头接着转；只有中间那张能点进去', () => {
    render(<Flow items={seven} />);
    expect(middle()).toBe('a');
    expect(document.querySelectorAll('.v4-flow-info:not([inert])')).toHaveLength(1);
    // 读屏只读中间那张
    expect(screen.getAllByRole('listitem')).toEqual([card()]);
    fireEvent.click(document.querySelectorAll('.v4-flow-card')[2]);
    expect(middle()).toBe('c');
    fireEvent.click(screen.getByRole('button', { name: '第 7 个：g' }));
    expect(middle()).toBe('g');
    expect(screen.getByText('第 7 个，共 7 个：g')).toBeTruthy();
    press('ArrowRight');
    expect(middle()).toBe('a');
    press('ArrowLeft');
    expect(middle()).toBe('g');
    fireEvent.click(card());
    expect(middle()).toBe('g');
  });

  test('焦点在中间那张的链接上时，按左右键换了还在链接上，能接着按回车；焦点在别处不抢', () => {
    render(<Flow items={seven} />);
    const link = (name: string) => screen.getByRole('link', { name });
    link('a').focus();
    press('ArrowRight', {}, link('a'));
    expect(document.activeElement).toBe(link('b'));
    const dot = screen.getByRole('button', { name: '第 5 个：e' });
    dot.focus();
    press('ArrowLeft', {}, dot);
    expect([middle(), document.activeElement]).toEqual(['a', dot]);
  });

  test('正在打字、按着组合键时，左右键不换', () => {
    render(<><input aria-label="别的输入框" /><Flow items={seven} /></>);
    press('ArrowRight', { metaKey: true });
    press('ArrowRight', {}, screen.getByLabelText('别的输入框'));
    press('ArrowDown');
    expect(middle()).toBe('a');
  });

  test('外圈走满就换下一张；暂停后没有外圈动画，再点继续', () => {
    render(<Flow items={seven} />);
    // jsdom 没有 AnimationEvent，React 在里面听的是带前缀的名字
    fireEvent(ring()!, new Event('webkitAnimationEnd', { bubbles: true }));
    expect(middle()).toBe('b');
    fireEvent.click(screen.getByRole('button', { name: '暂停自动播放' }));
    expect(ring()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '自动播放' }));
    expect(ring()).toBeTruthy();
  });

  test('只有一张时没有圆点和播放按钮', () => {
    render(<Flow items={seven.slice(0, 1)} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(middle()).toBe('a');
  });
});

test('中间那张：名字链到 GitHub，写作者、类型、一句话、能做什么、总 Star、近几天新增；下面写简介是谁写的', () => {
  render(<Flow items={[make('tool', { uses: ['甲', '乙'] }), make('raw', { line: '', intro: '', kind: '', ai: null, stars: null, gain: null, daily: [] }), make('old', { ai: null, gain: -76 })]} />);
  const link = screen.getByRole('link', { name: 'tool' });
  expect([link.getAttribute('href'), link.getAttribute('title')]).toEqual(['https://github.com/someone/tool', 'tool 的介绍']);
  expect(card().querySelector('.v4-flow-info')!.textContent).toBe('toolsomeone · 工具tool 的一句话甲乙2.3 万 Star近 3 天 +1,200');
  expect(screen.getByText('简介由 Codex 写于 12.18')).toBeTruthy();
  press('ArrowRight');
  expect(card().querySelector('.v4-flow-info')!.textContent).toBe('rawsomeone还没有简介');
  expect(screen.queryByText(/^简介/)).toBeNull();
  press('ArrowRight');
  expect(screen.getByText('简介是 GitHub 上的原文')).toBeTruthy();
  expect(card().textContent).toContain('近 3 天 -76');
});
