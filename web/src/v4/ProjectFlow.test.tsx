// GitHub Tidings 上面的 3D 卡片切换：怎么换、自动轮播、中间那张单卡完整呈现哪些信息。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Project } from './api';
import { offset, ProjectFlow } from './ProjectFlow';

const make = (name: string, over: Partial<Project> = {}): Project => ({
  source: `someone/${name}`, name, url: `https://github.com/someone/${name}`, avatar: null, cover: null, line: `${name} 的一句话`, intro: `${name} 的介绍`, uses: [], kind: '工具', group: '写代码',
  stars: 23456, gain: 1200, daily: [100, null, 300], installs: null, skills: null, ai: { by: 'Codex', at: '2026-12-18T02:00:00Z' }, ...over,
});
const seven = 'abcdefg'.split('').map(n => make(n));

const card = () => document.querySelector('.v4-flow-card.on')!;
const middle = () => card().querySelector('h2')!.textContent;
const press = (key: string, init = {}, target: Element | Window = window) => fireEvent.keyDown(target, { key, ...init });
afterEach(() => { cleanup(); vi.useRealTimers(); });

test('首尾相接：两边一样多；不到六张不接，按顺序排开，免得同一张露出两次', () => {
  expect([0, 1, 2, 3, 4, 5, 6].map(i => offset(i, 0, 7))).toEqual([0, 1, 2, 3, -3, -2, -1]);
  expect(offset(0, 6, 7)).toBe(1);
  render(<ProjectFlow items={seven.slice(0, 4)} />);
  const spots = () => [...document.querySelectorAll<HTMLElement>('.v4-flow-card')].map(li => Number(li.style.getPropertyValue('--d')));
  expect(spots()).toEqual([0, 1, 2, 3]);
  press('ArrowLeft');
  expect(spots()).toEqual([-3, -2, -1, 0]);
});

