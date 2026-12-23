// AI News 速读与更多资讯：首尾循环翻页、重点句式加粗、纯净摘要、分类快筛与来源清洗。
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { NewsEvent } from './api';
import { NewsDeck } from './NewsDeck';
import { cleanSource, keepModelNbsp, pureSummary, splitHeadline } from './newsKind';

const make = (n: number, over: Partial<NewsEvent> = {}): NewsEvent => ({
  id: `n${n}`,
  title: `第${n}条`,
  summary: `摘要${n}。`,
  source: 'IT之家（网页）',
  aihot: `https://aihot.news/items/n${n}`,
  original: `https://example.com/${n}`,
  publishedAt: '2026-12-21T06:17:00.000Z',
  category: 'ai-models',
  score: 90 - n,
  reason: '',
  story: null,
  more: 0,
  ...over,
});
const many = (count: number) => Array.from({ length: count }, (_, i) => make(i + 1));
const deckRegion = () => screen.getByRole('region', { name: '速读' });
const activeHeading = () => within(deckRegion()).getByRole('heading').textContent;
const dotsState = () => [...deckRegion().querySelectorAll('.v4-deck-active .v4-deck-dot-btn')].map(d => (d.classList.contains('active') ? 'A' : d.classList.contains('passed') ? 'P' : '-')).join(' ');
const queueButtons = () => within(screen.getByRole('list', { name: '先看这几条' })).getAllByRole('button');
const press = (key: string, init = {}, target: Element | Window = window) => fireEvent.keyDown(target, { key, ...init });

afterEach(cleanup);

describe('速读循环牌组', () => {
  test('点击目录与进度点切牌：进度点与已看状态同步更新', () => {
    render(<NewsDeck items={many(5)} />);
    expect(dotsState()).toBe('A - - - -');
    fireEvent.click(queueButtons()[3]);
    expect([activeHeading(), dotsState()]).toEqual(['第4条', 'P P P A -']);
    expect(within(deckRegion()).getByText('04 / 05')).toBeTruthy();

    fireEvent.click(within(deckRegion()).getByRole('button', { name: '第 2 条' }));
    expect([activeHeading(), dotsState()]).toEqual(['第2条', 'P A - - -']);
    expect(queueButtons().map(b => b.className)).toEqual(['seen', '', '', 'seen', '']);
  });

  test('首尾无缝循环：到最后一条点下一条切回第 1 条，在第 1 条点上一条切到最后一条', () => {
    render(<NewsDeck items={many(12)} />);
    expect(activeHeading()).toBe('第1条');
    fireEvent.click(within(deckRegion()).getByRole('button', { name: '上一条' }));
    expect(activeHeading()).toBe('第10条');
    expect(within(deckRegion()).getByText('10 / 10')).toBeTruthy();

    fireEvent.click(within(deckRegion()).getByRole('button', { name: '下一条' }));
    expect(activeHeading()).toBe('第1条');
    expect(within(deckRegion()).getByText('01 / 10')).toBeTruthy();
  });

  test('键盘翻页后焦点还在新卡片的同一个按钮上，能接着按；焦点在别处不抢', () => {
    render(<><input aria-label="别处" /><NewsDeck items={many(4)} /></>);
    const active = () => document.querySelector('.v4-deck-active')!;
    const inCard = (name: string) => within(active() as HTMLElement).getByRole('button', { name });
    for (const [name, want] of [['下一条', '第2条'], ['下一条', '第3条'], ['上一条', '第2条']]) {
      inCard(name).focus();
      fireEvent.click(document.activeElement!);
      expect(activeHeading()).toBe(want);
      expect(document.activeElement).toBe(inCard(name));
    }
    inCard('第 4 条').focus();
    fireEvent.click(document.activeElement!);
    expect(document.activeElement).toBe(inCard('第 4 条'));
    screen.getByLabelText('别处').focus();
    fireEvent.click(queueButtons()[0]);
    expect(document.activeElement).toBe(screen.getByLabelText('别处'));
  });

  test('左右键循环翻页，焦点在右侧目录里时同步移动；打字和组合键不受影响', () => {
    render(<><input aria-label="别处" /><NewsDeck items={many(3)} /></>);
    press('ArrowRight');
    expect(activeHeading()).toBe('第2条');
    press('ArrowRight', { metaKey: true });
    press('ArrowRight', {}, screen.getByLabelText('别处'));
    expect(activeHeading()).toBe('第2条');

    queueButtons()[1].focus();
    press('ArrowRight', {}, queueButtons()[1]);
    expect(document.activeElement).toBe(queueButtons()[2]);
    press('ArrowRight', {}, queueButtons()[2]);
    expect(document.activeElement).toBe(queueButtons()[0]);
    press('ArrowLeft');
    expect(activeHeading()).toBe('第3条');
  });

  test('主卡只展示纯净新闻摘要与看原文入口，不显示选稿评语和“几个来源在报”', () => {
    render(<NewsDeck items={[make(1, { summary: '发布了新模型。原文给出了评测，读者可据此评估。', reason: '原文给出了评测，读者可据此评估。', story: { url: 'https://aihot.news/story/s1', sources: 15 }, more: 6 })]} />);
    expect(within(deckRegion()).getByText('发布了新模型。')).toBeTruthy();
    expect(within(deckRegion()).queryByText(/读者可据此评估/)).toBeNull();
    expect(within(deckRegion()).queryByText(/来源在报/)).toBeNull();
    expect(within(deckRegion()).getByRole('link', { name: '看原文：第1条' }).getAttribute('href')).toBe('https://example.com/1');
    expect(screen.queryByRole('region', { name: '更多资讯' })).toBeNull();
  });

  test('下半区更多资讯支持按类别筛选、清洗来源后缀，不认识的类别归到其他', () => {
    render(<NewsDeck items={[...many(10), make(11, { category: 'paper', source: 'Anthropic：Research（发表成果 · 网页）' }), make(12, { category: 'constructor', source: 'TechCrunch：AI（RSS）' }), make(13, { category: 'ai-models' })]} />);
    const archive = screen.getByRole('region', { name: '更多资讯' });
    expect(within(archive).getByText('3 条')).toBeTruthy();
    const list = within(archive).getByRole('list');
    expect(within(list).getByText('Anthropic · Research')).toBeTruthy();
    expect(within(list).getByText('TechCrunch · AI')).toBeTruthy();
    // 按给的顺序排，每条的类别对得上
    expect(within(list).getAllByRole('listitem').map(r => [r.querySelector('h3')!.textContent, r.querySelector('.v4-ed-cat')!.textContent])).toEqual([['第11条', '论文'], ['第12条', '其他'], ['第13条', '模型']]);
    expect(within(list).getAllByText('12.21 14:17')).toHaveLength(3);

    fireEvent.click(within(archive).getByRole('button', { name: /论文/ }));
    expect(within(archive).getByText('1 条')).toBeTruthy();
    expect(within(archive).getAllByRole('listitem')).toHaveLength(1);
    expect(within(archive).getByRole('link', { name: '第11条' })).toBeTruthy();
  });
});

