// 瀑布流的摆放规则和封面排版（issue #140）。真实高度、悬停和裁切在浏览器里看。
import { describe, expect, test } from 'vitest';
import { clampRatio, coverSize, coverText, MAX_RATIO, MIN_RATIO, paintsOf, toneOf } from './cover';
import { placeAll } from './Masonry';

describe('摆放', () => {
  test('先铺满一行，之后哪列短放哪列；一样矮时靠左', () => {
    const { at, height } = placeAll([300, 100, 200, 300, 50, 80, 10], 4, 16);
    expect(at).toEqual([
      { column: 0, top: 0 }, { column: 1, top: 0 }, { column: 2, top: 0 }, { column: 3, top: 0 },
      { column: 1, top: 116 }, { column: 1, top: 182 }, { column: 2, top: 216 },
    ]);
    expect(height).toBe(300);
    expect(placeAll([100, 99.6, 100, 100, 10], 4, 16).at[4].column).toBe(0);
    expect(placeAll([]).height).toBe(0);
  });

  test('加载更多只接在后面，前面的不挪位', () => {
    const first = [300, 100, 200, 300, 50];
    expect(placeAll([...first, 80, 90]).at.slice(0, 5)).toEqual(placeAll(first).at);
  });
});

describe('封面', () => {
  test('有样例放样例，没有放介绍；去掉 Markdown 记号，截断的加省略号', () => {
    expect(coverText({ example: '## 目标\n**30 秒内** 用 `SQL` 查完', excerpt: '正文', summary: '介绍' })).toBe('目标\n30 秒内 用 SQL 查完');
    expect(coverText({ example: ' \n', excerpt: '正文开头', summary: '介绍' })).toBe('正文开头');
    // 空行里夹着制表符的也合成一个空行
    expect(coverText({ example: '', excerpt: '第一段\n\n\t\n第二段\n第三行', summary: '' })).toBe('第一段\n\n第二段\n第三行');
    expect(coverText({ example: '', excerpt: '', summary: '介绍' })).toBe('介绍');
    expect(coverText({ example: '字'.repeat(200), excerpt: '', summary: '' })).toBe(`${'字'.repeat(200)}…`);
  });

  test('字越少字号越大，换行多的按长的算', () => {
    expect(['先说结论，再说为什么', '字'.repeat(30), '字'.repeat(80), '字'.repeat(150)].map(coverSize)).toEqual(['xl', 'l', 'm', 's']);
    expect(coverSize('一\n二\n三\n四\n五\n六\n七\n八\n九\n十\n一\n二\n三\n四\n五\n六')).toBe('s');
    expect(coverSize('a'.repeat(32))).toBe('xl');
  });

  test('比例有上下限；颜色固定，和前面三张不重复，选过底色的照选的来', () => {
    expect([clampRatio(0.2), clampRatio(1), clampRatio(5)]).toEqual([MIN_RATIO, 1, MAX_RATIO]);
    const paints = paintsOf(Array(12).fill({ id: '同一个编号', paint: null }));
    paints.forEach((p, i) => expect(paints.slice(Math.max(0, i - 3), i)).not.toContain(p));
    // 选过的用选的，旁边没选过的避开它（#158）
    const [plain] = paintsOf([{ id: 'a', paint: null }]);
    const near = paintsOf([{ id: 'x', paint: plain }, { id: 'y', paint: plain }, { id: 'a', paint: null }]);
    expect(near.slice(0, 2)).toEqual([plain, plain]);
    expect(near[2]).not.toBe(plain);
  });

  test('深图压深配白字，浅图提亮配深字，透明的当白底', () => {
    expect(toneOf([200, 40, 60, 255])).toEqual({ dark: true, color: '90 18 27' });
    expect(toneOf([240, 240, 230, 255])).toEqual({ dark: false, color: '251 251 248' });
    expect(toneOf([0, 0, 0, 0])).toEqual({ dark: false, color: '255 255 255' });
  });
});
