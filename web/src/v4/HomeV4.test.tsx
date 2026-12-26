// v4 首页（#112）：结构、搜索、滚动带、点阵不跟鼠标。视觉对照原站另在浏览器里做。
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import HomeV4 from './HomeV4';
import { ICP_NUMBER } from './site';
import { createDustField, DUST_INTENSITY, MAX_PARTICLES, pushDustPointer, resetDustPointer, stepDust } from './cursorDust';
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
    expect([...nav.querySelectorAll('.v4-nav-item')].map(a => a.textContent)).toEqual(['首页', '分享', '发现', '知识']);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('一个人的探索，一群人的起点。');
    expect(screen.getByRole('link', { name: '逛逛分享' }).getAttribute('href')).toBe('/v4/share');
    expect(screen.getByRole('link', { name: '上传一个' }).getAttribute('href')).toBe('/v4/share/new');
    expect(screen.getByRole('search').querySelector('input')).toBe(screen.getByLabelText('搜索 Prompt、Skill 或知识'));
    expect(screen.getByText('大家正在用的 Prompt 和 Skill')).toBeTruthy();
    // 备案要求：首页底部放备案号，链到工信部
    const icp = screen.getByRole('link', { name: ICP_NUMBER });
    expect([ICP_NUMBER, icp.getAttribute('href')]).toEqual(['苏ICP备2026107202号-1', 'https://beian.miit.gov.cn/']);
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
    expect(screen.getByTestId('where').textContent).toBe(`/v4/search?q=${encodeURIComponent('周报')}`);
  });

  test('悬停有下拉的导航项：展开对应菜单；离开后收起', () => {
    vi.useFakeTimers();
    try {
      renderHome();
      const found = screen.getByRole('link', { name: '发现' });
      fireEvent.mouseEnter(found);
      expect(found.getAttribute('aria-expanded')).toBe('true');
      expect(screen.getByRole('menuitem', { name: /GitHub Tidings/ }).getAttribute('href')).toBe('/v4/discover/github');
      fireEvent.mouseLeave(screen.getByRole('navigation', { name: '主导航' }));
      act(() => vi.advanceTimersByTime(200));
      expect(found.getAttribute('aria-expanded')).toBe('false');
    } finally {
      vi.useRealTimers();
    }
  });

  test('只用键盘：Tab 从「发现」走进它的下拉，走完到「知识」；Shift+Tab 退得回来（#176）', () => {
    renderHome();
    const nav = within(screen.getByRole('navigation', { name: '主导航' }));
    const found = nav.getByRole('link', { name: '发现' });
    const know = nav.getByRole('link', { name: '知识' });
    /** 按一下 Tab；返回焦点到了哪一项，null 是交给浏览器自己走 */
    const tab = (shiftKey = false) => (fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey }) ? null : document.activeElement!.textContent);
    act(() => found.focus());
    expect(tab()).toMatch(/^AI News/);
    expect(tab()).toBeNull(); // 中间的几条本来就挨着
    act(() => nav.getByRole('menuitem', { name: /GitHub Tidings/ }).focus());
    expect(tab()).toBe('知识');
    expect([found, know].map(x => x.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
    expect(tab()).toMatch(/^知识库/);
    expect(nav.getAllByRole('menuitem').map(x => x.querySelector('.v4-menu-title')!.textContent)).toEqual(['知识库', 'FAQ']); // 只有两项（#198）
    expect(tab(true)).toBe('知识');
    expect(tab(true)).toBeNull();
    act(() => nav.getByRole('menuitem', { name: /^FAQ/ }).focus());
    expect(tab()).toBeNull(); // 最后一条后面就是右上角
    act(() => nav.getByRole('link', { name: '分享' }).focus());
    expect(tab()).toBeNull();
  });

  test('「分享」没有下拉，点了直接进（常浩 2026-12-25，#176）', () => {
    renderHome();
    const nav = within(screen.getByRole('navigation', { name: '主导航' }));
    const share = nav.getByRole('link', { name: '分享' });
    fireEvent.mouseEnter(share);
    expect([share.getAttribute('href'), share.getAttribute('aria-haspopup'), share.querySelector('svg')]).toEqual(['/v4/share', null, null]);
    expect(screen.queryByRole('menuitem')).toBeNull();
  });

  test('滚动带每个名字前面都有自己的图标，不重复', () => {
    const { container } = renderHome();
    const group = container.querySelector('.v4-marquee-group')!;
    const icons = [...group.querySelectorAll('.v4-marquee-icon path')].map(p => p.getAttribute('d'));
    expect(icons).toHaveLength(group.querySelectorAll('.v4-marquee-item').length);
    expect(new Set(icons).size).toBe(icons.length);
  });

  test('登录后滚动带换成最近上新，点了进详情；不够一圈就重复铺满，重复的键盘跳过；太少时留着占位', async () => {
    const rows = ['周报助手', '竞品速览', '会议整理', '海报文案', '数据核对'].map((title, i) => ({ id: `r${i}`, type: 'prompt', title, tags: ['写作与表达'] }));
    const reply = vi.fn(async () => new Response(JSON.stringify({ resources: rows })));
    vi.stubGlobal('fetch', reply);
    try {
      const { container, unmount } = renderHome();
      // 占位里也有「周报助手」，所以等地址变，不等名字出现
      await waitFor(() => expect(container.querySelector('.v4-marquee-item')?.getAttribute('href')).toBe('/v4/share/r0'));
      const items = [...container.querySelector('.v4-marquee-group')!.querySelectorAll('a')];
      expect(items).toHaveLength(12);
      expect(items.filter(a => a.getAttribute('tabindex') !== '-1')).toHaveLength(5);
      expect(new Set(items.slice(0, 5).map(a => a.querySelector('path')!.getAttribute('d'))).size).toBe(5);
      unmount();

      rows.length = 3;
      const few = renderHome();
      await waitFor(() => expect(reply).toHaveBeenCalledTimes(2));
      expect(few.container.querySelector('.v4-marquee-item')?.getAttribute('href')).toBe('/v4/share');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test('没有原站顶上的通告条，整页是一屏的布局（常浩 2026-12-18）', () => {
    const { container } = renderHome();
    expect(screen.queryByRole('button', { name: '关闭通告' })).toBeNull();
    expect(container.querySelector('.v4-banner')).toBeNull();
    expect(container.querySelector('.v4-root')?.classList.contains('v4-screen')).toBe(true);
  });

  test('鼠标像素星尘仅挂在舞台层并随卸载清理；减少动态效果时不监听指针', () => {
    const ctx = { setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, roundRect() {}, fill() {}, fillStyle: '', globalAlpha: 1 };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    const addWin = vi.spyOn(window, 'addEventListener');
    const addDoc = vi.spyOn(document, 'addEventListener');
    const { container, unmount } = renderHome();
    expect(raf).toHaveBeenCalled();
    expect(container.querySelector('.v4-dust')).not.toBeNull();
    // 不在全局 window / document 上挂鼠标或指针监听，只局限在舞台容器
    const mouse = /^(mouse|pointer)/;
    expect(addWin.mock.calls.filter(([type]) => mouse.test(String(type)))).toEqual([]);
    expect(addDoc.mock.calls.filter(([type]) => mouse.test(String(type)))).toEqual([]);
    unmount();

    // 减少动态效果时，舞台容器不挂 pointermove / pointerleave
    const stageAdd = vi.spyOn(HTMLElement.prototype, 'addEventListener');
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    try {
      renderHome();
      const onStage = stageAdd.mock.calls.filter(([type], idx) => {
        const el = stageAdd.mock.instances[idx] as HTMLElement | undefined;
        return Boolean(el?.classList?.contains('v4-stage')) && mouse.test(String(type));
      });
      expect(onStage).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('鼠标像素星尘（偏淡）', () => {
  test('按移动距离稀疏释放微粒，不超过上限，随时间淡出回收', () => {
    const f = createDustField(seeded(9));
    // 连续划动一大段距离
    for (let i = 0; i < 80; i++) pushDustPointer(f, i * 16, 200, i * 16, 1);
    expect(f.particles.length).toBeGreaterThan(0);
    expect(f.particles.length).toBeLessThanOrEqual(MAX_PARTICLES);
    const items = stepDust(f, 80 * 16 + 120, 16.67);
    expect(items.length).toBeGreaterThan(0);
    // 偏淡透明度上限受 DUST_INTENSITY 约束，不刺眼
    expect(items.every(p => p.alpha <= 0.65 && TIERS.some(t => t.color === p.color))).toBe(true);
    expect(DUST_INTENSITY).toBe(0.72);
    // 超过最大生命周期后全部清理干净
    const after = stepDust(f, 80 * 16 + 2000, 16.67);
    expect(after).toEqual([]);
    expect(f.particles).toHaveLength(0);
  });

  test('离开舞台重置指针后重新进入不误算长距离突爆', () => {
    const f = createDustField(seeded(4));
    pushDustPointer(f, 100, 100, 0, 1);
    resetDustPointer(f);
    pushDustPointer(f, 900, 500, 50, 1);
    expect(f.particles).toHaveLength(0);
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

  test('亮度分四档：越亮越粗，黄 → 绿 → 紫 → 页面蓝，太暗不画；前三档浓淡照原站', () => {
    expect([0.1, 0.3, 0.5, 0.7, 0.9].map(tierFor)).toEqual([-1, 0, 1, 2, 3]);
    expect(TIERS.map(x => x.color)).toEqual(['#ebba00', '#a7e66b', '#cd99fd', '#0070e0']);
    expect(TIERS.map(x => x.alpha)).toEqual([0.6, 0.6, 0.6, 1]);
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
