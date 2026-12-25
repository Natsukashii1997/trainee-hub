// 分享页卡片的原有行为（issue #158 改结构之前先记下来）。
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ResourceSummary } from './api';
import { V4Provider } from './session';
import ShareCard from './ShareCard';

const CARD = {
  id: 'r1', type: 'prompt', title: '周报助手', summary: '十分钟写完周报', tags: ['写作与表达'], authorName: '林夏', original: false, status: 'published',
  favorited: false, example: '本周完成三件事', fillable: false, helpCount: 0,
} as unknown as ResourceSummary;
let calls: string[];
let copied: string[];

beforeEach(() => {
  calls = [];
  copied = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    calls.push(`${init.method ?? 'GET'} ${url.replace('/api/v4', '')}`);
    const body = url.endsWith('/me') ? { me: { id: 'm1', name: '林夏', avatarUrl: null, isAdmin: false } } : { content: '写周报', versionNo: 1, ok: true };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: async (t: string) => { copied.push(t); } } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const show = (over: Partial<ResourceSummary> = {}, onFavorite = vi.fn()) => {
  const { container } = render(<MemoryRouter><V4Provider><ShareCard resource={{ ...CARD, ...over }} paint="sky" onFavorite={onFavorite} /></V4Provider></MemoryRouter>);
  return { card: container.querySelector('article')!, onFavorite };
};

test('卡片上是样例文字、类型、标题和用途，标题进详情，底色按给的来', () => {
  const { card } = show();
  expect(card.dataset.paint).toBe('sky');
  for (const text of ['Prompt', '本周完成三件事', '写作与表达']) expect(card.textContent).toContain(text);
  expect(screen.getByRole('link', { name: '周报助手' }).getAttribute('href')).toBe('/v4/share/r1');
});

test('收藏：存好了才告诉列表；收藏过的卡片有标记', async () => {
  const { card, onFavorite } = show();
  const button = screen.getByRole('button', { name: '收藏「周报助手」' });
  expect([button.getAttribute('aria-pressed'), card.classList.contains('kept')]).toEqual(['false', false]);
  fireEvent.click(button);
  await waitFor(() => expect(onFavorite).toHaveBeenCalledWith(true));
  expect(calls).toContain('PUT /favorites/r1');
  cleanup();
  expect(show({ favorited: true }).card.classList.contains('kept')).toBe(true);
  expect(screen.getByRole('button', { name: '收藏「周报助手」' }).getAttribute('aria-pressed')).toBe('true');
});

test('取用：Prompt 点了复制正文并记一次；Skill 是下载', async () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: '复制「周报助手」' }));
  await waitFor(() => expect(copied).toEqual(['写周报']));
  expect(calls).toContain('POST /resources/r1/use');
  cleanup();
  show({ type: 'skill' });
  expect(screen.getByRole('button', { name: '下载「周报助手」' })).toBeTruthy();
});

test('Skill 方案 B 丝光微折角：折角、丝光面、菱星符、右下角虚影与无图标单行来源（#194）', () => {
  const { container } = render(
    <MemoryRouter>
      <V4Provider>
        <ShareCard
          resource={{ ...CARD, type: 'skill', summary: '把文档自动拆成可执行步骤', packageName: 'skill-pack.zip', packageSize: 2048 }}
          paint="peach"
          onFavorite={() => {}}
        />
      </V4Provider>
    </MemoryRouter>,
  );
  const card = container.querySelector('article')!;
  expect(card.dataset.paint).toBe('peach');
  expect(card.classList.contains('is-skill')).toBe(true);
  expect(card.querySelector('.v4-skill-sheen')).toBeTruthy();
  expect(card.querySelector('.v4-skill-fold')).toBeTruthy();
  expect(card.querySelector('.v4-skill-matrix')).toBeNull();
  expect(card.querySelector('.v4-skill-frame')).toBeNull();
  expect(card.querySelector('.v4-skill-ghost svg')).toBeTruthy();
  expect(card.querySelector('.v4-tile-spark svg')).toBeTruthy();
  expect(card.querySelector('.v4-skill-source-line svg')).toBeNull();
  expect(card.querySelector('.v4-skill-source-line')?.textContent).toContain('skill-pack.zip');
  expect(card.querySelector('.v4-skill-source-line')?.textContent).toContain('2 KB');
});

test('全卡热区可点开详情弹窗，内容三层不得用 z-index 盖住 .v4-tile-hit（#192）', async () => {
  const onOpen = vi.fn();
  const { container } = render(
    <MemoryRouter>
      <V4Provider>
        <ShareCard resource={CARD} paint="sky" onFavorite={() => {}} onOpen={onOpen} />
      </V4Provider>
    </MemoryRouter>,
  );
  const hit = container.querySelector('.v4-tile-hit')!;
  fireEvent.click(hit);
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }));

  // 防止内容层声明数值 z-index 建立堆叠上下文，把 z-index: 1 的全卡热区压在底下
  const cssPath = existsSync('web/src/v4/pages.css') ? 'web/src/v4/pages.css' : 'src/v4/pages.css';
  const css = readFileSync(cssPath, 'utf8');
  for (const cls of ['.v4-tile-head', '.v4-tile-visual', '.v4-tile-foot']) {
    const rule = css.match(new RegExp(`^\\${cls}\\s*\\{[^}]*\\}`, 'm'))?.[0] ?? '';
    expect(rule).toContain('{');
    expect(rule).not.toMatch(/z-index\s*:/);
  }
  expect(css).toMatch(/^\.v4-tile-hit\s*\{[^}]*z-index:\s*1;/m);
});
