// Skill 文件包的校验与下载响应头（issue #110；PRD v4.0 2026-12-18 修订：不扫描、不审核）。
// 平台只原样存取：确认是结构完整的 ZIP、不超上限、文件名干净，不解压、不读文件内容、不运行。
import { createHash } from 'node:crypto';

export const MAX_PACKAGE_BYTES = 10 * 1024 * 1024;

export interface SkillPackage {
  name: string;
  data: Buffer;
  sha256: string;
  /** 包里的文件名，只从 ZIP 目录里读 */
  files: string[];
}

const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const END_SIG = 0x06054b50;
const END_LEN = 22;

/**
 * 只看 ZIP 的目录结构是否完整（#111 审查 TH111-P1-01）：开头是文件头；末尾有目录尾且正好到文件结束；
 * 目录紧挨在目录尾前面，条数对得上；每条目录指向的文件头在、数据没越界。不解压、不校验 CRC。
 * 10 MB 以内用不到 ZIP64：目录尾里用了 ZIP64 占位值（条数 0xFFFF、目录大小或偏移 0xFFFFFFFF）的不收，分卷的不收；
 * 只在文件条目的扩展字段里带 ZIP64 信息的小文件照收（目录尾正常就能定位）。不合格返回中文原因。
 */
export function zipProblem(b: Buffer): string | null {
  if (b.length < 30 + END_LEN || b.readUInt32LE(0) !== LOCAL_SIG) return '文件包要是 ZIP';
  let end = -1;
  for (let i = b.length - END_LEN; i >= Math.max(0, b.length - END_LEN - 0xffff); i--) {
    if (b.readUInt32LE(i) === END_SIG && i + END_LEN + b.readUInt16LE(i + 20) === b.length) {
      end = i;
      break;
    }
  }
  if (end < 0) return '文件包不是完整的 ZIP：找不到目录尾，可能没传完或已损坏';
  const disk = b.readUInt16LE(end + 4);
  const cdDisk = b.readUInt16LE(end + 6);
  const onDisk = b.readUInt16LE(end + 8);
  const total = b.readUInt16LE(end + 10);
  const cdSize = b.readUInt32LE(end + 12);
  const cdOffset = b.readUInt32LE(end + 16);
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) return '不支持 ZIP64 格式的文件包';
  if (disk !== 0 || cdDisk !== 0 || onDisk !== total) return '不支持分卷的 ZIP';
  if (total === 0) return '文件包里没有文件';
  if (cdOffset + cdSize !== end) return '文件包不是完整的 ZIP：目录位置对不上';
  let p = cdOffset;
  for (let n = 0; n < total; n++) {
    if (p + 46 > end || b.readUInt32LE(p) !== CENTRAL_SIG) return '文件包不是完整的 ZIP：目录条目损坏';
    const packed = b.readUInt32LE(p + 20);
    const local = b.readUInt32LE(p + 42);
    p += 46 + b.readUInt16LE(p + 28) + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
    if (p > end) return '文件包不是完整的 ZIP：目录条目损坏';
    if (local + 30 > cdOffset || b.readUInt32LE(local) !== LOCAL_SIG) return '文件包不是完整的 ZIP：文件头缺失';
    const dataEnd = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28) + packed;
    if (dataEnd > cdOffset) return '文件包不是完整的 ZIP：文件数据不全';
  }
  return p === end ? null : '文件包不是完整的 ZIP：目录条数对不上';
}

const MAX_LISTED = 500;

/** 包里有哪些文件：zipProblem 通过后才调用。目录和系统顺手塞进来的不算 */
export function filesOf(b: Buffer): string[] {
  let end = b.length - END_LEN;
  while (b.readUInt32LE(end) !== END_SIG || end + END_LEN + b.readUInt16LE(end + 20) !== b.length) end--;
  const files: string[] = [];
  let p = b.readUInt32LE(end + 16);
  for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
    const length = b.readUInt16LE(p + 28);
    // 控制字符会让数据库拒收，也没法显示
    const path = b.toString('utf8', p + 46, p + 46 + length).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 300);
    if (path && !path.endsWith('/') && !/(^|\/)(__MACOSX\/|\.DS_Store$|\.git\/)/.test(path)) files.push(path);
    p += 46 + length + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return files.sort().slice(0, MAX_LISTED);
}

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
  const problem = zipProblem(bytes);
  if (problem) return problem;
  return { name: base, data: bytes, sha256: createHash('sha256').update(bytes).digest('hex'), files: filesOf(bytes) };
}

/** filename* 的编码（RFC 8187 attr-char）：encodeURIComponent 留下的 ' ( ) * 也要编码 */
const encodeAttr = (s: string) => encodeURIComponent(s).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** 下载响应头：强制下载、不让浏览器猜类型；文件名给 ASCII 兜底和 UTF-8 两份 */
export function downloadHeaders(name: string, size: number): Record<string, string | number> {
  const ascii = name.replace(/[^A-Za-z0-9._-]/g, '_');
  return {
    'content-type': 'application/zip',
    'content-length': size,
    'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeAttr(name)}`,
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
  };
}
