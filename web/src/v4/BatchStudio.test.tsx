// 批量上传 Prompt（issue #176）：拆开、AI 归类写进每一条、人改过的不动、一次发布
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import BatchStudio from './BatchStudio';
import { NewResource } from './Editor';
import { V4Provider } from './session';

const TEXT = '1. 你是周报编辑，改写流水账\n2. 标题生成器\n你是运营。\n1. 不超过 20 字\n2. 用数字开头\n3. 检查这段 SQL';
const IDEAS = { items: [
  { title: '周报改写助手', nameLine: false, tags: ['写作与表达'] }, { title: '标题生成器', nameLine: true, tags: ['品牌与营销', '写作与表达'] }, { title: 'SQL 检查助手', nameLine: false, tags: ['编程与开发'] }] };
let task: Record<string, unknown>;
/** 排任务、发布时后端怎么回 */
let refuse: { ai?: string; batch?: string };
let sent: { path: string; body: any }[];

beforeEach(() => {
  task = { id: 't1', status: 'done', error: '', result: IDEAS, trace: { executor: 'claude', model: 'x', at: '2026-12-25T00:00:00Z', wanted: 'claude', handover: '' } };
  refuse = {}; sent = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = url.replace('/api/v4', '');
    if (init.method === 'POST') sent.push({ path, body: JSON.parse(String(init.body)) });
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (path === '/me') return reply({ me: { id: 'm', name: '林夏', avatarUrl: null, isAdmin: false } });
    if (path === '/tags') return reply({ tags: ['写作与表达', '品牌与营销', '编程与开发', '学习与生活'] });
    if (path === '/ai/tasks') return refuse.ai ? reply({ error: refuse.ai }, 503) : reply({ id: 't1' }, 201);
    if (path === '/ai/tasks/t1') return reply({ task });
    if (path === '/resources/batch') return refuse.batch ? reply({ error: refuse.batch }, 400) : reply({ ids: ['a'] }, 201);
    return reply({ error: '没有这个接口' }, 404);
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const open = () => render(
  <MemoryRouter initialEntries={['/v4/share/new']}><V4Provider><Routes><Route path="/v4/share/new" element={<NewResource />} /><Route path="/v4/share" element={<p>分享页</p>} /></Routes></V4Provider></MemoryRouter>);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const box = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const titles = () => screen.getAllByLabelText(/^第 \d+ 条的标题$/).map(i => (i as HTMLInputElement).value);
const paste = (text = TEXT) => {
  click('批量上传');
  const area = screen.getByLabelText(/^Prompt 内容/);
  fireEvent.paste(area);
  fireEvent.change(area, { target: { value: text } });
};
const ready = () => screen.findByText(/AI 已/);
const batch = () => sent.filter(s => s.path === '/resources/batch');

test('粘贴就拆开；AI 一次归完整批，各条有自己的标题、标签、底色；一次发布', async () => {
  open();
  paste();
  expect(titles()).toEqual(['你是周报编辑', '标题生成器', '检查这段 SQL']);
  await ready();
  expect(sent.filter(s => s.path === '/ai/tasks').map(s => [s.body.feature, s.body.items.length])).toEqual([['batch', 3]]);
  expect(titles()).toEqual(['周报改写助手', '标题生成器', 'SQL 检查助手']);
  click('发布 3 条');
  expect(await screen.findByText('分享页')).toBeTruthy();
  expect(screen.getByText('已发布 3 条，全员可见')).toBeTruthy();
  const { items, tagsTaskId } = batch()[0].body;
  expect(tagsTaskId).toBe('t1');
  expect(items.map((i: any) => [i.title, i.tags, i.paint, i.tagsAt])).toEqual([
    ['周报改写助手', ['写作与表达'], 'yellow', 0], ['标题生成器', ['品牌与营销', '写作与表达'], 'blue', 1], ['SQL 检查助手', ['编程与开发'], 'violet', 2]]);
  // 第一行只是名字的挪进标题；自己带的步骤还在
  expect(items[1].content).toBe('你是运营。\n1. 不超过 20 字\n2. 用数字开头');
});

test('没归完先不发；人改过的标题、标签、底色、正文，AI 结果来了也不动', async () => {
  task = { ...task, status: 'running' };
  open();
  paste();
  click('发布 3 条');
  expect(screen.getByRole('alert').textContent).toMatch(/正在归类/);
  fireEvent.change(box('第 1 条的标题'), { target: { value: '我起的' } });
  fireEvent.click(await screen.findByRole('button', { name: '学习与生活' }));
  click('色卡：深海墨蓝');
  click('看第 2 条');
  fireEvent.change(box('第 2 条的正文'), { target: { value: '标题生成器\n我改过的' } });
  task = { ...task, status: 'done' };
  await waitFor(() => expect(screen.getByText(/AI 已/)).toBeTruthy(), { timeout: 3000 });
  click('发布 3 条');
  await screen.findByText('分享页');
  const [one, two] = batch()[0].body.items;
  expect([one.title, one.tags, one.paint, one.tagsAt]).toEqual(['我起的', ['学习与生活'], 'ink', undefined]);
  expect([two.content, two.tags, two.tagsAt]).toEqual(['标题生成器\n我改过的', ['品牌与营销', '写作与表达'], 1]);
});

test('很长的一批：交给 AI 的每条只给开头、整个请求不超过接口的 256 KB；发布的还是全文', async () => {
  const long = '长'.repeat(20000);
  open();
  paste(['1. ', '2. ', '3. '].map(no => no + '你是运营。' + long).join('\n'));
  await ready();
  const asked = sent.find(s => s.path === '/ai/tasks')!.body;
  expect(asked.items.map((i: any) => i.content.length)).toEqual([20000, 20000, 20000]);
  expect(new TextEncoder().encode(JSON.stringify(asked)).length).toBeLessThan(256 * 1024);
  click('发布 3 条');
  await screen.findByText('分享页');
  // 第 2 条的结果说第一行是名字，太长了不当名字
  expect(batch()[0].body.items.map((i: any) => i.content.length)).toEqual([20005, 20005, 20005]);
});

test('介绍写在标题下面；占位换成空、别的字不动，能还原；发布时一起存', async () => {
  const text = '1. 标题生成器\n看最近XX天的 PR，发给[负责人]\n2. 从第一性原理出发，修复一下';
  // 位置是连着第一行「标题生成器」数的
  const body = '标题生成器\n看最近XX天的 PR，发给[负责人]';
  task = { ...task, result: { items: [
    { title: '标题生成器', summary: '找出最慢的几个', nameLine: true, tags: ['编程与开发'], blanks: [{ at: body.indexOf('XX'), text: 'XX', name: '天数', multiline: false }, { at: body.indexOf('['), text: '[负责人]', name: '负责人', multiline: false }] },
    { title: '根因修复', summary: '先找本质原因再动手', nameLine: false, tags: ['编程与开发'], blanks: [{ at: 1, text: '对不上的', name: '坏的', multiline: false }] }] } };
  open();
  paste(text);
  await ready();
  expect(box('第 1 条的正文').value).toBe('看最近{{天数}}天的 PR，发给{{负责人}}');
  expect(screen.getByText(/标出 2 处要填的：「XX」换成 天数，「\[负责人\]」换成 负责人/)).toBeTruthy();
  expect(within(screen.getByLabelText('卡片实时预览', { selector: 'article' })).getByText('找出最慢的几个')).toBeTruthy();
  click('还原');
  expect(box('第 1 条的正文').value).toBe('看最近XX天的 PR，发给[负责人]');
  click('重新标上');
  click('看第 2 条');
  expect(box('第 2 条的正文').value).toBe('从第一性原理出发，修复一下');
  expect(screen.queryByText(/处要填的/)).toBeNull();
  fireEvent.change(box('第 2 条的介绍'), { target: { value: '我写的介绍' } });
  click('发布 2 条');
  await screen.findByText('分享页');
  expect(batch()[0].body.items.map((i: any) => [i.summary, i.content, i.aiTaskId])).toEqual([['找出最慢的几个', '看最近{{天数}}天的 PR，发给{{负责人}}', 't1'], ['我写的介绍', '从第一性原理出发，修复一下', undefined]]);
});

test('重新识别：交给 AI 的是没换过占位的原文；还原过的、自己改过的正文不再标', async () => {
  const blanks = [{ at: 1, text: 'XX', name: '天数', multiline: false }];
  task = { ...task, result: { items: [1, 2, 3].map(n => ({ title: `第${n}个`, summary: '', nameLine: false, tags: [], blanks })) } };
  open();
  paste('1. 看XX天\n2. 查XX天\n3. 改XX天');
  await ready();
  click('看第 2 条');
  click('还原');
  click('看第 3 条');
  fireEvent.change(box('第 3 条的正文'), { target: { value: '改XX天，再查一遍' } });
  click('重新识别');
  await screen.findByText(/AI 正在/);
  await ready();
  expect(sent.filter(s => s.path === '/ai/tasks')[1].body.items.map((i: any) => i.content)).toEqual(['看XX天', '查XX天', '改XX天，再查一遍']);
  const seen = [1, 2, 3].map(n => { if (screen.queryByRole('button', { name: `看第 ${n} 条` })) click(`看第 ${n} 条`); return box(`第 ${n} 条的正文`).value; });
  expect(seen).toEqual(['看{{天数}}天', '查XX天', '改XX天，再查一遍']);
});

test('去掉一条、并到上一条：剩下的标签还对得上原来那一条；并回去一个字不少', async () => {
  open();
  paste();
  await ready();
  click('去掉第 1 条');
  expect(titles()).toEqual(['标题生成器', 'SQL 检查助手']);
  click('看第 2 条');
  click('并到第 1 条');
  expect(box('第 1 条的正文').value).toBe('你是运营。\n1. 不超过 20 字\n2. 用数字开头\n3. 检查这段 SQL');
  click('发布 1 条');
  await screen.findByText('分享页');
  expect(batch()[0].body.items.map((i: any) => i.tagsAt)).toEqual([1]);
});

test('AI 用不了：说明原因，标题先用第一行，自己选标签照样能发', async () => {
  refuse.ai = 'AI 助手不在线。可以先自己填';
  open();
  paste();
  expect(await screen.findByText('AI 助手不在线，标题先用了第一行，标签请自己选')).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: '写作与表达' }));
  click('发布 3 条');
  await screen.findByText('分享页');
  expect(batch()[0].body).toMatchObject({ tagsTaskId: '', items: [{ title: '你是周报编辑', tags: ['写作与表达'] }, { content: '标题生成器\n你是运营。\n1. 不超过 20 字\n2. 用数字开头' }, {}] });
});

