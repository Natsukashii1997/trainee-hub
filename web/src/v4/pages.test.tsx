// 详情、知识页面、问答记录、搜索四页现在的行为：显示什么、谁能看到什么、条件怎么进地址和请求
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Detail from './Detail';
import KnowledgePage from './KnowledgePage';
import Qa from './Qa';
import Search from './Search';
import { V4Provider } from './session';

const at = '2026-12-20T02:00:00Z';
const resource = (over = {}) => ({
  id: 'r1', type: 'prompt', title: '周报助手', summary: '一句话介绍', tags: ['写作与表达'], authorName: '林夏', original: true, status: 'published',
  publishedAt: at, updatedAt: at, favorited: false, example: '样例开头', fillable: false, helpCount: 0, useCount: 0, paint: null, excerpt: '', packageName: null, packageSize: null, githubUrl: null,
  help: { people: 0, week: { people: 0, noted: 0 }, mine: null, notes: [] }, isOwner: false, byMe: false, canManage: false, collected: null,
  version: { no: 2, content: '正文第二版', exampleInput: '原始记录', exampleOutput: '样例全文', changelog: '写短了', createdAt: at, package: null },
  versions: [{ no: 2, changelog: '写短了', createdAt: at }, { no: 1, changelog: '', createdAt: at }], unpublished: null, ...over,
});
const page = (over = {}) => ({
  id: 'p1', title: '先写目标', summary: '目标在前', topic: '方法', status: 'published', updatedAt: at, version: 3, content: '## 怎么做\n\n写清楚要什么', links: {},
  changes: [{ on: at, text: '示例改成一个' }], sources: [{ id: 's1', title: '原文档', url: 'https://example.com/doc' }], merged: [], ai: null, ...over,
});
const entry = (over = {}) => ({ id: 'q1', agent: '亚古兽', model: 'gpt', question: '怎么写目标', answer: '先写结果', sources: [], feedback: null, askedAt: at, resolution: null, collected: null, ...over });
const card = { id: 'p1', title: '先写目标', summary: '目标在前', topic: '方法', status: 'published', updatedAt: at };

let isAdmin: boolean;
let replies: Record<string, unknown>;
let calls: string[];
beforeEach(() => {
  isAdmin = false; calls = []; replies = {};
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    const path = decodeURIComponent(input.replace(/^.*\/api\/v4/, '')).replace(/\+/g, ' ');
    if (path === '/me') return new Response(JSON.stringify({ me: { id: 'm', name: '林夏', avatarUrl: null, isAdmin } }));
    calls.push(path);
    const body = replies[path] ?? replies[path.split('?')[0]];
    return new Response(JSON.stringify(body ?? { error: '没有这个接口' }), { status: body ? 200 : 404 });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const Where = () => { const { pathname, search } = useLocation(); return <output aria-label="地址">{decodeURIComponent(pathname + search)}</output>; };
const where = () => screen.getByLabelText('地址').textContent;
const open = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <V4Provider>
      <Routes>
        <Route path="/v4/share/:id" element={<Detail />} />
        <Route path="/v4/knowledge/qa" element={<Qa />} />
        <Route path="/v4/knowledge/:id" element={<KnowledgePage />} />
        <Route path="/v4/search" element={<Search />} />
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </V4Provider>
  </MemoryRouter>,
);
const search = (label: string, text: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
  fireEvent.submit(screen.getByRole('search'));
};

test('详情：标题、介绍、标签、作者、样例、正文、版本都在；关闭回分享', async () => {
  replies = { '/resources/r1': { resource: resource() }, '/resources/r1/versions/1': { version: { ...resource().version, no: 1, content: '正文第一版' } } };
  open('/v4/share/r1');
  expect(await screen.findByRole('heading', { level: 1, name: '周报助手' })).toBeTruthy();
  for (const text of ['一句话介绍', 'Prompt', '原创', '写作与表达', '林夏 · 2026.12.20', '原始记录', '样例全文', '正文第二版']) expect(screen.getByText(text)).toBeTruthy();
  expect(screen.queryByRole('link', { name: '编辑' })).toBeNull();
  expect(screen.queryByRole('button', { name: '更多操作' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '版本记录' }));
  expect(screen.getByText('写短了')).toBeTruthy();
  expect(screen.getByText('首次上传')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /第 1 版/ }));
  expect(await screen.findByText('正文第一版')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '回到当前版本' }));
  expect(await screen.findByText('正文第二版')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  expect(where()).toBe('/v4/share');
});

