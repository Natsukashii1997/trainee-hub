// 部署到服务器后的来源校验（issue #121）：只多认一个正式域名，其余照旧拒绝。
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type pg from 'pg';
import { createApp, readPublicOrigin } from './app.ts';

const ORIGIN = 'https://hub.example.com';
const pool = { query: async () => ({ rows: [{ ok: true, version: '0001_init' }] }) } as unknown as pg.Pool;

/** fetch 不让改 Host，这里用 node:http 直接发 */
async function status(publicOrigin: string | null, headers: Record<string, string>): Promise<number> {
  const server = createApp(pool, { publicOrigin });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address() as AddressInfo;
    return await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port, path: '/api/health', headers }, res => { res.resume(); resolve(res.statusCode!); }).on('error', reject);
    });
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

test('没设正式域名：域名访问一律 403', async () => {
  assert.equal(await status(null, { host: 'hub.example.com' }), 403);
});

test('设了正式域名：本域名放行，别的 Host、别的 Origin 仍然 403', async () => {
  assert.equal(await status(ORIGIN, { host: 'hub.example.com' }), 200);
  assert.equal(await status(ORIGIN, { host: 'hub.example.com', origin: ORIGIN }), 200);
  const refused: Record<string, string>[] = [
    { host: 'evil.example.com' },
    { host: 'hub.example.com:8443' },
    { host: 'hub.example.com', origin: 'https://evil.example.com' },
    { host: 'hub.example.com', origin: 'http://hub.example.com' },
    { host: 'hub.example.com', origin: 'http://127.0.0.1:5320' },
    { host: 'hub.example.com', origin: 'null' },
  ];
  for (const headers of refused) assert.equal(await status(ORIGIN, headers), 403, JSON.stringify(headers));
});

test('设了正式域名：本机访问（健康检查、SSH 隧道）照旧', async () => {
  assert.equal(await status(ORIGIN, { host: '127.0.0.1:5325' }), 200);
  assert.equal(await status(ORIGIN, { host: '127.0.0.1:5325', origin: ORIGIN }), 403);
});

test('PUBLIC_ORIGIN：不合规直接报错，演示模式不能开', () => {
  assert.equal(readPublicOrigin({}, false), null);
  assert.equal(readPublicOrigin({ PUBLIC_ORIGIN: ORIGIN }, false), ORIGIN);
  for (const bad of ['http://hub.example.com', 'hub.example.com', `${ORIGIN}/`, `${ORIGIN}/v4`]) assert.throws(() => readPublicOrigin({ PUBLIC_ORIGIN: bad }, false), /PUBLIC_ORIGIN/, bad);
  assert.throws(() => readPublicOrigin({ PUBLIC_ORIGIN: ORIGIN }, true), /演示模式/);
});
