// 正文渲染（知识库和问答共用）：编号照原文，小数不当列表，对不上的链接只留文字；表格一格不丢，不放行标签、图片请求和危险链接
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, test } from 'vitest';
import { extractHeadings, Markdown } from './Markdown';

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

describe('列表套列表（issue #188）', () => {
  /** 浏览器里每条前面显示的号：圆点写「·」，编号按 start 和 value 数 */
  const marks = (list: Element): unknown[] => {
    let no = (list as HTMLOListElement).start - 1;
    return [...list.children].map(li => {
      no = li.hasAttribute('value') ? (li as HTMLLIElement).value : no + 1;
      const kids = [...li.children].filter(x => /^[UO]L$/.test(x.tagName));
      const text = [...li.childNodes].filter(x => !kids.includes(x as Element)).map(x => x.textContent).join('');
      return [list.tagName === 'UL' ? '·' : no, text, ...kids.map(marks)];
    });
  };
  const first = (text: string) => marks(draw(text).querySelector('ul, ol')!);

  test('编号里套编号：子步骤自己从头数，后面的步骤号不错位', () => {
    const text = '1. 先对齐目标\n   1. 问清楚谁用\n   2. 问清楚期限\n2. 再拆动作\n3. 复盘';
    expect(first(text)).toEqual([[1, '先对齐目标', [[1, '问清楚谁用'], [2, '问清楚期限']]], [2, '再拆动作'], [3, '复盘']]);
  });

  test('圆点和编号互相套、连着退两层，层次都照原文', () => {
    expect(first('- 甲\n  1. 一\n     - 细节\n  2. 二\n- 乙')).toEqual([['·', '甲', [[1, '一', [['·', '细节']]], [2, '二']]], ['·', '乙']]);
    expect(first('1. 甲\n  - 细节\n    - 更细\n2. 乙')).toEqual([[1, '甲', [['·', '细节', [['·', '更细']]]]], [2, '乙']]);
  });

  test('原文跳着编号的照原文；全写「1.」的按顺序排', () => {
    expect(first('1. 甲\n2. 乙\n5. 戊\n6. 己')).toEqual([[1, '甲'], [2, '乙'], [5, '戊'], [6, '己']]);
    expect(first('1. 甲\n1. 乙\n1. 丙')).toEqual([[1, '甲'], [2, '乙'], [3, '丙']]);
  });
});

