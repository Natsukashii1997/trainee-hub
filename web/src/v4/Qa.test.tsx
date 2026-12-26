// FAQ 的全部和精选、追问时间线（issue #188、#198）：谁能看、显示什么、换条件和换人时有没有残留。
// 后端用一份内存替身，按 /api/v4 的约定回；谁能看到哪条由 server/src/v4/coachQa.test.ts 管。
// 滚动位置在 jsdom 里量不出来，用真浏览器验。
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CoachRecord, QaEntry } from './api';
import V4App from './V4App';

type Me = { id: string; name: string; avatarUrl: null; isAdmin: boolean };
const LIN: Me = { id: 'm-lin', name: '林夏', avatarUrl: null, isAdmin: false };
const ZHOU: Me = { id: 'm-zhou', name: '周颖', avatarUrl: null, isAdmin: true };
const CHEN: Me = { id: 'm-chen', name: '陈一舟', avatarUrl: null, isAdmin: true };
type Reply = { status?: number; body: unknown };
type Call = { path: string; params: URLSearchParams; signal?: AbortSignal | null };

let me: Me | null;
/** 替身按人给：成员能看到的、只有负责人能取的 */
let entries: QaEntry[];
let records: CoachRecord[];
let calls: Call[];
let override: (c: Call) => Reply | Promise<Reply> | undefined;

const at = '2026-12-24T03:00:00Z';
const entry = (over: Partial<QaEntry> = {}): QaEntry => ({
  id: 'q1', agent: '机械邪龙兽', model: '', question: '周报怎么写？', answer: '先写结论。', sources: [], feedback: null, askedAt: at, resolution: null, collected: null,
  askerName: '许诺', channel: 'group', answeredAt: at, delivery: 'sent', ...over,
});
const record = (over: Partial<CoachRecord> = {}): CoachRecord => ({
  id: 'c1', question: '目标怎么写？', answer: '写成能判断的话。', sources: [], askerName: '宋词', askerId: 'asker-song', threadId: 'thread-goal', askedAt: at, answeredAt: at,
  channel: 'group', delivery: 'sent', approvedAt: null, reactions: [], model: 'claude-opus-5-6', effort: 'high', modelConfigured: false, elapsedMs: 12300, revision: 'r', private: false, recalled: false, ...over,
});

/** 负责人在「全部」里看到的同一条：多带提问人和话题的编号，管理用的字段没有 */
const asEntry = ({ id, question, answer, sources, askerName, askerId, threadId, askedAt, answeredAt, channel, delivery }: CoachRecord) =>
  entry({ id, question, answer, sources, askerName, askerId, threadId, askedAt, answeredAt, channel, delivery });

function backend({ path, params }: Call): Reply {
  if (!me) return { status: 401, body: { error: '未登录：请先用飞书扫码登录' } };
  if (path === '/me') return { body: { me } };
  const from = Number(params.get('offset') ?? 0);
  const has = (r: { question: string; answer: string }) => !params.get('q') || `${r.question} ${r.answer}`.includes(params.get('q')!);
  if (path === '/qa') {
    const askers = [...new Set(entries.map(e => e.askerName).filter((x): x is string => Boolean(x)))].sort();
    const hit = entries.filter(e => has(e) && (!params.get('asker') || e.askerName === params.get('asker')));
    return { body: { entries: hit.slice(from, from + 50), total: hit.length, askers, canReviewCoach: me === CHEN } };
  }
  if (path === '/search') return { body: { knowledge: [], knowledgeTotal: 0, tools: [], toolTotal: 0, qa: entries.filter(has).slice(0, 6), qaTotal: entries.filter(has).length } };
  if (path.startsWith('/coach/')) {
    if (me !== CHEN) return { status: 403, body: { error: '没有权限' } };
    const featured = path === '/coach/featured';
    const base = records.filter(r => !featured || (r.approvedAt && !r.recalled));
    const askers = featured ? [...new Set(base.map(r => r.askerName).filter(Boolean))].sort() : undefined;
    const hit = base.filter(r => has(r) && ['asker', 'askerName', 'thread', 'channel'].every(k => !params.get(k) || params.get(k) === { asker: r.askerId, askerName: r.askerName, thread: r.threadId, channel: r.channel }[k]));
    return { body: { entries: hit.slice(from, from + 50), total: hit.length, ...(askers ? { askers } : {}) } };
  }
  return { body: { resources: [], tags: [], used: { prompt: [], skill: [] }, helped: { people: 0, noted: 0 }, pages: [], total: 0 } };
}

