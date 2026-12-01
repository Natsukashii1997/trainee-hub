// @vitest-environment jsdom
// 角色分配（演示，B 级）：首页、待办里 R01「去分配」指到这里；确认角色后这条待分配待办办结（#48 审查：成员与带教页不再分配角色）。
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SessionProvider, ToastProvider } from '../components/ui';
import * as api from '../data/api';
import { RolesAdmin } from './Admin';
import { ROLES_PATH } from './adminPaths';
import { Todo } from './Todo';

afterEach(() => cleanup());

test('R01 待分配：模拟首次登录生成待办，确认角色后待办关闭', () => {
  localStorage.setItem('trainee-hub:demo-role', 'admin');
  render(<MemoryRouter><SessionProvider><ToastProvider><RolesAdmin /></ToastProvider></SessionProvider></MemoryRouter>);
  const open = () => api.allTodos().filter(x => x.rule === 'R01' && x.status === 'open');
  const before = open().length;
  fireEvent.click(screen.getByRole('button', { name: '模拟一次首次登录' }));
  expect(open().length).toBe(before + 1);
  const list = screen.getByRole('region', { name: '待分配新成员' });
  const rows = within(list).getAllByRole('button', { name: '确认角色' });
  fireEvent.click(rows[rows.length - 1]);
  expect(open().length).toBe(before);
});

test('待办里的 R01「去分配」指到角色分配（演示）页（首页焦点卡用同一个常量 ROLES_PATH）', async () => {
  localStorage.setItem('trainee-hub:demo-role', 'admin');
  api.firstLogin('ou_test_r01', '测试新人');
  render(<MemoryRouter><SessionProvider><ToastProvider><Todo /></ToastProvider></SessionProvider></MemoryRouter>);
  const title = await screen.findByRole('link', { name: /分配角色 · 测试新人/ });
  expect(ROLES_PATH).toBe('/admin/roles');
  expect(title.getAttribute('href')).toBe(ROLES_PATH);
  const row = title.closest('.rw') as HTMLElement;
  expect(within(row).getByRole('link', { name: /去分配/ }).getAttribute('href')).toBe(ROLES_PATH);
});
