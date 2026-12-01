// @vitest-environment jsdom
// 工作日日历页（issue #21）：接真实后端接口；管理员可按月查看、增删改与核对换站日，非管理员只读；
// 管理页示例与业务入口（交接要点期限）共用同一服务端推算；切月读取中/失败时不显示上月旧数据并禁用编辑删除。
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SessionProvider, ToastProvider, useSession } from '../components/ui';
import * as api from '../data/api';
import { WorkdayCalendar } from './Admin';
import { HandoffNotes } from './Growth';
import { ScheduleRotation, ScheduleWeek } from './Schedule';
import type { WorkdayCalendarEntry } from '../data/server';
import { addWorkdays, isWorkday, rollToWorkday, shiftWorkdays, workdaysBetween } from '../lib/workday';

const ZHOU = { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true };
const WU = { id: 'u-wu', name: '吴桐', role: 'mentor', isAdmin: false };
const LIN = { id: 'u-lin', name: '林夏', role: 'trainee', isAdmin: false };

const initialEntries = (): WorkdayCalendarEntry[] => [
  { date: '2026-09-25', workday: false, name: '中秋节', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2026-09-27', workday: true, name: '国庆调休', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2026-10-01', workday: false, name: '国庆节', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2026-10-02', workday: false, name: '国庆节', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2026-10-03', workday: false, name: '国庆节', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2026-10-04', workday: false, name: '国庆节', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2026-10-05', workday: false, name: '国庆节', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2026-10-06', workday: false, name: '国庆节', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2026-10-07', workday: false, name: '国庆节', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2026-10-10', workday: true, name: '国庆调休', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
  { date: '2027-01-01', workday: false, name: '元旦', isSample: true, updatedBy: null, updatedAt: '2026-11-01T00:00:00.000Z' },
];

interface StubOptions {
  failMonths?: Set<string>;
  holdMonth?: string;
}

function stubBackend(initialMe: typeof ZHOU, options: StubOptions = {}) {
  let currentMe = initialMe;
  let rows = initialEntries();
  const identities = [ZHOU, WU, LIN];
  const calls: { method: string; url: string; body?: Record<string, unknown> }[] = [];
  let releaseHeld: (() => void) | null = null;

  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
    calls.push({ method, url: input, body });
    const ok = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

    if (input === '/api/demo/identities') return ok({ identities });
    if (input === '/api/demo/login' && method === 'POST') {
      const next = identities.find(i => i.id === body?.userId);
      if (!next) return ok({ error: '身份不存在' }, 404);
      currentMe = next;
      return ok({ me: currentMe });
    }
    if (input === '/api/me') return ok({ me: currentMe, demo: true });
    if (input === '/api/views/todo') return ok({ result: { toReview: [], myActions: [], blockersToRespond: [], projectsToConfirm: [] } });

    if (input.startsWith('/api/workday-calendar')) {
      const url = new URL(input, 'http://127.0.0.1');
      if (url.pathname === '/api/workday-calendar/calculate' && method === 'POST') {
        const op = body?.op;
        if (op === 'addWorkdays') return ok({ op, result: addWorkdays(String(body?.from), Number(body?.workdays), rows) });
        if (op === 'shiftWorkdays') return ok({ op, result: shiftWorkdays(String(body?.date), Number(body?.workdays), rows) });
        if (op === 'workdaysBetween') return ok({ op, result: workdaysBetween(String(body?.from), String(body?.to), rows) });
        if (op === 'rollToWorkday') return ok({ op, result: rollToWorkday(String(body?.date), Number(body?.direction) as 1 | -1, rows) });
        if (op === 'isWorkday') return ok({ op, result: isWorkday(String(body?.date), rows) });
        return ok({ error: '不支持的推算类型' }, 400);
      }
      if (url.pathname === '/api/workday-calendar' && method === 'GET') {
        const month = url.searchParams.get('month');
        if (month && options.holdMonth === month) {
          await new Promise<void>(resolve => { releaseHeld = resolve; });
        }
        if (month && options.failMonths?.has(month)) {
          return ok({ error: `读取 ${month} 失败` }, 500);
        }
        const entries = (month ? rows.filter(r => r.date.startsWith(`${month}-`)) : rows).slice().sort((a, b) => a.date.localeCompare(b.date));
        return ok({ entries, hasSample: entries.some(e => e.isSample), month });
      }
      if (url.pathname === '/api/workday-calendar' && method === 'POST') {
        const date = String(body?.date);
        if (rows.some(r => r.date === date)) return ok({ error: `${date} 已有记录` }, 409);
        const entry: WorkdayCalendarEntry = {
          date, workday: Boolean(body?.workday), name: String(body?.name),
          isSample: false, updatedBy: currentMe.id, updatedAt: '2026-12-01T00:00:00.000Z',
        };
        rows = [...rows, entry];
        return ok({ entry }, 201);
      }
      const m = /^\/api\/workday-calendar\/([^/]+)$/.exec(url.pathname);
      if (m && method === 'PUT') {
        const date = decodeURIComponent(m[1]);
        if (!rows.some(r => r.date === date)) {
          return ok({ error: `${date} 的假期或调休记录不存在（可能已被删除），请刷新后重试` }, 404);
        }
        const entry: WorkdayCalendarEntry = {
          date, workday: Boolean(body?.workday), name: String(body?.name),
          isSample: false, updatedBy: currentMe.id, updatedAt: '2026-12-01T00:00:00.000Z',
        };
        rows = [...rows.filter(r => r.date !== date), entry];
        return ok({ entry });
      }
      if (m && method === 'DELETE') {
        const date = decodeURIComponent(m[1]);
        if (!rows.some(r => r.date === date)) return ok({ error: `${date} 没有假期或调休记录` }, 404);
        rows = rows.filter(r => r.date !== date);
        return ok({ deleted: true, date });
      }
    }
    return ok({ result: null });
  }));
  return {
    calls,
    deleteRowOutOfBand: (date: string) => { rows = rows.filter(r => r.date !== date); },
    releaseHeld: () => { releaseHeld?.(); releaseHeld = null; },
  };
}

