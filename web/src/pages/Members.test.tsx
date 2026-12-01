// @vitest-environment jsdom
// 成员与带教关系（PRD v3.0 第 7 页 M1，issue #48）：成员列表和每人当前的带教关系；为管培生指定全程、某站、某项目的带教（C17）；
// 没有管理权限的人进不来（前端拦下、不发查询；服务端判定见 server/src/views/views.test.ts）。后端用 fetch 桩代替。
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SessionProvider, ToastProvider } from '../components/ui';
import { MembersAdmin, type MembersView, type Relation } from './Members';

const ZHOU = { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true };
const WU = { id: 'u-wu', name: '吴桐', role: 'mentor', isAdmin: false };

const rel = (id: string, mentor: [string, string], trainee: [string, string], extra: Partial<Relation> = {}): Relation => ({
  id, mentorId: mentor[0], mentorName: mentor[1], traineeId: trainee[0], traineeName: trainee[1], scope: 'all',
  stationId: null, stationName: null, projectId: null, projectName: null, startDate: '2026-09-10', endDate: null, state: 'active', ...extra,
});
const Z: [string, string] = ['u-zhou', '周颖'];
const W: [string, string] = ['u-wu', '吴桐'];
const XU: [string, string] = ['u-xu', '许诺'];
const mt2 = rel('mt-2', Z, XU);
const mt3 = rel('mt-3', W, XU, { scope: 'station', stationId: 's-xu-3', stationName: '销售岗', startDate: '2026-10-15', endDate: '2026-11-11', state: 'ended' });
const mt4 = rel('mt-4', W, XU, { scope: 'project', projectId: 'pj-2', projectName: '渠道转化复盘', startDate: '2026-11-01' });

const DATA: MembersView = {
  today: '2026-12-02',
  mentors: [{ id: 'u-wu', name: '吴桐', isAdmin: false }, { id: 'u-zhou', name: '周颖', isAdmin: true }],
  members: [
    { id: 'u-lin', name: '林夏', role: 'trainee', isAdmin: false, cohort: '2026 秋季班（示例）', joinedOn: '2026-09-10', station: { id: 's-lin-4', name: '客服岗', no: 4 },
      relations: [], stations: [{ id: 's-lin-4', no: 4, name: '客服岗', startDate: '2026-11-20', endDate: '2026-12-20' }], projects: [{ id: 'pj-1', name: '来电归因优化', status: 'active' }] },
    { id: 'u-xu', name: '许诺', role: 'trainee', isAdmin: false, cohort: '2026 秋季班（示例）', joinedOn: '2026-09-10', station: { id: 's-xu-4', name: '内容岗', no: 4 },
      relations: [mt2, mt3, mt4],
      stations: [{ id: 's-xu-3', no: 3, name: '销售岗', startDate: '2026-10-15', endDate: '2026-11-11' }, { id: 's-xu-4', no: 4, name: '内容岗', startDate: '2026-11-12', endDate: '2026-12-20' }],
      projects: [{ id: 'pj-1', name: '来电归因优化', status: 'active' }, { id: 'pj-2', name: '渠道转化复盘', status: 'draft' }] },
    { id: 'u-wu', name: '吴桐', role: 'mentor', isAdmin: false, cohort: null, joinedOn: null, station: null, relations: [mt4], stations: [], projects: [] },
    { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true, cohort: null, joinedOn: null, station: null, relations: [mt2], stations: [], projects: [] },
  ],
};