beforeEach(() => {
  // 日期会带年份，固定在同一年里
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T04:00:00Z') });
  me = LIN;
  entries = [entry()];
  records = [];
  calls = [];
  override = () => undefined;
  sessionStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(window, 'scrollTo').mockImplementation((_x, y) => { Object.defineProperty(window, 'scrollY', { configurable: true, value: y }); });
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://x');
    const c = { path: url.pathname.replace('/api/v4', ''), params: url.searchParams, signal: init?.signal };
    calls.push(c);
    const { status = 200, body } = (await override(c)) ?? backend(c);
    return new Response(JSON.stringify(body), { status });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

let goTo: ReturnType<typeof useNavigate>;
function Where() {
  const loc = useLocation();
  goTo = useNavigate();
  return <p data-testid="where">{loc.pathname + loc.search}</p>;
}
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><Where /><Routes><Route path="/v4/*" element={<V4App />} /></Routes></MemoryRouter>);
const where = () => decodeURIComponent(screen.getByTestId('where').textContent!);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const search = (label: string, value: string) => { const box = screen.getByLabelText(label); fireEvent.change(box, { target: { value } }); fireEvent.submit(box.closest('form')!); };
const coach = () => calls.filter(c => c.path.startsWith('/coach'));
const sentTo = (path: string) => calls.filter(c => c.path === path);
/** 点开一条，返回那一行 */
const unfold = async (question: string | RegExp) => { const q = await screen.findByText(question); fireEvent.click(q); return within(q.closest('li')!); };
const wake = () => act(async () => { window.dispatchEvent(new Event('focus')); });
const page = () => document.body.textContent!;

describe('FAQ：全部', () => {
  test('先问题，再是谁、什么时候、群聊还是私聊；点开看完整答复和说明', async () => {
    entries = [entry(), entry({ id: 'q2', question: '能写名字吗？', answer: '先做**隐私保护**。\n\n- 名字换成代号', channel: 'p2p' })];
    open('/v4/knowledge/qa');
    expect(await screen.findByText('共 2 条')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'FAQ' })).toBeTruthy();
    // 不放说明，也没有原来的「答得没用/没答上来」两个筛选（#198），第二行改为按提问人横向筛选（#214）
    expect(document.querySelector('.v4-head')!.textContent).toBe('FAQ全部人员许诺共 2 条');
    expect(screen.getByText('许诺 · 12.24 11:00 · 群聊')).toBeTruthy();
    expect(screen.getByText('许诺 · 12.24 11:00 · 私聊')).toBeTruthy();
    const row = await unfold('能写名字吗？');
    expect(row.getByText('机器人原答 · 机械邪龙兽 · 已回答 12.24 11:00')).toBeTruthy();
    expect(row.getByText('隐私保护').tagName).toBe('STRONG');
    expect(row.getByText('名字换成代号').closest('li')).toBeTruthy();
    // 问题只出现一次，不再抄成回答的标题
    expect(row.getAllByText('能写名字吗？')).toHaveLength(1);
  });

  test('按提问人筛选：先列全部人员，后面列真实提问人，点选与清空按人过滤（#214）', async () => {
    entries = [
      entry({ id: 'q-hu', askerName: '胡贵兰', question: '胡贵兰的问题' }),
      entry({ id: 'q-lin', askerName: '林瑶', question: '林瑶的问题' }),
      entry({ id: 'q-yang', askerName: '杨菲', question: '杨菲的问题' }),
    ];
    open('/v4/knowledge/qa');
    const bar = within(await screen.findByRole('group', { name: '提问人' }));
    expect(await screen.findByText('共 3 条')).toBeTruthy();
    expect(bar.getAllByRole('button').map(b => b.textContent)).toEqual(['全部人员', '杨菲', '林瑶', '胡贵兰']);
    fireEvent.click(bar.getByRole('button', { name: '胡贵兰' }));
    expect(await screen.findByText('共 1 条')).toBeTruthy();
    expect(screen.getByText('胡贵兰的问题')).toBeTruthy();
    expect(screen.queryByText('林瑶的问题')).toBeNull();
    expect(where()).toBe('/v4/knowledge/qa?asker=胡贵兰');
    fireEvent.click(bar.getByRole('button', { name: '全部人员' }));
    expect(await screen.findByText('共 3 条')).toBeTruthy();
    expect(where()).toBe('/v4/knowledge/qa');
  });

  test('精选视图按提问人筛选，且与全部切换时保留提问人条件（#214）', async () => {
    me = CHEN;
    entries = [
      entry({ id: 'q-hu', askerName: '胡贵兰', question: '全部里的胡贵兰' }),
      entry({ id: 'q-lin', askerName: '林瑶', question: '全部里的林瑶' }),
    ];
    records = [
      record({ id: 'c-hu', askerName: '胡贵兰', question: '精选里的胡贵兰', approvedAt: at }),
      record({ id: 'c-lin', askerName: '林瑶', question: '精选里的林瑶', approvedAt: at }),
    ];
    open('/v4/knowledge/qa?view=featured');
    const bar = within(await screen.findByRole('group', { name: '提问人' }));
    expect(await screen.findByText('共 2 条')).toBeTruthy();
    fireEvent.click(bar.getByRole('button', { name: '胡贵兰' }));
    expect(await screen.findByText('共 1 条')).toBeTruthy();
    expect(screen.getByText('精选里的胡贵兰')).toBeTruthy();
    expect(screen.queryByText('精选里的林瑶')).toBeNull();
    fireEvent.click(within(screen.getByRole('group', { name: '范围' })).getByRole('button', { name: '全部' }));
    expect(await screen.findByText('全部里的胡贵兰')).toBeTruthy();
    expect(screen.queryByText('全部里的林瑶')).toBeNull();
    expect(where()).toBe('/v4/knowledge/qa?asker=胡贵兰');
  });

  test('没送达的不当正式回答；状态按约定写', async () => {
    entries = (['pending', 'failed', 'uncertain'] as const).map(delivery => entry({ id: delivery, question: `问题 ${delivery}`, answer: `拟稿 ${delivery}`, delivery, answeredAt: null }));
    open('/v4/knowledge/qa');
    for (const [d, text] of [['pending', '待回执'], ['failed', '发送失败'], ['uncertain', '送达待核实']]) {
      const row = await unfold(`问题 ${d}`);
      expect(row.getByText(text)).toBeTruthy();
    }
    expect(page()).not.toContain('拟稿');
  });

  test('旧记录没有实名和状态也照样显示；收录人不当提问人；人工补充和原答分开', async () => {
    const old = { askerName: undefined, channel: undefined, answeredAt: undefined, delivery: undefined };
    entries = [
      entry({ ...old, id: 'o1', question: '旧问题', answer: '旧答案', askedAt: '2025-11-02T02:00:00Z', feedback: 'useless', resolution: { text: '已补进第三节', by: '周颖', at } }),
      entry({ ...old, id: 'o2', question: '旧摘录', agent: '亚古兽', collected: { by: '周颖', author: '何田' } }),
      entry({ ...old, id: 'o3', question: '旧的没答上', answer: '' }),
    ];
    open('/v4/knowledge/qa');
    expect(await screen.findByText('提问人未记录 · 2025.11.02 10:00')).toBeTruthy();
    expect(screen.getByText('提问人未记录 · 12.24 11:00 · 飞书收录：何田说的，周颖确认')).toBeTruthy();
    const row = await unfold('旧问题');
    expect(row.getByText('旧答案')).toBeTruthy();
    expect(row.getByText('人工补充 · 周颖 · 12.24 11:00').parentElement!.textContent).toContain('已补进第三节');
    expect((await unfold('旧摘录')).getByText('飞书原话 · 由 亚古兽 提取')).toBeTruthy();
    expect((await unfold('旧的没答上')).getByText('没答上来')).toBeTruthy();
  });

  test('25 份资料：同一地址只列一次，展开后逐条能点；没有资料就不写', async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ title: `资料 ${i + 1} 的完整标题`, url: `https://example.com/${i + 1}` }));
    entries = [entry({ sources: [...many, ...many.slice(0, 3)] }), entry({ id: 'q2', question: '没有资料的' })];
    open('/v4/knowledge/qa');
    const row = await unfold('周报怎么写？');
    expect(row.getAllByRole('link')).toHaveLength(3);
    fireEvent.click(row.getByRole('button', { name: '全部 25 份资料' }));
    expect(row.getAllByRole('link').map(a => a.getAttribute('href'))).toEqual(many.map(s => s.url));
    expect(row.getByRole('link', { name: '资料 25 的完整标题' })).toBeTruthy();
    expect((await unfold('没有资料的')).queryByText('资料')).toBeNull();
  });

  test('加载中、没有记录、没有匹配、取不到，各说各的；取不到不写成 0 条', async () => {
    entries = [];
    override = c => (c.path === '/qa' ? { status: 502, body: {} } : undefined);
    open('/v4/knowledge/qa');
    expect(await screen.findByRole('button', { name: '重试' })).toBeTruthy();
    expect(page()).not.toMatch(/共 0 条|没有符合条件|还没有问答/);
    override = () => undefined;
    click('重试');
    expect(await screen.findByText('还没有问答。')).toBeTruthy();
    search('搜索人名、问题和回答', '找不到的词');
    expect(await screen.findByText('没有符合条件的问答。')).toBeTruthy();
    click('清空条件');
    await waitFor(() => expect(where()).toBe('/v4/knowledge/qa'));
  });

  test('先发的搜索晚回来，被取消，不盖掉后面的', async () => {
    entries = [entry(), entry({ id: 'q2', question: '复盘怎么写？' })];
    let late = () => {};
    override = c => (c.params.get('q') === '周报' ? new Promise(ok => { late = () => ok({ body: { entries: [entry()], total: 1, canReviewCoach: false } }); }) : undefined);
    open('/v4/knowledge/qa');
    await screen.findByText('共 2 条');
    search('搜索人名、问题和回答', '周报');
    await waitFor(() => expect(calls.at(-1)!.params.get('q')).toBe('周报'));
    const slow = calls.at(-1)!;
    search('搜索人名、问题和回答', '复盘');
    await screen.findByText('共 1 条');
    expect(slow.signal!.aborted).toBe(true);
    await act(async () => late());
    expect(screen.getByText('复盘怎么写？')).toBeTruthy();
    expect(screen.queryByText('周报怎么写？')).toBeNull();
  });

  test('返回时第一次没取到，重试还是恢复原来那几页', async () => {
    entries = Array.from({ length: 120 }, (_, i) => entry({ id: `n${i}`, question: `第 ${i} 问` }));
    open('/v4/knowledge/qa');
    await screen.findByText('共 120 条');
    click(/更多/);
    await waitFor(() => expect(document.querySelectorAll('.v4-qa > li')).toHaveLength(100));
    await act(async () => goTo('/v4/share'));
    override = c => (c.path === '/qa' ? { status: 502, body: {} } : undefined);
    await act(async () => goTo(-1));
    const retry = await screen.findByRole('button', { name: '重试' });
    override = () => undefined;
    fireEvent.click(retry);
    await waitFor(() => expect(document.querySelectorAll('.v4-qa > li')).toHaveLength(100));
  });

  test('一次取几页的途中总数变了，重取一遍，不混着用', async () => {
    entries = Array.from({ length: 120 }, (_, i) => entry({ id: `n${i}`, question: `第 ${i} 问` }));
    open('/v4/knowledge/qa');
    await screen.findByText('共 120 条');
    click(/更多/);
    await waitFor(() => expect(document.querySelectorAll('.v4-qa > li')).toHaveLength(100));
    let once = true;
    override = c => {
      if (c.path !== '/qa' || !c.params.get('offset') || !once) return undefined;
      once = false;
      entries = [entry({ id: 'new', question: '刚问的' }), ...entries];
      return undefined;
    };
    await wake();
    await screen.findByText('刚问的');
    expect(screen.getByText('共 121 条')).toBeTruthy();
    expect(document.querySelectorAll('.v4-qa > li')).toHaveLength(100);
  });

  test('刷新时回 403：不留旧内容', async () => {
    open('/v4/knowledge/qa');
    await screen.findByText('周报怎么写？');
    override = c => (c.path === '/qa' ? { status: 403, body: { error: '没有权限' } } : undefined);
    await wake();
    await waitFor(() => expect(page()).not.toContain('周报怎么写？'));
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy();
  });

  test('加载更多、展开、滚动，离开再返回都还在；途中有人提问也不重不漏', async () => {
    entries = Array.from({ length: 120 }, (_, i) => entry({ id: `n${i}`, question: `第 ${i} 问` }));
    open('/v4/knowledge/qa');
    await screen.findByText('共 120 条');
    click(/更多/);
    const row = await unfold('第 80 问');
    expect(row.getByText('先写结论。')).toBeTruthy();
    window.scrollTo(0, 3000);
    fireEvent.scroll(window);
    await act(async () => goTo('/v4/share'));
    await waitFor(() => expect(document.querySelector('.v4-qa')).toBeNull());
    entries = [entry({ id: 'new', question: '刚问的' }), ...entries];
    await act(async () => goTo(-1));
    expect(await screen.findByText('刚问的')).toBeTruthy();
    expect(document.querySelectorAll('.v4-qa > li')).toHaveLength(100);
    expect(document.querySelector('.v4-qa details[open]')!.textContent).toContain('第 80 问');
    expect(window.scrollY).toBe(3000);
    entries = [entry({ id: 'new2', question: '又问的' }), ...entries];
    click(/更多/);
    await waitFor(() => expect(document.querySelectorAll('.v4-qa > li')).toHaveLength(122));
    expect(screen.getByText('又问的')).toBeTruthy();
  });

  test('站内搜索切回来重新取数，不把人拉回原来的位置', async () => {
    open('/v4/search?q=周报');
    await screen.findByText('周报怎么写？');
    window.scrollTo(0, 500);
    fireEvent.scroll(window);
    let give = () => {};
    override = c => (c.path === '/search' ? new Promise(ok => { give = () => ok(backend(c)); }) : undefined);
    await wake();
    window.scrollTo(0, 1200);
    fireEvent.scroll(window);
    await act(async () => give());
    expect(window.scrollY).toBe(1200);
  });

  test('站内搜索同一套展示；不显示拟稿和精选状态', async () => {
    entries = [entry({ delivery: 'pending', answer: '拟稿' }), entry({ id: 'q2', askerName: '', question: '周报的旧记录' })];
    open('/v4/search?q=周报');
    expect(await screen.findByText('许诺 · 12.24 11:00 · 群聊')).toBeTruthy();
    expect(screen.getByText('提问人未记录 · 12.24 11:00 · 群聊')).toBeTruthy();
    expect(screen.getByText('待回执')).toBeTruthy();
    expect(page()).not.toMatch(/拟稿|已确认/);
    expect(coach()).toHaveLength(0);
  });
});