describe('换卡片', () => {
  test('点两侧的卡、点圆点、点左右箭头、按左右键都能换，两头接着转；只有中间那张能点进去', () => {
    render(<ProjectFlow items={seven} />);
    expect(middle()).toBe('a');
    expect(card().querySelector('a')!.getAttribute('href')).toBe('https://github.com/someone/a');
    expect(document.querySelectorAll('.v4-flow-card a')).toHaveLength(1);
    // 读屏只读中间那张
    expect(screen.getAllByRole('listitem')).toEqual([card()]);
    fireEvent.click(document.querySelectorAll('.v4-flow-card')[2]);
    expect(middle()).toBe('c');
    fireEvent.click(screen.getByRole('button', { name: '下一个项目' }));
    expect(middle()).toBe('d');
    fireEvent.click(screen.getByRole('button', { name: '上一个项目' }));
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
    render(<ProjectFlow items={seven} />);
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
    render(<><input aria-label="别的输入框" /><ProjectFlow items={seven} /></>);
    press('ArrowRight', { metaKey: true });
    press('ArrowRight', {}, screen.getByLabelText('别的输入框'));
    press('ArrowDown');
    expect(middle()).toBe('a');
  });

  test('自动轮播定时切下一张；鼠标移到舞台上暂停，移开继续', () => {
    vi.useFakeTimers();
    render(<ProjectFlow items={seven} />);
    expect(middle()).toBe('a');
    act(() => { vi.advanceTimersByTime(6500); });
    expect(middle()).toBe('b');
    fireEvent.mouseEnter(document.querySelector('.v4-flow-stage')!);
    act(() => { vi.advanceTimersByTime(6500); });
    expect(middle()).toBe('b');
    fireEvent.mouseLeave(document.querySelector('.v4-flow-stage')!);
    act(() => { vi.advanceTimersByTime(6500); });
    expect(middle()).toBe('c');
  });

  test('按住拖过去也能换，松手那一下不算点了旁边的卡；拖得太短不换', () => {
    render(<ProjectFlow items={seven} />);
    const drag = (from: number, to: number) => {
      fireEvent(card(), new MouseEvent('pointerdown', { bubbles: true, clientX: from }));
      fireEvent(card(), new MouseEvent('pointerup', { bubbles: true, clientX: to }));
      fireEvent.click(document.querySelectorAll('.v4-flow-card')[3]);
    };
    drag(300, 200);
    expect(middle()).toBe('b');
    drag(200, 300);
    expect(middle()).toBe('a');
    drag(200, 210);
    expect(middle()).toBe('d');
  });

  test('拖到卡片外面松手，之后头一次按回车照样打开项目', async () => {
    render(<ProjectFlow items={seven} />);
    fireEvent(card(), new MouseEvent('pointerdown', { bubbles: true, clientX: 300 }));
    fireEvent(document.body, new MouseEvent('pointerup', { bubbles: true, clientX: 200 }));
    expect(middle()).toBe('b');
    await new Promise(done => setTimeout(done, 5));
    expect(fireEvent.click(card().querySelector('a')!)).toBe(true);
  });

  test('双击两侧的卡只走第一下：第二下点到的是正转过来的另一张；过一会儿再点照常换', () => {
    render(<ProjectFlow items={seven} />);
    const click = (i: number, time: number) => fireEvent(document.querySelectorAll('.v4-flow-card')[i], Object.defineProperty(new MouseEvent('click', { bubbles: true, cancelable: true }), 'timeStamp', { value: time }));
    click(2, 1000);
    click(4, 1120);
    expect(middle()).toBe('c');
    click(4, 1450);
    expect(middle()).toBe('e');
  });

  test('触控板横划：一下只换一张；上下滚不管', () => {
    render(<ProjectFlow items={seven} />);
    let clock = 0;
    const wheel = (init: WheelEventInit) => {
      const e = Object.defineProperty(new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init }), 'timeStamp', { value: clock += 16 });
      fireEvent(card(), e);
      return e.defaultPrevented;
    };
    expect(wheel({ deltaY: 90, deltaX: 10 })).toBe(false);
    expect([wheel({ deltaX: 30 }), middle()]).toEqual([true, 'a']);
    wheel({ deltaX: 30 });
    wheel({ deltaX: 200 });
    expect(middle()).toBe('b');
  });

  test('触控板快划：松手后的惯性不多换，抬手回抖、页面卡了一下也不多换；惯性没停又划一下、掉头划，都照样换', () => {
    render(<ProjectFlow items={seven} />);
    let clock = 0;
    const wheel = (deltaX: number, after = 16) => fireEvent(card(), Object.defineProperty(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX }), 'timeStamp', { value: clock += after }));
    const flick = (way: 1 | -1, until = 100, from = 0, after?: (i: number) => number) => [1, 2, 6, 14, 26, 38, ...Array.from({ length: 94 }, (_, i) => 48 * 0.96 ** i)].slice(from, until).forEach((x, i) => wheel(way * x, after?.(i)));
    flick(1, 12);
    wheel(-2);
    flick(1, 100, 12);
    expect(middle()).toBe('b');
    clock += 1000;
    flick(1, 22);
    flick(1);
    expect(middle()).toBe('d');
    flick(-1, 100, 0, i => (i === 20 ? 170 : i > 20 && i < 30 ? 0.5 : 16));
    expect(middle()).toBe('c');
    wheel(30, 1000);
    wheel(30, 1000);
    expect(middle()).toBe('c');
  });

  test('换得最远时，露出来的几张都是本来就在两头等着的，不会从另一头飞过来', () => {
    render(<ProjectFlow items={seven} />);
    const shown = () => new Map([...document.querySelectorAll<HTMLElement>('.v4-flow-card:not(.off)')].map(li => [li, Number(li.style.getPropertyValue('--d'))]));
    const before = shown();
    fireEvent.click(screen.getByRole('button', { name: '第 4 个：d' }));
    const after = shown();
    expect([...after.values()].sort((a, b) => a - b)).toEqual([-3, -2, -1, 0, 1, 2, 3]);
    for (const [li, d] of after) if (before.has(li)) expect(d).toBe(before.get(li)! - 3);
  });

  test('只有一张时没有圆点和切换按钮', () => {
    render(<ProjectFlow items={seven.slice(0, 1)} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(middle()).toBe('a');
  });
});

