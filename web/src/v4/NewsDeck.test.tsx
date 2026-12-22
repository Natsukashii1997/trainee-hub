// AI News 速读（issue #142）：翻页、进度条跟着当前位置走、看过的变淡、其余的带类别标签、同一件事的其他报道有入口。
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { NewsEvent } from './api';
import { NewsDeck } from './NewsDeck';
import { phrases } from './newsKind';

const make = (n: number, over: Partial<NewsEvent> = {}): NewsEvent => ({
  id: `n${n}`, title: `第${n}条`, summary: `摘要${n}。`, source: 'IT之家', aihot: `https://aihot.news/items/n${n}`, original: `https://example.com/${n}`,
  publishedAt: '2026-12-21T06:17:00.000Z', category: 'ai-models', score: 90 - n, reason: '', story: null, more: 0, ...over,
});
const many = (count: number) => Array.from({ length: count }, (_, i) => make(i + 1));
const card = () => screen.getByRole('region', { name: '速读' });
const heading = () => within(card()).getByRole('heading').textContent;
const dots = () => [...card().querySelectorAll('.v4-deck-dots i')].map(d => d.className || '-').join(' ');
const queue = () => within(screen.getByRole('list', { name: '先看这几条' })).getAllByRole('button');
const press = (key: string, init = {}, target: Element | Window = window) => fireEvent.keyDown(target, { key, ...init });

afterEach(cleanup);

describe('速读', () => {
  test('进度条只跟当前位置走：点过后面的再回来，亮的格数跟着退回去', () => {
    render(<NewsDeck items={many(5)} />);
    expect(dots()).toBe('on - - - -');
    fireEvent.click(queue()[3]);
    expect([heading(), dots()]).toEqual(['第4条', 'on on on on -']);
    fireEvent.click(queue()[1]);
    expect([heading(), dots()]).toEqual(['第2条', 'on on - - -']);
    expect(within(card()).getByText('2 / 5')).toBeTruthy();
    // 看过哪几条由右边列表表示
    expect(queue().map(b => b.className)).toEqual(['seen', 'seen', '', 'seen', '']);
  });

  test('一条条翻到头：第一条不能再往前，看完有收尾，还能退回来', () => {
    render(<NewsDeck items={many(12)} />);
    expect((within(card()).getByRole('button', { name: '上一条' }) as HTMLButtonElement).disabled).toBe(true);
    for (let i = 0; i < 10; i++) fireEvent.click(within(card()).getByRole('button', { name: '下一条' }));
    expect(heading()).toBe('今天的重点看完了');
    expect(document.activeElement).toBe(within(card()).getByRole('button', { name: '上一条' }));
    expect(within(card()).getByText('还想看的话，下面有另外 2 条。')).toBeTruthy();
    expect(dots()).toBe(Array(10).fill('on').join(' '));
    fireEvent.click(within(card()).getByRole('button', { name: '上一条' }));
    expect(heading()).toBe('第10条');
    for (let i = 0; i < 9; i++) fireEvent.click(within(card()).getByRole('button', { name: '上一条' }));
    expect(document.activeElement).toBe(within(card()).getByRole('button', { name: '下一条' }));
  });

  test('左右键翻页，焦点在列表里就跟着走；打字和组合键不受影响', () => {
    render(<><input aria-label="别处" /><NewsDeck items={many(3)} /></>);
    press('ArrowRight');
    expect(heading()).toBe('第2条');
    press('ArrowRight', { metaKey: true });
    press('ArrowRight', {}, screen.getByLabelText('别处'));
    expect(heading()).toBe('第2条');
    queue()[1].focus();
    press('ArrowRight', {}, queue()[1]);
    expect(document.activeElement).toBe(queue()[2]);
    press('ArrowLeft');
    expect(heading()).toBe('第2条');
  });

  test('推荐理由单独显示，不在摘要里重复；几个来源在报能点去看全部报道', () => {
    render(<NewsDeck items={[make(1, { summary: '发布了。值得看。', reason: '值得看。', story: { url: 'https://aihot.news/story/s1', sources: 15 }, more: 6 })]} />);
    expect(within(card()).getByText('发布了。')).toBeTruthy();
    expect(within(card()).getAllByText('值得看。').length).toBe(1);
    expect(within(card()).getByRole('link', { name: '15 个来源在报' }).getAttribute('href')).toBe('https://aihot.news/story/s1');
    expect(within(card()).getByRole('link', { name: '看原文：第1条' }).getAttribute('href')).toBe('https://example.com/1');
    expect(screen.queryByRole('region', { name: '其余资讯' })).toBeNull();
  });

  test('其余的一行一条，按重要度排，标签写明类别；不认识的类别归到其他', () => {
    render(<NewsDeck items={[...many(10), make(11, { category: 'paper' }), make(12, { category: 'constructor' }), make(13)]} />);
    const rows = within(screen.getByRole('region', { name: '其余资讯' })).getAllByRole('listitem');
    expect(rows[0].querySelector('a')!.title).toBe('IT之家 · 12.21 14:17');
    expect(rows.map(r => [r.querySelector('a')!.textContent, r.querySelector('span')!.textContent])).toEqual([['第11条', '论文'], ['第12条', '其他'], ['第13条', '模型']]);
  });
});

test('标题断行不改字：型号里的空格换成不断行空格，其余原样', () => {
  render(<p data-testid="t">{phrases('Claude Opus 5.6 登顶《AI 榜》，成本不到一半')}</p>);
  const t = screen.getByTestId('t');
  expect(t.textContent!.replace(/\u00a0/g, ' ')).toBe('Claude Opus 5.6 登顶《AI 榜》，成本不到一半');
  expect(t.textContent).toContain('Opus\u00a05.6');
  expect(t.innerHTML).not.toMatch(/《<wbr>|<wbr>[》，]/);
});