describe('精选：谁能看', () => {
  const secret = record({ question: '青鸾计划怎么排？', approvedAt: at, reactions: ['HEART'] });
  const FEATURED = '/v4/knowledge/qa?view=featured';
  const tab = (name: string) => screen.queryByRole('button', { name });

  test.each([['普通成员', LIN], ['其他管理者', ZHOU]])('%s：没有切换，直接打开精选就回到全部，不取专属数据', async (_, who) => {
    me = who;
    records = [secret];
    const first = open('/v4/knowledge/qa');
    await screen.findByText('共 1 条');
    expect([tab('全部'), tab('精选')]).toEqual([null, null]);
    expect(screen.queryByRole('button', { name: '这个人的提问' })).toBeNull();
    first.unmount();
    calls = [];
    open(`${FEATURED}&q=周报&channel=p2p`);
    await waitFor(() => expect(where()).toBe('/v4/knowledge/qa?q=周报'));
    expect(await screen.findByText('周报怎么写？')).toBeTruthy();
    expect(tab('精选')).toBeNull();
    expect(coach()).toHaveLength(0);
    expect(page()).not.toContain('青鸾计划');
  });

  test('负责人：取到权限才出现切换；全部和精选来回切，搜索词留着', async () => {
    me = CHEN;
    records = [secret];
    let give = () => {};
    override = c => (c.path === '/qa' ? new Promise(ok => { give = () => ok(backend(c)); }) : undefined);
    open('/v4/knowledge/qa');
    await waitFor(() => expect(sentTo('/qa')).toHaveLength(1));
    expect(tab('精选')).toBeNull();
    await act(async () => give());
    override = () => undefined;
    expect(tab('全部')!.getAttribute('aria-pressed')).toBe('true');
    click('精选');
    expect(await screen.findByText('青鸾计划怎么排？')).toBeTruthy();
    expect(sentTo('/qa')).toHaveLength(1);
    expect(where()).toBe(FEATURED);
    expect(tab('精选')!.getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(screen.getByLabelText('渠道'), { target: { value: 'group' } });
    search('搜索人名、问题和回答', '青鸾');
    await waitFor(() => expect(where()).toBe(`${FEATURED}&q=青鸾&channel=group`));
    click('全部');
    await waitFor(() => expect(where()).toBe('/v4/knowledge/qa?q=青鸾'));
    expect((screen.getByLabelText('搜索人名、问题和回答') as HTMLInputElement).value).toBe('青鸾');
    expect(await screen.findByText('没有符合条件的问答。')).toBeTruthy();
  });

  test.each([['', FEATURED], ['?q=青鸾&channel=group', '/v4/knowledge/qa?q=青鸾&channel=group&view=featured'], ['?view=records&q=周报', '/v4/knowledge/qa?q=周报']])('旧地址 featured%s 转到新的', async (old, to) => {
    me = CHEN;
    records = [secret];
    open(`/v4/knowledge/featured${old}`);
    await waitFor(() => expect(where()).toBe(to));
    expect(await screen.findByText(to.includes('featured') ? '青鸾计划怎么排？' : '周报怎么写？')).toBeTruthy();
  });

  test('没登录：回首页，什么问答都不取', async () => {
    me = null;
    open(FEATURED);
    await waitFor(() => expect(where()).toBe('/v4'));
    expect(calls.some(c => /^\/(qa|coach)/.test(c.path))).toBe(false);
  });

  test('权限没问到：能重试，不当成没权限', async () => {
    me = CHEN;
    override = c => (c.path === '/qa' ? { status: 502, body: {} } : undefined);
    open(FEATURED);
    expect(await screen.findByRole('button', { name: '重试' })).toBeTruthy();
    expect(where()).toBe(FEATURED);
    expect(coach()).toHaveLength(0);
  });

  test.each([[403, '/v4/knowledge/qa'], [401, '/v4']])('取数时回 %i：已经显示的内容立刻清掉', async (status, to) => {
    me = CHEN;
    records = [secret];
    open(FEATURED);
    await screen.findByText('青鸾计划怎么排？');
    override = c => (c.path.startsWith('/coach') ? { status, body: { error: 'x' } } : undefined);
    click('刷新');
    await waitFor(() => expect(page()).not.toContain('青鸾计划'));
    await waitFor(() => expect(where()).toBe(to));
  });

  test('别处换了账号：切回来就清掉上一个人的内容和权限', async () => {
    me = CHEN;
    records = [secret];
    open(FEATURED);
    await screen.findByText('青鸾计划怎么排？');
    me = LIN;
    calls = [];
    await wake();
    expect(await screen.findByText('周报怎么写？')).toBeTruthy();
    expect(page()).not.toContain('青鸾计划');
    expect(tab('精选')).toBeNull();
    expect(coach()).toHaveLength(0);
  });

  test.each([['换了账号', false], ['登录过期', true]])('停在别的页面时%s：切回来权限就收起，不跳走，再进精选不取专属数据', async (_, expired) => {
    me = CHEN;
    records = [secret];
    open('/v4/knowledge/qa');
    await screen.findByRole('button', { name: '精选' });
    await act(async () => goTo('/v4/share'));
    if (expired) override = c => (c.path === '/me' ? { status: 401, body: { error: '登录过期' } } : undefined);
    me = LIN;
    await wake();
    expect(where()).toBe('/v4/share');
    override = () => undefined;
    await act(async () => goTo(FEATURED));
    await waitFor(() => expect(where()).toBe('/v4/knowledge/qa'));
    expect(coach()).toHaveLength(0);
  });

  test('换了人：上一个人展开到哪、滚到哪都不带过去', async () => {
    me = CHEN;
    open('/v4/knowledge/qa');
    expect((await unfold('周报怎么写？')).getByText('先写结论。')).toBeTruthy();
    window.scrollTo(0, 900);
    fireEvent.scroll(window);
    me = LIN;
    await wake();
    await within(screen.getByRole('banner')).findByText('林夏');
    await screen.findByText('周报怎么写？');
    expect(document.querySelector('.v4-qa details[open]')).toBeNull();
    expect(window.scrollY).toBe(0);
  });

  test('只认明确的 true：字符串不算', async () => {
    me = CHEN;
    override = c => (c.path === '/qa' ? { body: { entries: [], total: 0, canReviewCoach: 'true' } } : undefined);
    open(FEATURED);
    await waitFor(() => expect(where()).toBe('/v4/knowledge/qa'));
    expect(await screen.findByText('还没有问答。')).toBeTruthy();
    expect(tab('精选')).toBeNull();
    expect(coach()).toHaveLength(0);
  });

  test('上一个人问的权限晚回来，不算到下一个人头上', async () => {
    me = CHEN;
    let give = () => {};
    override = c => (c.path === '/qa' ? new Promise(ok => { give = () => ok({ body: { entries: [], total: 0, canReviewCoach: true } }); }) : undefined);
    open(FEATURED);
    await waitFor(() => expect(sentTo('/qa')).toHaveLength(1));
    const late = give;
    // 换成另一个管理者：问答页切回来时核对出换了人
    await act(async () => goTo('/v4/knowledge/qa'));
    me = ZHOU;
    await wake();
    await within(screen.getByRole('banner')).findByText('周颖');
    override = () => undefined;
    await act(async () => late());
    expect(tab('精选')).toBeNull();
    expect(coach()).toHaveLength(0);
  });

  test('核对的途中退出了：晚回来的核对不会把人又登进来', async () => {
    me = CHEN;
    records = [secret];
    open(FEATURED);
    await screen.findByText('青鸾计划怎么排？');
    let give = () => {};
    override = c => (c.path === '/me' ? new Promise(ok => { give = () => ok({ body: { me: CHEN } }); }) : c.path.startsWith('/coach') ? { status: 401, body: { error: '登录过期' } } : undefined);
    await wake();
    click('刷新');
    await waitFor(() => expect(where()).toBe('/v4'));
    await act(async () => give());
    expect(page()).not.toMatch(/青鸾计划|陈一舟/);
  });

  test('还是同一个人：切回来只重新取一次', async () => {
    me = CHEN;
    records = [secret];
    open(FEATURED);
    await screen.findByText('青鸾计划怎么排？');
    records = [];
    calls = [];
    await act(async () => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); });
    expect(await screen.findByText('还没有精选。')).toBeTruthy();
    expect(coach()).toHaveLength(1);
  });
});

