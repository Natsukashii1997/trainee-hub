// 效果样例的截图（PRD v4.0 第 3 节）：看文件头认类型，只收 PNG、JPEG、WebP；原样存、原样给，不解码。
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export interface ExampleImage {
  type: string;
  data: Buffer;
  /** 文件头里写的宽高；读不出来为空 */
  size: { width: number; height: number } | null;
}

function typeOf(b: Buffer): string | null {
  if (b.length > 24 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 16 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** JPEG 的宽高在 SOF 段里，前面可能有任意多段别的内容，逐段跳过去找 */
function jpegSize(b: Buffer): ExampleImage['size'] {
  let at = 2;
  while (at + 9 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1];
    if (marker === 0xff) { at += 1; continue; }
    // C0–CF 是 SOF，其中 C4、C8、CC 是别的段
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: b.readUInt16BE(at + 7), height: b.readUInt16BE(at + 5) };
    at += 2 + b.readUInt16BE(at + 2);
  }
  return null;
}

function webpSize(b: Buffer): ExampleImage['size'] {
  if (b.length < 30) return null;
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
  if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  return null;
}

/** 只用来给页面占位，不解码、不校验；JPEG 里的旋转标记不管，页面加载完图会按实际比例校正 */
export function sizeOf(type: string, b: Buffer): ExampleImage['size'] {
  let size: ExampleImage['size'];
  if (type === 'image/png') size = { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  else size = type === 'image/jpeg' ? jpegSize(b) : webpSize(b);
  // 文件头是别人写的，离谱的数不要（也免得超出 integer）
  return size && size.width > 0 && size.height > 0 && Math.max(size.width, size.height) <= 65535 ? size : null;
}

/** raw 是 base64；不合格返回中文原因 */
export function parseImage(raw: unknown): ExampleImage | string {
  if (typeof raw !== 'string' || raw.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return '截图内容不是合法的 base64';
  const data = Buffer.from(raw, 'base64');
  if (data.length > MAX_IMAGE_BYTES) return `截图最大 ${MAX_IMAGE_BYTES / 1024 / 1024} MB`;
  const type = typeOf(data);
  return type ? { type, data, size: sizeOf(type, data) } : '截图只收 PNG、JPEG、WebP';
}

export const imageHeaders = (image: Pick<ExampleImage, 'type' | 'data'>) => ({
  'content-type': image.type,
  'content-length': image.data.length,
  'content-disposition': 'inline',
  'content-security-policy': "default-src 'none'; sandbox",
  'x-content-type-options': 'nosniff',
  // 版本只增不改，所以能缓存；资源会下架，不留太久
  'cache-control': 'private, max-age=600',
});
