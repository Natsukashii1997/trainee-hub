// GitHub Tidings 上面的卡片切换（issue #144）：怎么换、什么时候自动换、中间那张写了什么。
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import type { Project } from './api';
import { offset, ProjectFlow } from './ProjectFlow';

const make = (name: string, over: Partial<Project> = {}): Project => ({
  source: `someone/${name}`, name, url: `https://github.com/someone/${name}`, avatar: null, cover: null, line: `${name} 的一句话`, intro: `${name} 的介绍`, uses: [], kind: '工具', group: '写代码',
  stars: 23456, gain: 1200, daily: [100, null, 300], installs: null, skills: null, ai: { by: 'Codex', at: '2026-12-18T02:00:00Z' }, ...over,
});
const seven = 'abcdefg'.split('').map(n => make(n));

function Flow({ items }: { items: Project[] }) {
  const [playing, setPlaying] = useState(true);
  return <ProjectFlow items={items} playing={playing} onPlaying={setPlaying} />;
}
const card = () => document.querySelector('.v4-flow-card.on')!;
const middle = () => card().querySelector('h2')!.textContent;
const ring = () => document.querySelector('.v4-flow-dot .run circle + circle');
const press = (key: string, init = {}, target: Element | Window = window) => fireEvent.keyDown(target, { key, ...init });
afterEach(cleanup);

test('首尾相接：两边一样多；不到六张不接，按顺序排开，免得同一张露出两次', () => {
  expect([0, 1, 2, 3, 4, 5, 6].map(i => offset(i, 0, 7))).toEqual([0, 1, 2, 3, -3, -2, -1]);
  expect(offset(0, 6, 7)).toBe(1);
  render(<Flow items={seven.slice(0, 4)} />);
  const spots = () => [...document.querySelectorAll<HTMLElement>('.v4-flow-card')].map(li => Number(li.style.getPropertyValue('--d')));
  expect(spots()).toEqual([0, 1, 2, 3]);
  press('ArrowLeft');
  expect(spots()).toEqual([-3, -2, -1, 0]);
});

