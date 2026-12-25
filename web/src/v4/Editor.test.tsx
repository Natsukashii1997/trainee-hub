// 上传表单、改信息、发新版本的原有行为（issue #158 改结构之前先记下来）。
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EditInfo, NewResource, NewVersion } from './Editor';
import { V4Provider } from './session';
import { makeZip } from './skillFile';

const PROMPT = {
  id: 'r1', type: 'prompt', title: '周报助手', summary: '十分钟写完周报', tags: ['写作与表达'], original: true, status: 'published', isOwner: true, collected: null,
  version: { no: 2, content: '写周报：{{本周}}', exampleInput: '', exampleOutput: '样例全文', changelog: '', package: null },
};
let resource: Record<string, unknown>;
let sent: { method: string; path: string; body: Record<string, unknown> }[];

beforeEach(() => {
  resource = PROMPT;
  sent = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = url.replace('/api/v4', '');
    const method = init.method ?? 'GET';
    if (method !== 'GET') sent.push({ method, path, body: JSON.parse(String(init.body ?? '{}')) });
    const body = path === '/me' ? { me: { id: 'm1', name: '林夏', avatarUrl: null, isAdmin: false } }
      : path === '/tags' ? { tags: ['写作与表达', '调研与分析', '品牌与营销', '产品与设计'] }
        : path.endsWith('/versions') ? { version: { no: 3 } } : { resource };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const open = (page: ReactNode, at = '/v4/share/r1/edit') => render(
  <MemoryRouter initialEntries={[at]}>
    <V4Provider>
      <Routes>
        <Route path="/v4/share/new" element={page} />
        <Route path="/v4/share/:id/edit" element={page} />
        <Route path="/v4/share/:id" element={<p>详情页</p>} />
      </Routes>
    </V4Provider>
  </MemoryRouter>,
);
const value = (label: RegExp) => (screen.getByLabelText(label) as HTMLInputElement).value;
const type = (label: RegExp, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });

describe('改信息', () => {
  test('带出原来的内容，改完存回去，回到详情页', async () => {
    open(<EditInfo />);
    expect(await screen.findByRole('heading', { name: '改信息' })).toBeTruthy();
    expect(screen.getByText('周报助手')).toBeTruthy(); // 标题旁边写着改的是哪一个
    expect([value(/^标题/), value(/^一句话介绍/)]).toEqual(['周报助手', '十分钟写完周报']);
    expect((screen.getByLabelText('这是我原创的') as HTMLInputElement).checked).toBe(true);
    type(/^标题/, '周报小助手');
    fireEvent.click(await screen.findByRole('button', { name: '调研与分析' }));
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(await screen.findByText('详情页')).toBeTruthy();
    expect(sent[0].body).toMatchObject({ title: '周报小助手', summary: '十分钟写完周报', tags: ['写作与表达', '调研与分析'], original: true });
  });

  test('标题不能空，标签最多三个；提交前就拦下', async () => {
    open(<EditInfo />);
    await screen.findByRole('heading', { name: '改信息' });
    fireEvent.click(await screen.findByRole('button', { name: '调研与分析' }));
    fireEvent.click(screen.getByRole('button', { name: '品牌与营销' }));
    expect((screen.getByRole('button', { name: '产品与设计' }) as HTMLButtonElement).disabled).toBe(true);
    type(/^标题/, '  ');
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(screen.getByRole('alert').textContent).toBe('标题还没填');
    expect(sent).toEqual([]);
  });

  test('不是上传的人，改信息和发新版本都进不去', async () => {
    resource = { ...PROMPT, isOwner: false };
    open(<EditInfo />);
    expect(await screen.findByText('只有上传的人能改。')).toBeTruthy();
    cleanup();
    open(<NewVersion />);
    expect(await screen.findByText('只有上传的人能改。')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '保存新版本' })).toBeNull();
  });
});

test('发新版本：从现在的正文改起，写上更新说明', async () => {
  open(<NewVersion />);
  expect(await screen.findByRole('heading', { name: '发新版本' })).toBeTruthy();
  expect(screen.getByText('周报助手')).toBeTruthy();
  expect(screen.getByText(/保存后全员拿到的就是新版本，旧版本会保留。$/)).toBeTruthy(); // 提醒后果的话要留着（#176）
  expect(value(/^Prompt 正文/)).toBe('写周报：{{本周}}');
  type(/^Prompt 正文/, '写周报：{{本周}}，分三点');
  type(/^更新说明/, '改成三点');
  fireEvent.click(screen.getByRole('button', { name: '保存新版本' }));
  expect(await screen.findByText('详情页')).toBeTruthy();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ method: 'POST', path: '/resources/r1/versions', body: { content: '写周报：{{本周}}，分三点', exampleOutput: '样例全文', changelog: '改成三点' } });
});

test('上传 Skill：标题和介绍从包里读；换一个包时，作者改过的不覆盖', async () => {
  const zip = (name: string, about: string) => makeZip(name, [{ path: `${name}/SKILL.md`, data: new TextEncoder().encode(`---\nname: ${name}\ndescription: ${about}\n---\n正文`) }]);
  open(<NewResource />, '/v4/share/new?type=skill');
  fireEvent.change(await screen.findByLabelText('选择 Skill 的 ZIP'), { target: { files: [zip('weekly', '写周报')] } });
  await waitFor(() => expect([value(/^标题/), value(/^一句话介绍/)]).toEqual(['weekly', '写周报']));
  type(/^标题/, '我的周报');
  // 选过之后可以直接换，也可能要先点「更换」，都是同一个选文件的框
  const again = screen.queryByLabelText('选择 Skill 的 ZIP') ?? screen.getByLabelText(/ZIP/);
  fireEvent.change(again, { target: { files: [zip('monthly', '写月报')] } });
  await waitFor(() => expect(value(/^一句话介绍/)).toBe('写月报'));
  expect(value(/^标题/)).toBe('我的周报');
});

test.each(['published', 'unpublished'])('从飞书收录、上架过的内容（%s），发新版本不能把样例清空；自己上传的可以', async status => {
  resource = { ...PROMPT, status, collected: { by: '林夏' } };
  open(<NewVersion />);
  await screen.findByRole('heading', { name: '发新版本' });
  type(/^效果样例：输出/, '');
  fireEvent.click(screen.getByRole('button', { name: '保存新版本' }));
  expect(screen.getByRole('alert').textContent).toBe('收录的内容要有效果样例（输出的文字或截图）');
  expect(sent).toEqual([]);
  cleanup();
  resource = PROMPT;
  open(<NewVersion />);
  await screen.findByRole('heading', { name: '发新版本' });
  type(/^效果样例：输出/, '');
  fireEvent.click(screen.getByRole('button', { name: '保存新版本' }));
  expect(await screen.findByText('详情页')).toBeTruthy();
  expect(sent[0].body.exampleOutput).toBe('');
});

test('从飞书收录的，改信息时介绍必填；自己上传的可以留空', async () => {
  resource = { ...PROMPT, collected: { by: '林夏' } };
  open(<EditInfo />);
  await screen.findByRole('heading', { name: '改信息' });
  type(/^一句话介绍/, '');
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  expect(screen.getByRole('alert').textContent).toBe('一句话介绍还没填');
  expect(screen.queryByText(/可以不填/)).toBeNull();
  expect(sent).toEqual([]);
  cleanup();
  resource = PROMPT;
  open(<EditInfo />);
  await screen.findByRole('heading', { name: '改信息' });
  type(/^一句话介绍/, '');
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  expect(await screen.findByText('详情页')).toBeTruthy();
  expect(sent[0].body.summary).toBe('');
});
