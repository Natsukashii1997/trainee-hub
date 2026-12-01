// @vitest-environment jsdom
import { test, expect, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { SessionProvider, ToastProvider } from '../components/ui';
import { AIAccess } from './Admin';

function mount(role: string) {
  localStorage.setItem('trainee-hub:demo-role', role);
  return render(<MemoryRouter initialEntries={['/admin/ai']}><SessionProvider><ToastProvider><Routes><Route path="/admin/ai" element={<AIAccess />} /></Routes></ToastProvider></SessionProvider></MemoryRouter>);
}

test('AI 与接入：不调用 AI 时默认执行方没有切换按钮，四块都在', () => {
  mount('admin');
  const exec = screen.getByRole('region', { name: '默认执行方' });
  expect(within(exec).getByText('无 · 本应用当前不调用 AI')).toBeTruthy();
  expect(within(exec).queryAllByRole('button')).toHaveLength(0);
  for (const name of ['功能清单', '功能链路', '对外开放', '数据对象']) expect(screen.getByRole('region', { name })).toBeTruthy();
  expect(within(screen.getByRole('region', { name: '对外开放' })).getByText('未配置')).toBeTruthy();
  cleanup();
});

test('AI 与接入：点功能看链路，AI 产出那一段标在工作台外', () => {
  mount('admin');
  const flow = () => screen.getByRole('region', { name: '功能链路' });
  expect(within(flow()).getByRole('heading', { name: '答疑答案草稿' })).toBeTruthy();
  expect(within(flow()).getAllByText('工作台外（机器人）')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: /这一步可以用 · 推荐 AI 资产/ }));
  expect(within(flow()).getByRole('heading', { name: '这一步可以用 · 推荐 AI 资产' })).toBeTruthy();
  expect(within(flow()).queryAllByText('工作台外（机器人）')).toHaveLength(0);
  expect(within(flow()).getByText('不需要（不是 AI 产出）')).toBeTruthy();
  cleanup();
});

test('AI 与接入：非管理员看到拦截说明', () => {
  mount('trainee');
  expect(screen.getByText('管理后台只对管理员开放')).toBeTruthy();
  expect(screen.queryByText('无 · 本应用当前不调用 AI')).toBeNull();
  cleanup();
});

test('AI 与接入：管理员可勾选权限范围签发密钥（明文只显示一次）并吊销', async () => {
  const issuedAt = '2026-12-01T02:00:00.000Z';
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url === '/api/demo/identities') return json({ identities: [{ id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true }] });
    if (url === '/api/me') return json({ me: { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true }, demo: true });
    if (url === '/api/admin/bot-clients') {
      return json({ clients: [{ clientKey: 'agumon', name: '亚古兽（常浩的企业分身）', keyConfigured: false, activeClientId: null, scopes: [], memberIds: null, issuedAt: null, lastCalledAt: null }] });
    }
    if (url === '/api/admin/bot-clients/issue' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as { scopes: string[] };
      expect(body.scopes).toEqual(['context:read', 'qa:write']);
      return json({
        client: { clientKey: 'agumon', name: '亚古兽（常浩的企业分身）', keyConfigured: true, activeClientId: 'bc-1', scopes: body.scopes, memberIds: null, issuedAt, lastCalledAt: null },
        token: 'th_bot_once_secret_token',
      });
    }
    if (url === '/api/admin/bot-clients/revoke' && init?.method === 'POST') {
      return json({
        client: { clientKey: 'agumon', name: '亚古兽（常浩的企业分身）', keyConfigured: false, activeClientId: null, scopes: [], memberIds: null, issuedAt: null, lastCalledAt: null },
        revokedCount: 1,
      });
    }
    return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  try {
    mount('admin');
    const openApi = screen.getByRole('region', { name: '对外开放' });
    await waitFor(() => expect(within(openApi).getByText('未配置')).toBeTruthy());

    // 取消勾选「送达与核对回执」后签发
    const receiptsChk = within(openApi).getByLabelText(/送达与核对回执/);
    fireEvent.click(receiptsChk);
    fireEvent.click(within(openApi).getByRole('button', { name: '签发密钥' }));

    await waitFor(() => expect(within(openApi).getByText('已配置')).toBeTruthy());
    expect(within(openApi).getByText('th_bot_once_secret_token')).toBeTruthy();

    // 隐藏一次性密钥
    fireEvent.click(within(openApi).getByRole('button', { name: '我已保存，隐藏' }));
    expect(within(openApi).queryByText('th_bot_once_secret_token')).toBeNull();

    // 吊销密钥
    fireEvent.click(within(openApi).getByRole('button', { name: '吊销' }));
    await waitFor(() => expect(within(openApi).getByText('未配置')).toBeTruthy());
    expect((within(openApi).getByRole('button', { name: '吊销' }) as HTMLButtonElement).disabled).toBe(true);
  } finally {
    vi.unstubAllGlobals();
    cleanup();
  }
});