test('单独一行「---」画成分隔线，「- - -」也是', () => {
  const box = draw('- 甲\n- - -\n上面\n---\n下面');
  expect([box.querySelectorAll('hr').length, box.querySelectorAll('li').length, ...[...box.querySelectorAll('p')].map(x => x.textContent)]).toEqual([2, 1, '上面', '下面']);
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

  test('一行特别宽的畸形表格不会撑出几十万个格子，内容还在', () => {
    const box = draw(`|a|\n|-|\n|${'x|'.repeat(800)}\n${'|y|\n'.repeat(400)}`);
    expect(box.querySelectorAll('td').length).toBe(1200);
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

test('斜体只认整行；算式里的乘号一个不少', () => {
  expect([...draw('*先看目标，再动手。*\n\n- *注：只看这周*').querySelectorAll('em')].map(e => e.textContent)).toEqual(['先看目标，再动手。', '注：只看这周']);
  for (const text of ['GMV=流量*转化率*客单价', '提成=单价*1.2，奖金=数量*系数', '（单价*数量）*系数*（1-折扣）', '5*3*2 等于 30', 'a * b * c', '流量*转化率*', '*流量*转化率']) {
    const box = draw(text);
    expect([box.querySelector('em'), box.textContent]).toEqual([null, text]);
  }
});

test('打码和乘方里的双星号照原样；加粗挨着中文也认', () => {
  for (const text of ['张**、李**', '电话 138****1234，139****5678', 'a**2 + b**2', '(x)**2+(y)**2']) {
    const box = draw(text);
    expect([box.querySelector('strong'), box.textContent]).toEqual([null, text]);
  }
  expect([...draw('先看**目标：**再看**2 个**动作，v**2.0**版').querySelectorAll('strong')].map(x => x.textContent)).toEqual(['目标：', '2 个', '2.0']);
});

describe('代码（issue #188）', () => {
  test('写在一行里的三个反引号是行内代码，后面的正文照常', () => {
    const box = draw('安装：\n```npm install```\n然后重启。\n\n**第二步**');
    expect([box.querySelector('pre'), box.querySelector('code')!.textContent, box.querySelector('strong')!.textContent]).toEqual([null, 'npm install', '第二步']);
    expect(box.querySelector('p')!.textContent).toBe('安装：\nnpm install\n然后重启。');
  });

  test('四个反引号里套着三个的，里面照原样，收尾后的正文照常', () => {
    const box = draw('````md\n```js\nlet a = 1\n```\n````\n后面的话');
    expect([...box.children].map(x => [x.tagName, x.textContent])).toEqual([['PRE', '```js\nlet a = 1\n```'], ['P', '后面的话']]);
  });

  test('代码里夹着反引号也一个字不少', () => {
    for (const [text, code] of [
      ['```echo `date` > a.txt```', 'echo `date` > a.txt'],
      ['```SELECT * FROM `user`;```', 'SELECT * FROM `user`;'],
      ['运行 ```git log --format=`x` -n1``` 就行', 'git log --format=`x` -n1'],
      ['写成 ```a``b```', 'a``b'],
    ]) expect(draw(text).querySelector('code')!.textContent).toBe(code);
    // 开头结尾个数对不上的，多出来的照原样显示
    for (const text of ['```a``', '``a```', '````a```', '`a``']) expect(draw(`前 ${text} 后`).textContent!.match(/a/g)).toHaveLength(1);
  });

  test('两个反引号里能写一个反引号', () => {
    expect(draw('用 `` a`b `` 表示').querySelector('code')!.textContent).toBe('a`b');
  });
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

  test('网址里成对的括号算在里面；后半截是中文的认不全，就不做成链接', () => {
    const url = 'https://zh.wikipedia.org/wiki/A_(b)';
    expect(draw(`见 ${url}。`).querySelector('a')!.getAttribute('href')).toBe(url);
    expect(draw(`[词条](${url})`).querySelector('a')!.getAttribute('href')).toBe(url);
    const text = '在 https://example.com/知识/目标 里';
    expect([draw(text).querySelector('a'), draw(text).textContent]).toEqual([null, text]);
    expect(draw('见https://example.com/a的说明').querySelector('a')!.getAttribute('href')).toBe('https://example.com/a');
  });
});

test('目录提取：跳过代码块里的 #，剥掉行内标记，并与锚点 id 一一对应', () => {
  const md = '## **第一步** `目标`\n正文\n```\n## 不是标题\n```\n### 见 [[复盘]] 细则\n## 收尾';
  const toc = extractHeadings(md, 'kb');
  expect(toc).toEqual([
    { id: 'kb-0', level: 2, text: '第一步 目标' },
    { id: 'kb-1', level: 3, text: '见 复盘 细则' },
    { id: 'kb-2', level: 2, text: '收尾' },
  ]);
  const { container } = render(<MemoryRouter><Markdown text={md} anchorPrefix="kb" /></MemoryRouter>);
  expect([...container.querySelectorAll('h2, h3')].map(h => h.id)).toEqual(['kb-0', 'kb-1', 'kb-2']);
});

test('目录提取：跳过含 # 开头的 Markdown 表格与带括号链接，与渲染锚点严格同源', () => {
  const md = [
    '# 序号 | 说明',
    '--- | ---',
    '1 | 第一条',
    '## 表格里的假标题 | 仍是表格行',
    '',
    '## 真实章节 [参考](https://example.com/a_(b))',
    '### 细节',
  ].join('\n');
  expect(extractHeadings(md, 'kb')).toEqual([
    { id: 'kb-0', level: 2, text: '真实章节 参考' },
    { id: 'kb-1', level: 3, text: '细节' },
  ]);
  const { container } = render(<MemoryRouter><Markdown text={md} anchorPrefix="kb" /></MemoryRouter>);
  expect([...container.querySelectorAll('h2, h3')].map(h => h.id)).toEqual(['kb-0', 'kb-1']);
});
