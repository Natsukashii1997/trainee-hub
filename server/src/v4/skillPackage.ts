// Skill 文件包的校验与下载响应头（issue #110；PRD v4.0 2026-12-18 修订：不扫描、不审核）。
// 平台只原样存取：确认是 ZIP、不超上限、文件名干净，不解压、不读内容、不运行。
import { createHash } from 'node:crypto';

export const MAX_PACKAGE_BYTES = 10 * 1024 * 1024;

export interface SkillPackage {
  name: string;
  data: Buffer;
  sha256: string;
}

const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
// ZIP 本地文件头的开头四个字节（PK\x03\x04）；空 ZIP 只有目录尾，不收
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/** 校验上传的包，不合格返回中文原因（字符串），合格返回包 */
export function parsePackage(raw: unknown): SkillPackage | string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'Skill 要附文件包：{ name, data }，data 是 ZIP 的 base64';
  const { name, data } = raw as Record<string, unknown>;
  if (typeof name !== 'string' || typeof data !== 'string') return '文件包的 name 和 data 都要是文字';
  // 只留文件名：去掉目录部分（前端可能带路径，下载时也不该带）
  const base = name.split(/[\\/]/).pop()!.trim();
  if (/[\u0000-\u001f\u007f]/.test(base)) return '文件名里不能有控制字符';
  if (!/\.zip$/i.test(base) || base.length < 5 || base.length > 200) return '文件名要以 .zip 结尾，最多 200 个字';
  if (data.length % 4 !== 0 || !BASE64_RE.test(data)) return '文件内容不是合法的 base64';
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length === 0) return '文件包是空的';
  if (bytes.length > MAX_PACKAGE_BYTES) return `文件包最大 ${MAX_PACKAGE_BYTES / 1024 / 1024} MB`;
  if (!bytes.subarray(0, 4).equals(ZIP_MAGIC)) return '文件包要是 ZIP';
  return { name: base, data: bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
}

/** 下载响应头：强制下载、不让浏览器猜类型；文件名给 ASCII 兜底和 UTF-8 两份 */
export function downloadHeaders(name: string, size: number): Record<string, string | number> {
  const ascii = name.replace(/[^A-Za-z0-9._-]/g, '_');
  return {
    'content-type': 'application/zip',
    'content-length': size,
    'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
  };
}
