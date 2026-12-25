// 按序号拆 Prompt：各种写法、一条里自己带步骤、有歧义时给别的拆法
import { describe, expect, test } from 'vitest';
import { looksLikeBatch, roughTitle, splitWays } from './splitPrompts';

const contents = (text: string, way = 0) => splitWays(text)[way]?.parts.map(p => p.content);
const titles = (text: string) => splitWays(text)[0]?.parts.map(p => p.title);

describe('认得出常见的序号写法', () => {
  test.each([
    ['1. ', '2. ', '3. '], ['1、', '2、', '3、'], ['1) ', '2) ', '3) '], ['（1）', '（2）', '（3）'], ['①', '②', '③'], ['一、', '二、', '三、'],
    ['第1条：', '第2条：', '第3条：'], ['第一条 ', '第二条 ', '第三条 '], ['Prompt 1: ', 'Prompt 2: ', 'Prompt 3: '], ['提示词1：', '提示词2：', '提示词3：'], ['1️⃣ ', '2️⃣ ', '3️⃣ '],
    ['１．', '２．', '３．'], ['1\t', '2\t', '3\t'], ['1\n', '2\n', '3\n'], ['【1】', '【2】', '【3】'], ['1. ', '1. ', '1. '],
  ])('%j', (a, b, c) => {
    expect(contents(`${a}写周报\n${b}改简历\n${c}查资料`)).toEqual(['写周报', '改简历', '查资料']);
  });
  test('过了十条、中间跳了号、两位数的中文数字', () => {
    expect(contents(Array.from({ length: 12 }, (_, i) => `${i + 1}. 第${i + 1}句`).join('\n'))).toHaveLength(12);
    expect(contents('1. 甲\n2. 乙\n4. 丁\n5. 戊')).toEqual(['甲', '乙', '丁', '戊']);
    expect(contents('九、甲\n十、乙\n十一、丙\n十二、丁')).toEqual(['甲', '乙', '丙', '丁']);
  });
  test('小数、年份、时间不是序号', () => {
    expect(splitWays('1.5 倍行距\n2.5 倍行距')).toEqual([]);
    expect(splitWays('2025. 年总结\n2026. 年计划')).toEqual([]);
    expect(splitWays('你是编辑。\n把下面的话改短。')).toEqual([]);
    expect(splitWays('1. 只有一条')).toEqual([]);
  });
});

describe('正文原样留着', () => {
  test('多行、空行、变量都在；去掉条目之间的分隔线和跟着序号的缩进', () => {
    expect(contents('1. 写周报：{{本周}}\n\n   分三段。\n     - 数字要准\n\n---\n\n2. 改简历\n')).toEqual(['写周报：{{本周}}\n\n分三段。\n  - 数字要准', '改简历']);
  });
  test('整条包在代码块里的去掉围栏，代码块里的编号不拆', () => {
    expect(contents('1.\n```\n你是编辑。\n1. 先读\n2. 再改\n```\n2.\n```text\n你是译者。\n```')).toEqual(['你是编辑。\n1. 先读\n2. 再改', '你是译者。']);
  });
  test('Windows 换行', () => expect(contents('1. 甲\r\n乙\r\n2. 丙')).toEqual(['甲\n乙', '丙']));
  test('序号前面的话不录，单独交代', () => {
    const [way] = splitWays('我常用的几条：\n1. 甲\n2. 乙');
    expect([way.before, way.parts.length]).toEqual(['我常用的几条：', 2]);
  });
});

