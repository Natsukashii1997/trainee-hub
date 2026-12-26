// 左上角品牌标识：纯净晴空蓝方块伴侣 + A2 四色像素拆分重组（#218）
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import { SITE_NAME } from './site';
import { TopNav } from './TopNav';

const LOGO_LABEL = `${SITE_NAME} 首页`;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('A2 品牌标识：渲染纯蓝方块、对称白眼与 4 根四色像素条，点击触发拆分并在 1120ms 恢复', () => {
  vi.useFakeTimers();
  const { container } = render(<MemoryRouter initialEntries={['/v4']}><TopNav /></MemoryRouter>);
  const link = screen.getByRole('link', { name: LOGO_LABEL });
  expect(link.getAttribute('href')).toBe('/v4');
  expect(link.classList.contains('v4-buddy-logo')).toBe(true);
  expect(container.querySelectorAll('.v4-buddy-eye')).toHaveLength(2);
  expect(container.querySelectorAll('.v4-split-bars i')).toHaveLength(4);
  expect(link.classList.contains('fx-split')).toBe(false);

  fireEvent.click(link);
  expect(link.classList.contains('fx-split')).toBe(true);

  act(() => { vi.advanceTimersByTime(1120); });
  expect(link.classList.contains('fx-split')).toBe(false);
});

test('A2 品牌标识：从子页点击回首页时，新挂载的首页顶栏承接拆分动效', () => {
  vi.useFakeTimers();
  const { container } = render(
    <MemoryRouter initialEntries={['/v4/share']}>
      <Routes>
        <Route path="/v4" element={<div data-page="home"><TopNav /></div>} />
        <Route path="/v4/share" element={<div data-page="share"><TopNav /></div>} />
      </Routes>
    </MemoryRouter>,
  );
  expect(container.querySelector('[data-page="share"]')).not.toBeNull();
  fireEvent.click(screen.getByRole('link', { name: LOGO_LABEL }));

  expect(container.querySelector('[data-page="home"]')).not.toBeNull();
  const homeLogo = screen.getByRole('link', { name: LOGO_LABEL });
  expect(homeLogo.classList.contains('fx-split')).toBe(true);
  act(() => { vi.advanceTimersByTime(1120); });
  expect(homeLogo.classList.contains('fx-split')).toBe(false);
});

test('A2 品牌标识：减少动态效果时点击与闲置均不触发拆分或眨眼', () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes(': reduce') }));
  const { container } = render(<MemoryRouter initialEntries={['/v4']}><TopNav /></MemoryRouter>);
  const link = screen.getByRole('link', { name: LOGO_LABEL });
  fireEvent.click(link);
  expect(link.classList.contains('fx-split')).toBe(false);
  act(() => { vi.advanceTimersByTime(30000); });
  expect(link.classList.contains('fx-split')).toBe(false);
  expect(container.querySelector('.v4-buddy-box')!.classList.contains('blink')).toBe(false);
});
