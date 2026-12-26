// 列表换内容、数字滚动、卡片墙入场（issue #208）。真实的位置和观感在浏览器里看。
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { type ReactNode, useRef } from 'react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { ResourceSummary } from './api';
import { burstPixels, RouteTide } from './ambient';
import { isFresh, markFresh } from './fresh';
import { Masonry } from './Masonry';
import { Bookmark, Loading, Pop, POP_OUT_MS, Roll, Swap, SwapGrid, useFold } from './motion';
import { dropMotion, fakeMotion } from './motion.fake';
import { useQaPages } from './qaPages';
import { useLoad, V4Provider } from './session';
import ShareCard from './ShareCard';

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

/** jsdom 没有排版：每个孩子按次序往下排，一格 50 */
const stack = () => vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
  return [...(this.parentElement?.children ?? [])].indexOf(this) * 50;
});

test('去掉一条（gather）：剩下的等它淡掉再合拢；平常换内容不等', () => {
  stack();
  const { played } = fakeMotion();
  const { rerender } = render(<SwapGrid gather>{items('abc')}</SwapGrid>);
  rerender(<SwapGrid gather>{items('ac')}</SwapGrid>);
  const slid = played.filter(p => p.frames[0].translate);
  expect([ids(slid.map(p => p.el)), slid[0].frames[0].translate, slid[0].timing.delay]).toEqual(['c', '0px 50px', 100]);
  cleanup();
  played.length = 0;
  const plain = render(<SwapGrid>{items('abc')}</SwapGrid>);
  plain.rerender(<SwapGrid>{items('ac')}</SwapGrid>);
  expect(played.find(p => p.frames[0].translate)!.timing.delay).toBe(0);
});

test('表格行：换位两行都滑；删掉的那行盖在原处淡出，放完拿掉', async () => {
  stack();
  const { played, finish } = fakeMotion();
  const table = (names: string) => <section><table className="v4-table"><Swap as="tbody" rows gather>{[...names].map(n => <tr key={n} data-id={n}><td>{n}</td></tr>)}</Swap></table></section>;
  const { container, rerender } = render(table('abc'));
  rerender(table('bac'));
  expect(played.map(p => [p.el.getAttribute('data-id'), p.frames[0].translate])).toEqual([['b', '0px 50px'], ['a', '0px -50px']]);
  played.length = 0;
  rerender(table('bc'));
  const ghost = container.querySelector('section > .v4-ghosts')!;
  expect([ghost.tagName, ghost.textContent, ghost.getAttribute('aria-hidden')]).toEqual(['TABLE', 'a', 'true']);
  await finish();
  expect(container.querySelectorAll('table')).toHaveLength(1);
});

test('一次展开一条：旧的收拢、新的展开；没换不动，减少动态效果时直接到位', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.on ? 300 : 90; });
  const { played } = fakeMotion();
  function List({ open }: { open: string }) {
    const box = useRef<HTMLOListElement>(null);
    useFold(box, open);
    return <ol ref={box}>{[...'abc'].map(k => <li key={k} data-id={k} data-on={k === open || undefined}><p>{k}</p></li>)}</ol>;
  }
  const { rerender } = render(<List open="a" />);
  rerender(<List open="a" />);
  expect(played).toHaveLength(0);
  rerender(<List open="c" />);
  expect(played.filter(p => p.timing.id === 'fold').map(p => [p.el.getAttribute('data-id'), p.frames[0].height, p.frames[1].height])).toEqual([['a', '300px', '90px'], ['c', '90px', '300px']]);
  played.length = 0;
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes(': reduce') }));
  rerender(<List open="b" />);
  expect(played).toHaveLength(0);
});

test('小菜单收起：先淡出、点不到、内容停在收起前，放完拿掉；中途再打开就留着', () => {
  vi.useFakeTimers();
  try {
    fakeMotion();
    const menu = (open: boolean, text: string) => <Pop open={open} className="menu">{text}</Pop>;
    const { container, rerender } = render(menu(false, '一'));
    const pop = () => container.querySelector('.menu');
    const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
    expect(pop()).toBeNull();
    rerender(menu(true, '一'));
    expect(pop()!.className).toBe('menu v4-pop');
    rerender(menu(false, '二'));
    expect([pop()!.className, pop()!.textContent, pop()!.hasAttribute('inert')]).toEqual(['menu v4-pop leaving', '一', true]);
    pass(POP_OUT_MS - 20);
    rerender(menu(true, '三'));
    pass(1000);
    expect([pop()!.className, pop()!.textContent]).toEqual(['menu v4-pop', '三']);
    rerender(menu(false, '三'));
    pass(POP_OUT_MS);
    expect(pop()).toBeNull();
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes(': reduce') }));
    rerender(menu(true, '四'));
    rerender(menu(false, '四'));
    expect(pop()).toBeNull();
  } finally { vi.useRealTimers(); }
});

test('刚发布的卡片只亮一次，别的卡片不亮', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ me: null }))));
  const card = (id: string) => ({ id, type: 'prompt', title: id, summary: '', tags: [], excerpt: '正文', example: '', authorName: '林夏', useCount: 0, favorited: false } as unknown as ResourceSummary);
  const show = async () => {
    const { container } = render(<MemoryRouter><V4Provider>{['new', 'old'].map(id => <ShareCard key={id} resource={card(id)} paint="white" onFavorite={() => {}} />)}</V4Provider></MemoryRouter>);
    await act(async () => {});
    const lit = [...container.querySelectorAll('.v4-tile-fresh')].map(e => e.closest('article')!.querySelector('a')!.getAttribute('href'));
    cleanup();
    return lit;
  };
  markFresh(['new']);
  expect(await show()).toEqual(['/v4/share/new']);
  expect(isFresh('new')).toBe(false);
  expect(await show()).toEqual([]);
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

test('复制像素火花：动画完自动清理微粒；减少动态效果时不生成', async () => {
  const { played, finish } = fakeMotion();
  const btn = document.createElement('button');
  vi.spyOn(btn, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 100, width: 60, height: 30, right: 160, bottom: 130, x: 100, y: 100, toJSON: () => ({}) });
  document.body.append(btn);
  burstPixels(btn);
  expect(document.querySelectorAll('.v4-spark')).toHaveLength(8);
  expect(played).toHaveLength(8);
  await finish();
  expect(document.querySelectorAll('.v4-spark')).toHaveLength(0);

  played.length = 0;
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes(': reduce') }));
  burstPixels(btn);
  expect(document.querySelectorAll('.v4-spark')).toHaveLength(0);
  btn.remove();
});

test('跨页光轨：首次挂载不触发，路径变化时触发一条光轨，减少动态效果时不触发', () => {
  fakeMotion();
  function NavHost() {
    const nav = useNavigate();
    return <><RouteTide /><button type="button" onClick={() => nav('/v4/share')}>去分享</button><button type="button" onClick={() => nav('/v4/knowledge')}>去知识</button></>;
  }
  const { container, getByRole } = render(<MemoryRouter initialEntries={['/v4']}><NavHost /></MemoryRouter>);
  expect(container.querySelector('.v4-route-tide-bar')).toBeNull();
  act(() => { getByRole('button', { name: '去分享' }).click(); });
  expect(container.querySelector('.v4-route-tide-bar')).not.toBeNull();

  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes(': reduce') }));
  const before = container.querySelector('.v4-route-tide-bar');
  act(() => { getByRole('button', { name: '去知识' }).click(); });
  expect(container.querySelector('.v4-route-tide-bar')).toBe(before);
});
