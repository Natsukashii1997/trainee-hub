// 各页共用的页头、分段切换、搜索框、返回，和顶栏的当前栏（issue #173）
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, test, vi } from 'vitest';
import { Back, PageHead, SearchBox, Segmented } from './shell';
import { TopNav } from './TopNav';

test('页头：返回不占标题的位置，名字念得出来', () => {
  render(<MemoryRouter><PageHead back={<Back to="/v4/share">返回分享</Back>} title="上传分享" /></MemoryRouter>);
  expect(screen.getByRole('link', { name: '返回分享' }).getAttribute('href')).toBe('/v4/share');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('上传分享');
});

test('分段切换：标出选中的一段，点已选中的不重复触发，禁用时点不动', () => {
  const pick = vi.fn();
  const seg = (disabled = false) => <Segmented label="类型" options={[['a', '甲'], ['b', '乙']]} value="a" onChange={pick} disabled={disabled} />;
  const { rerender } = render(seg());
  expect(screen.getByRole('button', { name: '甲' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: '甲' }));
  expect(pick).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '乙' }));
  expect(pick).toHaveBeenCalledExactlyOnceWith('b');
  rerender(seg(true));
  fireEvent.click(screen.getByRole('button', { name: '乙' }));
  expect(pick).toHaveBeenCalledTimes(1);
});

test('搜索框：回车才搜，去掉首尾空格；外面的词变了框里跟着变；没搜过时清空只清框', () => {
  const search = vi.fn();
  const box = (value: string) => <SearchBox label="搜索" placeholder="" value={value} onSearch={search} />;
  const { rerender } = render(box(''));
  const input = screen.getByLabelText<HTMLInputElement>('搜索');
  fireEvent.change(input, { target: { value: ' 周报 ' } });
  expect(search).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
  expect(input.value).toBe('');
  expect(search).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: ' 周报 ' } });
  fireEvent.submit(screen.getByRole('search'));
  expect(search).toHaveBeenLastCalledWith('周报');
  rerender(box('周报'));
  expect(input.value).toBe('周报');
  rerender(box(''));
  expect(input.value).toBe('');
});

test.each([['/v4', null], ['/v4/share/abc', '分享'], ['/v4/knowledge/qa', '知识'], ['/v4/discover/github', '发现'], ['/v4/me', null]])('顶栏标出当前栏：%s', (path, name) => {
  const { container } = render(<MemoryRouter initialEntries={[path]}><TopNav /></MemoryRouter>);
  expect([...container.querySelectorAll('.v4-nav-item[aria-current]')].map(x => x.textContent)).toEqual(name ? [name] : []);
});
