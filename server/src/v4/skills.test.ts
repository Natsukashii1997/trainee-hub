// v4.0 Skill 上传即用的测试（issue #110；PRD v4.0 2026-12-18 修订：不扫描、不审核）。
// 连真测试库；成员和会话直接建，不走飞书。和其他后端测试用同一把测试锁。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { createSession, SESSION_COOKIE, upsertMember } from './session.ts';

const url = process.env.TEST_DATABASE_URL;
const refused = checkTestUrl(url);
if (refused) throw new Error(`不清库，停止测试：${refused}`);

const TEST_LOCK = 5_320_002;
let pool: pg.Pool;
let lockClient: pg.PoolClient;
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};

async function addMember(key: string, isAdmin = false) {
  const m = (await upsertMember(pool, { openId: `ou_${key}`, unionId: null, tenantKey: 't', name: `成员${key}`, avatarUrl: null }, isAdmin))!;
  ids[key] = m.id;
  cookies[key] = `${SESSION_COOKIE}=${encodeURIComponent(await createSession(pool, m.id))}`;
}

before(async () => {
  pool = createPool(url);
  lockClient = await pool.connect();
  const wrong = await checkConnectedTestDb(lockClient);
  if (wrong) throw new Error(`不清库，停止测试：${wrong}`);
  await lockClient.query('select pg_advisory_lock($1)', [TEST_LOCK]);
  await lockClient.query('drop schema public cascade; create schema public');
  await migrate(pool);
  await addMember('alice');
  await addMember('bob');
  await addMember('admin', true);
});
after(async () => {
  await lockClient.query('select pg_advisory_unlock($1)', [TEST_LOCK]);
  lockClient.release();
  await pool.end();
});

type Body = Record<string, unknown>;
interface Reply { status: number; body: Body; bytes: Buffer; headers: Headers }

async function call(who: string | null, path: string, method = 'GET', body?: unknown, raw?: string): Promise<Reply> {
  const server = createApp(pool, { feishu: { config: null } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const headers: Record<string, string> = {};
    if (who) headers.cookie = cookies[who];
    if (body !== undefined || raw !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    const bytes = Buffer.from(await res.arrayBuffer());
    const isJson = (res.headers.get('content-type') ?? '').startsWith('application/json');
    return { status: res.status, body: isJson ? (JSON.parse(bytes.toString('utf8')) as Body) : {}, bytes, headers: res.headers };
  } finally {
    server.close();
  }
}

/** 一个最小的「ZIP」：平台不解压，只认开头的 ZIP 标记 */
const zip = (text: string) => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(text)]);
const pkg = (data: Buffer, name = '周报助手.zip') => ({ name, data: data.toString('base64') });

const skill = (over: Body = {}): Body => ({
  type: 'skill',
  title: '周报助手',
  summary: '把一周的记录整理成周报',
  tags: ['办公与自动化'],
  original: true,
  package: pkg(zip('v1')),
  ...over,
});

