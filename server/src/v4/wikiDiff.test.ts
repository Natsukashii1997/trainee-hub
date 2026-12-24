// 页面和原文逐句对照（wikiDiff.ts）：哪些句子出自已经改掉、删掉的旧说法。
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { drawnFrom, finder, liveOf, marksOf, trace } from './wikiDiff.ts';

const look = (page: string, removed: string[], live: string[], cut = false) => trace({ title: '', content: page }, removed.flatMap(marksOf), liveOf(live.map(content => ({ title: '', content }))), cut);

describe('逐句对照', () => {
  test('差的是数字就算旧说法，哪怕其余的字一样；改过来就没有了', () => {
    const [was, now] = [['**价格**：2000 元'], ['**价格**：1000 元\n先测评再签合同。']];
    assert.deepEqual(look('一份价格 2000 元。先测评再签合同。', was, now).gone, ['一份价格 2000 元']);
    assert.deepEqual(look('一份价格 1000 元。先测评再签合同。', was, now).gone, []);
  });

  test('原文只是换了措辞，页面还是老措辞：不算旧说法。只删没加时，差一点的是另一条记录', () => {
    const [page, was, now] = ['甲班的学生先到前台登记再上课', ['甲班的学生先到前台登记再上课'], ['乙班的学生先到前台登记再上课']];
    assert.deepEqual(look(page, was, now).gone, []);
    assert.deepEqual(look(page, was, now, true).gone, [page]);
  });

  test('讲某条记录的话，只跟这条记录现在的原文比；写着它改掉的数字的，字不像也认得出', () => {
    const now = [{ title: '产品表', content: '### 甲产品\n**状态**：已停售\n**价格**：1000 元\n### 丙产品\n**状态**：在售\n**价格**：2000 元' }];
    const removed = marksOf('### 甲产品\n**状态**：在售\n**价格**：2000 元').slice(1);
    const look2 = (title: string, content: string) => trace({ title, content }, removed, liveOf(now)).gone;
    assert.deepEqual(look2('甲产品', '目前状态：在售。'), ['目前状态：在售']);
    assert.deepEqual(look2('丙产品', '目前状态：在售。'), []);
    assert.deepEqual(look2('甲产品', '全学期一对一辅导加每周答疑每份只要 2000 元。'), ['全学期一对一辅导加每周答疑每份只要 2000 元']);
    assert.deepEqual(look2('产品一览', '甲产品 2000 元，丙产品 2000 元。'), ['甲产品 2000 元']);
  });

  test('找不到出处的句子多半是换了说法，要保住；大半都作废时不用', () => {
    const mixed = look('退费三天内到账。另外提醒家长看邮件。', ['发票先作废'], ['退费三天内到账']);
    assert.ok(mixed.keep.has('邮件') && mixed.share === 0);
    const dead = look('退费三天内到账。另外提醒家长看邮件。', ['退费三天内到账'], ['发票先作废']);
    assert.deepEqual([dead.share, dead.keep.size], [1, 0]);
  });

  test('有多少出自一批文字：几乎原样的才算', () => {
    assert.equal(drawnFrom('退费三天内到账。', finder(['退费三天内到账'])), 1);
    assert.equal(drawnFrom('退费三天内到账。', finder(['请假提前一天说'])), 0);
  });
});
