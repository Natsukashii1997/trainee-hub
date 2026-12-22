// 在浏览器里读 Skill（PRD v4.0 第 5.1 节，issue #116）：读 ZIP 里的文件列表和 SKILL.md 头部；拖进来的是文件夹就先打成 ZIP。
// 只读文字、不运行任何东西；读不出来不拦上传（作者照样能手填），服务器仍然只存不解压。

export interface SkillInfo { name: string; description: string; tools: string[]; files: string[] }

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
/** SKILL.md 解压后最多读这么多，防止小包解出超大内容 */
const MAX_TEXT = 1024 * 1024;

interface Entry { path: string; method: number; packed: number; offset: number }

function entriesOf(v: DataView): Entry[] {
  let end = v.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== END) end--;
  if (end < 0) throw new Error('不是完整的 ZIP');
  const out: Entry[] = [];
  let p = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (v.getUint32(p, true) !== CENTRAL) throw new Error('ZIP 目录损坏');
    const nameLen = v.getUint16(p + 28, true);
    const path = new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset + p + 46, nameLen));
    out.push({ path, method: v.getUint16(p + 10, true), packed: v.getUint32(p + 20, true), offset: v.getUint32(p + 42, true) });
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}

async function textOf(v: DataView, e: Entry): Promise<string> {
  if (v.getUint32(e.offset, true) !== LOCAL) throw new Error('ZIP 文件头损坏');
  const start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
  const bytes = new Uint8Array(v.buffer as ArrayBuffer, v.byteOffset + start, e.packed);
  if (e.method === 0) return new TextDecoder().decode(bytes.subarray(0, MAX_TEXT));
  if (e.method !== 8) throw new Error('不支持的压缩方式');
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (let size = 0; size < MAX_TEXT;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    text += decoder.decode(value, { stream: true });
  }
  void reader.cancel().catch(() => {});
  return text;
}

/** 系统顺手塞进来的文件，不算 Skill 的内容 */
const isJunk = (path: string) => /(^|\/)(__MACOSX\/|\.DS_Store$|\.git\/)/.test(path);

