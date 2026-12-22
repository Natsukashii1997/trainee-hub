// 截图的格式检查（不连库）；存取、可见性在 ai.test.ts。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { imageHeaders, parseImage, sizeOf } from './exampleImage.ts';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('按文件头认类型，不合格说明原因', () => {
  const ok = parseImage(PNG.toString('base64'));
  assert.ok(typeof ok !== 'string');
  assert.equal(ok.type, 'image/png');
  assert.ok(ok.data.equals(PNG));
  assert.equal(parseImage('不是 base64'), '截图内容不是合法的 base64');
  assert.equal(parseImage(Buffer.from('<svg/>').toString('base64')), '截图只收 PNG、JPEG、WebP');
  assert.equal(imageHeaders(ok)['content-type'], 'image/png');
});

test('从文件头读宽高：PNG、JPEG、WebP 三种编码；读不出来为空', () => {
  assert.deepEqual(sizeOf('image/png', PNG), { width: 1, height: 1 });
  // SOI、一段 APP0、DHT（C4，不是 SOF）、SOF2：高 300 宽 400
  const jpeg = Buffer.from('ffd8' + 'ffe000040000' + 'ffc400040000' + 'ffc2001108012c0190' + '03011100', 'hex');
  assert.deepEqual(sizeOf('image/jpeg', jpeg), { width: 400, height: 300 });
  assert.equal(sizeOf('image/jpeg', jpeg.subarray(0, 14)), null);
  // 段长写成 0 也要能停下来
  assert.equal(sizeOf('image/jpeg', Buffer.from('ffd8ffe00000000000000000', 'hex')), null);
  const webp = (kind: string, fill: (b: Buffer) => void) => {
    const b = Buffer.alloc(30);
    b.write('RIFF', 0, 'latin1');
    b.write(`WEBP${kind}`, 8, 'latin1');
    fill(b);
    return b;
  };
  assert.deepEqual(sizeOf('image/webp', webp('VP8X', b => { b.writeUIntLE(799, 24, 3); b.writeUIntLE(599, 27, 3); })), { width: 800, height: 600 });
  assert.deepEqual(sizeOf('image/webp', webp('VP8 ', b => { b.writeUInt16LE(640, 26); b.writeUInt16LE(480, 28); })), { width: 640, height: 480 });
  assert.deepEqual(sizeOf('image/webp', webp('VP8L', b => { b.writeUInt32LE(99 | (199 << 14), 21); })), { width: 100, height: 200 });
  assert.equal(sizeOf('image/webp', webp('ABCD', () => {})), null);
  const huge = Buffer.from(PNG);
  huge.writeUInt32BE(0xffffffff, 16);
  assert.equal(sizeOf('image/png', huge), null);
});
