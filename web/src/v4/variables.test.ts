import { describe, expect, test } from 'vitest';
import { coverText } from './cover';
import { markBlanks } from './variables';

const blank = (at: number, text: string, name: string, multiline = false) => ({ at, text, name, multiline });

describe('占位换成空（issue #176）', () => {
  test('按位置换，同样写法的两处各有各的名字，别的字不动', () => {
    const got = markBlanks('XX公司的XX产品', { tags: [], blanks: [blank(5, 'XX', '产品名'), blank(0, 'XX', '公司名', true)] }, 't', 100)!;
    expect(got).toEqual({ before: 'XX公司的XX产品', after: '{{公司名 | textarea}}公司的{{产品名}}产品', notes: ['「XX」换成 公司名', '「XX」换成 产品名'], taskId: 't' });
  });
  test('前面去掉过几个字，位置跟着挪；对不上的、换完太长的不换', () => {
    expect(markBlanks('看XX', { tags: [], blanks: [blank(1, 'XX', '旧的'), blank(5, 'XX', '天数')] }, 't', 100, 4)!.after).toBe('看{{天数}}');
    expect(markBlanks('看XX', { tags: [], blanks: [blank(0, 'XX', '天数')] }, 't', 100)).toBeNull();
    expect(markBlanks('看XX', { tags: [], blanks: [blank(1, 'XX', '天数')] }, 't', 5)).toBeNull();
    expect(markBlanks('看XX', { tags: [] }, 't', 100)).toBeNull();
  });
  test('卡片上只看名字，不看类型', () => {
    expect(coverText({ example: '', excerpt: '原文：{{ 回复 | textarea:required }}，{{语气 | select:正式,随意}}', summary: '' })).toBe('原文：{{回复}}，{{语气}}');
  });
});
