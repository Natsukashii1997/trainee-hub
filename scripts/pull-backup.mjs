// 把服务器上最新的数据库备份拉一份到 Mac（issue #134，docs/部署.md「异地备份」）：服务器整个坏掉也还有一份。
// 用法：node scripts/pull-backup.mjs。只读服务器；存到 ~/Library/Application Support/trainee-hub/backups/，只有自己能读，留最新 30 份。
// 拉完核对校验值，再用 pg_restore 读一遍目录；服务器上最新的每日备份超过 48 小时也算失败，免得备份停了没人知道。
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOME, ssh as remote } from './server.mjs';

const REMOTE = '/var/backups/trainee-hub';
const KEEP = 30;
const MAX_AGE_H = 48;
const PG_BIN = process.env.PG_BIN ?? '/opt/homebrew/opt/postgresql@16/bin';

const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex');

/** 从「修改时间 文件名」的清单里挑最新一份；没有、或每日备份太旧就抛错（发布时的备份不算，不然发布勤了看不出每日备份停了） */
export function newest(listing, now = Date.now()) {
  const files = listing.split('\n').flatMap(l => {
    const m = l.match(/^(\d+)(?:\.\d+)? ((?:daily|release)-\d{8}-\d{6}\.dump)$/);
    return m ? [{ at: Number(m[1]) * 1000, name: m[2] }] : [];
  }).sort((a, b) => b.at - a.at);
  if (!files[0]) throw new Error('服务器上没有备份');
  const daily = files.find(f => f.name.startsWith('daily-'));
  const hours = daily && Math.floor((now - daily.at) / 3600e3);
  if (!daily || hours > MAX_AGE_H) throw new Error(daily ? `服务器上最新的每日备份是 ${hours} 小时前的（${daily.name}），可能停了` : '服务器上没有每日备份');
  return files[0].name;
}

export function pull({ dir = join(HOME, 'backups'), ssh = (cmd, maxBuffer) => remote(cmd, { maxBuffer }), readable = f => execFileSync(join(PG_BIN, 'pg_restore'), ['--list', f], { stdio: ['ignore', 'ignore', 'pipe'] }) } = {}) {
  const name = newest(String(ssh(`find ${REMOTE} -maxdepth 1 -name '*.dump' -printf '%T@ %f\\n'`)));
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  const file = join(dir, name);
  const want = String(ssh(`sha256sum ${REMOTE}/${name}`)).slice(0, 64);
  if (existsSync(file) && sha256(file) === want) return `已经是最新的：${name}`;
  const part = `${file}.part`;
  try {
    writeFileSync(part, ssh(`cat ${REMOTE}/${name}`, 4 * 1024 ** 3), { mode: 0o600 });
    if (sha256(part) !== want) throw new Error(`${name} 传坏了，校验值对不上`);
    readable(part);
    renameSync(part, file);
  } finally {
    rmSync(part, { force: true });
  }
  const stamp = f => f.match(/\d{8}-\d{6}/)[0];
  const old = readdirSync(dir).filter(f => /^(daily|release)-\d{8}-\d{6}\.dump$/.test(f)).sort((a, b) => stamp(b).localeCompare(stamp(a))).slice(KEEP);
  for (const f of old) rmSync(join(dir, f));
  return `已拉到 ${file}${old.length ? `，清掉 ${old.length} 份旧的` : ''}`;
}

if (import.meta.main) {
  try {
    console.log(`${new Date().toISOString()} ${pull()}`);
  } catch (e) {
    console.error(`${new Date().toISOString()} 没拉成：${e.message}`);
    process.exit(1);
  }
}