describe('精选：显示什么', () => {
  beforeEach(() => { me = CHEN; });

  test('确认时间、四种表情、实际模型、档位和用时', async () => {
    records = [record({ approvedAt: '2026-12-24T05:30:00Z', reactions: ['HEART', 'Hundred', 'OK', 'THUMBSUP', 'SMILE'] })];
    open('/v4/knowledge/qa?view=featured');
    expect(await screen.findByText('宋词 · 12.24 11:00 提问 · 群聊 · 12.24 13:30 确认')).toBeTruthy();
    expect(screen.getByRole('img', { name: '本人认可：❤️ 💯 OK 👍' })).toBeTruthy();
    const row = await unfold('目标怎么写？');
    expect(row.getByText('标准答复 · 已回答 12.24 11:00 · 实际回答模型 claude-opus-5-6 · 推理档 high · 用时 12.3 秒')).toBeTruthy();
    // 只读：没有审批、加精、改答案、代发
    expect(screen.queryByRole('button', { name: /批准|通过|加精|发布|发送|保存|编辑/ })).toBeNull();
    expect(page()).not.toMatch(/Wiki|知识库已/);
  });

  test.each([
    ['配置里的模型不写', { modelConfigured: true }, '标准答复 · 已回答 12.24 11:00 · 推理档 high · 用时 12.3 秒'],
    ['没有的就省略', { model: '', effort: '', elapsedMs: null }, '标准答复 · 已回答 12.24 11:00'],
    ['负数不算', { elapsedMs: -1, effort: '' }, '标准答复 · 已回答 12.24 11:00 · 实际回答模型 claude-opus-5-6'],
    ['0 秒照写', { elapsedMs: 0, effort: '' }, '标准答复 · 已回答 12.24 11:00 · 实际回答模型 claude-opus-5-6 · 用时 0 秒'],
  ])('%s', async (_, over, label) => {
    records = [record({ approvedAt: at, ...over })];
    open('/v4/knowledge/qa?view=featured');
    expect((await unfold('目标怎么写？')).getByText(label)).toBeTruthy();
  });

  test('渠道和搜索词一起进请求；没有匹配能清空，还在精选里', async () => {
    records = [record({ approvedAt: at }), record({ id: 'c2', question: '私聊问的', channel: 'p2p', approvedAt: at })];
    open('/v4/knowledge/qa?view=featured');
    await screen.findByText('共 2 条');
    fireEvent.change(screen.getByLabelText('渠道'), { target: { value: 'p2p' } });
    await screen.findByText('共 1 条');
    search('搜索人名、问题和回答', '没有的词');
    expect(await screen.findByText('没有符合条件的问答。')).toBeTruthy();
    expect(Object.fromEntries(calls.at(-1)!.params)).toEqual({ q: '没有的词', channel: 'p2p' });
    click('清空条件');
    expect(await screen.findByText('共 2 条')).toBeTruthy();
    expect(where()).toBe('/v4/knowledge/qa?view=featured');
  });
});

