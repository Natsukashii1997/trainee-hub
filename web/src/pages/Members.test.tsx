// @vitest-environment jsdom
// 成员与带教关系（PRD v3.0 第 7 页 M1，issue #48）：成员列表和每人当前的带教关系；为管培生指定全程、某站、某项目的带教（C17），
// 保存后重新取数，旧关系结束、新关系显示；抽屉按所选开始日和 C17 的规则预告；只有一位带教时不区分范围；没有管理权限的人进不来。
// 后端用 fetch 桩代替：C17 按后端规则改桩里的数据（server/src/commands/growth.ts），保存后的查询返回改过的数据。
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SessionProvider, ToastProvider } from '../components/ui';
import { MembersAdmin, type Member, type MembersView, type Relation } from './Members';

const ZHOU = { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true };
const WU = { id: 'u-wu', name: '吴桐', role: 'mentor', isAdmin: false };
const TODAY = '2026-12-02';
const NAMES: Record<string, string> = { 'u-zhou': '周颖', 'u-wu': '吴桐', 'u-lin': '林夏', 'u-xu': '许诺' };
const STATIONS: Record<string, string> = { 's-xu-3': '销售岗', 's-xu-4': '内容岗', 's-lin-4': '客服岗' };
const PROJECTS: Record<string, string> = { 'pj-1': '来电归因优化', 'pj-2': '渠道转化复盘' };

const rel = (id: string, mentorId: string, traineeId: string, extra: Partial<Relation> = {}): Relation => ({
  id, mentorId, mentorName: NAMES[mentorId], traineeId, traineeName: NAMES[traineeId], scope: 'all',
  stationId: null, stationName: null, projectId: null, projectName: null, startDate: '2026-09-10', endDate: null, state: 'active', ...extra,
});

function fixture(): MembersView {
  const mt2 = rel('mt-2', 'u-zhou', 'u-xu');
  const mt3 = rel('mt-3', 'u-wu', 'u-xu', { scope: 'station', stationId: 's-xu-3', stationName: '销售岗', startDate: '2026-10-15', endDate: '2026-11-11', state: 'ended' });
  const mt4 = rel('mt-4', 'u-wu', 'u-xu', { scope: 'project', projectId: 'pj-2', projectName: '渠道转化复盘', startDate: '2026-11-01' });
  const mt5 = rel('mt-5', 'u-zhou', 'u-xu', { scope: 'station', stationId: 's-xu-4', stationName: '内容岗', startDate: '2026-12-10', state: 'future' });
  return {
    today: TODAY,
    mentors: [{ id: 'u-wu', name: '吴桐', isAdmin: false }, { id: 'u-zhou', name: '周颖', isAdmin: true }],
    members: [
      { id: 'u-lin', name: '林夏', role: 'trainee', isAdmin: false, cohort: '2026 秋季班（示例）', joinedOn: '2026-09-10', station: { id: 's-lin-4', name: '客服岗', no: 4 },
        relations: [], stations: [{ id: 's-lin-4', no: 4, name: '客服岗', startDate: '2026-11-20', endDate: '2026-12-20' }],
        projects: [{ id: 'pj-1', name: '来电归因优化', status: 'active', role: 'lead', leadName: '林夏' }] },
      { id: 'u-xu', name: '许诺', role: 'trainee', isAdmin: false, cohort: '2026 秋季班（示例）', joinedOn: '2026-09-10', station: { id: 's-xu-4', name: '内容岗', no: 4 },
        relations: [mt2, mt3, mt4, mt5],
        stations: [{ id: 's-xu-3', no: 3, name: '销售岗', startDate: '2026-10-15', endDate: '2026-11-11' }, { id: 's-xu-4', no: 4, name: '内容岗', startDate: '2026-11-12', endDate: '2026-12-20' }],
        projects: [{ id: 'pj-1', name: '来电归因优化', status: 'active', role: 'member', leadName: '林夏' }, { id: 'pj-2', name: '渠道转化复盘', status: 'draft', role: 'lead', leadName: '许诺' }] },
      { id: 'u-wu', name: '吴桐', role: 'mentor', isAdmin: false, cohort: null, joinedOn: null, station: null, relations: [mt4], stations: [], projects: [] },
      { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true, cohort: null, joinedOn: null, station: null, relations: [mt2, mt5], stations: [], projects: [] },
    ],
  };
}