test('有一条不行：标题空着的指出是第几条；后端不收的留在页面上能接着改', async () => {
  open();
  paste();
  await ready();
  fireEvent.change(box('第 3 条的标题'), { target: { value: ' ' } });
  click('发布 3 条');
  expect(screen.getByRole('alert').textContent).toBe('第 3 条的标题还没填');
  expect(batch()).toEqual([]);
  fireEvent.change(box('第 3 条的标题'), { target: { value: '补上' } });
  refuse.batch = '第 2 条：没有这个用途标签';
  click('发布 3 条');
  expect(await screen.findByText('第 2 条：没有这个用途标签')).toBeTruthy();
  expect(titles()).toEqual(['周报改写助手', '标题生成器', '补上']);
});

test('换个拆法、回到原文；没带序号的、太多的说清楚', async () => {
  open();
  paste();
  fireEvent.click(within(screen.getByRole('group', { name: '换个拆法' })).getByRole('button', { name: '按「1.」拆成 5 条' }));
  expect(titles()).toHaveLength(5);
  click('重新拆分');
  const area = screen.getByLabelText(/^Prompt 内容/) as HTMLTextAreaElement;
  expect(area.value).toBe(TEXT);
  fireEvent.change(area, { target: { value: '没有序号\n的两行' } });
  expect(screen.getByText(/没认出两条以上/)).toBeTruthy();
  expect((screen.getByRole('button', { name: '拆开' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(area, { target: { value: Array.from({ length: 31 }, (_, i) => `${i + 1}. 第${i}句`).join('\n') } });
  expect(screen.getByRole('alert').textContent).toBe('认出 31 条，一次最多 30 条，请分几次贴');
});

test('在「一条」里贴了好几条会提示，点了直接拆；切去 Skill 再回来，拆好的还在', async () => {
  open();
  fireEvent.change(screen.getByLabelText(/Prompt 内容/), { target: { value: TEXT } });
  click('拆成 3 条分别录入');
  await ready();
  fireEvent.change(box('第 1 条的标题'), { target: { value: '改过' } });
  click('Skill');
  expect(screen.getByText('Skill 来源')).toBeTruthy();
  click('Prompt');
  expect(titles()[0]).toBe('改过');
});

test('底色轮着用：同一类的也不堆成一种颜色，换标签不变色；自己选的不动（#176）', async () => {
  task = { ...task, result: { items: Array.from({ length: 8 }, (_, n) => ({ title: `第${n + 1}个`, summary: '', nameLine: false, tags: ['编程与开发'], blanks: [] })) } };
  open();
  paste(Array.from({ length: 8 }, (_, n) => `${n + 1}. 检查第 ${n + 1} 段代码`).join('\n'));
  await ready();
  click('写作与表达');
  click('看第 3 条');
  click('色卡：深海墨蓝');
  click('发布 8 条');
  await screen.findByText('分享页');
  expect(batch()[0].body.items.map((i: any) => i.paint)).toEqual(['yellow', 'blue', 'ink', 'peach', 'green', 'ink', 'sky', 'white']);
});

test('直接渲染 BatchStudio：传入 start 直接拆开并展示拆分后的各条标题', async () => {
  render(
    <MemoryRouter initialEntries={['/v4/share/new']}>
      <V4Provider>
        <BatchStudio modes={null} text={TEXT} onText={() => {}} tags={['写作与表达', '编程与开发']} start />
      </V4Provider>
    </MemoryRouter>,
  );
  await ready();
  expect(titles()).toEqual(['周报改写助手', '标题生成器', 'SQL 检查助手']);
});

test('批量上传：拆分前右侧有叠卡预览框架；解析中顶部与每条书签均有进度条/骨架反馈（#194）', async () => {
  task = { ...task, status: 'running' };
  const { container } = open();
  click('批量上传');
  expect(container.querySelector('.v4-preview-stage.is-stacked')).toBeTruthy();
  expect(screen.getByLabelText('卡片实时预览', { selector: 'aside' })).toBeTruthy();

  const area = screen.getByLabelText(/^Prompt 内容/);
  fireEvent.paste(area);
  fireEvent.change(area, { target: { value: TEXT } });

  expect(container.querySelector('.v4-batch-ai-bar .v4-ai-progress')).toBeTruthy();
  expect(container.querySelector('.v4-bm-input-shell.is-scanning')).toBeTruthy();
  expect(container.querySelectorAll('.v4-bm-shimmer-row').length).toBe(2);
});
