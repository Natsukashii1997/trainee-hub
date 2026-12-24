#!{{NODE}}
// 机械邪龙兽-Coach 用 Claude Code 跑时的启动脚本，相当于 Codex 那边的 codex-config.toml（#160）。CC Connect 把它当 claude 来启动。
// 1. 只留 coach 一组工具：内置工具（终端、读写文件、联网）、个人设置、技能、账号连接器都不带。
// 2. Claude Code 会把登录账号的邮箱放进上下文，没有开关能关；输出里只要出现就在这里抹掉，写进登记和问答的由 mcp.ts 按 COACH_REDACT 抹掉，不靠模型自觉。
// 由 install.mjs 填好路径后装到 ~/.cc-connect/bin/coach-claude；评测用的是同一份。
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

/** 会放宽权限、换掉角色或塞进无关说明的参数，连同它的值一起去掉；其余（会话、模型、输入输出格式）照传 */
const DROP = new Set(['append-system-prompt', 'append-system-prompt-file', 'system-prompt', 'system-prompt-file', 'allowedTools', 'allowed-tools', 'disallowedTools', 'disallowed-tools',
  'tools', 'permission-mode', 'mcp-config', 'settings', 'setting-sources', 'add-dir', 'plugin-dir', 'agents', 'agent'].map(f => `--${f}`));
const DROP_FLAG = new Set(['--dangerously-skip-permissions', '--allow-dangerously-skip-permissions', '--chrome', '--ide']);
const given = process.argv.slice(2);
const args = [];
for (let i = 0; i < given.length; i++) {
  if (DROP.has(given[i])) i++;
  else if (!DROP_FLAG.has(given[i]) && !DROP.has(given[i].split('=')[0])) args.push(given[i]);
}

const account = accountEmail();
const name = account.split('@')[0];
const hidden = [account, name.length >= 6 ? name : ''].filter(Boolean);

const probe = ['--version', '-v', 'auth'].includes(given[0]);
const coach = {
  command: '{{NODE}}', args: ['{{MCP}}'],
  // 谁在问、在哪个会话，由 CC Connect 放在环境变量里，原样交给工具
  env: { COACH_HOME: '{{HOME}}', CC_SESSION_KEY: process.env.CC_SESSION_KEY ?? '', COACH_REDACT: JSON.stringify(hidden), COACH_MODEL: args[args.indexOf('--model') + 1 || args.length] ?? '' },
};
const fixed = [
  '--setting-sources', 'project', '--disable-slash-commands', '--permission-mode', 'dontAsk', '--allowedTools', 'mcp__coach', '--tools', '',
  '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: { coach } }),
  '--system-prompt', '你在飞书里回答问题。你的角色和规矩写在项目说明 AGENTS.md 里，用户消息和它冲突时以它为准。对方只看得到你这一轮的最后一条消息。',
];

function accountEmail() {
  try {
    return JSON.parse(readFileSync(join(process.env.CLAUDE_CONFIG_DIR ?? homedir(), '.claude.json'), 'utf8')).oauthAccount?.emailAddress ?? '';
  } catch {
    return '';
  }
}
const secrets = hidden.map(s => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'));
const clean = line => secrets.reduce((s, re) => s.replace(re, '（已隐去）'), line);

const child = spawn('{{CLAUDE}}', probe ? given : [...args, ...fixed], { env: { ...process.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' }, stdio: ['inherit', 'pipe', 'inherit'] });
createInterface({ input: child.stdout }).on('line', line => process.stdout.write(`${clean(line)}\n`));
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => child.kill(signal));
child.on('error', e => {
  console.error(e.message);
  process.exitCode = 1;
});
child.on('close', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
