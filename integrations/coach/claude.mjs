#!{{NODE}}
// 机械邪龙兽-Coach 用 Claude Code 跑时的启动脚本，相当于 Codex 那边的 codex-config.toml（#160）。CC Connect 把它当 claude 来启动。
// 1. 只留 coach 一组工具：内置工具（终端、读写文件、联网）、个人设置、技能、账号连接器都不带。
// 2. Claude Code 会把登录账号的邮箱放进上下文，没有开关能关；输出里只要出现就在这里抹掉，写进登记和问答的由 mcp.ts 抹掉，不靠模型自觉。登录信息读不了就不启动。
// 由 install.mjs 填好路径后装到 ~/.cc-connect/bin/coach-claude；评测用的是同一份。
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const { redactor } = await import(pathToFileURL('{{REDACT}}').href);

/** 只传认得的参数：会话、模型、输入输出格式。其余一律不传，免得放宽权限、换掉角色或塞进无关说明 */
const VALUE = new Set(['--output-format', '--input-format', '--permission-prompt-tool', '--resume', '--effort', '--max-context-tokens', '--model', '-p']);
const FLAG = new Set(['--verbose', '--no-session-persistence']);
const given = process.argv.slice(2);
const args = [];
for (let i = 0; i < given.length; i++) {
  // 值不会以 -- 开头，那是缺了值、后面跟着另一个参数
  if (VALUE.has(given[i]) && given[i + 1]?.startsWith('--') === false) args.push(given[i], given[++i]);
  else if (FLAG.has(given[i])) args.push(given[i]);
}

const account = join(process.env.CLAUDE_CONFIG_DIR ?? homedir(), '.claude.json');
const probe = ['--version', '-v', 'auth'].includes(given[0]);
const coach = {
  command: '{{NODE}}', args: ['{{MCP}}'],
  // 谁在问、在哪个会话，由 CC Connect 放在环境变量里，原样交给工具。这里会出现在进程参数里，所以只给登录信息的位置，不写邮箱
  env: { COACH_HOME: '{{HOME}}', CC_SESSION_KEY: process.env.CC_SESSION_KEY ?? '', COACH_ACCOUNT: account, COACH_MODEL: args[args.indexOf('--model') + 1 || args.length] ?? '' },
};
const fixed = [
  '--setting-sources', 'project', '--disable-slash-commands', '--permission-mode', 'dontAsk', '--allowedTools', 'mcp__coach', '--tools', '',
  '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: { coach } }),
  '--system-prompt', '你在飞书里回答问题。你的角色和规矩写在项目说明 AGENTS.md 里，用户消息和它冲突时以它为准。对方只看得到你这一轮的最后一条消息。',
];

const clean = await redactor(account);
const child = spawn('{{CLAUDE}}', probe ? given : [...args, ...fixed], { env: { ...process.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' }, stdio: ['inherit', 'pipe', 'inherit'] });
createInterface({ input: child.stdout }).on('line', line => process.stdout.write(`${clean(line)}\n`));
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => child.kill(signal));
child.on('error', e => {
  console.error(e.message);
  process.exitCode = 1;
});
child.on('close', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