describe('换卡片', () => {
  test('点两侧的卡、点圆点、按左右键都能换，两头接着转；只有中间那张能点进去', () => {
    render(<Flow items={seven} />);
    expect(middle()).toBe('a');
    expect(card().querySelector('a')!.getAttribute('href')).toBe('https://github.com/someone/a');
    expect(document.querySelectorAll('.v4-flow-card a')).toHaveLength(1);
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

  test('按住拖过去也能换，松手那一下不算点了旁边的卡；拖得太短不换', () => {
    render(<Flow items={seven} />);
    // jsdom 的 PointerEvent 不带坐标，拿鼠标事件顶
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
    render(<Flow items={seven} />);
    fireEvent(card(), new MouseEvent('pointerdown', { bubbles: true, clientX: 300 }));
    fireEvent(document.body, new MouseEvent('pointerup', { bubbles: true, clientX: 200 }));
    expect(middle()).toBe('b');
    await new Promise(done => setTimeout(done, 5));
    // 回车在链接上就是一次点击；没被拦下来是 true
    expect(fireEvent.click(card().querySelector('a')!)).toBe(true);
  });

  test('双击两侧的卡只走第一下：第二下点到的是正转过来的另一张；过一会儿再点照常换', () => {
    render(<Flow items={seven} />);
    const click = (i: number, time: number) => fireEvent(document.querySelectorAll('.v4-flow-card')[i], Object.defineProperty(new MouseEvent('click', { bubbles: true, cancelable: true }), 'timeStamp', { value: time }));
    click(2, 1000);
    click(4, 1120);
    expect(middle()).toBe('c');
    click(4, 1450);
    expect(middle()).toBe('e');
  });

  test('触控板横划：一下只换一张；上下滚不管', () => {
    render(<Flow items={seven} />);
    let clock = 0; // 不用真的时间：电脑忙的时候两下会隔得很远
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
    render(<Flow items={seven} />);
    let clock = 0;
    const wheel = (deltaX: number, after = 16) => fireEvent(card(), Object.defineProperty(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX }), 'timeStamp', { value: clock += after }));
    /** 手指 0.1 秒加到最快，松手后越滚越慢，一秒多才停；until 是滚到第几下被打断 */
    const flick = (way: 1 | -1, until = 100, from = 0, after?: (i: number) => number) => [1, 2, 6, 14, 26, 38, ...Array.from({ length: 94 }, (_, i) => 48 * 0.96 ** i)].slice(from, until).forEach((x, i) => wheel(way * x, after?.(i)));
    flick(1, 12);
    wheel(-2); // 抬手时往回抖了一下
    flick(1, 100, 12);
    expect(middle()).toBe('b');
    clock += 1000;
    flick(1, 22); // 0.35 秒后又划
    flick(1);
    expect(middle()).toBe('d');
    flick(-1, 100, 0, i => (i === 20 ? 170 : i > 20 && i < 30 ? 0.5 : 16)); // 卡了 0.17 秒，攒下的一起到
    expect(middle()).toBe('c');
    // 隔得远的两次小漂移不加在一起
    wheel(30, 1000);
    wheel(30, 1000);
    expect(middle()).toBe('c');
  });

  test('换得最远时，露出来的几张都是本来就在两头等着的，不会从另一头飞过来', () => {
    render(<Flow items={seven} />);
    const shown = () => new Map([...document.querySelectorAll<HTMLElement>('.v4-flow-card:not(.off)')].map(li => [li, Number(li.style.getPropertyValue('--d'))]));
    const before = shown();
    fireEvent.click(screen.getByRole('button', { name: '第 4 个：d' }));
    const after = shown();
    expect([...after.values()].sort((a, b) => a - b)).toEqual([-3, -2, -1, 0, 1, 2, 3]);
    for (const [li, d] of after) if (before.has(li)) expect(d).toBe(before.get(li)! - 3);
  });

  test('只有一张时没有圆点和播放按钮', () => {
    render(<Flow items={seven.slice(0, 1)} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(middle()).toBe('a');
  });
});

test('中间那张：名字链到 GitHub，写作者、类型、一句话、总 Star、近几天新增；下面写能做什么、简介是谁写的', () => {
  render(<Flow items={[make('tool', { uses: ['甲', '乙'] }), make('raw', { line: '', intro: '', kind: '', ai: null, stars: null, gain: null, daily: [] }), make('old', { ai: null, gain: -76 })]} />);
  const link = screen.getByRole('link', { name: 'tool' });
  expect([link.getAttribute('href'), link.getAttribute('title')]).toEqual(['https://github.com/someone/tool', 'tool 的介绍']);
  const body = () => card().querySelector('.v4-flow-body')!.textContent;
  const uses = () => [...document.querySelectorAll('.v4-flow-about li')].map(li => li.textContent);
  expect([body(), uses()]).toEqual(['someone · 工具tooltool 的一句话2.3 万 Star近 3 天 +1,200', ['甲', '乙']]);
  expect(screen.getByText('简介由 Codex 写于 12.18')).toBeTruthy();
  press('ArrowRight');
  expect([body(), uses()]).toEqual(['someoneraw还没有简介', []]);
  expect(screen.getByRole('link', { name: '打开项目' }).getAttribute('href')).toBe('https://github.com/someone/raw');
  expect(screen.queryByText(/^简介/)).toBeNull();
  press('ArrowRight');
  expect(screen.getByText('简介是 GitHub 上的原文')).toBeTruthy();
  expect(body()).toContain('近 3 天 -76');
});

test('有封面用封面和它的颜色；没有用作者头像，头像也没有用首字母', () => {
  const cover = { image: '/api/v4/discover/covers/someone/a?v=1', how: 'screen' as const, dark: true, bg: '#101820', bg2: '#101820', accent: '#3366ff', ratio: 2, whole: true, cut: false };
  render(<Flow items={[make('a', { cover }), make('b', { avatar: '/api/v4/discover/avatars/someone' }), make('c')]} />);
  expect([card().className, (card() as HTMLElement).dataset.how, card().querySelector('img')!.getAttribute('src')]).toEqual(['v4-flow-card on dark whole', 'screen', cover.image]);
  expect((card() as HTMLElement).style.getPropertyValue('--bg')).toBe('#101820');
  press('ArrowRight');
  expect([(card() as HTMLElement).dataset.how, card().querySelector('img')!.getAttribute('src')]).toEqual(['logo', '/api/v4/discover/avatars/someone']);
  press('ArrowRight');
  expect(card().querySelector('.v4-flow-art')!.textContent).toBe('S');
});
