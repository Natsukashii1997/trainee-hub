// v4.0 Skill 上传即用的测试（issue #110；PRD v4.0 2026-12-18 修订：不扫描、不审核）。
// 连真测试库；成员和会话直接建，不走飞书。和其他后端测试用同一把测试锁。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { createPool } from '../db.ts';
import { migrate } from '../migrate.ts';
import { checkConnectedTestDb, checkTestUrl } from '../testdb.ts';
import { createSession, SESSION_COOKIE, upsertMember } from './session.ts';
import { MAX_UPLOADS, takeUploadSlot } from './limits.ts';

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

/** 造一个真实的 ZIP（不压缩、一个 SKILL.md）；平台不解压，只查 ZIP 的基本结构是否完整 */
function zip(text: string, file = 'SKILL.md'): Buffer {
  const name = Buffer.from(file);
  const data = Buffer.from(text);
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(10, 4);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(10, 6);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  const cdOffset = local.length + name.length + data.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}
/** 系统 zip 命令（macOS Info-ZIP 3.0，`zip -X`）打出来的真实 ZIP，里面一个 SKILL.md */
const REAL_ZIP = Buffer.from(
  'UEsDBAoAAAAAAHGtkl1Xa43iLQAAAC0AAAAIAAAAU0tJTEwubWQtLS0KbmFtZTogd2Vla2x5CmRlc2NyaXB0aW9uOiBkZW1vCi0tLQpoZWxsbwpQSwECHgMKAAAAAABxrZJdV2uN4i0AAAAtAAAACAAAAAAAAAABAAAApIEAAAAAU0tJTEwubWRQSwUGAAAAAAEAAQA2AAAAUwAAAAAA',
  'base64',
);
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
    assert.deepEqual(v.package, { name: '周报助手.zip', size: zip('v1').length, sha256: createHash('sha256').update(zip('v1')).digest('hex'), files: ['SKILL.md'] });
    assert.ok(!r.bytes.toString('utf8').includes(zip('v1').toString('base64')), '详情里不该带文件内容');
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
    assert.equal(d.headers.get('content-length'), String(zip('v1').length));
    assert.equal(d.headers.get('cache-control'), 'no-store');
    const { rows } = await pool.query('select method, version_id from resource_use where resource_id = $1 and member_id = $2', [id, ids.bob]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].method, 'download');
    const current = await pool.query('select current_version_id from resource where id = $1', [id]);
    assert.equal(rows[0].version_id, current.rows[0].current_version_id);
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
      // 只有 ZIP 开头标记、没有目录的假包
      { package: pkg(Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('xx')])) },
      // 真实 ZIP 截掉末尾：少了整个目录尾、少 1 个字节
      { package: pkg(REAL_ZIP.subarray(0, REAL_ZIP.length - 22)) },
      { package: pkg(REAL_ZIP.subarray(0, REAL_ZIP.length - 1)) },
      // 目录尾指向的位置不是目录
      { package: pkg(Buffer.concat([REAL_ZIP.subarray(0, REAL_ZIP.length - 6), Buffer.from([0, 0, 0, 0, 0, 0])])) },
    ];
    for (const over of bad) {
      const r = await call('alice', '/api/v4/resources', 'POST', skill(over));
      assert.equal(r.status, 400, JSON.stringify(over).slice(0, 80));
    }
  });

  test('系统 zip 命令打出来的真实 ZIP 能上传，下载回来一字不差', async () => {
    const id = await create('alice', { package: pkg(REAL_ZIP, 'real.zip') });
    assert.deepEqual((await download('alice', id)).bytes, REAL_ZIP);
  });

  test('文件名里的括号、引号、星号在 filename* 里也要编码（RFC 8187）', async () => {
    const id = await create('alice', { package: pkg(zip('n'), "周报 (1)'*.zip") });
    const d = await download('alice', id);
    assert.equal(d.headers.get('content-disposition'), `attachment; filename="____1___.zip"; filename*=UTF-8''%E5%91%A8%E6%8A%A5%20%281%29%27%2A.zip`);
  });

  test('数据库兜底：文件包四列要么全空、要么全有（16 种组合只认 2 种）', async () => {
    const id = await create('alice');
    const { rows } = await pool.query('select current_version_id as v from resource where id = $1', [id]);
    const accepted: number[] = [];
    for (let mask = 0; mask < 16; mask++) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        await c.query(
          `update resource_version set package = $2, package_name = $3, package_size = $4, package_sha256 = $5 where id = $1`,
          [rows[0].v, mask & 1 ? Buffer.from('PK') : null, mask & 2 ? 'a.zip' : null, mask & 4 ? 2 : null, mask & 8 ? 'a'.repeat(64) : null],
        );
        accepted.push(mask);
      } catch {
        // 违反约束
      } finally {
        await c.query('rollback');
        c.release();
      }
    }
    assert.deepEqual(accepted, [0, 15]);
  });

  test('同时上传的人太多时先回 503，空出来就能传', async () => {
    const held = Array.from({ length: MAX_UPLOADS }, (_, i) => takeUploadSlot(`别人${i}`)!);
    assert.equal(takeUploadSlot('再来一个'), null);
    const r = await call('alice', '/api/v4/resources', 'POST', skill());
    assert.equal(r.status, 503);
    held.forEach(release => release());
    assert.equal((await call('alice', '/api/v4/resources', 'POST', skill())).status, 201);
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

  test('放在 GitHub 上的 Skill：地址整理后存下，能上架；去 GitHub 记一次取用，不能当包下载；能和 ZIP 版互换（#158）', async () => {
    const given = 'github.com/obra/superpowers.git/tree/main/skills?tab=readme#x';
    const id = await create('alice', { title: '仓库版', package: undefined, githubUrl: given });
    assert.equal((await call('alice', `/api/v4/resources/${id}/publish`, 'POST', {})).status, 200);
    const [card] = (await call('bob', '/api/v4/resources?q=仓库版')).body.resources as Body[];
    assert.deepEqual([card.githubUrl, card.packageName, card.packageSize], ['https://github.com/obra/superpowers/tree/main/skills', null, null]);
    assert.equal((await download('bob', id)).status, 409);
    assert.equal((await call('bob', `/api/v4/resources/${id}/use`, 'POST', { method: 'copy' })).status, 409);
    assert.equal((await call('bob', `/api/v4/resources/${id}/use`, 'POST', { method: 'github' })).status, 200);
    assert.deepEqual((await pool.query('select method from resource_use where resource_id = $1', [id])).rows, [{ method: 'github' }]);
    assert.equal((await call('alice', `/api/v4/resources/${id}/versions`, 'POST', { package: pkg(zip('v2'), 'v2.zip') })).status, 201);
    const [next] = (await call('bob', '/api/v4/resources?q=仓库版')).body.resources as Body[];
    assert.deepEqual([next.githubUrl, next.packageName, next.packageSize], [null, 'v2.zip', zip('v2').length]);
    assert.equal((await call('bob', `/api/v4/resources/${id}/use`, 'POST', { method: 'github' })).status, 409);
  });

  test('不是 GitHub 仓库的地址、包和地址一起给、Prompt 带地址：400', async () => {
    const only = { package: undefined };
    for (const githubUrl of ['https://github.com.evil.com/a/b', 'https://evil.com/github.com/a/b', 'javascript:alert(1)//github.com/a/b', 'https://github.com/obra', 'https://github.com/features/actions', 'https://u:p@github.com/a/b', 'https://github.com/a/..']) {
      assert.equal((await call('alice', '/api/v4/resources', 'POST', skill({ ...only, githubUrl }))).status, 400, githubUrl);
    }
    assert.equal((await call('alice', '/api/v4/resources', 'POST', skill({ githubUrl: 'https://github.com/a/b' }))).status, 400);
    assert.equal((await call('alice', '/api/v4/resources', 'POST', skill({ ...only, type: 'prompt', content: '正文', githubUrl: 'https://github.com/a/b' }))).status, 400);
  });

  test('文件包和截图都传到顶格也收得下', async () => {
    const image = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(3 * 1024 * 1024 - 3)]);
    const full = zip('x'.repeat(10 * 1024 * 1024 - zip('').length));
    assert.equal(full.length, 10 * 1024 * 1024);
    const r = await call('alice', '/api/v4/resources', 'POST', skill({ package: pkg(full), exampleImage: image.toString('base64') }));
    assert.equal(r.status, 201, JSON.stringify(r.body).slice(0, 200));
  });

  test('请求体超过 19 MB 拒绝', async () => {
    const r = await call('alice', '/api/v4/resources', 'POST', undefined, JSON.stringify({ ...skill(), pad: 'x'.repeat(19 * 1024 * 1024) }));
    assert.equal(r.status, 400);
  });
  async function waitUntilBlockedBy(holderPid: number) {
    for (let i = 0; i < 250; i++) {
      const { rows } = await pool.query('select exists (select 1 from pg_stat_activity where $1 = any (pg_blocking_pids(pid))) as blocked', [holderPid]);
      if (rows[0].blocked) return;
      await new Promise(r => setTimeout(r, 20));
    }
    assert.fail('下载请求没有进入锁等待：资源行锁保护可能失效');
  }

  /** 另开一个连接锁住资源行，确认下载已在等这把锁，再在锁里改状态或换版本 */
  async function underLock(id: string, change: (c: pg.PoolClient) => Promise<void>, during: () => Promise<Reply>) {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query('select id from resource where id = $1 for update', [id]);
      const holderPid = (await c.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0].pid;
      const pending = during();
      await waitUntilBlockedBy(holderPid);
      await change(c);
      await c.query('commit');
      return await pending;
    } catch (e) {
      await c.query('rollback');
      throw e;
    } finally {
      c.release();
    }
  }

  test('下载时资源正好被下架：等下架提交后再判断，看不到了就 404，不留下载记录', async () => {
    const id = await create('alice');
    await call('alice', `/api/v4/resources/${id}/publish`, 'POST', {});
    const r = await underLock(
      id,
      c => c.query(`update resource set status = 'unpublished', unpublished_at = now() where id = $1`, [id]).then(() => {}),
      () => download('bob', id),
    );
    assert.equal(r.status, 404);
    assert.equal((await pool.query('select count(*)::int as n from resource_use where resource_id = $1', [id])).rows[0].n, 0);
  });

  test('下载时正好发了新版本：拿到的文件和下载记录是同一个版本（新版本）', async () => {
    const id = await create('alice');
    await call('alice', `/api/v4/resources/${id}/publish`, 'POST', {});
    const file = zip('并发的第二版');
    let v2 = '';
    const r = await underLock(
      id,
      async c => {
        const { rows } = await c.query(
          `insert into resource_version (resource_id, no, content, package, package_name, package_size, package_sha256, created_by)
           values ($1, 2, '', $2, 'v2.zip', $3, $4, $5) returning id`,
          [id, file, file.length, createHash('sha256').update(file).digest('hex'), ids.alice],
        );
        v2 = rows[0].id;
        await c.query('update resource set current_version_id = $2 where id = $1', [id, v2]);
      },
      () => download('bob', id),
    );
    assert.equal(r.status, 200);
    assert.deepEqual(r.bytes, file);
    const { rows } = await pool.query('select version_id from resource_use where resource_id = $1', [id]);
    assert.deepEqual(rows.map(x => x.version_id), [v2]);
  });
});
