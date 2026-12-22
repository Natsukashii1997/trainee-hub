// 截图的格式检查（不连库）；存取、可见性在 ai.test.ts。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { imageHeaders, parseImage } from './exampleImage.ts';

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
