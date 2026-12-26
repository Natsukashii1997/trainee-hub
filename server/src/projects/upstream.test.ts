// GitHub Tidings 的上游接口（issue #216）：重试、限流、断在半路、页面改版。替身 fetch，不联网。
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { createUpstream, NoToken, parseSkills, parseTrending } from './upstream.ts';

type Reply = Response | Error | (() => Response);
function fake(replies: Reply[], token = 't') {
  const urls: string[] = [];
  let now = 0;
  const get = (async (url: string) => {
    urls.push(url);
    const r = replies.shift()!;
    if (r instanceof Error) throw r;
    return typeof r === 'function' ? r() : r;
  }) as unknown as typeof fetch;
  return { urls, tick: (ms: number) => { now += ms; }, up: createUpstream({ token, get, sleep: async () => {}, now: () => now }) };
}
const star = (id: number, name: string) => JSON.stringify({ type: 'WatchEvent', repo: { id, name } });

describe('上游', () => {
  test('事件文件：断在半路、5xx 当场再试；对方没有是空的', async () => {
    const body = gzipSync([star(1, 'a/b'), JSON.stringify({ type: 'PushEvent', note: '"WatchEvent"', repo: { id: 9 } }), star(1, 'a/c'), star(2, 'x/y')].join('\n'));
    const { up, urls } = fake([new Error('ECONNRESET'), new Response(body.subarray(0, body.length - 12)), new Response(body), new Response('', { status: 404 })]);
    assert.deepEqual(await up.hour('2026-12-25-8'), [{ id: 1, name: 'a/b', events: 2 }, { id: 2, name: 'x/y', events: 1 }]);
    assert.deepEqual([urls.length, urls[0]], [3, 'https://data.gharchive.org/2026-12-25-8.json.gz']);
    assert.equal(await up.hour('2026-12-25-9'), null);
    await assert.rejects(fake([500, 502, 503].map(status => new Response('', { status }))).up.hour('2026-12-25-8'), /没取到：返回 503/);
  });

  test('没有 token 不发请求；删了、封了的是空；限流后不再发，到点才恢复', async () => {
    const none = fake([], '');
    await assert.rejects(none.up.stars({ id: 1, name: 'a/b', events: 0 }), NoToken);
    assert.equal(none.urls.length, 0);
    const { up, urls, tick } = fake([
      new Response('', { status: 404 }), new Response('{"message":"Repository access blocked"}', { status: 403 }), new Response('', { status: 451 }),
      new Response('', { status: 403, headers: { 'retry-after': '60' } }), Response.json([{ week: 7, days: [1, 2] }]), new Response('', { status: 401 }),
    ]);
    const ask = () => up.stars({ id: 1, name: 'a/b', events: 0 });
    for (let i = 0; i < 3; i++) assert.equal(await ask(), null);
    await assert.rejects(ask(), /额度用完了/);
    await assert.rejects(ask(), /额度用完了/);
    assert.equal(urls.length, 4);
    tick(60_001);
    assert.deepEqual(await ask(), [{ week: 7, days: [1, 2] }]);
    await assert.rejects(ask(), /401：token 不对或过期了/);
    assert.equal(urls.length, 6);
  });

  test('token 不对、连着被拒绝：这一轮不再发；偶尔一个 403 不影响别的', async () => {
    const say = (up: ReturnType<typeof fake>['up']) => up.stars({ id: 1, name: 'a/b', events: 0 });
    const expired = fake([new Response('', { status: 401 })]);
    for (let i = 0; i < 4; i++) await assert.rejects(say(expired.up), /401：token 不对或过期了/);
    assert.equal(expired.urls.length, 1);
    const no = () => new Response('{"message":"Forbidden"}', { status: 403 });
    const refused = fake([no, no, no, no, Response.json([]), no, no, no, no, no]);
    for (let i = 0; i < 4; i++) await assert.rejects(say(refused.up), /返回 403/);
    assert.deepEqual(await say(refused.up), []);
    for (let i = 0; i < 8; i++) await assert.rejects(say(refused.up), /返回 403/);
    assert.equal(refused.urls.length, 10);
    const limited = fake([new Response('{"message":"You have exceeded a secondary rate limit"}', { status: 403 })]);
    for (let i = 0; i < 3; i++) await assert.rejects(say(limited.up), /额度用完了/);
    assert.equal(limited.urls.length, 1);
  });

  test('一批查仓库：不在了的是 null，这次没给出来的是 undefined', async () => {
    const { up } = fake([Response.json({
      data: { r0: { databaseId: 1, nameWithOwner: 'a/b', description: null, stargazerCount: 5, owner: { databaseId: 7 }, repositoryTopics: { nodes: [{ topic: { name: 'ai' } }] } }, r1: null, r2: null },
      errors: [{ type: 'NOT_FOUND', path: ['r1'] }, { type: 'SERVICE_UNAVAILABLE', path: ['r2'] }],
    })]);
    assert.deepEqual(await up.repos(['a/b', 'c/d', 'e/f']), [{ id: 1, name: 'a/b', stars: 5, ownerId: 7, description: '', topics: ['ai'] }, null, undefined]);
  });

  test('网站图标：只走 https，跳去本机的不跟', async () => {
    const page = () => new Response('<link rel="icon" href="/s.png" sizes="32x32"><link href="img/m.png" rel="apple-touch-icon">');
    const ok = fake([new Response('', { status: 302, headers: { location: 'https://www.site.example/home/' } }), page, new Response(Buffer.from('\x89PNGm', 'latin1'))]);
    assert.equal((await ok.up.avatar({ site: 'site.example' })).toString('latin1'), '\x89PNGm');
    assert.equal(ok.urls.at(-1), 'https://www.site.example/home/img/m.png');
    const bad = fake([page, new Response('', { status: 302, headers: { location: 'http://127.0.0.1:5325/x' } })]);
    await assert.rejects(bad.up.avatar({ site: 'site.example' }), /不是 https/);
    await assert.rejects(fake([new Response('<html>')]).up.avatar({ id: 5 }), /不是图片/);
    await assert.rejects(fake([new Response(new Uint8Array(6 * 1024 * 1024))]).up.avatar({ id: 5 }), /太大/);
  });

  test('页面改版认不出来就报错，不当成空榜', () => {
    assert.throws(() => parseTrending('<html></html>'), /可能改版了/);
    assert.throws(() => parseSkills('<html></html>'), /可能改版了/);
    assert.deepEqual(parseTrending('<article class="Box-row"><h2 class="h3"><a href="/a/b">a</a></h2> data="{&quot;repository_id&quot;:12}"</article>'), [{ id: 12, name: 'a/b', events: 0 }]);
  });
});