const mount = (initialPath = '/admin/calendar') => render(
  <MemoryRouter initialEntries={[initialPath]}>
    <SessionProvider>
      <ToastProvider>
        <Routes>
          <Route path="/admin/calendar" element={<WorkdayCalendar />} />
          <Route path="/growth/handover/:stationId" element={<HandoffNotes />} />
        </Routes>
      </ToastProvider>
    </SessionProvider>
  </MemoryRouter>,
);

afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

test('管理员可按月查看示例日历、看到换站日标记，并执行新增、编辑、删除（示例推算走服务端）', async () => {
  const { calls } = stubBackend(ZHOU);
  mount();

  expect(await screen.findByText('含示例数据')).toBeTruthy();
  expect(screen.getByText('管理员可编辑')).toBeTruthy();

  // 管理员视角保留换站日图例
  const legendSection = screen.getByRole('region', { name: '图例与说明' });
  expect(within(legendSection).getByText('换站日')).toBeTruthy();

  // 管理页推算示例走服务端统一推算接口
  const calcSection = screen.getByRole('region', { name: '按当前日历推算' });
  expect(await within(calcSection).findByText('服务端实时推算')).toBeTruthy();
  expect(calls.some(c => c.method === 'POST' && c.url === '/api/workday-calendar/calculate')).toBe(true);
  expect(within(calcSection).getByText(/10\.09 周五 18:00/)).toBeTruthy();
  expect(within(calcSection).getByText('4 个工作日')).toBeTruthy();
  expect(within(calcSection).getByText(/2026-10-08/)).toBeTruthy();

  // 快捷跳转到 2026 年 10 月，按月拉取后端数据并显示换站日标记（2026-10-15 / 2026-10-29）
  fireEvent.click(screen.getByRole('button', { name: '2026 年 10 月' }));
  await waitFor(() => expect(calls.some(c => c.url === '/api/workday-calendar?month=2026-10')).toBe(true));
  expect(screen.getByRole('button', { name: /2026-10-15.*换站日/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /2026-10-29.*换站日/ })).toBeTruthy();

  const tableSection = screen.getByRole('region', { name: '例外日' });
  expect(await within(tableSection).findByText('2026-10-01')).toBeTruthy();
  expect(within(tableSection).getByText('2026-10-10')).toBeTruthy();

  // 新增一条假期
  fireEvent.click(within(tableSection).getByRole('button', { name: '添加假期或调休' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('日期'), { target: { value: '2026-10-15' } });
  fireEvent.change(within(dialog).getByLabelText('名称'), { target: { value: '团队团建' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '保存' }));

  await waitFor(() => expect(calls.some(c => c.method === 'POST' && c.url === '/api/workday-calendar' && c.body?.date === '2026-10-15' && c.body?.name === '团队团建')).toBe(true));
  expect(await within(tableSection).findByText('团队团建')).toBeTruthy();
  // 同一天既是假期又是换站日时，两种标记共存以便核对冲突
  expect(screen.getByRole('button', { name: /2026-10-15 团队团建.*换站日/ })).toBeTruthy();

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

test('非管理员（普通带教、管培生）只能只读查看，不显示编辑、删除入口及管理员换站日图例', async () => {
  for (const user of [WU, LIN]) {
    stubBackend(user);
    mount();
    expect(await screen.findByText('只读')).toBeTruthy();
    const legendSection = screen.getByRole('region', { name: '图例与说明' });
    expect(within(legendSection).queryByText('换站日')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: '2026 年 10 月' }));
    const tableSection = screen.getByRole('region', { name: '例外日' });
    expect(await within(tableSection).findByText('2026-10-01')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '添加假期或调休' })).toBeNull();
    expect(within(tableSection).queryByRole('button', { name: '编辑' })).toBeNull();
    expect(within(tableSection).queryByRole('button', { name: '删除' })).toBeNull();
    cleanup();
    vi.unstubAllGlobals();
  }
});

