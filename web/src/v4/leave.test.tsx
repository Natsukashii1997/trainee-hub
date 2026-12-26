// 退场和焦点两个小工具（#206）：放完动画才收、只收一次、途中变了就不收、收不掉也不留在看不见的样子。
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LEAVE_MS, useLeave } from './parts';

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('no-preference') })); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const setup = () => {
  const done = vi.fn();
  const h = renderHook(({ now }) => useLeave(done, now), { initialProps: { now: 0 } });
  return { done, ...h, leave: () => act(() => h.result.current.leave()), wait: (ms: number) => act(() => { vi.advanceTimersByTime(ms); }) };
};

test('先进入退场，时间到了才收；途中再点不重复收', () => {
  const { done, result, leave, wait } = setup();
  leave();
  expect(result.current.leaving).toBe(true);
  wait(LEAVE_MS - 50);
  leave();
  expect(done).not.toHaveBeenCalled();
  wait(LEAVE_MS * 3);
  expect(done).toHaveBeenCalledTimes(1);
  expect(LEAVE_MS).toBe(180); // 和 pages.css 里几处退场的时长一致
});

test('途中状态已经变了，或者卸载了：不再收', () => {
  const a = setup();
  a.leave();
  a.rerender({ now: 1 });
  expect(a.result.current.leaving).toBe(false);
  a.wait(1000);
  expect(a.done).not.toHaveBeenCalled();
  const b = setup();
  b.leave();
  b.unmount();
  b.wait(1000);
  expect(b.done).not.toHaveBeenCalled();
});

test('收了却没有变化：恢复原样，还能再点', () => {
  const { done, result, leave, wait } = setup();
  leave();
  wait(LEAVE_MS * 2);
  expect(result.current.leaving).toBe(false);
  leave();
  wait(LEAVE_MS);
  expect(done).toHaveBeenCalledTimes(2);
});