describe('追问时间线', () => {
  // 后端从新到旧给
  const song = Array.from({ length: 120 }, (_, i) => record({ id: `s${i}`, question: `宋词第 ${120 - i} 问`, threadId: i % 2 ? 'thread-a' : 'thread-b', askedAt: new Date(Date.parse(at) - i * 3600e3).toISOString() }));
  const other = record({ id: 'x1', question: '另一个宋词问的', askerId: 'asker-song-2', threadId: 'thread-a' });
  /** 负责人的「全部」里就是这些 */
  const both = (list: CoachRecord[]) => { records = list; entries = list.filter(r => !r.recalled).map(asEntry); };
  beforeEach(() => { me = CHEN; both([other, ...song]); });
  const dialog = (name: string) => screen.findByRole('dialog', { name });
  const heads = (d: HTMLElement) => [...d.querySelectorAll('h3 .v4-qa-q')].map(x => x.textContent);
  const go = async (question: string, button: string) => fireEvent.click(within((await screen.findByText(question)).closest('li')!).getByRole('button', { name: button }));

  test('这个人的提问：从早到晚，往前加载插在上面，写清已加载和总数，同名的不混', async () => {
    open('/v4/knowledge/qa?q=宋词');
    await go('宋词第 119 问', '这个人的提问');
    const d = await dialog('宋词的提问');
    expect(await within(d).findByText('已加载 50 条，共 120 条')).toBeTruthy();
    // 不带着列表的搜索词
    expect(Object.fromEntries(calls.at(-1)!.params)).toEqual({ asker: 'asker-song' });
    expect(heads(d)[0]).toBe('宋词第 71 问');
    expect(heads(d).at(-1)).toBe('宋词第 120 问');
    expect(d.querySelector('[aria-current="true"]')!.textContent).toContain('宋词第 119 问');
    fireEvent.click(within(d).getByRole('button', { name: '加载更早的（还有 70 条）' }));
    fireEvent.click(await within(d).findByRole('button', { name: '加载更早的（还有 20 条）' }));
    expect(await within(d).findByText('共 120 条')).toBeTruthy();
    expect(heads(d)).toEqual(Array.from({ length: 120 }, (_, i) => `宋词第 ${i + 1} 问`));
    expect(within(d).queryByRole('button', { name: /加载更早/ })).toBeNull();
    // 编号只用来取数
    expect(document.body.innerHTML).not.toMatch(/asker-song|thread-a/);
    fireEvent.keyDown(d, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(where()).toBe('/v4/knowledge/qa?q=宋词');
  });

  test('点的那条在很前面：自动往前取到它为止', async () => {
    both([...song.slice(0, 119), { ...song[119], question: '最早的一问' }]);
    open('/v4/knowledge/qa?q=最早');
    await go('最早的一问', '这个人的提问');
    const d = await dialog('宋词的提问');
    await waitFor(() => expect(d.querySelector('[aria-current="true"]')?.textContent).toContain('最早的一问'));
    expect(calls.filter(c => c.params.get('asker')).map(c => c.params.get('offset') ?? '0')).toEqual(['0', '50', '100']);
  });

  test('自动往前取断网了就停，不反复请求，能自己点', async () => {
    both([...song.slice(0, 119), { ...song[119], question: '最早的一问' }]);
    override = c => (c.params.get('asker') && c.params.get('offset') ? { status: 502, body: {} } : undefined);
    open('/v4/knowledge/qa?q=最早');
    await go('最早的一问', '这个人的提问');
    const d = await dialog('宋词的提问');
    await screen.findByText(/服务出错/);
    await act(async () => { await new Promise(ok => setTimeout(ok, 50)); });
    expect(calls.filter(c => c.params.get('asker'))).toHaveLength(2);
    override = () => undefined;
    fireEvent.click(within(d).getByRole('button', { name: /加载更早的/ }));
    expect(await within(d).findByText('已加载 100 条，共 120 条')).toBeTruthy();
  });

  test('同一话题：只按话题取，写上是谁问的；点人名叠一层，返回还在原来那层', async () => {
    open('/v4/knowledge/qa');
    await go('另一个宋词问的', '同一话题');
    const d = await dialog('同一话题');
    expect(await within(d).findByText('已加载 50 条，共 61 条')).toBeTruthy();
    expect(Object.fromEntries(calls.at(-1)!.params)).toEqual({ thread: 'thread-a' });
    fireEvent.click(within(within(d).getByText('另一个宋词问的').closest('li')!).getByRole('button', { name: '这个人的提问' }));
    const top = await dialog('宋词的提问');
    await waitFor(() => expect(heads(top)).toEqual(['另一个宋词问的']));
    expect(Object.fromEntries(calls.at(-1)!.params)).toEqual({ asker: 'asker-song-2' });
    fireEvent.click(within(top).getByRole('button', { name: '返回上一条时间线' }));
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
    expect(screen.getByRole('dialog')).toBe(d);
    expect(heads(d)).toHaveLength(50);
    fireEvent.click(within(d).getByRole('button', { name: '关闭' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('收起一条、关掉时间线都先放完退场动画再收；减少动态效果时立刻收（#206）', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('no-preference') }));
    open('/v4/knowledge/qa?q=宋词');
    const row = (await screen.findByText('宋词第 119 问')).closest('details')!;
    const title = within(row).getByText('宋词第 119 问');
    fireEvent.click(title);
    expect([row.open, row.className]).toEqual([true, 'grow']);
    fireEvent.click(title);
    expect([row.open, row.className]).toEqual([true, 'shut']);
    await waitFor(() => expect([row.open, row.className]).toEqual([false, '']));
    await go('宋词第 119 问', '这个人的提问');
    const d = await dialog('宋词的提问');
    fireEvent.click(within(d).getByRole('button', { name: '关闭' }));
    expect(d.className).toContain('leaving');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(where()).toBe('/v4/knowledge/qa?q=宋词');
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    fireEvent.click(title);
    fireEvent.click(title);
    expect(row.open).toBe(false);
  });

  test('两层时间线：Tab 只在最上面那层转；关的途中按 Esc 不打断，两层一起关掉（#206）', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('no-preference') }));
    open('/v4/knowledge/qa');
    await go('另一个宋词问的', '同一话题');
    const d = await dialog('同一话题');
    fireEvent.click(within((await within(d).findByText('另一个宋词问的')).closest('li')!).getByRole('button', { name: '这个人的提问' }));
    const top = await dialog('宋词的提问');
    await waitFor(() => expect(heads(top)).toHaveLength(1));
    fireEvent.keyDown(top, { key: 'Tab', shiftKey: true });
    expect(top.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(within(top).getByRole('button', { name: '返回上一条时间线' }));
    fireEvent.click(within(top).getByRole('button', { name: '关闭' }));
    fireEvent.keyDown(top, { key: 'Escape' });
    await waitFor(() => expect(screen.queryAllByRole('dialog')).toHaveLength(0));
    expect(where()).toBe('/v4/knowledge/qa');
  });

  test('撤回的只留一句话；没有编号的不给入口', async () => {
    both([record({ id: 'a', question: '撤回的问题', answer: '撤回的答案', recalled: true }), record({ id: 'b', question: '还在的', approvedAt: at }), record({ id: 'c', question: '没编号的', askerId: '', threadId: '' })]);
    open('/v4/knowledge/qa');
    expect(within((await screen.findByText('没编号的')).closest('li')!).queryByRole('button')).toBeNull();
    await go('还在的', '这个人的提问');
    const d = await dialog('宋词的提问');
    expect(await within(d).findByText('这条问答已撤回')).toBeTruthy();
    expect(within(d).getByText('已确认')).toBeTruthy();
    expect(page()).not.toMatch(/撤回的问题|撤回的答案/);
  });

  test('从精选点进去也一样；关掉还在精选里，焦点回到原来的按钮', async () => {
    both([{ ...song[0], approvedAt: at }, ...song.slice(1, 5)]);
    open('/v4/knowledge/qa?view=featured');
    const button = within((await screen.findByText('宋词第 120 问')).closest('li')!).getByRole('button', { name: '同一话题' });
    button.focus();
    fireEvent.click(button);
    const d = await dialog('同一话题');
    await waitFor(() => expect(heads(d)).toEqual(['宋词第 116 问', '宋词第 118 问', '宋词第 120 问']));
    // 没确认过的不当标准答复
    expect([within(d).getAllByText(/^机器人原答 · /).length, within(d).getAllByText(/^标准答复 · /).length]).toEqual([2, 1]);
    fireEvent.click(within(d).getByRole('button', { name: '关闭' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(where()).toBe('/v4/knowledge/qa?view=featured');
    expect(document.activeElement).toBe(button);
  });

  test('写了处理结果，时间线的入口还在', async () => {
    both([record()]);
    override = c => (c.path === '/qa/c1/resolution' ? { body: { entry: entry({ id: 'c1', question: '目标怎么写？', resolution: { text: '已补进手册', by: '陈一舟', at } }) } } : undefined);
    open('/v4/knowledge/qa');
    const row = await unfold('目标怎么写？');
    fireEvent.change(row.getByLabelText('处理结果', { selector: 'input' }), { target: { value: '已补进手册' } });
    fireEvent.click(row.getByRole('button', { name: '保存' }));
    expect(await screen.findByText('已处理')).toBeTruthy();
    expect(row.getByRole('button', { name: '这个人的提问' })).toBeTruthy();
  });
});
