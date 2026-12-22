// 效果样例的截图（PRD v4.0 第 3 节）：看文件头认类型，只收 PNG、JPEG、WebP；原样存、原样给，不解码。
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export interface ExampleImage { type: string; data: Buffer }

function typeOf(b: Buffer): string | null {
  if (b.length > 24 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 16 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** raw 是 base64；不合格返回中文原因 */
export function parseImage(raw: unknown): ExampleImage | string {
  if (typeof raw !== 'string' || raw.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return '截图内容不是合法的 base64';
  const data = Buffer.from(raw, 'base64');
  if (data.length > MAX_IMAGE_BYTES) return `截图最大 ${MAX_IMAGE_BYTES / 1024 / 1024} MB`;
  const type = typeOf(data);
  return type ? { type, data } : '截图只收 PNG、JPEG、WebP';
}

export const imageHeaders = (image: ExampleImage) => ({
  'content-type': image.type,
  'content-length': image.data.length,
  'content-disposition': 'inline',
  'content-security-policy': "default-src 'none'; sandbox",
  'x-content-type-options': 'nosniff',
  // 版本只增不改，所以能缓存；资源会下架，不留太久
  'cache-control': 'private, max-age=600',
});
