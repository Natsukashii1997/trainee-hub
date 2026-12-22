// 连服务器用的公共部分：仓库外的目录、deploy.env 里的连接配置（和 scripts/deploy.sh 共用）。
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const HOME = process.env.TRAINEE_HUB_HOME ?? join(homedir(), 'Library/Application Support/trainee-hub');

/** 返回 ssh 的参数，后面接要在服务器上跑的命令；缺配置就抛错 */
export function sshArgs(home = HOME) {
  const conf = Object.fromEntries(readFileSync(join(home, 'deploy.env'), 'utf8').split('\n').flatMap(l => {
    const m = l.match(/^(\w+)=["']?(.*?)["']?$/);
    return m ? [[m[1], m[2].replace(/^(~|\$HOME)(?=\/)/, homedir())]] : [];
  }));
  if (!conf.DEPLOY_SSH || !conf.DEPLOY_KEY) throw new Error('deploy.env 里缺 DEPLOY_SSH 或 DEPLOY_KEY');
  return ['-i', conf.DEPLOY_KEY, '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3', conf.DEPLOY_SSH];
}

const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * 在服务器上跑一条命令，返回输出。连不上（ssh 自己退出 255）就等一会儿再试：
 * Mac 刚睡醒时网络还没好，定时任务会撞上（2026-12-22 早上那次）。命令本身失败不重试。
 */
export function ssh(cmd, { input, maxBuffer = 1 << 20, tries = 6, waitMs = 20_000, run = execFileSync, sleep = pause, args = sshArgs() } = {}) {
  for (let n = 1; ; n++) {
    try {
      return run('ssh', [...args, cmd], { input, maxBuffer, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      if (e.status !== 255 || n >= tries) throw new Error(`服务器命令没跑成：${String(e.stderr ?? '').trim() || e.message}`);
      sleep(waitMs);
    }
  }
}