const posts: { id: string; body: Record<string, unknown> }[] = [];
const views: string[] = [];
function backend(me: typeof ZHOU, fail?: string) {
  posts.length = 0;
  views.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (input === '/api/demo/identities') return ok({ identities: [ZHOU, WU] });
    if (input === '/api/me') return ok({ me, demo: true });
    if (input.startsWith('/api/views/')) { views.push(input); return ok({ result: input === '/api/views/admin/members' ? DATA : { toReview: [], myActions: [], blockersToRespond: [], projectsToConfirm: [] } }); }
    const cmd = /^\/api\/commands\/(\w+)$/.exec(input);
    if (cmd) {
      if (fail) return new Response(JSON.stringify({ error: fail }), { status: 409 });
      posts.push({ id: cmd[1], body: JSON.parse(String(init?.body)) });
      return ok({ result: { mentorshipId: 'mt-new', startDate: '2026-12-02', endedIds: ['mt-4'] } });
    }
    return ok({ result: null });
  }));
}
/** 成员表里某人那一行（按第一格的姓名找；别的行的带教关系里也会出现这个名字） */
const rowOf = (table: HTMLElement, name: string) => within(table).getAllByRole('row').find(r => r.querySelector('td b')?.textContent === name) as HTMLElement;
const mount = () => render(<MemoryRouter><SessionProvider><ToastProvider><MembersAdmin /></ToastProvider></SessionProvider></MemoryRouter>);

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test('成员列表：每人的角色和当前的带教关系；已结束的只计数；没有全程带教的会标出来', async () => {
  backend(ZHOU);
  mount();
  const table = await screen.findByRole('table');
  const row = (name: string) => rowOf(table, name);
  expect(within(row('许诺')).getByText('全程')).toBeTruthy();
  expect(within(row('许诺')).getByText('渠道转化复盘')).toBeTruthy();
  expect(within(row('许诺')).getByText('另有 1 段已结束')).toBeTruthy();
  expect(within(row('许诺')).queryByText('销售岗')).toBeNull();
  expect(within(row('许诺')).getByText('内容岗')).toBeTruthy();
  expect(within(row('林夏')).getByText('没有全程带教 · 由管理者兜底')).toBeTruthy();
  expect(within(row('吴桐')).getByText('带教')).toBeTruthy();
  expect(within(row('周颖')).getByText('带教 · 管理')).toBeTruthy();
  expect(screen.getByRole('heading', { name: /1 位管培生/ })).toBeTruthy();
  // 带教行不能指定带教，只有管培生行有按钮
  expect(within(table).getAllByRole('button', { name: '指定带教' })).toHaveLength(2);
});

test('为管培生更换某个项目的带教：发 C17，范围、对象、带教、开始日都带上；提示旧关系会结束', async () => {
  backend(ZHOU);
  mount();
  const table = await screen.findByRole('table');
  fireEvent.click(within(rowOf(table, '许诺')).getByRole('button', { name: '指定带教' }));
  const dialog = await screen.findByRole('dialog', { name: '许诺 · 指定带教' });
  expect(within(dialog).getByText('已结束的带教关系')).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: '某个项目' }));
  fireEvent.change(within(dialog).getByLabelText('哪个项目'), { target: { value: 'pj-2' } });
  // 默认选上不是现任的带教
  expect((within(dialog).getByLabelText('带教') as HTMLSelectElement).value).toBe('u-zhou');
  expect(within(dialog).getByText(/现在由/).textContent).toMatch(/吴桐/);
  fireEvent.click(within(dialog).getByRole('button', { name: '确认指定' }));
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0]).toEqual({ id: 'C17', body: { mentorId: 'u-zhou', traineeId: 'u-xu', scope: 'project', projectId: 'pj-2', startDate: '2026-12-02' } });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(views.filter(v => v === '/api/views/admin/members').length).toBe(2);
});

test('指定全程带教、换开始日；后端拒绝时把原因留在抽屉里', async () => {
  backend(ZHOU, '这位带教已经在这个范围带这位管培生');
  mount();
  const table = await screen.findByRole('table');
  fireEvent.click(within(rowOf(table, '林夏')).getByRole('button', { name: '指定带教' }));
  const dialog = await screen.findByRole('dialog', { name: '林夏 · 指定带教' });
  expect(within(dialog).getByText(/全程现在没有另外指定的带教/)).toBeTruthy();
  fireEvent.change(within(dialog).getByLabelText('开始日'), { target: { value: '2026-12-07' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '确认指定' }));
  expect((await within(dialog).findByRole('alert')).textContent).toBe('这位带教已经在这个范围带这位管培生');
  expect(screen.getByRole('dialog')).toBeTruthy();
});

test('没有管理权限的带教：页面拦下，不发成员查询', async () => {
  backend(WU);
  mount();
  expect(await screen.findByText('管理后台只对管理员开放')).toBeTruthy();
  expect(views).not.toContain('/api/views/admin/members');
});