test('中间那张单卡自洽：含类型徽章、作者、项目名、介绍、适用功能清单、星数与近期新增，不画曲线也不暴露内部说明', () => {
  render(<ProjectFlow items={[make('tool', { uses: ['甲', '乙'] }), make('raw', { line: '', intro: '', kind: '', ai: null, stars: null, gain: null, daily: [] }), make('old', { ai: null, gain: -76 })]} />);
  const link = screen.getByRole('link', { name: 'tool' });
  expect([link.getAttribute('href'), link.getAttribute('title')]).toEqual(['https://github.com/someone/tool', 'tool 的介绍']);
  expect(card().querySelector('.v4-flow-kind')!.textContent).toBe('工具');
  const uses = () => [...card().querySelectorAll('.v4-flow-uses li')].map(li => li.textContent);
  expect(uses()).toEqual(['甲', '乙']);
  expect(card().querySelector('.v4-flow-body')!.textContent).toContain('2.3 万 Star');
  expect(card().querySelector('.v4-flow-body')!.textContent).toContain('近 3 天 +1,200');
  expect(['.v4-flow-by', '.v4-flow-line'].map(c => card().querySelector(c)!.textContent)).toEqual(['someone', 'tool 的一句话']);
  expect(card().querySelector('.v4-flow-trend')).toBeNull();
  expect(screen.queryByText(/简介由|简介是/)).toBeNull();
  press('ArrowRight');
  expect(card().querySelector('.v4-flow-kind')).toBeNull();
  expect(uses()).toEqual([]);
  expect(screen.getByRole('link', { name: 'raw' }).getAttribute('href')).toBe('https://github.com/someone/raw');
  expect(card().querySelector('.v4-flow-body')!.textContent).not.toMatch(/Star|近 3 天/);
  expect(card().querySelector('.v4-flow-line')!.textContent).toBe('还没有简介');
  press('ArrowRight');
  expect(card().querySelector('.v4-flow-body')!.textContent).toContain('近 3 天 -76');
});

test('有封面用封面和它的颜色；没有用作者头像，头像也没有用首字母', () => {
  const cover = { image: '/api/v4/discover/covers/someone/a?v=1', how: 'screen' as const, dark: true, bg: '#101820', bg2: '#101820', accent: '#3366ff', ratio: 2, whole: true, cut: false };
  render(<ProjectFlow items={[make('a', { cover }), make('b', { avatar: '/api/v4/discover/avatars/someone' }), make('c')]} />);
  expect([card().className, (card() as HTMLElement).dataset.how, card().querySelector('img')!.getAttribute('src')]).toEqual(['v4-flow-card on dark whole', 'screen', cover.image]);
  expect((card() as HTMLElement).style.getPropertyValue('--bg')).toBe('#101820');
  press('ArrowRight');
  expect([(card() as HTMLElement).dataset.how, card().querySelector('img')!.getAttribute('src')]).toEqual(['logo', '/api/v4/discover/avatars/someone']);
  press('ArrowRight');
  expect(card().querySelector('.v4-flow-art')!.textContent).toBe('S');
});

test('主卡带星轨装饰层且与封面层分离，不干扰读屏与标题展示', () => {
  render(<ProjectFlow items={seven} />);
  const arcs = card().querySelector('.v4-flow-arcs');
  expect(arcs).toBeTruthy();
  expect(arcs?.getAttribute('aria-hidden')).toBe('true');
});
