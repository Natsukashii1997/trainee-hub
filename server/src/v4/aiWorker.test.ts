import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorker, proxyOf, type Run } from './aiWorker.ts';

test('后台常驻时照系统设置补代理，没开就不补', () => {
  const on = '<dictionary> {\n  HTTPSEnable : 1\n  HTTPSPort : 8086\n  HTTPSProxy : 127.0.0.1\n}\n';
  assert.deepEqual(proxyOf(on), { HTTPS_PROXY: 'http://127.0.0.1:8086', HTTP_PROXY: 'http://127.0.0.1:8086', NO_PROXY: 'localhost,127.0.0.1,::1' });
  assert.deepEqual(proxyOf(on.replace('HTTPSEnable : 1', 'HTTPSEnable : 0')), {});
  assert.deepEqual(proxyOf(''), {});
});

test('交结果时正好断网：再交；平台拒收就不再交', async () => {
  const run: Run = async () => ({ code: 0, out: JSON.stringify({ loggedIn: true, structured_output: { a: 1 }, modelUsage: { m: {} } }), err: '' });
  const handIn = async (answers: (number | 'down')[]) => {
    let tries = 0;
    const get = (async (url: string) => {
      if (url.endsWith('/next')) return Response.json({ task: { id: 't', executor: 'claude', prompt: 'x', schema: {} } });
      const a = answers[tries++];
      if (a === 'down') throw new Error('fetch failed');
      return Response.json({}, { status: a });
    }) as typeof fetch;
    const ok = await createWorker({ base: 'http://x', key: 'k', run, get, retryMs: 1 })().catch(() => false);
    return [ok, tries];
  };
  assert.deepEqual(await handIn(['down', 502, 200]), [true, 3]);
  assert.deepEqual(await handIn([409, 200]), [false, 1]);
});
