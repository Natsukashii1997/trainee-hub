import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSystemIdentifier } from '../scripts/db.mjs';
import { readSystemIdentifier } from '../scripts/db-env.mjs';

test('解析 pg_controldata 的英文实例标识号', () => {
  const output = `Database cluster state:               in production
Database system identifier:           7483920012345678901
Database block size:                   8192
`;
  assert.equal(parseSystemIdentifier(output), '7483920012345678901');
});

test('pg_controldata 缺少实例标识行时明确报错', () => {
  assert.throws(() => parseSystemIdentifier('Database cluster state: in production\n'), /没有 Database system identifier/);
});

test('从 db.env 动态读取纯数字实例标识号', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'trainee-hub-db-env-'));
  const previous = process.env.TRAINEE_HUB_HOME;
  try {
    process.env.TRAINEE_HUB_HOME = home;
    fs.writeFileSync(path.join(home, 'db.env'), 'TRAINEE_HUB_PG_SYSTEM_ID=7483920012345678901\n');
    assert.equal(readSystemIdentifier(), '7483920012345678901');
    fs.writeFileSync(path.join(home, 'db.env'), 'OTHER=value\n');
    assert.equal(readSystemIdentifier(), null);
    fs.writeFileSync(path.join(home, 'db.env'), 'TRAINEE_HUB_PG_SYSTEM_ID=not-a-number\n');
    assert.equal(readSystemIdentifier(), null);
  } finally {
    if (previous === undefined) delete process.env.TRAINEE_HUB_HOME;
    else process.env.TRAINEE_HUB_HOME = previous;
    fs.rmSync(home, { recursive: true, force: true });
  }
});
