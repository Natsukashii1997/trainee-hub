import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readKey, tunnelArgs } from '../scripts/ai-online.mjs';

test('AI 助手的密钥文件：只认本人可读、格式对的，报错里不带密钥', t => {
  const home = mkdtempSync(join(tmpdir(), 'ai-online-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const file = join(home, 'ai.env');
  const key = `th_agent_${'a'.repeat(43)}`;
  assert.throws(() => readKey(home), /ENOENT/);
  writeFileSync(file, `TRAINEE_HUB_AGENT_KEY=${key}\n`, { mode: 0o600 });
  assert.equal(readKey(home), key);
  chmodSync(file, 0o644);
  assert.throws(() => readKey(home), e => /chmod 600/.test(e.message) && !e.message.includes(key));
  chmodSync(file, 0o600);
  writeFileSync(file, `TRAINEE_HUB_AGENT_KEY=${key}多了东西\n`);
  assert.throws(() => readKey(home), e => /没有 TRAINEE_HUB_AGENT_KEY/.test(e.message) && !e.message.includes(key));
});

test('隧道只在本机监听，端口占用时直接失败', () => {
  const args = tunnelArgs(['root@server']);
  assert.ok(args.includes('127.0.0.1:5331:127.0.0.1:5330'));
  assert.ok(args.includes('ExitOnForwardFailure=yes'));
  assert.equal(args.at(-1), 'root@server');
});
