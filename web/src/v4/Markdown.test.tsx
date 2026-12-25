// 正文渲染（知识库和问答共用）：编号照原文，小数不当列表，对不上的链接只留文字；表格一格不丢，不放行标签、图片请求和危险链接
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, test } from 'vitest';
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

test('子列表照原文缩进；单独一行「---」画成分隔线', () => {
  const box = draw('- 甲\n  - 细节\n- 乙\n\n上面\n---\n下面');
  expect([...box.querySelectorAll('li')].map(x => [x.textContent, x.style.marginLeft])).toEqual([['甲', ''], ['细节', '22px'], ['乙', '']]);
  expect([box.querySelectorAll('hr').length, ...[...box.querySelectorAll('p')].map(x => x.textContent)]).toEqual([1, '上面', '下面']);
});

describe('表格（issue #188）', () => {
  /** 画出来的每一行每一格的文字，第一行是表头 */
  const grid = (text: string) => [...draw(text).querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent));

  test('表头和正文分开；两头的竖线可有可无；前后的段落照常', () => {
    const box = draw('先看这张表：\n| 阶段 | 目标 |\n| --- | --- |\n| 第一周 | 摸清流程 |\n\n再往下。');
    expect([...box.querySelectorAll('thead th')].map(x => x.textContent)).toEqual(['阶段', '目标']);
    expect([...box.querySelectorAll('tbody td')].map(x => x.textContent)).toEqual(['第一周', '摸清流程']);
    expect([...box.querySelectorAll('p')].map(x => x.textContent)).toEqual(['先看这张表：', '再往下。']);
    expect(grid('阶段 | 目标\n--- | ---\n第一周 | 摸清流程')).toEqual([['阶段', '目标'], ['第一周', '摸清流程']]);
  });

  test('转义的竖线留在格子里，代码里的也一样；空格子占住位置', () => {
    expect(grid('| 写法 | 说明 | 备注 |\n|---|---|---|\n| a \\| b | `x \\| y` | |\n| | 只有中间 | |')).toEqual([
      ['写法', '说明', '备注'], ['a | b', 'x | y', ''], ['', '只有中间', ''],
    ]);
  });

  test('格子里的链接、加粗能用；对齐照分隔行', () => {
    const box = draw('| 资料 | 数量 |\n| :-- | --: |\n| [手册](https://example.com/a) | **3** |');
    expect(box.querySelector('td a')!.getAttribute('href')).toBe('https://example.com/a');
    expect(box.querySelector('td strong')!.textContent).toBe('3');
    expect([...box.querySelectorAll('td')].map(x => x.style.textAlign)).toEqual(['', 'right']);
  });

  test('格子数对不上时不丢内容：少的补空，多的另起一列', () => {
    expect(grid('| 甲 | 乙 |\n|---|---|\n| 1 |\n| 1 | 2 | 3 |')).toEqual([['甲', '乙', ''], ['1', '', ''], ['1', '2', '3']]);
  });

  test('没有开头竖线的表格，第一格写着「1. 」也还是表格的一行', () => {
    expect(grid('步骤 | 说明\n--- | ---\n1. 先看 | 目标\n2. 再做 | 动作')).toEqual([['步骤', '说明'], ['1. 先看', '目标'], ['2. 再做', '动作']]);
  });

  test('没有竖线的一行不算表格；只有竖线没有分隔行的是普通文字', () => {
    const box = draw('| 甲 |\n|---|\n| 1 |\n表格后面的话');
    expect([box.querySelectorAll('tbody tr').length, box.querySelector('p')!.textContent]).toEqual([1, '表格后面的话']);
    for (const text of ['左 | 右', '标题\n---', '代码块里：\n```\n| a | b |\n|---|---|\n```']) expect(draw(text).querySelector('table')).toBeNull();
  });
});

test('斜体：整句的星号不露出来；算式、列表、加粗里的星号不受影响', () => {
  const box = draw('*先看目标，再动手。*\n\n- 只有*这里*是');
  expect([...box.querySelectorAll('em')].map(e => e.textContent)).toEqual(['先看目标，再动手。', '这里']);
  expect(box.textContent).not.toContain('*');
  for (const text of ['5*3*2 等于 30', '* 没有配对', 'a * b * c']) expect(draw(`见：${text}`).querySelector('em')).toBeNull();
  expect(draw('**重点**和*提醒*').innerHTML).toContain('<strong>重点</strong>和<em>提醒</em>');
});

describe('外来内容一律当数据（issue #188）', () => {
  test('标签原样显示成文字，表格里也是', () => {
    const text = '<img src=x onerror=alert(1)><script>alert(1)</script>';
    const box = draw(`${text}\n\n| ${text} |\n|---|\n| ${text} |`);
    expect(box.querySelector('img, script')).toBeNull();
    expect([box.querySelector('p')!.textContent, box.querySelector('td')!.textContent]).toEqual([text, text]);
  });

  test('图片不去请求，换成能点开的链接', () => {
    const box = draw('![流程图](https://example.com/a.png)');
    expect(box.querySelector('img')).toBeNull();
    expect([box.textContent, box.querySelector('a')!.getAttribute('href')]).toEqual(['图片：流程图', 'https://example.com/a.png']);
  });

  test('不是 http(s) 的地址不变成链接', () => {
    for (const text of ['[点我](javascript:alert(1))', '[点我](data:text/html,x)', '![图](javascript:alert(1))', '[点我](//example.com)', 'javascript:alert(1)']) {
      const box = draw(text);
      expect([box.querySelector('a, img'), box.textContent]).toEqual([null, text]);
    }
  });

  test('直接写出来的网址能点，后面的标点不算进去', () => {
    const box = draw('见 https://example.com/wiki/a?b=1，或（https://example.com/c）。');
    expect([...box.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href'), a.rel])).toEqual([
      ['https://example.com/wiki/a?b=1', 'https://example.com/wiki/a?b=1', 'noreferrer'], ['https://example.com/c', 'https://example.com/c', 'noreferrer'],
    ]);
    expect(box.textContent).toBe('见 https://example.com/wiki/a?b=1，或（https://example.com/c）。');
    expect(draw('`https://example.com`').querySelector('a')).toBeNull();
  });
});
