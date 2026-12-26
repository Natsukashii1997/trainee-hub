// 列表换内容、数字滚动、卡片墙入场（issue #208）。真实的位置和观感在浏览器里看。
import { act, cleanup, render, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Masonry } from './Masonry';
import { Bookmark, Loading, Roll, SwapGrid } from './motion';
import { dropMotion, fakeMotion } from './motion.fake';
import { useQaPages } from './qaPages';
import { useLoad, V4Provider } from './session';

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); dropMotion(); });
const items = (ids: string) => [...ids].map(id => <p key={id} data-id={id}>{id}</p>);
const ids = (els: Iterable<Element>) => [...els].map(e => e.getAttribute('data-id')).join('');

test('换内容：离开的淡出后拿掉，新来的浮出来；第一次出现、内容没变时不动', async () => {
  const { played, finish } = fakeMotion();
  const { container, rerender } = render(<SwapGrid>{items('abc')}</SwapGrid>);
  rerender(<SwapGrid>{items('abc')}</SwapGrid>);
  expect(played).toHaveLength(0);
  rerender(<SwapGrid>{items('bde')}</SwapGrid>);
  const ghosts = container.querySelector('.v4-ghosts')!;
  expect(ids(ghosts.children)).toBe('ac');
  expect(ghosts.getAttribute('aria-hidden')).toBe('true');
  expect(ids(played.filter(p => p.frames[0].opacity === 0).map(p => p.el))).toBe('de');
  await finish();
  expect(container.querySelector('.v4-ghosts')).toBeNull();
  expect(ids(container.firstElementChild!.children)).toBe('bde');
});

test('减少动态效果：直接换，不留残影，数字不滚', () => {
  const { played } = fakeMotion();
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes(': reduce') }));
  const { container, rerender } = render(<><SwapGrid>{items('ab')}</SwapGrid><b><Roll value={3} /></b></>);
  rerender(<><SwapGrid>{items('c')}</SwapGrid><b><Roll value={4} /></b></>);
  expect(played).toHaveLength(0);
  expect(ids(container.querySelector('.v4-grid')!.children)).toBe('c');
  expect(container.querySelector('b')!.innerHTML).toBe('4');
});

// 常浩 2026-12-26 锁定：卡片从左上角摊开到各自的位置，不许改平（docs/DECIDED.md）；样式那一半在 styles.test.ts
test('卡片墙入场：新卡片先在原点量好、再给坐标，由 280ms 的过渡带过去，不另加淡入', () => {
  const { played } = fakeMotion();
  const measured: string[] = [];
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    if (this.dataset.id) measured.push(`${this.dataset.id}:${this.style.getPropertyValue('--y') || '原点'}:${this.style.transition}`);
    return 100;
  });
  const { container, rerender } = render(<Masonry>{items('ab')}</Masonry>);
  expect(measured.slice(0, 2)).toEqual(['a:原点:', 'b:原点:']);
  expect([...container.querySelectorAll<HTMLElement>('p')].map(p => p.style.getPropertyValue('--y'))).toEqual(['0px', '0px']);
  measured.length = 0;
  rerender(<Masonry>{items('bc')}</Masonry>);
  expect(measured).toContain('c:原点:');
  // 全交给 CSS，脚本不另加动画，也不留残影
  expect(played).toHaveLength(0);
  expect(container.querySelector('.v4-ghosts')).toBeNull();
});

test('数字变大往上滚、变小往下滚，读屏只读新的；书签第一次出现不放动画', () => {
  fakeMotion();
  const { container, rerender } = render(<><b><Roll value={3} /></b><Bookmark on /></>);
  expect(container.querySelector('b')!.innerHTML).toBe('3');
  expect(container.querySelector('.v4-bk')!.getAttribute('class')).toBe('v4-bk on');
  rerender(<><b><Roll value={4} /></b><Bookmark on={false} /></>);
  expect(container.querySelector('.v4-roll')!.className).toBe('v4-roll');
  expect(container.querySelector('.v4-roll [aria-hidden]')!.textContent).toBe('3');
  rerender(<><b><Roll value={2} /></b><Bookmark on /></>);
  expect(container.querySelector('.v4-roll')!.className).toBe('v4-roll down');
  expect(container.querySelector('.v4-roll .in')!.textContent).toBe('2');
  expect(container.querySelector('.v4-bk')!.getAttribute('class')).toBe('v4-bk on moved');
});

test('加载：点阵 25 格，读屏读到文字', () => {
  const { container } = render(<Loading />);
  expect(container.querySelectorAll('.v4-ripple[aria-hidden] i')).toHaveLength(25);
  expect(container.querySelector('.v4-ripple-text')!.textContent).toBe('正在加载…');
});

// stale 一直不清，列表就会停在变淡的样子
describe('换了条件、结果还没回来（stale）', () => {
  type Job = { ok: (v: unknown) => void; no: (e: Error) => void };
  const rows = { rows: [{ id: 'a' }], total: 1 };
  const hooks: [string, (ask: () => Promise<never>, key: string) => { stale: boolean; reload: () => unknown }][] = [
    ['useLoad', (ask, key) => useLoad(ask, [key])],
    ['useQaPages', (ask, key) => useQaPages(ask, key)],
  ];
  test.each(hooks)('%s：换条件才算，取到、取不到、连着换都会清掉；自己刷新不算', async (_, hook) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ me: null }))));
    const jobs: Job[] = [];
    const ask = () => new Promise<never>((ok, no) => { jobs.push({ ok: ok as Job['ok'], no }); });
    const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter><V4Provider>{children}</V4Provider></MemoryRouter>;
    const { result, rerender } = renderHook(({ key }) => hook(ask, key), { wrapper, initialProps: { key: '一' } });
    const settle = (how: (job: Job) => void) => act(async () => how(jobs.at(-1)!));
    const go = (key: string) => act(async () => rerender({ key }));
    expect(result.current.stale).toBe(false);
    await settle(j => j.ok(rows));
    await act(async () => { void result.current.reload(); });
    expect(result.current.stale).toBe(false);
    await settle(j => j.ok(rows));
    await go('二');
    expect(result.current.stale).toBe(true);
    await go('三');
    expect(result.current.stale).toBe(true);
    await settle(j => j.ok(rows));
    expect(result.current.stale).toBe(false);
    await go('四');
    await settle(j => j.no(new Error('取不到')));
    expect(result.current.stale).toBe(false);
  });
});
