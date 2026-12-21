// AI 资讯缓存（issue #117）：取数间隔、ETag、限流、失败时给旧内容、外站链接过滤。用假的 fetch 和时钟，不连外网。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNews, parseDaily, parseSelected } from './news.ts';

const raw = (id: string, original = 'https://example.com/1') => ({
  id, title: `标题${id}`, summary: '摘要', source: { name: 'IT之家' }, links: { aihot: `https://aihot.news/items/${id}`, original }, publishedAt: '2026-12-21T06:17:00.000Z',
});
const daily = { report: { date: '2026-12-21', links: { aihot: 'https://aihot.news/daily/2026-12-21' }, lead: { title: '头条', leadParagraph: '导语' }, sections: [{ label: '行业动态', items: [raw('d1')] }, { label: '空的', items: [] }] } };

function setup() {
  let clock = 1_000_000_000_000;
  const seen: { path: string; etag: string | null }[] = [];
  let reply = (_path: string): Response | Promise<Response> => new Response('', { status: 500 });
  const get = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    seen.push({ path, etag: new Headers(init.headers).get('if-none-match') });
    return reply(path);
  }) as unknown as typeof fetch;
  const good = (path: string) => Response.json(path.endsWith('/items') ? { items: [raw('a1')] } : daily, { headers: { etag: 'W/"1"', 'cache-control': 'public, max-age=60' } });
  return { news: createNews(get, () => clock), seen, good, wait: (ms: number) => { clock += ms; }, on: (f: typeof reply) => { reply = f; } };
}
/** 后台那次刷新跑完 */
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

test('同时来多人只取一次；间隔内不再取；过了间隔带 ETag 再取，304 沿用旧内容', async () => {
  const t = setup();
  t.on(t.good);
  const [a] = await Promise.all([t.news.read(), t.news.read(), t.news.read()]);
  assert.equal(a.selected.data![0].title, '标题a1');
  assert.equal(a.daily.data!.sections.length, 1);
  assert.equal(t.seen.length, 2);
  t.wait(5 * 60_000 - 1);
  await t.news.read();
  assert.equal(t.seen.length, 2);
  t.wait(1);
  t.on(() => new Response(null, { status: 304 }));
  await t.news.read();
  await settle();
  assert.deepEqual(t.seen.slice(2).map(s => s.etag), ['W/"1"', 'W/"1"']);
  const b = await t.news.read();
  assert.equal(b.selected.failed, false);
  assert.equal(b.selected.data![0].id, 'a1');
  assert.notEqual(b.selected.checkedAt, a.selected.checkedAt);
});

test('更新失败：继续给上次的内容和时间，并标明失败', async () => {
  const t = setup();
  t.on(t.good);
  const before = await t.news.read();
  t.wait(5 * 60_000);
  t.on(() => { throw new Error('断网'); });
  await t.news.read();
  await settle();
  const after = await t.news.read();
  assert.deepEqual(after.selected, { ...before.selected, failed: true });
});

test('429 按 Retry-After 等；没写就等一小时；期间一次都不取', async () => {
  for (const [header, ms] of [['1800', 1800_000], [null, 3600_000]] as const) {
    const t = setup();
    t.on(() => new Response('', { status: 429, headers: header ? { 'retry-after': header } : {} }));
    assert.equal((await t.news.read()).selected.data, null);
    t.wait(ms - 1);
    await t.news.read();
    assert.equal(t.seen.length, 2, String(header));
    t.on(t.good);
    t.wait(1);
    assert.equal((await t.news.read()).selected.failed, false);
  }
});

test('格式不对算失败，不把坏内容放进缓存；危险链接去掉', () => {
  assert.throws(() => parseSelected({ items: [{ id: 'x' }] }));
  assert.throws(() => parseDaily({ report: {} }));
  assert.equal(parseSelected({ items: [raw('a', 'javascript:alert(1)')] })[0].original, '');
  assert.throws(() => parseSelected({ items: [{ ...raw('a'), links: { aihot: 'javascript:alert(1)' } }] }));
});
