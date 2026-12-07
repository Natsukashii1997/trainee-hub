import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSystemIdentifier } from '../scripts/db.mjs';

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