test('切月读取失败或加载中不展示上月记录，且禁用添加/编辑/删除与日历点击', async () => {
  const failMonths = new Set(['2026-11']);
  const { calls } = stubBackend(ZHOU, { failMonths });
  mount();

  // 先成功加载 2026 年 10 月
  fireEvent.click(await screen.findByRole('button', { name: '2026 年 10 月' }));
  const tableSection = screen.getByRole('region', { name: '例外日' });
  expect(await within(tableSection).findByText('2026-10-01')).toBeTruthy();

  // 切到 2026 年 11 月，后端返回 500
  fireEvent.click(screen.getByRole('button', { name: '下个月' }));
  expect(await screen.findByText(/读取 2026-11 失败/)).toBeTruthy();

  // 列表不得保留 10 月记录，且不允许编辑或删除
  expect(within(tableSection).queryByText('2026-10-01')).toBeNull();
  expect(within(tableSection).queryByRole('button', { name: '删除' })).toBeNull();
  expect((within(tableSection).getByRole('button', { name: '添加假期或调休' }) as HTMLButtonElement).disabled).toBe(true);
  const novDayBtn = screen.getByRole('button', { name: /2026-11-01/ }) as HTMLButtonElement;
  expect(novDayBtn.disabled).toBe(true);
  expect(calls.some(c => c.method === 'DELETE')).toBe(false);

  // 恢复后点「重试」可正常展示并重新启用操作
  failMonths.clear();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(await within(tableSection).findByText('2026 年 11 月没有例外日')).toBeTruthy();
  expect((within(tableSection).getByRole('button', { name: '添加假期或调休' }) as HTMLButtonElement).disabled).toBe(false);
});

test('切月加载中禁用相关编辑和删除，且不显示上月列表', async () => {
  const stub = stubBackend(ZHOU, { holdMonth: '2026-11' });
  mount();

  fireEvent.click(await screen.findByRole('button', { name: '2026 年 10 月' }));
  const tableSection = screen.getByRole('region', { name: '例外日' });
  expect(await within(tableSection).findByText('2026-10-01')).toBeTruthy();

  // 切到 2026-11，请求挂起
  fireEvent.click(screen.getByRole('button', { name: '下个月' }));
  expect(await within(tableSection).findByText('正在读取例外日…')).toBeTruthy();
  expect(within(tableSection).queryByText('2026-10-01')).toBeNull();
  expect((within(tableSection).getByRole('button', { name: '添加假期或调休' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: /2026-11-01/ }) as HTMLButtonElement).disabled).toBe(true);

  stub.releaseHeld();
  expect(await within(tableSection).findByText('2026 年 11 月没有例外日')).toBeTruthy();
});