test('详情：自己的草稿标出来，右上角能编辑、更多菜单里能改信息和发新版本；非所有者管理者看草稿不画空更多菜单', async () => {
  replies = { '/resources/r1': { resource: resource({ status: 'draft', publishedAt: null, original: false, isOwner: true, canManage: true }) } };
  const own = open('/v4/share/r1');
  expect(await screen.findByText('草稿')).toBeTruthy();
  expect(screen.getByText('这是草稿，其他成员看不到。')).toBeTruthy();
  expect(screen.queryByText('原创')).toBeNull();
  expect(screen.getByRole('link', { name: '编辑' }).getAttribute('href')).toBe('/v4/share/r1/edit');
  fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
  expect(screen.getByRole('menuitem', { name: '改信息' }).getAttribute('href')).toBe('/v4/share/r1/edit');
  expect(screen.getByRole('menuitem', { name: '发新版本' }).getAttribute('href')).toBe('/v4/share/r1/version');
  own.unmount();

  replies = { '/resources/r1': { resource: resource({ status: 'draft', publishedAt: null, original: false, isOwner: false, canManage: true }) } };
  open('/v4/share/r1');
  expect(await screen.findByText('这是草稿，其他成员看不到。')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '更多操作' })).toBeNull();
});

test('知识页面：标题、摘要、主题、最近变化、正文、来源都在；普通成员没有编辑和历史版本', async () => {
  replies = { '/knowledge/pages/p1': { page: page() } };
  open('/v4/knowledge/p1');
  expect(await screen.findByRole('heading', { level: 1, name: '先写目标' })).toBeTruthy();
  expect(screen.getByText('目标在前')).toBeTruthy();
  expect(screen.getByText('方法 · 2026.12.20 周日 更新')).toBeTruthy();
  expect(within(screen.getByRole('region', { name: '最近变化' })).getByText(/示例改成一个/)).toBeTruthy();
  expect(screen.getByRole('heading', { level: 2, name: '怎么做' })).toBeTruthy();
  expect(within(screen.getByRole('region', { name: '来源' })).getByRole('link', { name: '原文档' }).getAttribute('href')).toBe('https://example.com/doc');
  expect(screen.getByRole('link', { name: /知识库/ }).getAttribute('href')).toBe('/v4/knowledge');
  expect(screen.queryByRole('link', { name: '编辑' })).toBeNull();
  expect(screen.queryByRole('button', { name: '历史版本' })).toBeNull();
});

test('知识页面：管理者能编辑、能看历史版本；并走的页面跳到留下的那一页', async () => {
  isAdmin = true;
  replies = { '/knowledge/pages/p0': { page: page() }, '/knowledge/pages/p1': { page: page() } };
  open('/v4/knowledge/p0');
  await waitFor(() => expect(where()).toBe('/v4/knowledge/p1'));
  expect((await screen.findByRole('link', { name: '编辑' })).getAttribute('href')).toBe('/v4/knowledge/p1/edit');
  expect(screen.getByRole('button', { name: '历史版本' })).toBeTruthy();
});

test('问答记录：搜索和筛选都进地址和请求，互相保留；显示条数', async () => {
  replies = { '/qa': { entries: [entry()], total: 7 } };
  open('/v4/knowledge/qa');
  expect(await screen.findByText('怎么写目标')).toBeTruthy();
  expect(screen.getByText('共 7 条')).toBeTruthy();
  search('搜索问题和答案', ' 目标 ');
  await waitFor(() => expect(calls.at(-1)).toBe('/qa?q=目标'));
  fireEvent.click(screen.getByRole('button', { name: '没答上来' }));
  await waitFor(() => expect(calls.at(-1)).toBe('/qa?q=目标&filter=unanswered'));
  expect(where()).toBe('/v4/knowledge/qa?q=目标&filter=unanswered');
  expect(screen.getByRole('button', { name: '没答上来' }).getAttribute('aria-pressed')).toBe('true');
});

test('问答记录：没有结果能清空条件；一条都没有时说清楚', async () => {
  replies = { '/qa': { entries: [], total: 0 } };
  open('/v4/knowledge/qa?q=没有的词');
  fireEvent.click(await screen.findByRole('button', { name: '清空条件' }));
  expect(await screen.findByText(/^还没有问答记录/)).toBeTruthy();
  expect(where()).toBe('/v4/knowledge/qa');
});

test('搜索：没有词不请求；搜了分三组显示，超出的能看全部', async () => {
  replies = { '/search': { knowledge: [card], knowledgeTotal: 9, qa: [entry()], qaTotal: 1, tools: [resource()], toolTotal: 1 } };
  open('/v4/search');
  expect(await screen.findByRole('heading', { level: 1, name: '搜索' })).toBeTruthy();
  expect(calls).toEqual([]);
  search('搜索全部', ' 目标 ');
  const knowledge = await screen.findByRole('region', { name: '知识库' });
  expect(calls).toEqual(['/search?q=目标']);
  expect(where()).toBe('/v4/search?q=目标');
  expect(within(knowledge).getByRole('link', { name: '先写目标' }).getAttribute('href')).toBe('/v4/knowledge/p1');
  expect(decodeURIComponent(within(knowledge).getByRole('link', { name: '看全部 9 条' }).getAttribute('href')!)).toBe('/v4/knowledge?q=目标');
  expect(within(screen.getByRole('region', { name: '历史问答' })).getByText('怎么写目标')).toBeTruthy();
  const tools = screen.getByRole('region', { name: '工具' });
  expect(within(tools).getByRole('link', { name: '周报助手' }).getAttribute('href')).toBe('/v4/share/r1');
  expect(within(tools).queryByRole('link', { name: /看全部/ })).toBeNull();
});
