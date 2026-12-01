// @vitest-environment jsdom
// 工作日日历页（issue #21）：接真实后端接口；管理员可按月查看、增删改，非管理员只读。
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SessionProvider, ToastProvider } from '../components/ui';
import { WorkdayCalendar } from './Admin';
import type { WorkdayCalendarEntry } from '../data/server';

const ZHOU = { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true };
const WU = { id: 'u-wu', name: '吴桐', role: 'mentor', isAdmin: false };
const LIN = { id: 'u-lin', name: '林夏', role: 'trainee', isAdmin: false };

const initialEntries = (): WorkdayCalendarEntry[] => [
  { date: '2026-09-25', workday: false, name: '中秋节', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2026-09-27', workday: true, name: '国庆调休', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2026-10-01', workday: false, name: '国庆节', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2026-10-10', workday: true, name: '国庆调休', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2027-01-01', workday: false, name: '元旦', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
];

function stubBackend(me: typeof ZHOU) {
  let rows = initialEntries();
  const calls: { method: string; url: string; body?: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
    calls.push({ method, url: input, body });
    const ok = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

    if (input === '/api/demo/identities') return ok({ identities: [ZHOU, WU, LIN] });
    if (input === '/api/me') return ok({ me, demo: true });
    if (input === '/api/views/todo') return ok({ result: { toReview: [], myActions: [], blockersToRespond: [], projectsToConfirm: [] } });

    if (input.startsWith('/api/workday-calendar')) {
      const url = new URL(input, 'http://127.0.0.1');
      if (url.pathname === '/api/workday-calendar' && method === 'GET') {
        const month = url.searchParams.get('month');
        const entries = (month ? rows.filter(r => r.date.startsWith(`${month}-`)) : rows).slice().sort((a, b) => a.date.localeCompare(b.date));
        return ok({ entries, hasSample: entries.some(e => e.isSample), month });
      }
      if (url.pathname === '/api/workday-calendar' && method === 'POST') {
        const entry: WorkdayCalendarEntry = {
          date: String(body?.date), workday: Boolean(body?.workday), name: String(body?.name),
          isSample: false, updatedBy: me.id, updatedAt: '2026-12-01T00:00:00.000Z',
        };
        rows = [...rows, entry];
        return ok({ entry }, 201);
      }
      const m = /^\/api\/workday-calendar\/([^/]+)$/.exec(url.pathname);
      if (m && method === 'PUT') {
        const date = decodeURIComponent(m[1]);
        const entry: WorkdayCalendarEntry = {
          date, workday: Boolean(body?.workday), name: String(body?.name),
          isSample: false, updatedBy: me.id, updatedAt: '2026-12-01T00:00:00.000Z',
        };
        rows = [...rows.filter(r => r.date !== date), entry];
        return ok({ entry });
      }
      if (m && method === 'DELETE') {
        const date = decodeURIComponent(m[1]);
        rows = rows.filter(r => r.date !== date);
        return ok({ deleted: true, date });
      }
    }
    return ok({ result: null });
  }));
  return calls;
}

const mount = () => render(
  <MemoryRouter initialEntries={['/admin/calendar']}>
    <SessionProvider>
      <ToastProvider>
        <Routes>
          <Route path="/admin/calendar" element={<WorkdayCalendar />} />
        </Routes>
      </ToastProvider>
    </SessionProvider>
  </MemoryRouter>,
);

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test('管理员可按月查看示例日历，并执行新增、编辑、删除', async () => {
  const calls = stubBackend(ZHOU);
  mount();

  expect(await screen.findByText('含示例数据')).toBeTruthy();
  expect(screen.getByText('管理员可编辑')).toBeTruthy();

  // 快捷跳转到 2026 年 10 月，按月拉取后端数据
  fireEvent.click(screen.getByRole('button', { name: '2026 年 10 月' }));
  await waitFor(() => expect(calls.some(c => c.url === '/api/workday-calendar?month=2026-10')).toBe(true));

  const tableSection = screen.getByRole('region', { name: '例外日' });
  expect(await within(tableSection).findByText('2026-10-01')).toBeTruthy();
  expect(within(tableSection).getByText('国庆节')).toBeTruthy();
  expect(within(tableSection).getByText('2026-10-10')).toBeTruthy();

  // 新增一条假期
  fireEvent.click(within(tableSection).getByRole('button', { name: '添加假期或调休' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('日期'), { target: { value: '2026-10-15' } });
  fireEvent.change(within(dialog).getByLabelText('名称'), { target: { value: '团队团建' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '保存' }));

  await waitFor(() => expect(calls.some(c => c.method === 'POST' && c.url === '/api/workday-calendar' && c.body?.date === '2026-10-15' && c.body?.name === '团队团建')).toBe(true));
  expect(await within(tableSection).findByText('团队团建')).toBeTruthy();

  // 编辑 2026-10-01
  const oct1Row = within(tableSection).getByText('2026-10-01').closest('tr')!;
  fireEvent.click(within(oct1Row).getByRole('button', { name: '编辑' }));
  const editDialog = screen.getByRole('dialog');
  fireEvent.change(within(editDialog).getByLabelText('名称'), { target: { value: '国庆法定假' } });
  fireEvent.click(within(editDialog).getByRole('button', { name: '保存' }));

  await waitFor(() => expect(calls.some(c => c.method === 'PUT' && c.url === '/api/workday-calendar/2026-10-01' && c.body?.name === '国庆法定假')).toBe(true));
  expect(await within(tableSection).findByText('国庆法定假')).toBeTruthy();

  // 删除 2026-10-10
  const oct10Row = within(tableSection).getByText('2026-10-10').closest('tr')!;
  fireEvent.click(within(oct10Row).getByRole('button', { name: '删除' }));
  await waitFor(() => expect(calls.some(c => c.method === 'DELETE' && c.url === '/api/workday-calendar/2026-10-10')).toBe(true));
  await waitFor(() => expect(within(tableSection).queryByText('2026-10-10')).toBeNull());
});

test('非管理员（普通带教、管培生）只能只读查看，不显示编辑与删除入口', async () => {
  for (const user of [WU, LIN]) {
    stubBackend(user);
    mount();
    expect(await screen.findByText('只读')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '2026 年 10 月' }));
    const tableSection = screen.getByRole('region', { name: '例外日' });
    expect(await within(tableSection).findByText('2026-10-01')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '添加假期或调休' })).toBeNull();
    expect(within(tableSection).queryByRole('button', { name: '编辑' })).toBeNull();
    expect(within(tableSection).queryByRole('button', { name: '删除' })).toBeNull();
    cleanup();
    vi.unstubAllGlobals();
  }
});
