// 左上角品牌标识：纯净晴空蓝方块伴侣 + A2 四色像素拆分重组（#218）
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import { SITE_NAME } from './site';
import { TopNav } from './TopNav';

const LOGO_LABEL = `${SITE_NAME} 首页`;

const setHidden = (value: boolean) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
};

afterEach(() => {
  setHidden(false);
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('A2 品牌标识：渲染纯蓝方块、对称白眼与 4 根四色像素条，装饰节点对读屏隐藏；连点重置 1120ms 计时', () => {
  vi.useFakeTimers();
  const { container } = render(<MemoryRouter initialEntries={['/v4']}><TopNav /></MemoryRouter>);
  const link = screen.getByRole('link', { name: LOGO_LABEL });
  expect(link.getAttribute('href')).toBe('/v4');
  expect(link.classList.contains('v4-buddy-logo')).toBe(true);
  expect(container.querySelector('.v4-split-bars')?.getAttribute('aria-hidden')).toBe('true');
  expect(container.querySelector('.v4-buddy-box')?.getAttribute('aria-hidden')).toBe('true');
  expect(container.querySelectorAll('.v4-buddy-eye')).toHaveLength(2);
  expect(container.querySelectorAll('.v4-split-bars i')).toHaveLength(4);
  expect(link.classList.contains('fx-split')).toBe(false);

  fireEvent.click(link);
  expect(link.classList.contains('fx-split')).toBe(true);

  act(() => { vi.advanceTimersByTime(700); });
  fireEvent.click(link);
  act(() => { vi.advanceTimersByTime(600); });
  expect(link.classList.contains('fx-split')).toBe(true);

  act(() => { vi.advanceTimersByTime(520); });
  expect(link.classList.contains('fx-split')).toBe(false);
});

test('A2 品牌标识：React StrictMode 下从子页点击回首页承接拆分，且 1120ms 准时复位不卡死', () => {
  vi.useFakeTimers();
  const { container } = render(
    <StrictMode>
      <MemoryRouter initialEntries={['/v4/share']}>
        <Routes>
          <Route path="/v4" element={<div data-page="home"><TopNav /></div>} />
          <Route path="/v4/share" element={<div data-page="share"><TopNav /></div>} />
        </Routes>
      </MemoryRouter>
    </StrictMode>,
  );
  expect(container.querySelector('[data-page="share"]')).not.toBeNull();
  fireEvent.click(screen.getByRole('link', { name: LOGO_LABEL }));

  expect(container.querySelector('[data-page="home"]')).not.toBeNull();
  const homeLogo = screen.getByRole('link', { name: LOGO_LABEL });
  expect(homeLogo.classList.contains('fx-split')).toBe(true);

  act(() => { vi.advanceTimersByTime(1119); });
  expect(homeLogo.classList.contains('fx-split')).toBe(true);
  act(() => { vi.advanceTimersByTime(1); });
  expect(homeLogo.classList.contains('fx-split')).toBe(false);
});

test('A2 品牌标识：刷新或后退回到带承接标记的首页时不重播拆分', () => {
  render(<MemoryRouter initialEntries={[{ pathname: '/v4', state: { logoSplit: true } }]}><TopNav /></MemoryRouter>);
  expect(screen.getByRole('link', { name: LOGO_LABEL }).classList.contains('fx-split')).toBe(false);
});

test('A2 品牌标识：修饰键点击或中键点击不触发拆分', () => {
  vi.useFakeTimers();
  render(<MemoryRouter initialEntries={['/v4']}><TopNav /></MemoryRouter>);
  const link = screen.getByRole('link', { name: LOGO_LABEL });
  fireEvent.click(link, { metaKey: true });
  fireEvent.click(link, { ctrlKey: true });
  fireEvent.click(link, { button: 1 });
  expect(link.classList.contains('fx-split')).toBe(false);
});

test('A2 品牌标识：视线追踪局限在 .v4-root 内、离场与失焦归零、卸载取消 rAF 与监听', () => {
  let rafId = 0;
  const rafQueue = new Map<number, FrameRequestCallback>();
  vi.stubGlobal('requestAnimationFrame', vi.fn((cb: FrameRequestCallback) => {
    rafQueue.set(++rafId, cb);
    return rafId;
  }));
  const cancelRaf = vi.fn((id: number) => { rafQueue.delete(id); });
  vi.stubGlobal('cancelAnimationFrame', cancelRaf);

  const addWin = vi.spyOn(window, 'addEventListener');
  const addDoc = vi.spyOn(document, 'addEventListener');
  const { container, unmount } = render(
    <div className="v4-root">
      <MemoryRouter initialEntries={['/v4']}><TopNav /></MemoryRouter>
    </div>,
  );
  const mouse = /^(mouse|pointer)/;
  expect(addWin.mock.calls.filter(([t]) => mouse.test(String(t)))).toEqual([]);
  expect(addDoc.mock.calls.filter(([t]) => mouse.test(String(t)))).toEqual([]);

  const root = container.querySelector('.v4-root') as HTMLElement;
  const box = container.querySelector('.v4-buddy-box') as HTMLElement;
  vi.spyOn(box, 'getBoundingClientRect').mockReturnValue({
    left: 100, top: 20, width: 30, height: 30, right: 130, bottom: 50, x: 100, y: 20, toJSON: () => ({}),
  });

  fireEvent.pointerMove(root, { clientX: 400, clientY: 200 });
  expect(rafQueue.size).toBe(1);
  act(() => {
    const [, cb] = [...rafQueue.entries()][0];
    rafQueue.clear();
    cb(16);
  });
  expect(parseFloat(box.style.getPropertyValue('--gx'))).toBeGreaterThan(0);
  expect(parseFloat(box.style.getPropertyValue('--gy'))).toBeGreaterThan(0);

  fireEvent.pointerLeave(root);
  expect([box.style.getPropertyValue('--gx'), box.style.getPropertyValue('--gy')]).toEqual(['0px', '0px']);

  fireEvent.pointerMove(root, { clientX: 500, clientY: 300 });
  act(() => {
    const [, cb] = [...rafQueue.entries()][0];
    rafQueue.clear();
    cb(32);
  });
  expect(parseFloat(box.style.getPropertyValue('--gx'))).toBeGreaterThan(0);

  fireEvent(window, new Event('blur'));
  expect([box.style.getPropertyValue('--gx'), box.style.getPropertyValue('--gy')]).toEqual(['0px', '0px']);

  // 卸载时取消尚未执行的 rAF
  fireEvent.pointerMove(root, { clientX: 450, clientY: 250 });
  const pendingId = [...rafQueue.keys()][0];
  unmount();
  expect(cancelRaf).toHaveBeenCalledWith(pendingId);
});

test('A2 品牌标识：自然眨眼与闲置拆分按时触发，悬停抑制、切后台暂停并复位', () => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const { container } = render(
    <div className="v4-root">
      <MemoryRouter initialEntries={['/v4']}><TopNav /></MemoryRouter>
    </div>,
  );
  const link = screen.getByRole('link', { name: LOGO_LABEL });
  const box = container.querySelector('.v4-buddy-box') as HTMLElement;

  // random = 0 => 眨眼 3800ms，持续 135ms
  act(() => { vi.advanceTimersByTime(3800); });
  expect(box.classList.contains('blink')).toBe(true);
  act(() => { vi.advanceTimersByTime(135); });
  expect(box.classList.contains('blink')).toBe(false);

  // 悬停期间抑制下一次眨眼和首次闲置拆分（9500ms）
  fireEvent.mouseEnter(link);
  act(() => { vi.advanceTimersByTime(5800); }); // 累计 9735ms
  expect(box.classList.contains('blink')).toBe(false);
  expect(link.classList.contains('fx-split')).toBe(false);
  fireEvent.mouseLeave(link);

  // 切后台暂停：清除队列中的定时器并停掉新调度
  const setTimerSpy = vi.spyOn(window, 'setTimeout');
  setHidden(true);
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  setTimerSpy.mockClear();
  act(() => { vi.advanceTimersByTime(40000); });
  expect(setTimerSpy).not.toHaveBeenCalled();

  // 回到前台恢复调度，18000ms 后触发闲置拆分（random = 0）
  setHidden(false);
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  act(() => { vi.advanceTimersByTime(18000); });
  expect(link.classList.contains('fx-split')).toBe(true);
  act(() => { vi.advanceTimersByTime(1120); });
  expect(link.classList.contains('fx-split')).toBe(false);
});

test('A2 品牌标识：减少动态效果时不注册定时器与指针监听，点击不触发拆分', () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes(': reduce') }));
  const setTimerSpy = vi.spyOn(window, 'setTimeout');
  const origAdd = HTMLElement.prototype.addEventListener;
  const scopeListeners: string[] = [];
  vi.spyOn(HTMLElement.prototype, 'addEventListener').mockImplementation(function (this: HTMLElement, type, listener, opts) {
    if (this.classList?.contains('v4-root') || this.tagName === 'HEADER') scopeListeners.push(String(type));
    return origAdd.call(this, type, listener, opts);
  });
  render(
    <div className="v4-root">
      <MemoryRouter initialEntries={['/v4']}><TopNav /></MemoryRouter>
    </div>,
  );
  expect(setTimerSpy).not.toHaveBeenCalled();
  expect(scopeListeners.filter(t => t === 'pointermove' || t === 'pointerleave')).toEqual([]);

  const link = screen.getByRole('link', { name: LOGO_LABEL });
  fireEvent.click(link);
  expect(link.classList.contains('fx-split')).toBe(false);
  expect(setTimerSpy).not.toHaveBeenCalled();
});
