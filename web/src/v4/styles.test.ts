// 样式刻度（#206）：字号、圆角只用定好的几档，用到的 --v4-* 变量都要有定义。
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { EASE } from './motion';

const [home, pages] = ['v4.css', 'pages.css'].map(f => readFileSync(new URL(f, import.meta.url), 'utf8'));
const css = `${home}\n${pages}`;
const values = (re: RegExp) => [...new Set([...css.matchAll(re)].map(m => Number(m[1])))].sort((a, b) => a - b);

it('字号只用整数档，不再冒出 12.5、13.5 这类相近的值', () => {
  // 36、56、132 是引号、首页标题、刊号这类装饰或大字
  expect(values(/font-size: ([\d.]+)px/g).filter(v => ![11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 26, 30, 36, 56, 132].includes(v))).toEqual([]);
});

it('圆角只用定好的几档；3px 以下的是小方点和细条', () => {
  expect(values(/border(?:-[a-z]+)*-radius: ([\d.]+)px/g).filter(v => v > 4 && ![6, 8, 10, 12, 14, 22, 999].includes(v))).toEqual([]);
});

it('用到的变量都有定义', () => {
  const defined = new Set([...css.matchAll(/(--v4-[\w-]+):/g)].map(m => m[1]));
  // 滚动带的速度由组件写在元素上
  expect([...new Set([...css.matchAll(/var\((--v4-[\w-]+)\)/g)].map(m => m[1]))].filter(v => !defined.has(v))).toEqual([]);
});

// 常浩 2026-12-26 锁定（docs/DECIDED.md，#208）：脚本那一半在 motion.test.tsx
it('分享页卡片墙入场：从左上角出发，280ms 摊开到位，没有别的规则盖掉它', () => {
  expect(css).toContain('.v4-masonry > * { position: absolute; left: 0; top: 0; width: calc((100% - 48px) / 4); transform: translate3d(var(--x, 0px), var(--y, 0px), 0); }');
  expect(css.match(/^\.v4-tile \{.*$/m)![0]).toContain('transition: transform 280ms var(--v4-ease)');
  // 落在墙和卡片本身、又动到动画、过渡、透明度的规则，只能是这几条；多一条就说明有人往墙上加了东西
  const onWall = [...css.replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => /(^|[\s;])(animation|transition|opacity)[\w-]*:/.test(body))
    .flatMap(([, sel]) => sel.replace(/\([^()]*\)/g, '').split(',').map(one => one.trim()))
    .filter(one => /\.v4-(tile|wall|masonry)(?![-\w])[^\s>]*$|\.v4-(wall|masonry)(?![-\w]).*[\s>](\*|article)[^\s>]*$/.test(one));
  // 依次是：过渡本身、弹窗底板里的复制品、减少动态效果时关掉
  expect(onWall).toEqual(['.v4-tile', '.v4-dm-plate .v4-tile', '.v4-tile']);
  // 等结果时变淡的几条都绕开这面墙
  const dims = [...css.matchAll(/\[(?:aria-busy|data-stale)\](\S*)/g)].map(m => m[1].replace(/,$/, ''));
  expect(dims.length).toBeGreaterThan(0);
  expect([...new Set(dims)]).toEqual([':not(.v4-wall)']);
  // 内容带的入场动画也明确绕开分享页卡片墙
  expect(pages).toMatch(/:is\(\.v4-band[^)]*\)\s*>\s*:not\([^)]*\.v4-wall/);
});

it('脚本里的曲线和样式里的是同一条', () => {
  expect(css).toContain(`--v4-ease: ${EASE};`);
});

/** 成套的演出：分享页卡片墙、新发布高光、AI News 翻牌、GitHub 扇形卡片、榜单画线、AI 进度条，以及 2026-12-26 验收确认的跨页光轨、地平线扫光、时间线轴绘与脉冲、主按钮流光 */
const SHOWS = /\.v4-tile\b(?!-fav)|v4-tile-fresh|v4-deck-(glow|card|exit|enter|entering|rail)|v4-flow-(glow|card|arcs|art|top|body|fan)|v4-rank-(line|bar)|v4-take-pill\.done|v4-ai-progress|--glide|v4-route-tide|v4-horizon-flash|v4-trail-(axis|sonar)|v4-btn-s\.primary::after/;
// 首页和顶栏在 v4.css，首页已定稿，不在这条里管
it('首页以外的节奏：时长只用五档，曲线只用一条，成套的演出除外', () => {
  const odd: string[] = [];
  for (const line of pages.split('\n').filter(l => !SHOWS.test(l))) {
    for (const [, value] of line.matchAll(/(?:transition|animation): ([^;}]+)/g)) {
      for (const part of value.split(/,\s*(?![^(]*\))/)) {
        const ms = part.match(/\b(\d+)ms\b/)?.[1];
        if ((ms && !['150', '180', '240', '280', '360'].includes(ms)) || part.includes('cubic-bezier')) odd.push(`${line.trim().slice(0, 50)} → ${part.trim()}`);
      }
    }
  }
  expect(odd).toEqual([]);
});

it('残影在 z-index: -1，放残影的容器都要自成一层，不然被压在底色下面看不见', () => {
  for (const host of ['.v4-grid', '.v4-qa', '.v4-captures', '.v4-batch-bookmarks', '.v4-section:has(> .v4-tags)']) {
    expect(pages.split('\n').some(l => l.includes(host) && l.includes('isolation: isolate')), host).toBe(true);
  }
});