test('另一标签页删除假期后，旧编辑表单保存收到 404 明确报错，不会恢复假期', async () => {
  const stub = stubBackend(ZHOU);
  mount();

  fireEvent.click(await screen.findByRole('button', { name: '2026 年 10 月' }));
  const tableSection = screen.getByRole('region', { name: '例外日' });
  const oct1Row = (await within(tableSection).findByText('2026-10-01')).closest('tr')!;
  fireEvent.click(within(oct1Row).getByRole('button', { name: '编辑' }));

  // 模拟另一标签页把 2026-10-01 删除
  stub.deleteRowOutOfBand('2026-10-01');

  const editDialog = screen.getByRole('dialog');
  fireEvent.change(within(editDialog).getByLabelText('名称'), { target: { value: '旧表单保存' } });
  fireEvent.click(within(editDialog).getByRole('button', { name: '保存' }));

  const alert = await within(editDialog).findByRole('alert');
  expect(alert.textContent).toMatch(/不存在|已.*删除/);
});

test('新增 2026-11-27 假期后，业务入口（交接要点页）走同一服务端推算，期限由 11-27 变为 11-30', async () => {
  const { calls } = stubBackend(ZHOU);
  mount('/admin/calendar');

  expect(await screen.findByText('管理员可编辑')).toBeTruthy();
  const tableSection = screen.getByRole('region', { name: '例外日' });
  await waitFor(() => expect((within(tableSection).getByRole('button', { name: '添加假期或调休' }) as HTMLButtonElement).disabled).toBe(false));

  // 在管理页新增 2026-11-27 假期
  fireEvent.click(within(tableSection).getByRole('button', { name: '添加假期或调休' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('日期'), { target: { value: '2026-11-27' } });
  fireEvent.change(within(dialog).getByLabelText('名称'), { target: { value: '公司休假' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  await waitFor(() => expect(calls.some(c => c.method === 'POST' && c.url === '/api/workday-calendar' && c.body?.date === '2026-11-27')).toBe(true));

  // 切换到交接要点业务页（st-u-lin-4 结束于 2026-11-25 18:00，站后 2 个工作日原为 11-27，新增 11-27 假期后应为 11-30）
  cleanup();
  localStorage.setItem('trainee-hub:demo-role', 'admin');
  mount('/growth/handover/st-u-lin-4');

  const dueSection = screen.getByRole('region', { name: '期限' });
  expect(await within(dueSection).findByText('11.30 周一 18:00')).toBeTruthy();
  expect(within(dueSection).queryByText(/11\.27/)).toBeNull();
  expect(calls.some(c => c.method === 'POST' && c.url === '/api/workday-calendar/calculate' && c.body?.op === 'addWorkdays' && c.body?.workdays === 2)).toBe(true);
});

function IdentitySwitcher() {
  const { switchTo } = useSession();
  return (
    <div>
      <button type="button" onClick={() => void switchTo(LIN.id)}>切到管培生</button>
      <button type="button" onClick={() => void switchTo(WU.id)}>切到带教</button>
      <button type="button" onClick={() => void switchTo(ZHOU.id)}>切到管理员</button>
    </div>
  );
}

test('「我的本周」在演示模式下原地切换身份（管培生 ↔ 带教/管理员）不会因 hooks 数量变化崩溃', async () => {
  const { calls } = stubBackend(LIN);
  render(
    <MemoryRouter initialEntries={['/schedule/week']}>
      <SessionProvider>
        <ToastProvider>
          <IdentitySwitcher />
          <ScheduleWeek />
        </ToastProvider>
      </SessionProvider>
    </MemoryRouter>,
  );

  // 初始为管培生（林夏）：正常渲染本周视图并调用服务端推算下一站工作日
  expect(await screen.findByText(/下一站/)).toBeTruthy();
  await waitFor(() => expect(calls.some(c => c.method === 'POST' && c.url === '/api/workday-calendar/calculate' && c.body?.op === 'workdaysBetween')).toBe(true));

  // 原地切到带教（吴桐）：走 NoAccess 提前返回，不崩溃
  fireEvent.click(screen.getByRole('button', { name: '切到带教' }));
  expect(await screen.findByText('「我的本周」不适用于你当前的身份')).toBeTruthy();
  expect(screen.getByRole('link', { name: '去看我带的人' })).toBeTruthy();

  // 原地切到管理员（周颖）：仍正常展示 NoAccess
  fireEvent.click(screen.getByRole('button', { name: '切到管理员' }));
  expect(await screen.findByRole('link', { name: '去看轮岗排期' })).toBeTruthy();

  // 原地切回管培生（林夏）：从提前返回切回完整渲染，不崩溃
  const calcCountBefore = calls.filter(c => c.url === '/api/workday-calendar/calculate').length;
  fireEvent.click(screen.getByRole('button', { name: '切到管培生' }));
  expect(await screen.findByText(/下一站/)).toBeTruthy();
  await waitFor(() => expect(calls.filter(c => c.url === '/api/workday-calendar/calculate').length).toBeGreaterThan(calcCountBefore));
});

test('「我的本周」从管理员身份切到管培生再切走也不会崩溃', async () => {
  const { calls } = stubBackend(ZHOU);
  render(
    <MemoryRouter initialEntries={['/schedule/week']}>
      <SessionProvider>
        <ToastProvider>
          <IdentitySwitcher />
          <ScheduleWeek />
        </ToastProvider>
      </SessionProvider>
    </MemoryRouter>,
  );

  // 初始为管理员：先走 NoAccess 提前返回
  expect(await screen.findByText('「我的本周」不适用于你当前的身份')).toBeTruthy();

  // 原地切到管培生：切入完整渲染并走服务端推算
  fireEvent.click(screen.getByRole('button', { name: '切到管培生' }));
  expect(await screen.findByText(/下一站/)).toBeTruthy();
  await waitFor(() => expect(calls.some(c => c.method === 'POST' && c.url === '/api/workday-calendar/calculate' && c.body?.op === 'workdaysBetween')).toBe(true));

  // 再切到带教：回到 NoAccess 不崩溃
  fireEvent.click(screen.getByRole('button', { name: '切到带教' }));
  expect(await screen.findByText('「我的本周」不适用于你当前的身份')).toBeTruthy();
});

test('「轮岗排期」在排期数据空 ↔ 非空之间切换时不会因 hooks 数量变化崩溃', async () => {
  const { calls } = stubBackend(ZHOU);
  const realPlan = api.rotationPlan();
  const emptyPlan = { ...realPlan, periods: [], switches: [] };
  let useEmpty = true;
  const spy = vi.spyOn(api, 'rotationPlan').mockImplementation(() => (useEmpty ? emptyPlan : realPlan));

  try {
    const view = render(
      <MemoryRouter initialEntries={['/schedule/rotation']}>
        <SessionProvider>
          <ToastProvider>
            <ScheduleRotation />
          </ToastProvider>
        </SessionProvider>
      </MemoryRouter>,
    );

    // 初始为空排期：走提前返回空状态
    expect(await screen.findByText('还没有轮岗安排')).toBeTruthy();
    expect(calls.some(c => c.url === '/api/workday-calendar/calculate')).toBe(false);

    // 切换为非空排期：正常渲染甘特与下次换站，并调用服务端推算
    useEmpty = false;
    view.rerender(
      <MemoryRouter initialEntries={['/schedule/rotation']}>
        <SessionProvider>
          <ToastProvider>
            <ScheduleRotation />
          </ToastProvider>
        </SessionProvider>
      </MemoryRouter>,
    );
    expect((await screen.findAllByText('下次换站')).length).toBeGreaterThan(0);
    expect(await screen.findByText(/还有 \d+ 个工作日/)).toBeTruthy();
    await waitFor(() => expect(calls.some(c => c.method === 'POST' && c.url === '/api/workday-calendar/calculate' && c.body?.op === 'workdaysBetween')).toBe(true));

    // 再切回空排期：不崩溃，恢复空状态
    useEmpty = true;
    view.rerender(
      <MemoryRouter initialEntries={['/schedule/rotation']}>
        <SessionProvider>
          <ToastProvider>
            <ScheduleRotation />
          </ToastProvider>
        </SessionProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText('还没有轮岗安排')).toBeTruthy();
  } finally {
    spy.mockRestore();
  }
});