describe('排版与数据清洗辅助函数', () => {
  test('splitHeadline 根据句式判断关键信息加粗', () => {
    expect(splitHeadline('OpenAI 发布 GPT-6.2 Cyber，可几乎无需人工介入破解路由器固件')).toEqual({
      lead: 'OpenAI 发布 GPT-6.2 Cyber，',
      sub: '可几乎无需人工介入破解路由器固件',
      key: 'lead',
    });
    expect(splitHeadline('Anthropic 发布报告：内部研究员 AI 智能体支出中位数一年增长约 100 倍')).toEqual({
      lead: 'Anthropic 发布报告：',
      sub: '内部研究员 AI 智能体支出中位数一年增长约 100 倍',
      key: 'sub',
    });
    expect(splitHeadline('vLLM 从第一天起支持 Meta 29.6B 多模态模型')).toEqual({
      lead: 'vLLM 从第一天起支持 Meta\u00a029.6B 多模态模型',
      sub: '',
      key: 'lead',
    });
  });

  test('keepModelNbsp / cleanSource / pureSummary 正常工作', () => {
    expect(keepModelNbsp('Claude Opus 5.6 登顶')).toBe('Claude Opus\u00a05.6 登顶');
    expect(cleanSource('Anthropic：Research（发表成果 · 网页）')).toBe('Anthropic · Research');
    expect(cleanSource('TechCrunch：AI（RSS）')).toBe('TechCrunch · AI');
    expect(pureSummary({ summary: '核心事实。推荐理由。', reason: '推荐理由。' })).toBe('核心事实。');
  });
});
