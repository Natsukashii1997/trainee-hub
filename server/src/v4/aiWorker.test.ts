import assert from 'node:assert/strict';
import { test } from 'node:test';
import { proxyOf } from './aiWorker.ts';

test('后台常驻时照系统设置补代理，没开就不补', () => {
  const on = '<dictionary> {\n  HTTPSEnable : 1\n  HTTPSPort : 8086\n  HTTPSProxy : 127.0.0.1\n}\n';
  assert.deepEqual(proxyOf(on), { HTTPS_PROXY: 'http://127.0.0.1:8086', HTTP_PROXY: 'http://127.0.0.1:8086', NO_PROXY: 'localhost,127.0.0.1,::1' });
  assert.deepEqual(proxyOf(on.replace('HTTPSEnable : 1', 'HTTPSEnable : 0')), {});
  assert.deepEqual(proxyOf(''), {});
});
