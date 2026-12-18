// v4 首页（#112）：结构、搜索、滚动带、点阵不跟鼠标。视觉对照原站另在浏览器里做。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import HomeV4 from './HomeV4';
import { createField, GROUPS, markFor, seeded, step } from './pixelSim';

function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname + loc.search}</p>;
}

function renderHome() {
  return render(
    <MemoryRouter initialEntries={['/v4']}>
      <Routes>
        <Route path="/v4" element={<HomeV4 />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  // jsdom 没有 canvas：返回 null，点阵组件直接不画
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('v4 首页', () => {
  test('有顶栏四页导航、两行标题、两个按钮、搜索框和滚动带', () => {
    renderHome();
    const nav = screen.getByRole('navigation', { name: '主导航' });
    expect([...nav.querySelectorAll('.v4-nav-item')].map(a => a.textContent)).toEqual(['首页', '分享', '知识', '发现']);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('团队的 AI 工具箱，拿来就能用。');
    expect(screen.getByRole('link', { name: '逛逛分享' }).getAttribute('href')).toBe('/v4/share');
    expect(screen.getByRole('link', { name: '上传一个' }).getAttribute('href')).toBe('/v4/share/new');
    expect(screen.getByRole('search').querySelector('input')).toBe(screen.getByLabelText('搜索 Prompt、Skill 或知识'));
    expect(screen.getByText('团队正在用的 Prompt 和 Skill')).toBeTruthy();
  });

  test('滚动带的内容复制了一份接在后面，复制的那份读屏和键盘都跳过', () => {
    const { container } = renderHome();
    const groups = container.querySelectorAll('.v4-marquee-group');
    expect(groups).toHaveLength(2);
    expect(groups[0].textContent).toBe(groups[1].textContent);
    expect(groups[1].getAttribute('aria-hidden')).toBe('true');
    expect([...groups[1].querySelectorAll('a')].every(a => a.getAttribute('tabindex') === '-1')).toBe(true);
  });

  test('搜索框：没输入时显示打字提示；输入后回车去分享页搜索', () => {
    const { container } = renderHome();
    expect(container.querySelector('.v4-search-hint')).not.toBeNull();
    const input = screen.getByLabelText('搜索 Prompt、Skill 或知识');
    fireEvent.focus(input);
    expect(container.querySelector('.v4-search-hint')).toBeNull();
    fireEvent.change(input, { target: { value: '周报' } });
    fireEvent.submit(input.closest('form')!);
    expect(screen.getByTestId('where').textContent).toBe(`/v4/share?q=${encodeURIComponent('周报')}`);
  });

  test('悬停有下拉的导航项：展开对应菜单；离开后收起', () => {
    vi.useFakeTimers();
    try {
      renderHome();
      const share = screen.getByRole('link', { name: '分享' });
      fireEvent.mouseEnter(share);
      expect(share.getAttribute('aria-expanded')).toBe('true');
      expect(screen.getByRole('menuitem', { name: /Skill/ }).getAttribute('href')).toBe('/v4/share?type=skill');
      fireEvent.mouseLeave(screen.getByRole('navigation', { name: '主导航' }));
      act(() => vi.advanceTimersByTime(200));
      expect(share.getAttribute('aria-expanded')).toBe('false');
    } finally {
      vi.useRealTimers();
    }
  });

  test('通告条关掉后记住，刷新也不再出现', () => {
    renderHome();
    fireEvent.click(screen.getByRole('button', { name: '关闭通告' }));
    expect(screen.queryByRole('button', { name: '关闭通告' })).toBeNull();
    cleanup();
    renderHome();
    expect(screen.queryByRole('button', { name: '关闭通告' })).toBeNull();
  });

  test('背景点阵不监听鼠标（常浩 2026-12-18：不要跟着鼠标的点阵）', () => {
    // 给一个假的画布，让点阵组件整段跑完（含启动动画）
    const ctx = { setTransform() {}, clearRect() {}, fillRect() {}, globalAlpha: 1, fillStyle: '' };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    const add = vi.spyOn(window, 'addEventListener');
    const addDoc = vi.spyOn(document, 'addEventListener');
    renderHome();
    expect(raf).toHaveBeenCalled();
    const mouse = /^(mouse|pointer)/;
    expect(add.mock.calls.filter(([type]) => mouse.test(String(type)))).toEqual([]);
    expect(addDoc.mock.calls.filter(([type]) => mouse.test(String(type)))).toEqual([]);
  });
});

describe('点阵模拟', () => {
  test('同一个种子结果一样；推进后有亮点，始终保持固定团数在流动', () => {
    const a = createField(1440, 684, seeded(3));
    const b = createField(1440, 684, seeded(3));
    for (let i = 0; i < 60; i++) {
      step(a, 33);
      step(b, 33);
    }
    expect([...a.heat]).toEqual([...b.heat]);
    expect(a.heat.some(v => v > 0.8)).toBe(true);
    const groups = new Set(a.heads.map(h => `${h.dx},${h.dy},${h.stepMs}`));
    expect(groups.size).toBeGreaterThanOrEqual(GROUPS);
  });

  test('亮度到画法：最亮蓝方块，往后变淡紫，再到浅绿细条，太暗不画', () => {
    expect(markFor(1)?.color).toBe('#0000ff');
    expect(markFor(0.5)).toMatchObject({ w: 5, h: 5 });
    expect(markFor(0.1)).toMatchObject({ w: 1.5, h: 8 });
    expect(markFor(0.01)).toBeNull();
  });
});