/** 桩里的 C17：同一范围对象上到开始日还生效的关系在开始日结束，再加一条新关系（与后端规则一致的简化版） */
function applyC17(data: MembersView, body: Record<string, string>) {
  const trainee = data.members.find(x => x.id === body.traineeId) as Member;
  const same = (r: Relation) => r.scope === body.scope && (r.stationId ?? undefined) === body.stationId && (r.projectId ?? undefined) === body.projectId;
  const ended: string[] = [];
  for (const r of trainee.relations) {
    if (same(r) && (r.endDate === null || r.endDate > body.startDate)) {
      r.endDate = body.startDate;
      if (body.startDate <= TODAY) r.state = 'ended';
      ended.push(r.id);
    }
  }
  trainee.relations.unshift(rel(`new-${trainee.relations.length}`, body.mentorId, body.traineeId, {
    scope: body.scope as Relation['scope'], stationId: body.stationId ?? null, stationName: body.stationId ? STATIONS[body.stationId] : null,
    projectId: body.projectId ?? null, projectName: body.projectId ? PROJECTS[body.projectId] : null,
    startDate: body.startDate, state: body.startDate > TODAY ? 'future' : 'active',
  }));
  return ended;
}

const posts: { id: string; body: Record<string, string> }[] = [];
const views: string[] = [];
function backend(me: typeof ZHOU, opts: { fail?: string; data?: MembersView } = {}) {
  posts.length = 0;
  views.length = 0;
  const data = opts.data ?? fixture();
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (input === '/api/demo/identities') return ok({ identities: [ZHOU, WU] });
    if (input === '/api/me') return ok({ me, demo: true });
    if (input.startsWith('/api/views/')) {
      views.push(input);
      return ok({ result: input === '/api/views/admin/members' ? structuredClone(data) : { toReview: [], myActions: [], blockersToRespond: [], projectsToConfirm: [] } });
    }
    const cmd = /^\/api\/commands\/(\w+)$/.exec(input);
    if (cmd) {
      if (opts.fail) return new Response(JSON.stringify({ error: opts.fail }), { status: 409 });
      const body = JSON.parse(String(init?.body)) as Record<string, string>;
      posts.push({ id: cmd[1], body });
      return ok({ result: { mentorshipId: 'new', startDate: body.startDate, endedIds: applyC17(data, body) } });
    }
    return ok({ result: null });
  }));
}
const mount = () => render(<MemoryRouter><SessionProvider><ToastProvider><MembersAdmin /></ToastProvider></SessionProvider></MemoryRouter>);
/** 成员表里某人那一行（按第一格的姓名找；别的行的带教关系里也会出现这个名字） */
const rowOf = (name: string) => within(screen.getByRole('table')).getAllByRole('row').find(r => r.querySelector('td b')?.textContent === name) as HTMLElement;
const text = (el: HTMLElement) => (el.textContent ?? '').replace(/\s+/g, ' ');
async function openDrawer(name: string) {
  await screen.findByRole('table');
  fireEvent.click(within(rowOf(name)).getByRole('button', { name: /指定/ }));
  return screen.findByRole('dialog');
}
async function confirm(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByRole('button', { name: '确认指定' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(views.filter(v => v === '/api/views/admin/members').length).toBe(2));
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test('成员列表：每人的角色和当前的带教关系（含将开始的）；已结束的只计数；没有全程带教的会标出来', async () => {
  backend(ZHOU);
  mount();
  await screen.findByRole('table');
  expect(text(rowOf('许诺'))).toContain('全程周颖09.10 起至今');
  expect(text(rowOf('许诺'))).toContain('渠道转化复盘吴桐11.01 起至今');
  expect(text(rowOf('许诺'))).toContain('内容岗周颖12.10 起');
  expect(text(rowOf('许诺'))).toContain('另有 1 段已结束');
  expect(within(rowOf('许诺')).queryByText('销售岗')).toBeNull();
  expect(within(rowOf('林夏')).getByText('没有全程带教 · 由管理者兜底')).toBeTruthy();
  expect(within(rowOf('吴桐')).getByText('带教')).toBeTruthy();
  expect(within(rowOf('周颖')).getByText('带教 · 管理')).toBeTruthy();
  expect(screen.getByRole('heading', { name: /1 位管培生/ })).toBeTruthy();
  expect(within(screen.getByRole('table')).getAllByRole('button', { name: '指定带教' })).toHaveLength(2);
});

test('指定全程带教（之前没有）：发 C17；刷新后新关系显示，「没有全程带教」消失', async () => {
  backend(ZHOU);
  mount();
  const dialog = await openDrawer('林夏');
  expect(text(within(dialog).getByText(/没有另外指定的带教/))).toMatch(/到今天，全程没有另外指定的带教/);
  fireEvent.change(within(dialog).getByLabelText('带教'), { target: { value: 'u-zhou' } });
  await confirm(dialog);
  expect(posts).toEqual([{ id: 'C17', body: { mentorId: 'u-zhou', traineeId: 'u-lin', scope: 'all', startDate: TODAY } }]);
  expect(text(rowOf('林夏'))).toContain('全程周颖12.02 起至今');
  expect(within(rowOf('林夏')).queryByText('没有全程带教 · 由管理者兜底')).toBeNull();
});

test('更换全程带教：预告旧关系在开始日结束；刷新后旧关系计入已结束、出现在抽屉的历史里', async () => {
  backend(ZHOU);
  mount();
  let dialog = await openDrawer('许诺');
  expect((within(dialog).getByLabelText('带教') as HTMLSelectElement).value).toBe('u-wu');
  expect(text(within(dialog).getByText(/确认后这段关系/))).toMatch(/到今天，全程由 周颖 带（09\.10 起至今），确认后这段关系在今天结束/);
  await confirm(dialog);
  expect(posts[0].body).toEqual({ mentorId: 'u-wu', traineeId: 'u-xu', scope: 'all', startDate: TODAY });
  expect(text(rowOf('许诺'))).toContain('全程吴桐12.02 起至今');
  expect(text(rowOf('许诺'))).not.toContain('全程周颖');
  expect(text(rowOf('许诺'))).toContain('另有 2 段已结束');
  dialog = await openDrawer('许诺');
  const history = within(dialog).getByText('已结束的带教关系').parentElement!.nextElementSibling as HTMLElement;
  expect(text(history)).toContain('全程周颖09.10 – 12.02');
});

test('指定某一站的带教：发 C17 带站；刷新后显示这一站和新带教', async () => {
  backend(ZHOU);
  mount();
  const dialog = await openDrawer('许诺');
  fireEvent.click(within(dialog).getByRole('button', { name: '某一站' }));
  fireEvent.change(within(dialog).getByLabelText('哪一站'), { target: { value: 's-xu-3' } });
  fireEvent.change(within(dialog).getByLabelText('带教'), { target: { value: 'u-wu' } });
  expect(within(dialog).getByText(/这一站培养任务的成果由新带教评审/)).toBeTruthy();
  await confirm(dialog);
  expect(posts[0].body).toEqual({ mentorId: 'u-wu', traineeId: 'u-xu', scope: 'station', stationId: 's-xu-3', startDate: TODAY });
  expect(text(rowOf('许诺'))).toContain('站销售岗吴桐12.02 起至今');
});

test('项目带教：主责管培生换带教会改派评审；刷新后旧的项目带教结束、新的显示', async () => {
  backend(ZHOU);
  mount();
  const dialog = await openDrawer('许诺');
  fireEvent.click(within(dialog).getByRole('button', { name: '某个项目' }));
  fireEvent.change(within(dialog).getByLabelText('哪个项目'), { target: { value: 'pj-2' } });
  expect((within(dialog).getByLabelText('带教') as HTMLSelectElement).value).toBe('u-zhou');
  expect(text(within(dialog).getByText(/确认后这段关系/))).toMatch(/「渠道转化复盘」由 吴桐 带/);
  expect(within(dialog).getByText(/许诺是这个项目的主责：之前交的成果评审人不变，之后项目里交的成果由新带教评审/)).toBeTruthy();
  await confirm(dialog);
  expect(posts[0].body).toEqual({ mentorId: 'u-zhou', traineeId: 'u-xu', scope: 'project', projectId: 'pj-2', startDate: TODAY });
  expect(text(rowOf('许诺'))).toContain('渠道转化复盘周颖12.02 起至今');
  expect(text(rowOf('许诺'))).not.toContain('渠道转化复盘吴桐');
});

test('项目带教：给普通成员指定时说明不改派评审（评审人按主责的带教推出）', async () => {
  backend(ZHOU);
  mount();
  const dialog = await openDrawer('许诺');
  fireEvent.click(within(dialog).getByRole('button', { name: '某个项目' }));
  fireEvent.change(within(dialog).getByLabelText('哪个项目'), { target: { value: 'pj-1' } });
  expect(within(dialog).getByText(/许诺不是这个项目的主责（主责是林夏）：项目里成果的评审人按主责的带教推出，这次指定不改派评审/)).toBeTruthy();
  expect(within(dialog).queryByText(/之后项目里交的成果由新带教评审/)).toBeNull();
});

test('按所选开始日预告：已排好更晚开始的关系时提示会被拒绝、不能提交；开始日改到之后才按更换预告', async () => {
  backend(ZHOU);
  mount();
  const dialog = await openDrawer('许诺');
  fireEvent.click(within(dialog).getByRole('button', { name: '某一站' }));
  fireEvent.change(within(dialog).getByLabelText('哪一站'), { target: { value: 's-xu-4' } });
  // 内容岗只有一条 12.10 起的周颖（还没开始）：不能写成「现在由周颖带」
  expect(text(within(dialog).getByRole('status'))).toMatch(/内容岗已排好 周颖 从 12\.10 开始带，比所选开始日晚，这样指定会被拒绝/);
  expect((within(dialog).getByRole('button', { name: '确认指定' }) as HTMLButtonElement).disabled).toBe(true);
  expect(within(dialog).queryByText(/现在由/)).toBeNull();
  fireEvent.change(within(dialog).getByLabelText('开始日'), { target: { value: '2026-12-10' } });
  fireEvent.change(within(dialog).getByLabelText('带教'), { target: { value: 'u-zhou' } });
  expect(text(within(dialog).getByRole('status'))).toMatch(/到12\.10，周颖 已经在带内容岗（12\.10 起），不用再指定/);
  fireEvent.change(within(dialog).getByLabelText('开始日'), { target: { value: '2026-12-15' } });
  fireEvent.change(within(dialog).getByLabelText('带教'), { target: { value: 'u-wu' } });
  expect(text(within(dialog).getByText(/确认后这段关系/))).toMatch(/到12\.15，内容岗由 周颖 带（12\.10 起），确认后这段关系在12\.15结束/);
  expect((within(dialog).getByRole('button', { name: '确认指定' }) as HTMLButtonElement).disabled).toBe(false);
  await confirm(dialog);
  expect(posts[0].body).toEqual({ mentorId: 'u-wu', traineeId: 'u-xu', scope: 'station', stationId: 's-xu-4', startDate: '2026-12-15' });
});

test('后端拒绝时把原因留在抽屉里', async () => {
  backend(ZHOU, { fail: '这位带教已经在这个范围带这位管培生' });
  mount();
  const dialog = await openDrawer('林夏');
  fireEvent.change(within(dialog).getByLabelText('开始日'), { target: { value: '2026-12-07' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '确认指定' }));
  expect((await within(dialog).findByRole('alert')).textContent).toBe('这位带教已经在这个范围带这位管培生');
  expect(screen.getByRole('dialog')).toBeTruthy();
});

test('只有一位带教时（总纲第 4 节）：不显示范围区分，只能指定全程带教', async () => {
  const data = fixture();
  data.mentors = [{ id: 'u-zhou', name: '周颖', isAdmin: true }];
  data.members = data.members.filter(x => x.id !== 'u-wu').map(x => ({ ...x, relations: x.relations.filter(r => r.scope === 'all'), projects: x.projects }));
  backend(ZHOU, { data });
  mount();
  await screen.findByRole('table');
  expect(within(rowOf('许诺')).queryByText('全程')).toBeNull();
  expect(text(rowOf('许诺'))).toContain('周颖09.10 起至今');
  const dialog = await openDrawer('林夏');
  expect(within(dialog).getByRole('heading', { name: '林夏 · 指定全程带教' })).toBeTruthy();
  expect(within(dialog).queryByRole('button', { name: '某一站' })).toBeNull();
  expect(within(dialog).queryByRole('button', { name: '某个项目' })).toBeNull();
  await confirm(dialog);
  expect(posts[0].body).toEqual({ mentorId: 'u-zhou', traineeId: 'u-lin', scope: 'all', startDate: TODAY });
});

test('没有管理权限的带教：页面拦下，不发成员查询', async () => {
  backend(WU);
  mount();
  expect(await screen.findByText('管理后台只对管理员开放')).toBeTruthy();
  expect(views).not.toContain('/api/views/admin/members');
});
