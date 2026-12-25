import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blanksOf, holderList, holdersOf } from './blanks.ts';

test('明摆着的占位都找得到（#176）', () => {
  const found = (s: string) => holdersOf(s).map(h => h.text);
  assert.deepEqual(found('最近XX天，xxx 公司，××产品，____ 元，[城市]，【产品名】，<行业>，{预算}，${name}，（在此粘贴原文）'),
    ['XX', 'xxx', '××', '____', '[城市]', '【产品名】', '<行业>', '{预算}', '${name}', '（在此粘贴原文）']);
  assert.deepEqual(found('不要只考虑直接效果。继续推演它的二阶、三阶影响（尤其是成本）。'), []);
});

test('变量、链接、清单的勾、英文单词、HTML 和 JSON 不算', () => {
  assert.deepEqual(holdersOf('{{城市}} [文档](https://a.b) - [x] 完成 XXL MAXX <div> {"a": 1} **__init__**'), []);
});

test('清单带上前后的字；没名字、名字不能用的不要', () => {
  assert.equal(holderList('看最近XX天的\n[范围]'), '1. 看最近〔XX〕天的 [范围]\n2. 看最近XX天的 〔[范围]〕');
  assert.deepEqual(blanksOf([{ no: 1, name: ' 天数 ', multiline: true }, { no: 2, name: 'a|b' }, { no: 3, name: '多的' }], '看XX天的[范围]'), [{ at: 1, text: 'XX', name: '天数', multiline: true }]);
  assert.deepEqual(blanksOf('坏的', '看XX天'), []);
});
