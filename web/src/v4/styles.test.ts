// 样式刻度（#206）：字号、圆角只用定好的几档，用到的 --v4-* 变量都要有定义。
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = ['v4.css', 'pages.css'].map(f => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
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
