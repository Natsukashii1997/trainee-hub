// v4 首页（#112）：结构、搜索、滚动带、点阵不跟鼠标。视觉对照原站另在浏览器里做。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import HomeV4 from './HomeV4';
import { barsOf, CELL, createField, GROUPS, litShare, seeded, step, tierFor, TIERS } from './pixelSim';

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

  test('没有原站顶上的通告条，整页是一屏的布局（常浩 2026-12-18）', () => {
    const { container } = renderHome();
    expect(screen.queryByRole('button', { name: '关闭通告' })).toBeNull();
    expect(container.querySelector('.v4-banner')).toBeNull();
    expect(container.querySelector('.v4-root')?.classList.contains('v4-screen')).toBe(true);
  });

  test('背景点阵不监听鼠标（常浩 2026-12-18：不要跟着鼠标的点阵）', () => {
    // 给一个假的画布，让点阵组件整段跑完（含启动动画）
    const ctx = { setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, roundRect() {}, fill() {}, fillStyle: '' };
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
  test('同一个种子结果一样；推进后有最亮一档，始终保持固定团数在流动', () => {
    const a = createField(1440, 684, seeded(3));
    const b = createField(1440, 684, seeded(3));
    for (let i = 0; i < 60; i++) {
      step(a, 33);
      step(b, 33);
    }
    expect([...a.heat]).toEqual([...b.heat]);
    expect(a.heat.some(v => tierFor(v) === 3)).toBe(true);
    const groups = new Set(a.heads.map(h => `${h.dx},${h.dy},${h.stepMs}`));
    expect(groups.size).toBeGreaterThanOrEqual(GROUPS);
  });

  test('亮度分四档，照原站：越亮越粗，黄 → 绿 → 紫 → 蓝，太暗不画', () => {
    expect([0.1, 0.3, 0.5, 0.7, 0.9].map(tierFor)).toEqual([-1, 0, 1, 2, 3]);
    expect(TIERS.map(x => x.color)).toEqual(['#ebba00', '#a7e66b', '#cd99fd', '#0000ff']);
    const widths = TIERS.map(x => x.width);
    expect([...widths].sort((p, q) => p - q)).toEqual(widths);
  });

  test('同一列上下相邻、同一档的格子并成一根竖条，换档处断开', () => {
    const f = createField(CELL * 2, CELL * 5, seeded(1));
    // 第 0 列：两格蓝、一格紫、一格空、一格蓝
    [0.9, 0.95, 0.7, 0, 0.85].forEach((v, r) => { f.heat[r * f.cols] = v; });
    const bars = barsOf(f).filter(b => b.x < CELL);
    expect(bars.map(b => b.tier)).toEqual([3, 2, 3]);
    expect(bars[0].h).toBeGreaterThan(CELL * 1.9);
    expect(bars[0].y + bars[0].h).toBeLessThan(bars[1].y);
  });

  test('中间放文字的一竖条不点亮，免得压字', () => {
    const f = createField(1440, 684, seeded(11));
    for (let i = 0; i < 600; i++) step(f, 33);
    for (let r = 0; r < f.rows; r++) {
      for (let c = Math.ceil(f.cols * 0.29); c <= Math.floor(f.cols * 0.71); c++) expect(f.heat[r * f.cols + c]).toBe(0);
    }
  });

  test('亮着的格子只占一小部分，和原站一样稀疏', () => {
    const f = createField(1440, 684, seeded(5));
    const shares: number[] = [];
    for (let i = 0; i < 600; i++) {
      step(f, 33);
      if (i > 150 && i % 30 === 0) shares.push(litShare(f));
    }
    const avg = shares.reduce((s, x) => s + x, 0) / shares.length;
    expect(avg).toBeGreaterThan(0.005);
    expect(avg).toBeLessThan(0.03);
  });
});
