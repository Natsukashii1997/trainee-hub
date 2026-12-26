// 精选列表：取什么、每条显示什么、换渠道、清空、空着、被拒时怎么办。谁能进来看在 Qa.test.tsx 里管。
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CoachRecord } from './api';
import { FeaturedList } from './Featured';
import { useV4, V4Provider } from './session';

const at = '2026-12-24T03:00:00Z';
const record = (over: Partial<CoachRecord> = {}): CoachRecord => ({
  id: 'c1', question: '目标怎么写？', answer: '写成能判断的话。', sources: [{ title: '目标写法', url: 'https://example.com/a' }], askerName: '宋词', askerId: 'asker-song', threadId: 'thread-goal', askedAt: at, answeredAt: at,
  channel: 'group', delivery: 'sent', approvedAt: '2026-12-24T05:30:00Z', reactions: ['HEART'], model: 'claude-opus-5-6', effort: 'high', modelConfigured: false, elapsedMs: 12300, revision: 'r', private: false, recalled: false, ...over,
});

let records: CoachRecord[];
let asked: string[];
let denied: boolean;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T04:00:00Z') });
  records = [record(), record({ id: 'c2', question: '私聊问的', channel: 'p2p', askerName: '何田' })];
  asked = [];
  denied = false;
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    const url = new URL(input, 'http://x');
    const path = url.pathname.replace('/api/v4', '');
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (path === '/me') return reply({ me: { id: 'm-chen', name: '陈一舟', avatarUrl: null, isAdmin: true } });
    asked.push(decodeURIComponent(path + url.search));
    if (denied) return reply({ error: '没有权限' }, 403);
    const channel = url.searchParams.get('channel');
    const hit = records.filter(r => !channel || r.channel === channel);
    return reply({ entries: hit, total: hit.length });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

/** 页头和条件由 Qa.tsx 管，这里用最简单的代替；和它一样，被拒之后就不再画精选 */
function Page() {
  const { me, canReview } = useV4();
  const [channel, setChannel] = useState('');
  if (!me || canReview === false) return null;
  return (
    <FeaturedList
      q="" channel={channel} base="here" onTrail={() => {}} onChannel={setChannel} onClear={() => setChannel('')}
      head={({ total, tools, pick }) => <>{tools}{pick}{total !== null && <p>共 {total} 条</p>}</>}
    />
  );
}
const open = () => render(<MemoryRouter><V4Provider><Page /></V4Provider></MemoryRouter>);

test('每条写清谁问的、什么时候问和确认、点了什么；展开看答复和资料；能去时间线', async () => {
  open();
  const row = within((await screen.findByText('目标怎么写？')).closest('li')!);
  expect(asked).toEqual(['/coach/featured']);
  expect(screen.getByText('共 2 条')).toBeTruthy();
  expect(row.getByText('宋词 · 12.24 11:00 提问 · 群聊 · 12.24 13:30 确认')).toBeTruthy();
  expect(row.getByRole('img', { name: '本人认可：❤️' })).toBeTruthy();
  fireEvent.click(row.getByText('目标怎么写？'));
  expect(row.getByText('写成能判断的话。')).toBeTruthy();
  expect(row.getByText('标准答复 · 已回答 12.24 11:00 · 实际回答模型 claude-opus-5-6 · 推理档 high · 用时 12.3 秒')).toBeTruthy();
  expect(row.getByRole('link', { name: /目标写法/ }).getAttribute('href')).toBe('https://example.com/a');
  expect(['这个人的提问', '同一话题'].map(name => !!row.getByRole('button', { name }))).toEqual([true, true]);
});

test('按渠道看进请求；没有符合的能清空条件', async () => {
  open();
  await screen.findByText('共 2 条');
  fireEvent.change(screen.getByLabelText('渠道'), { target: { value: 'p2p' } });
  expect(await screen.findByText('共 1 条')).toBeTruthy();
  expect(asked.at(-1)).toBe('/coach/featured?channel=p2p');
  records = [record()];
  fireEvent.click(screen.getByRole('button', { name: '刷新' }));
  expect(await screen.findByText('没有符合条件的问答。')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '清空条件' }));
  expect(await screen.findByText('目标怎么写？')).toBeTruthy();
});

test('一条精选都没有；刷新后有了就显示', async () => {
  records = [];
  open();
  expect(await screen.findByText('还没有精选。')).toBeTruthy();
  records = [record()];
  fireEvent.click(screen.getByRole('button', { name: '刷新' }));
  expect(await screen.findByText('共 1 条')).toBeTruthy();
});

test('取数时被拒：内容立刻收起', async () => {
  open();
  await screen.findByText('目标怎么写？');
  denied = true;
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: '刷新' })); });
  await waitFor(() => expect(document.body.textContent).not.toContain('目标怎么写'));
});
