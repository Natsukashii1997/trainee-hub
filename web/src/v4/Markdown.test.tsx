// 知识库正文渲染：编号照原文，小数不当列表，对不上的链接只留文字
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, test } from 'vitest';
import { Markdown } from './Markdown';

afterEach(cleanup);
const draw = (text: string) => render(<MemoryRouter><Markdown text={text} /></MemoryRouter>).container.querySelector('.v4-md')!;

test('隔着空行或子列表的编号接着原文的号', () => {
  expect([...draw('1. 甲\n\n2. 乙\n- 细节\n3. 丙').querySelectorAll('ol')].map(o => [o.start, o.textContent])).toEqual([[1, '甲'], [2, '乙'], [3, '丙']]);
});

test('小数、「3、4 月」开头的句子原样显示；「3、」开头的步骤还是列表', () => {
  for (const text of ['3.14 是圆周率', '3、4 月都行']) {
    const box = draw(text);
    expect([box.querySelector('ol'), box.textContent]).toEqual([null, text]);
  }
  expect(draw('3、检查').querySelector('ol')!.start).toBe(3);
});

test('加粗里的页面链接能点', () => {
  const { container } = render(<MemoryRouter><Markdown text="**见 [[甲]]**" links={{ 甲: 'p1' }} /></MemoryRouter>);
  expect(container.querySelector('strong a')!.getAttribute('href')).toBe('/v4/knowledge/p1');
});

test('名字和对象自带属性相同时不会变成链接', () => {
  const box = draw('见 [[constructor]]');
  expect([box.querySelector('a'), box.textContent]).toEqual([null, '见 constructor']);
});

test('没有闭合的代码块也能画完', () => {
  expect(draw('```\n**不加粗**').querySelector('pre')!.textContent).toBe('**不加粗**');
});