async function create(who: string, over: Body = {}) {
  const r = await call(who, '/api/v4/resources', 'POST', skill(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return (r.body.resource as { id: string }).id;
}
const download = (who: string | null, id: string) => call(who, `/api/v4/resources/${id}/download`, 'POST', {});

describe('Skill 上传即用', () => {
  test('上传：建成草稿、版本 1，记包名、大小、指纹；说明和效果样例都可以不填；详情里不带文件本身', async () => {
    const r = await call('alice', '/api/v4/resources', 'POST', skill());
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const res = r.body.resource as Body;
    assert.equal(res.type, 'skill');
    assert.equal(res.status, 'draft');
    const v = res.version as Body;
    assert.equal(v.no, 1);
    assert.equal(v.content, '');
    assert.deepEqual(v.package, { name: '周报助手.zip', size: 6, sha256: createHash('sha256').update(zip('v1')).digest('hex') });
    assert.ok(r.bytes.length < 4000, '详情 JSON 里不该带文件内容');
  });

  test('不用效果样例、不扫描，所有者直接上架；上架后别人能下载，拿到的就是原文件，记一条下载', async () => {
    const id = await create('alice');
    assert.equal((await call('alice', `/api/v4/resources/${id}/publish`, 'POST', {})).status, 200);
    const d = await download('bob', id);
    assert.equal(d.status, 200);
    assert.deepEqual(d.bytes, zip('v1'));
    assert.equal(d.headers.get('content-type'), 'application/zip');
    assert.equal(d.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(d.headers.get('content-disposition'), `attachment; filename="____.zip"; filename*=UTF-8''${encodeURIComponent('周报助手.zip')}`);
    const { rows } = await pool.query('select method, version_id from resource_use where resource_id = $1 and member_id = $2', [id, ids.bob]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].method, 'download');
  });

  test('看不到就下载不了：别人的草稿、下架的都是 404；所有者能下载自己的草稿', async () => {
    const id = await create('alice');
    assert.equal((await download('bob', id)).status, 404);
    assert.equal((await download('alice', id)).status, 200);
    await call('alice', `/api/v4/resources/${id}/publish`, 'POST', {});
    await call('admin', `/api/v4/resources/${id}/unpublish`, 'POST', { reason: '测试' });
    assert.equal((await download('bob', id)).status, 404);
    assert.equal((await download('admin', id)).status, 200);
    assert.equal((await download(null, id)).status, 401);
  });

  test('发新版本要带新文件包，下载拿到新的；旧版本的信息还能查', async () => {
    const id = await create('alice');
    await call('alice', `/api/v4/resources/${id}/publish`, 'POST', {});
    assert.equal((await call('alice', `/api/v4/resources/${id}/versions`, 'POST', { content: '说明' })).status, 400);
    const v2 = await call('alice', `/api/v4/resources/${id}/versions`, 'POST', { content: '第二版说明', changelog: '修了个 bug', package: pkg(zip('v2'), 'b.zip') });
    assert.equal(v2.status, 201, JSON.stringify(v2.body));
    assert.deepEqual((await download('bob', id)).bytes, zip('v2'));
    const old = await call('bob', `/api/v4/resources/${id}/versions/1`);
    assert.equal(((old.body.version as Body).package as Body).name, '周报助手.zip');
  });

  test('文件包不合格一律 400：缺包、不是 base64、不是 ZIP、空包、超过 10 MB、扩展名不是 .zip、名字带控制字符', async () => {
    const big = Buffer.alloc(10 * 1024 * 1024 + 1);
    zip('').copy(big);
    const bad: Body[] = [
      { package: undefined },
      { package: 'abc' },
      { package: { name: 'a.zip', data: '这不是base64' } },
      { package: pkg(Buffer.from('plain text file')) },
      { package: pkg(Buffer.alloc(0)) },
      { package: pkg(big) },
      { package: pkg(zip('x'), 'a.exe') },
      { package: pkg(zip('x'), 'a\nb.zip') },
    ];
    for (const over of bad) {
      const r = await call('alice', '/api/v4/resources', 'POST', skill(over));
      assert.equal(r.status, 400, JSON.stringify(over).slice(0, 80));
    }
  });

  test('包名只留文件名：带路径的去掉目录部分', async () => {
    const id = await create('alice', { package: pkg(zip('p'), '../../etc/x.zip') });
    const r = await call('alice', `/api/v4/resources/${id}`);
    assert.equal(((r.body.resource as Body).version as Body).package && (((r.body.resource as Body).version as Body).package as Body).name, 'x.zip');
  });

  test('类型和动作要对得上：Prompt 不能带文件包、不能下载；Skill 不走复制取用', async () => {
    const p = await call('alice', '/api/v4/resources', 'POST', { ...skill(), type: 'prompt', content: '正文', exampleOutput: '效果' });
    assert.equal(p.status, 400);
    const prompt = await call('alice', '/api/v4/resources', 'POST', { type: 'prompt', title: 'p', summary: 's', tags: [], content: '正文', exampleOutput: '效果' });
    const pid = (prompt.body.resource as { id: string }).id;
    assert.equal((await download('alice', pid)).status, 409);
    assert.equal((await call('alice', `/api/v4/resources/${pid}/versions`, 'POST', { content: '二', exampleOutput: 'o', package: pkg(zip('x')) })).status, 400);
    const sid = await create('alice');
    assert.equal((await call('alice', `/api/v4/resources/${sid}/use`, 'POST', { method: 'copy' })).status, 409);
  });

  test('Prompt 照旧：上架必须有效果样例', async () => {
    const prompt = await call('alice', '/api/v4/resources', 'POST', { type: 'prompt', title: 'p', summary: 's', tags: [], content: '正文' });
    const pid = (prompt.body.resource as { id: string }).id;
    assert.equal((await call('alice', `/api/v4/resources/${pid}/publish`, 'POST', {})).status, 409);
  });

  test('请求体超过 15 MB 拒绝', async () => {
    const r = await call('alice', '/api/v4/resources', 'POST', undefined, JSON.stringify({ ...skill(), pad: 'x'.repeat(15 * 1024 * 1024) }));
    assert.equal(r.status, 400);
  });
});
