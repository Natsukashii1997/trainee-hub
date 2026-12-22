import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { newest, pull } from '../scripts/pull-backup.mjs';
import { ssh } from '../scripts/server.mjs';

const root = mkdtempSync(join(tmpdir(), 'pull-backup-'));
after(() => rmSync(root, { recursive: true, force: true }));
const now = Date.now();
const line = (hoursAgo, name) => `${Math.floor(now / 1000) - hoursAgo * 3600}.123 ${name}`;
const DUMP = 'daily-20261222-033000.dump';

test('挑最新一份；没有、太旧都报错；奇怪的文件名不认', () => {
  assert.equal(newest([line(30, 'daily-20261221-033000.dump'), line(3, DUMP), line(1, 'x; rm -rf.dump')].join('\n'), now), DUMP);
  assert.throws(() => newest('', now), /没有备份/);
  assert.throws(() => newest(line(72, DUMP), now), /72 小时前/);
  const release = line(1, 'release-20261224-100000.dump');
  assert.equal(newest([line(9, DUMP), release].join('\n'), now), 'release-20261224-100000.dump');
  assert.throws(() => newest([line(72, DUMP), release].join('\n'), now), /72 小时前/);
  assert.throws(() => newest(release, now), /没有每日备份/);
});

test('拉下来核对校验值，只有自己能读；拉过的跳过；传坏、读不出目录的不留；只留 30 份', () => {
  const dir = join(root, 'b');
  let body = Buffer.from('备份');
  const sum = createHash('sha256').update('备份').digest('hex');
  const asked = [];
  const ssh = cmd => { asked.push(cmd.split(' ')[0]); return cmd.startsWith('find') ? line(1, DUMP) : cmd.startsWith('sha') ? `${sum}  x` : body; };
  body = Buffer.from('坏的');
  assert.throws(() => pull({ dir, ssh, readable() {} }), /校验值对不上/);
  body = Buffer.from('备份');
  assert.throws(() => pull({ dir, ssh, readable() { throw new Error('读不出'); } }), /读不出/);
  assert.deepEqual(readdirSync(dir), []);
  for (let i = 10; i < 41; i++) writeFileSync(join(dir, `release-202611${i}-000000.dump`), 'x');
  assert.match(pull({ dir, ssh, readable() {} }), /清掉 2 份/);
  assert.equal(readdirSync(dir).length, 30);
  assert.ok(readdirSync(dir).includes(DUMP));
  assert.equal(statSync(join(dir, DUMP)).mode & 0o777, 0o600);
  asked.length = 0;
  assert.match(pull({ dir, ssh, readable() {} }), /已经是最新的/);
  assert.ok(!asked.includes('cat'));
});

test('连不上服务器时等一会儿再试；命令本身失败、试够次数就报原因', () => {
  const failing = (status, times) => { let n = 0; return () => { if (n++ < times) throw Object.assign(new Error('x'), { status, stderr: 'Network is unreachable' }); return 'ok'; }; };
  let slept = 0;
  const options = run => ({ run, args: [], sleep: () => { slept++; } });
  assert.equal(ssh('true', options(failing(255, 3))), 'ok');
  assert.equal(slept, 3);
  assert.throws(() => ssh('true', options(failing(255, 9))), /Network is unreachable/);
  slept = 0;
  assert.throws(() => ssh('false', options(failing(1, 1))), /没跑成/);
  assert.equal(slept, 0);
});