describe('标题', () => {
  test('明确写成标题的取出来，不留在正文里', () => {
    expect(splitWays('## 1. 周报助手\n你是秘书。\n## 2. 简历助手\n你是 HR。')[0].parts).toEqual([
      { lead: '## 1. 周报助手\n', title: '周报助手', content: '你是秘书。' }, { lead: '## 2. 简历助手\n', title: '简历助手', content: '你是 HR。' }]);
    expect(titles('**1. 周报助手**\n你是秘书。\n**2. 简历助手**\n你是 HR。')).toEqual(['周报助手', '简历助手']);
    expect(titles('1. **周报助手**：你是秘书。\n2. 【简历助手】\n你是 HR。\n3. **诗人：**写诗')).toEqual(['周报助手', '简历助手', '诗人']);
    expect(splitWays('**1. 周报助手**：你是**秘书**。\n**2.** **简历助手**：你是 HR。')[0].parts.map(p => [p.title, p.content])).toEqual([['周报助手', '你是**秘书**。'], ['简历助手', '你是 HR。']]);
  });
  test('加粗、【】后面直接跟着字的是正文，不切走', () => {
    for (const line of ['你是一名**资深编辑**，把下面的话改短。', '**只用中文**回答下面的问题：{{问题}}', '【{{产品名}}】的卖点有哪些？', '**{{产品名}}**：写三句介绍', '__init__ 是什么，解释给新人', '【简历助手】你是 HR。']) {
      for (const no of ['1. ', '**1.** ', '**Prompt 1：** ', '__1.__ ', '（1）']) {
        const [way] = splitWays(`${no}${line}\n${no.replace('1', '2')}改简历`);
        expect([no, way.parts[0].title, way.parts[0].content]).toEqual([no, '', line]);
      }
    }
    expect(splitWays('**1. 只用中文**回答：{{问题}}\n**2. 只用英文**回答：{{问题}}')[0].parts.map(p => [p.title, p.content])).toEqual([['', '**只用中文**回答：{{问题}}'], ['', '**只用英文**回答：{{问题}}']]);
  });
  test('每条都一样的「角色：」是正文的格式，不当名字', () => {
    expect(splitWays('1. **角色**：编辑\n任务：改稿\n2. **角色**：秘书\n任务：写周报')[0].parts.map(p => [p.title, p.content])).toEqual([['', '**角色**：编辑\n任务：改稿'], ['', '**角色**：秘书\n任务：写周报']]);
  });
  test('分不清是名字还是第一句的，留在正文里，一个字不少', () => {
    expect(splitWays('1. 你是一名资深编辑\n改写下面的文章\n2. 周报助手\n你是秘书')[0].parts.map(p => [p.title, p.content])).toEqual([
      ['', '你是一名资深编辑\n改写下面的文章'], ['', '周报助手\n你是秘书']]);
  });
  test('只有一行标题、没有正文的，这行就是正文', () => {
    expect(splitWays('1. **写一首诗**\n2. **写一封信**')[0].parts.map(p => p.content)).toEqual(['**写一首诗**', '**写一封信**']);
  });
  test('先顶上的标题取第一行的前半句', () => {
    expect(roughTitle('你是一名资深编辑，改写下面的文章')).toBe('你是一名资深编辑');
    expect(roughTitle('## 角色\n编辑')).toBe('角色');
  });
});

describe('一条里自己带步骤', () => {
  const inner = '你是秘书。\n1. 先列事项\n2. 再排先后\n3. 最后润色';
  test('步骤重新从 1 数的不拆', () => {
    expect(contents(`1. ${inner}\n2. ${inner}\n3. ${inner}\n4. 改简历`)).toEqual([inner, inner, inner, '改简历']);
  });
  test('步骤的末尾正好接得上外层的下一个', () => {
    expect(contents(`1. 甲\n2. 乙\n1. 读\n2. 写\n3. ${inner}\n4. 丁`)).toEqual(['甲', '乙\n1. 读\n2. 写', inner, '丁']);
    expect(contents('1. 甲\n1. 读\n\n2. 乙\n1. 读\n2. 写\n\n3. 丙')).toEqual(['甲\n1. 读', '乙\n1. 读\n2. 写', '丙']);
  });
  test('两种读法都通的，两种都给', () => {
    expect(splitWays('1. 甲\n2. 乙\n1. 读\n2. 写\n3. 改').map(w => w.parts.length)).toEqual([3, 5, 2]);
  });
  test('明显不如第一种的读法不拿出来', () => {
    expect(splitWays('1. 甲\n\n2. 乙\n1. 读\n2. 写\n3. 改\n\n3. 丙').map(w => w.label)).toEqual(['按「1.」拆成 3 条', '按「1.」拆成 6 条']);
  });
  test('条目之间都空一行的，没空行的编号算步骤', () => {
    expect(contents('1. 甲\n\n2. 乙\n1. 读\n2. 写\n3. 改')).toEqual(['甲', '乙\n1. 读\n2. 写\n3. 改']);
  });
  test('步骤缩进了，或者用别的写法', () => {
    expect(contents('1. 甲\n  1. 读\n  2. 写\n2. 乙')).toEqual(['甲\n1. 读\n2. 写', '乙']);
    expect(contents('一、甲\n1. 读\n2. 写\n二、乙\n1. 听\n2. 说')).toEqual(['甲\n1. 读\n2. 写', '乙\n1. 听\n2. 说']);
    expect(contents('Prompt 1：甲\n一、读\n二、写\nPrompt 2：乙')).toEqual(['甲\n一、读\n二、写', '乙']);
  });
  test('分了大类、每类里重新编号的，给出另一种拆法', () => {
    const ways = splitWays('一、写作\n1. 甲\n2. 乙\n二、数据\n1. 丙\n2. 丁\n3. 戊');
    expect(ways.map(w => w.label)).toEqual(['按「一、」拆成 2 条', '按「1.」拆成 3 条', '按「1.」拆成 5 条', '按「1.」拆成 2 条']);
  });
});

test('只有开头就是序号的才主动提示', () => {
  expect(looksLikeBatch('1. 甲\n2. 乙\n3. 丙')).toBe(3);
  expect(looksLikeBatch('你是秘书。\n1. 先列事项\n2. 再排先后')).toBe(0);
});
