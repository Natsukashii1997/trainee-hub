// 让 AI 助手常驻、接着线上平台（docs/AI助手.md，#134）：开一条到服务器的 SSH 隧道，再跑 server/src/v4/aiWorker.ts。
// 由 launchd 拉起（bash scripts/schedule.sh ai install）。隧道断了自己重连；AI 助手退出就整个退出，由 launchd 重新拉起。
// 密钥在仓库外的 ai.env，只能本人可读；只经环境变量交给 AI 助手，不进命令行和日志。
import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOME, sshArgs } from './server.mjs';

/** 5330 留给人手动开隧道看线上，这里用另一个端口 */
const PORT = 5331;
const RETRY_MS = 15_000;

/** 读密钥；文件别人能读、内容不像密钥都不启动 */
export function readKey(home = HOME) {
  const file = join(home, 'ai.env');
  if (statSync(file).mode & 0o077) throw new Error(`${file} 别人也能读，先 chmod 600`);
  const key = readFileSync(file, 'utf8').match(/^TRAINEE_HUB_AGENT_KEY=(th_agent_[\w-]{43})$/m)?.[1];
  if (!key) throw new Error(`${file} 里没有 TRAINEE_HUB_AGENT_KEY`);
  return key;
}

export const tunnelArgs = args => ['-N', '-o', 'ExitOnForwardFailure=yes', '-L', `127.0.0.1:${PORT}:127.0.0.1:5330`, ...args];

const log = text => console.log(`${new Date().toISOString()} ${text}`);

function main() {
  const env = { ...process.env, TRAINEE_HUB_URL: `http://127.0.0.1:${PORT}`, TRAINEE_HUB_AGENT_KEY: readKey() };
  const args = tunnelArgs(sshArgs());
  let tunnel;
  let last = '';
  const connect = () => {
    let err = '';
    tunnel = spawn('ssh', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    tunnel.stderr.on('data', d => { err = (err + d).slice(-500); });
    tunnel.on('error', e => { err = e.message; });
    tunnel.on('close', () => {
      // 断网时每次都是同一句，只记第一次
      const why = err.trim().split('\n').at(-1) || '连接断开';
      if (why !== last) log(`隧道断了，稍后重连：${why}`);
      last = why;
      setTimeout(connect, RETRY_MS);
    });
  };
  connect();
  const worker = spawn(process.execPath, [fileURLToPath(new URL('../server/src/v4/aiWorker.ts', import.meta.url))], { env, stdio: ['ignore', 'inherit', 'inherit'] });
  const stop = code => {
    worker.kill();
    tunnel.kill();
    process.exit(code);
  };
  worker.on('error', e => { log(`AI 助手没启动：${e.message}`); stop(1); });
  worker.on('exit', code => { log(`AI 助手退出了（${code}）`); stop(1); });
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => stop(0));
  log('AI 助手已启动');
}

if (import.meta.main) {
  try {
    // schedule.sh ai install 先这样查一遍，密钥没放好就不装
    if (process.argv[2] === '--check') readKey();
    else main();
  } catch (e) {
    console.error(`${new Date().toISOString()} ${e.message}`);
    process.exit(1);
  }
}