/** 头部的一项：支持 key: 值、带引号、折行（> |）和列表（- 项） */
function field(head: string, key: string): string[] {
  const lines = head.split(/\r?\n/);
  const at = lines.findIndex(l => l.startsWith(`${key}:`));
  if (at < 0) return [];
  const first = lines[at].slice(key.length + 1).trim();
  const more: string[] = [];
  for (const l of lines.slice(at + 1)) {
    if (l.trim() && !/^(\s+|- )/.test(l)) break;
    if (l.trim()) more.push(l.trim());
  }
  const all = (/^[>|][+-]?$/.test(first) || !first ? [] : [first]).concat(more);
  return all.map(s => s.replace(/^- /, '').trim().replace(/^(["'])(.*)\1$/, '$2'));
}

export function readHead(markdown: string): Omit<SkillInfo, 'files'> {
  const head = markdown.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  return {
    name: field(head, 'name').join(' '),
    description: field(head, 'description').join(' '),
    // 规范里是空格分隔；也有人写成逗号或列表。括号里的空格不拆，如 Bash(git add *)
    tools: field(head, 'allowed-tools').join(' ').replace(/^\[|\]$/g, '').match(/[^\s,(]+(\([^)]*\))?/g) ?? [],
  };
}

/** 有好几份 SKILL.md 时取最外层的 */
const mainOf = (entries: Entry[]): Entry | undefined =>
  entries.filter(e => /(^|\/)SKILL\.md$/i.test(e.path)).sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0];

/** 读 ZIP；没有 SKILL.md 或读不了就抛错，message 给人看 */
export async function readSkill(zip: Blob): Promise<SkillInfo> {
  try {
    const v = new DataView(await zip.arrayBuffer());
    const entries = entriesOf(v).filter(e => !e.path.endsWith('/') && !isJunk(e.path));
    const main = mainOf(entries);
    if (!main) throw new Error('包里没有 SKILL.md');
    return { ...readHead(await textOf(v, main)), files: entries.map(e => e.path).sort() };
  } catch (e) {
    // 越界读、解压失败都是浏览器的英文报错，统一换成人话
    throw e instanceof Error && e.name === 'Error' && !('code' in e) ? e : new Error('ZIP 损坏');
  }
}

/** 不用另外装的，不算依赖 */
const BUILTIN = new Set(('abc argparse ast asyncio base64 collections contextlib copy csv dataclasses datetime decimal difflib email enum errno fnmatch functools getpass glob gzip hashlib html http importlib inspect io itertools json logging math mimetypes ' +
  'multiprocessing operator os pathlib pickle platform pprint queue random re secrets shlex shutil signal socket sqlite3 ssl statistics string struct subprocess sys tempfile textwrap threading time traceback types typing unicodedata unittest urllib uuid warnings xml zipfile zoneinfo ' +
  '__future__ assert buffer child_process crypto events fs https net path process readline stream url util worker_threads zlib').split(' '));
const COMMANDS = /(?:^|[\s|;&(`])(jq|curl|wget|ffmpeg|pandoc|git|gh|docker|node|npx|npm|bun|deno|python3?|uv|uvx|pip3?|brew|magick|convert|pdftotext|sqlite3|psql|lark-cli|claude|codex)(?=\s)/gm;

/** 从一个脚本里认依赖：Python 和 JS 看 import，Shell 看常见命令 */
export function needsOf(path: string, code: string): string[] {
  const found = /\.py$/i.test(path)
    ? [...code.matchAll(/^\s*(?:import|from)\s+([A-Za-z_]\w*)/gm)].map(m => m[1])
    : /\.[cm]?[jt]sx?$/i.test(path)
      ? [...code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\(\s*)["']([^"'./][^"']*)["']/g)].map(m => m[1]).filter(n => !n.startsWith('node:')).map(n => n.split('/').slice(0, n.startsWith('@') ? 2 : 1).join('/'))
      : /\.(sh|bash|zsh)$/i.test(path) ? [...code.replace(/^\s*#.*$/gm, '').matchAll(COMMANDS)].map(m => m[1]) : [];
  return found.filter(n => !BUILTIN.has(n));
}

/** SKILL.md 全文和脚本里用到的依赖：给作者看，也给 AI 写使用说明用。读不了就抛错，和 readSkill 一样 */
export async function readDetails(zip: Blob): Promise<{ skill: string; needs: string[] }> {
  const v = new DataView(await zip.arrayBuffer());
  const entries = entriesOf(v).filter(e => !e.path.endsWith('/') && !isJunk(e.path));
  const main = mainOf(entries);
  if (!main) throw new Error('包里没有 SKILL.md');
  const scripts = entries.filter(e => /\.(py|[cm]?[jt]sx?|sh|bash|zsh)$/i.test(e.path)).slice(0, 50);
  // 自己包里的模块不算依赖
  const own = new Set(entries.flatMap(e => e.path.replace(/\.\w+$/, '').split('/')));
  const needs = new Set<string>();
  for (const e of scripts) for (const n of needsOf(e.path, await textOf(v, e))) if (!own.has(n)) needs.add(n);
  return { skill: await textOf(v, main), needs: [...needs].sort() };
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  return c;
});
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 打成 ZIP，只存不压缩：Skill 多是小文本，省得再写一套压缩 */
export function makeZip(name: string, files: { path: string; data: Uint8Array<ArrayBuffer> }[]): File {
  const body: Uint8Array<ArrayBuffer>[] = [];
  const directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const { path, data } of files) {
    const title = new TextEncoder().encode(path);
    // 文件头和目录里相同的一段：版本 20、文件名是 UTF-8、不压缩、时间固定 1980-01-01、校验值、大小、名字长度
    const common = new DataView(new ArrayBuffer(26));
    [20, 0x0800, 0, 0, 0x21].forEach((n, i) => common.setUint16(i * 2, n, true));
    common.setUint32(10, crc32(data), true);
    common.setUint32(14, data.length, true);
    common.setUint32(18, data.length, true);
    common.setUint16(22, title.length, true);
    const local = new Uint8Array(30 + title.length);
    new DataView(local.buffer).setUint32(0, LOCAL, true);
    local.set(new Uint8Array(common.buffer), 4);
    local.set(title, 30);
    const central = new Uint8Array(46 + title.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, CENTRAL, true);
    cv.setUint16(4, 20, true);
    central.set(new Uint8Array(common.buffer), 6);
    cv.setUint32(42, offset, true);
    central.set(title, 46);
    body.push(local, data);
    directory.push(central);
    offset += local.length + data.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, END, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directory.reduce((n, d) => n + d.length, 0), true);
  end.setUint32(16, offset, true);
  return new File([...body, ...directory, end.buffer], `${name}.zip`, { type: 'application/zip' });
}

const MAX_FILES = 500;

/** 拖进来的文件夹 → ZIP；超过文件数或总大小就停，不把整个硬盘读进来 */
export async function zipFolder(dir: FileSystemDirectoryEntry, maxBytes: number): Promise<File> {
  const files: { path: string; data: Uint8Array<ArrayBuffer> }[] = [];
  let total = 0;
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    const path = entry.fullPath.replace(/^\//, '');
    if (isJunk(entry.isDirectory ? `${path}/` : path)) return;
    if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // readEntries 一次最多给 100 个，要读到空为止
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
        if (!batch.length) return;
        for (const e of batch) await walk(e);
      }
    }
    const file = await new Promise<File>((ok, no) => (entry as FileSystemFileEntry).file(ok, no));
    total += file.size;
    if (files.length >= MAX_FILES) throw new Error(`文件夹里超过 ${MAX_FILES} 个文件，看看是不是拖错了`);
    if (total > maxBytes) throw new Error('文件夹太大，超过了上传上限');
    files.push({ path, data: new Uint8Array(await file.arrayBuffer()) });
  };
  await walk(dir);
  if (!files.length) throw new Error('文件夹是空的');
  return makeZip(dir.name, files);
}
