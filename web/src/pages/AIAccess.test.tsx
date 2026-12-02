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

test('AI 与接入：不调用 AI 时默认执行方没有切换按钮，四块都在；未读回密钥状态时显示状态未知并禁止操作', async () => {
  const fetchMock = vi.fn(async () => { throw new Error('offline'); });
  vi.stubGlobal('fetch', fetchMock);
  try {
    mount('admin');
    const exec = screen.getByRole('region', { name: '默认执行方' });
    expect(within(exec).getByText('无 · 本应用当前不调用 AI')).toBeTruthy();
    expect(within(exec).queryAllByRole('button')).toHaveLength(0);
    for (const name of ['功能清单', '功能链路', '对外开放', '数据对象']) expect(screen.getByRole('region', { name })).toBeTruthy();
    const openApi = screen.getByRole('region', { name: '对外开放' });
    await waitFor(() => expect(within(openApi).getByText('状态未知')).toBeTruthy());
    expect(within(openApi).queryByText('未配置')).toBeNull();
    expect((within(openApi).getByRole('button', { name: '签发密钥' }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(openApi).getByRole('button', { name: '吊销' }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(openApi).getByRole('button', { name: '重新读取' })).toBeTruthy();
  } finally {
    vi.unstubAllGlobals();
    cleanup();
  }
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

test('AI 与接入：读回状态后区分首次签发与轮换，一次性交付且页面不明文渲染密钥，可吊销', async () => {
  const issuedAt = '2026-12-01T02:00:00.000Z';
  const issueBodies: Record<string, unknown>[] = [];
  const revokeBodies: Record<string, unknown>[] = [];
  const writeText = vi.fn(async (_t: string) => {});
  const prevClipboard = navigator.clipboard;
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url === '/api/demo/identities') return json({ identities: [{ id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true }] });
    if (url === '/api/me') return json({ me: { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true }, demo: true });
    if (url === '/api/admin/bot-clients') {
      return json({ clients: [{ clientKey: 'agumon', name: '亚古兽（常浩的企业分身）', keyConfigured: false, activeClientId: null, scopes: [], memberIds: null, issuedAt: null, lastCalledAt: null }] });
    }
    if (url === '/api/admin/bot-clients/issue' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      issueBodies.push(body);
      const isFirst = issueBodies.length === 1;
      return json({
        client: {
          clientKey: 'agumon',
          name: '亚古兽（常浩的企业分身）',
          keyConfigured: true,
          activeClientId: isFirst ? 'bc-1' : 'bc-2',
          scopes: body.scopes,
          memberIds: isFirst ? ['u-lin'] : body.memberIds,
          issuedAt,
          lastCalledAt: null,
        },
        token: isFirst ? 'th_bot_once_secret_token_1' : 'th_bot_once_secret_token_2',
      });
    }
    if (url === '/api/admin/bot-clients/revoke' && init?.method === 'POST') {
      revokeBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return json({
        client: { clientKey: 'agumon', name: '亚古兽（常浩的企业分身）', keyConfigured: false, activeClientId: null, scopes: [], memberIds: null, issuedAt: null, lastCalledAt: null },
        revokedCount: 1,
      });
    }
    return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  try {
    const view = mount('admin');
    const openApi = screen.getByRole('region', { name: '对外开放' });
    await waitFor(() => expect(within(openApi).getByText('未配置')).toBeTruthy());

    // 首次签发：取消勾选「送达与核对回执」，带 expectedActiveClientId: null；明文只交付到剪贴板，绝不渲染到页面
    const receiptsChk = within(openApi).getByLabelText(/送达与核对回执/);
    fireEvent.click(receiptsChk);
    fireEvent.click(within(openApi).getByRole('button', { name: '签发密钥' }));

    await waitFor(() => expect(within(openApi).getByText('已配置')).toBeTruthy());
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('th_bot_once_secret_token_1'));
    expect(view.container.textContent).not.toContain('th_bot_once_secret_token_1');
    expect(view.container.innerHTML).not.toContain('th_bot_once_secret_token_1');
    expect(within(openApi).getByText('限定 1 人（u-lin）')).toBeTruthy();
    expect(issueBodies[0]).toMatchObject({
      clientKey: 'agumon',
      scopes: ['context:read', 'qa:write'],
      expectedActiveClientId: null,
      memberIds: null,
    });

    // 轮换密钥：按钮文案变为「轮换密钥」，带 expectedActiveClientId: 'bc-1' 且保留 memberIds: ['u-lin']；同样不明文渲染
    fireEvent.click(within(openApi).getByRole('button', { name: '轮换密钥' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('th_bot_once_secret_token_2'));
    expect(view.container.textContent).not.toContain('th_bot_once_secret_token_2');
    expect(view.container.innerHTML).not.toContain('th_bot_once_secret_token_2');
    expect(issueBodies[1]).toMatchObject({
      clientKey: 'agumon',
      expectedActiveClientId: 'bc-1',
      memberIds: ['u-lin'],
    });

    // 吊销密钥：带所见的 clientId: 'bc-2'
    fireEvent.click(within(openApi).getByRole('button', { name: '吊销' }));
    await waitFor(() => expect(within(openApi).getByText('未配置')).toBeTruthy());
    expect(revokeBodies[0]).toMatchObject({ clientKey: 'agumon', clientId: 'bc-2' });
    expect((within(openApi).getByRole('button', { name: '吊销' }) as HTMLButtonElement).disabled).toBe(true);
  } finally {
    Object.defineProperty(navigator, 'clipboard', { value: prevClipboard, configurable: true });
    vi.unstubAllGlobals();
    cleanup();
  }
});

test('AI 与接入：剪贴板不可用时提供一次性下载/复制交付，仍不明文渲染且取出后立即清除', async () => {
  const prevClipboard = navigator.clipboard;
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  let downloadedBlob: Blob | null = null;
  const createObjectURL = vi.fn((blob: Blob) => { downloadedBlob = blob; return 'blob:once-key'; });
  const revokeObjectURL = vi.fn();
  const prevCreate = URL.createObjectURL;
  const prevRevoke = URL.revokeObjectURL;
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url === '/api/demo/identities') return json({ identities: [{ id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true }] });
    if (url === '/api/me') return json({ me: { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true }, demo: true });
    if (url === '/api/admin/bot-clients') {
      return json({ clients: [{ clientKey: 'agumon', name: '亚古兽（常浩的企业分身）', keyConfigured: false, activeClientId: null, scopes: [], memberIds: null, issuedAt: null, lastCalledAt: null }] });
    }
    if (url === '/api/admin/bot-clients/issue' && init?.method === 'POST') {
      return json({
        client: {
          clientKey: 'agumon',
          name: '亚古兽（常浩的企业分身）',
          keyConfigured: true,
          activeClientId: 'bc-fallback-1',
          scopes: ['context:read', 'qa:write', 'receipts:write'],
          memberIds: null,
          issuedAt: '2026-12-01T02:00:00.000Z',
          lastCalledAt: null,
        },
        token: 'th_bot_fallback_secret_token',
      });
    }
    return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  try {
    const view = mount('admin');
    const openApi = screen.getByRole('region', { name: '对外开放' });
    await waitFor(() => expect(within(openApi).getByText('未配置')).toBeTruthy());

    fireEvent.click(within(openApi).getByRole('button', { name: '签发密钥' }));
    await waitFor(() => expect(within(openApi).getByText('已配置')).toBeTruthy());
    expect(within(openApi).getByRole('button', { name: '下载一次性密钥' })).toBeTruthy();
    expect(view.container.textContent).not.toContain('th_bot_fallback_secret_token');
    expect(view.container.innerHTML).not.toContain('th_bot_fallback_secret_token');

    // 下载一次后立即销毁临时交付栏
    fireEvent.click(within(openApi).getByRole('button', { name: '下载一次性密钥' }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:once-key');
    expect(downloadedBlob).not.toBeNull();
    expect(await downloadedBlob!.text()).toBe('th_bot_fallback_secret_token\n');
    expect(within(openApi).queryByRole('button', { name: '下载一次性密钥' })).toBeNull();
    expect(view.container.innerHTML).not.toContain('th_bot_fallback_secret_token');
  } finally {
    clickSpy.mockRestore();
    URL.createObjectURL = prevCreate;
    URL.revokeObjectURL = prevRevoke;
    Object.defineProperty(navigator, 'clipboard', { value: prevClipboard, configurable: true });
    vi.unstubAllGlobals();
    cleanup();
  }
});

test('AI 与接入：吊销时另一会话已轮换密钥（revokedCount=0 且仍有生效密钥），不误报吊销成功并提示重新确认当前密钥', async () => {
  const revokeBodies: Record<string, unknown>[] = [];
  let revokeCall = 0;
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url === '/api/demo/identities') return json({ identities: [{ id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true }] });
    if (url === '/api/me') return json({ me: { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true }, demo: true });
    if (url === '/api/admin/bot-clients') {
      return json({
        clients: [{
          clientKey: 'agumon',
          name: '亚古兽（常浩的企业分身）',
          keyConfigured: true,
          activeClientId: 'bc-old',
          scopes: ['context:read'],
          memberIds: ['u-lin'],
          issuedAt: '2026-12-01T02:00:00.000Z',
          lastCalledAt: null,
        }],
      });
    }
    if (url === '/api/admin/bot-clients/revoke' && init?.method === 'POST') {
      revokeBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      revokeCall += 1;
      if (revokeCall === 1) {
        // 另一会话已将 bc-old 轮换为 bc-new，本次未吊销当前生效密钥
        return json({
          client: {
            clientKey: 'agumon',
            name: '亚古兽（常浩的企业分身）',
            keyConfigured: true,
            activeClientId: 'bc-new',
            scopes: ['context:read', 'qa:write'],
            memberIds: ['u-lin', 'u-xu'],
            issuedAt: '2026-12-01T03:00:00.000Z',
            lastCalledAt: null,
          },
          revokedCount: 0,
        });
      }
      return json({
        client: {
          clientKey: 'agumon',
          name: '亚古兽（常浩的企业分身）',
          keyConfigured: false,
          activeClientId: null,
          scopes: [],
          memberIds: null,
          issuedAt: null,
          lastCalledAt: null,
        },
        revokedCount: 1,
      });
    }
    return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  try {
    mount('admin');
    const openApi = screen.getByRole('region', { name: '对外开放' });
    await waitFor(() => expect(within(openApi).getByText('已配置')).toBeTruthy());
    expect(within(openApi).getByText('限定 1 人（u-lin）')).toBeTruthy();

    // 首次点击吊销，命中并发轮换分支
    fireEvent.click(within(openApi).getByRole('button', { name: '吊销' }));
    const alert = await waitFor(() => within(openApi).getByRole('alert'));
    expect(alert.textContent).toMatch(/被轮换|更换/);
    expect(alert.textContent).toMatch(/重新确认/);
    expect(screen.queryByText('密钥已吊销，立即失效')).toBeNull();
    expect(within(openApi).getByText('已配置')).toBeTruthy();
    expect(within(openApi).getByText('限定 2 人（u-lin、u-xu）')).toBeTruthy();
    expect((within(openApi).getByLabelText(/答疑记录与答案草稿/) as HTMLInputElement).checked).toBe(true);
    expect((within(openApi).getByRole('button', { name: '吊销' }) as HTMLButtonElement).disabled).toBe(false);
    expect(revokeBodies[0]).toMatchObject({ clientKey: 'agumon', clientId: 'bc-old' });

    // 确认新状态后再次吊销，携带最新的 bc-new 并成功吊销
    fireEvent.click(within(openApi).getByRole('button', { name: '吊销' }));
    await waitFor(() => expect(within(openApi).getByText('未配置')).toBeTruthy());
    expect(revokeBodies[1]).toMatchObject({ clientKey: 'agumon', clientId: 'bc-new' });
    expect(within(openApi).queryByRole('alert')).toBeNull();
  } finally {
    vi.unstubAllGlobals();
    cleanup();
  }
});

test('AI 与接入：延迟剪贴板操作期间串行锁定交付与密钥变更，阻止重复交付或轮换且只清除本次交付对应密钥', async () => {
  const prevClipboard = navigator.clipboard;
  const prevCreate = URL.createObjectURL;
  const prevRevoke = URL.revokeObjectURL;

  const createObjectURL = vi.fn(() => 'blob:should-not-duplicate');
  const revokeObjectURL = vi.fn();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  // 按顺序控制每次 writeText 调用的异步解析/拒绝
  const deferreds: { text: string; resolve: () => void; reject: (e: Error) => void }[] = [];
  let failImmediately = true;
  const writeText = vi.fn((text: string) => {
    if (failImmediately) return Promise.reject(new Error('clipboard unavailable'));
    return new Promise<void>((resolve, reject) => {
      deferreds.push({ text, resolve, reject });
    });
  });
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

  let issueCount = 0;
  let revokeCount = 0;
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url === '/api/demo/identities') return json({ identities: [{ id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true }] });
    if (url === '/api/me') return json({ me: { id: 'u-zhou', name: '周颖', role: 'mentor', isAdmin: true }, demo: true });
    if (url === '/api/admin/bot-clients') {
      return json({
        clients: [{
          clientKey: 'agumon',
          name: '亚古兽（常浩的企业分身）',
          keyConfigured: false,
          activeClientId: null,
          scopes: [],
          memberIds: null,
          issuedAt: null,
          lastCalledAt: null,
        }],
      });
    }
    if (url === '/api/admin/bot-clients/issue' && init?.method === 'POST') {
      issueCount += 1;
      return json({
        client: {
          clientKey: 'agumon',
          name: '亚古兽（常浩的企业分身）',
          keyConfigured: true,
          activeClientId: `bc-delay-${issueCount}`,
          scopes: ['context:read', 'qa:write', 'receipts:write'],
          memberIds: null,
          issuedAt: '2026-12-01T02:00:00.000Z',
          lastCalledAt: null,
        },
        token: `th_bot_delayed_token_${issueCount}`,
      });
    }
    if (url === '/api/admin/bot-clients/revoke' && init?.method === 'POST') {
      revokeCount += 1;
      return json({
        client: {
          clientKey: 'agumon',
          name: '亚古兽（常浩的企业分身）',
          keyConfigured: false,
          activeClientId: null,
          scopes: [],
          memberIds: null,
          issuedAt: null,
          lastCalledAt: null,
        },
        revokedCount: 1,
      });
    }
    return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);

  try {
    const view = mount('admin');
    const openApi = screen.getByRole('region', { name: '对外开放' });
    await waitFor(() => expect(within(openApi).getByText('未配置')).toBeTruthy());

    // 1. 首次签发时剪贴板失败，进入一次性交付缓存（token 1）
    fireEvent.click(within(openApi).getByRole('button', { name: '签发密钥' }));
    await waitFor(() => expect(within(openApi).getByRole('button', { name: '复制一次性密钥' })).toBeTruthy());
    expect(issueCount).toBe(1);
    expect(writeText).toHaveBeenCalledTimes(1);

    // 2. 切换为延迟剪贴板，点击「复制一次性密钥」并在尚未返回前立即尝试下载/重按复制/轮换/吊销
    failImmediately = false;
    const copyBtn = within(openApi).getByRole('button', { name: '复制一次性密钥' }) as HTMLButtonElement;
    const downloadBtn = within(openApi).getByRole('button', { name: '下载一次性密钥' }) as HTMLButtonElement;
    const clearBtn = within(openApi).getByRole('button', { name: '清除' }) as HTMLButtonElement;
    const rotateBtn = within(openApi).getByRole('button', { name: '轮换密钥' }) as HTMLButtonElement;
    const revokeBtn = within(openApi).getByRole('button', { name: '吊销' }) as HTMLButtonElement;

    // 同 tick 连续触发：同步 ref 互斥锁阻止重入下载/轮换/吊销，不会交付两次
    fireEvent.click(copyBtn);
    fireEvent.click(downloadBtn);
    fireEvent.click(copyBtn);
    fireEvent.click(rotateBtn);
    fireEvent.click(revokeBtn);

    expect(deferreds).toHaveLength(1);
    expect(deferreds[0].text).toBe('th_bot_delayed_token_1');
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(issueCount).toBe(1);
    expect(revokeCount).toBe(0);

    // 渲染后所有交付与密钥变更按钮均处于禁用态
    await waitFor(() => expect(copyBtn.disabled).toBe(true));
    expect(downloadBtn.disabled).toBe(true);
    expect(clearBtn.disabled).toBe(true);
    expect(rotateBtn.disabled).toBe(true);
    expect(revokeBtn.disabled).toBe(true);

    // 3. 该次延迟复制失败后释放锁定，临时密钥仍保留，可继续轮换到 token 2
    deferreds[0].reject(new Error('permission denied'));
    await waitFor(() => expect(rotateBtn.disabled).toBe(false));
    expect(within(openApi).getByRole('button', { name: '复制一次性密钥' })).toBeTruthy();

    // 4. 轮换签发 token 2，签发后的自动剪贴板写入同样处于延迟中 -> 期间无法再次轮换或吊销
    fireEvent.click(rotateBtn);
    await waitFor(() => expect(deferreds).toHaveLength(2));
    expect(deferreds[1].text).toBe('th_bot_delayed_token_2');
    expect(issueCount).toBe(2);
    expect(rotateBtn.disabled).toBe(true);
    expect(revokeBtn.disabled).toBe(true);
    fireEvent.click(rotateBtn);
    fireEvent.click(revokeBtn);
    expect(issueCount).toBe(2);
    expect(revokeCount).toBe(0);

    // 自动剪贴板写入失败 -> 退回一次性交付按钮（此时缓存的是 token 2）
    deferreds[1].reject(new Error('clipboard blocked'));
    await waitFor(() => expect(within(openApi).getByRole('button', { name: '复制一次性密钥' })).toBeTruthy());
    await waitFor(() => expect((within(openApi).getByRole('button', { name: '复制一次性密钥' }) as HTMLButtonElement).disabled).toBe(false));

    // 5. 延迟复制 token 2：复制期间再次尝试下载/轮换仍被阻止；复制完成后只清除 token 2 并恢复按钮
    const copyBtn2 = within(openApi).getByRole('button', { name: '复制一次性密钥' }) as HTMLButtonElement;
    const downloadBtn2 = within(openApi).getByRole('button', { name: '下载一次性密钥' }) as HTMLButtonElement;
    fireEvent.click(copyBtn2);
    fireEvent.click(downloadBtn2);
    fireEvent.click(rotateBtn);

    expect(deferreds).toHaveLength(3);
    expect(deferreds[2].text).toBe('th_bot_delayed_token_2');
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(issueCount).toBe(2);
    await waitFor(() => expect(copyBtn2.disabled).toBe(true));
    expect(downloadBtn2.disabled).toBe(true);
    expect(rotateBtn.disabled).toBe(true);

    deferreds[2].resolve();
    await waitFor(() => expect(within(openApi).queryByRole('button', { name: '复制一次性密钥' })).toBeNull());
    await waitFor(() => expect(rotateBtn.disabled).toBe(false));
    expect(revokeBtn.disabled).toBe(false);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(view.container.textContent).not.toContain('th_bot_delayed_token_1');
    expect(view.container.textContent).not.toContain('th_bot_delayed_token_2');
    expect(view.container.innerHTML).not.toContain('th_bot_delayed_token_1');
    expect(view.container.innerHTML).not.toContain('th_bot_delayed_token_2');
  } finally {
    clickSpy.mockRestore();
    URL.createObjectURL = prevCreate;
    URL.revokeObjectURL = prevRevoke;
    Object.defineProperty(navigator, 'clipboard', { value: prevClipboard, configurable: true });
    vi.unstubAllGlobals();
    cleanup();
  }
});
