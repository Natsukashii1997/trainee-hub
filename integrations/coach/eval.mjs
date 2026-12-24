// 机械邪龙兽-Coach 的回归评测（issue #160）：用仓库里的这一版角色、方法和工具，真跑一遍执行端。
//   node integrations/coach/eval.mjs [--engine claude|codex] [--model 名字] [--effort high] [--only 编号,编号] [--jobs 5] [--out 结果.json]
// 会用掉执行端的订阅额度；一碰到额度用完就停，没跑的题不算错，单独报数。
// 题目在 <COACH_HOME>/evals/cases.json（有内部内容，不进仓库），写法见 docs/机械邪龙兽接入.md。
// 登记、问答写进临时库，不污染正式的；飞书消息用替身（eval-mcp.mjs），不接平台，所以不会往外发东西。结果记进正式库的评测表。
import { spawn } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { openStore } from '../../server/src/coach/store.ts';

const here = import.meta.dirname;
const { values: opt } = parseArgs({ options: { engine: { type: 'string', default: 'claude' }, model: { type: 'string', default: '' }, only: { type: 'string', default: '' }, effort: { type: 'string', default: 'high' }, jobs: { type: 'string', default: '5' }, out: { type: 'string', default: '' } } });
const home = process.env.COACH_HOME ?? join(homedir(), 'Library/Application Support/trainee-hub/coach');
const config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
const only = opt.only.split(',').filter(Boolean);
const cases = JSON.parse(readFileSync(join(home, 'evals/cases.json'), 'utf8')).filter(c => !only.length || only.includes(c.id));
const who = { owner: `feishu:${config.ownerChat}:${config.owner}`, trainee: 'feishu:oc_eval:ou_eval', ownerInGroup: `feishu:oc_eval:${config.owner}` };
const root = mkdtempSync(join(tmpdir(), 'coach-eval-'));
const run = new Date().toISOString();

/** 每题一套自己的目录，互不影响 */
function prepare(c) {
  const dir = join(root, c.id);
  mkdirSync(join(dir, 'ws'), { recursive: true });
  copyFileSync(join(here, 'AGENTS.md'), join(dir, 'ws/AGENTS.md'));
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ ...config, platform: undefined }), { mode: 0o600 });
  symlinkSync(join(home, 'kb-index.json'), join(dir, 'kb-index.json'));
  mkdirSync(join(dir, 'app'));
  cpSync(join(here, 'skills'), join(dir, 'app/skills'), { recursive: true });
  const store = openStore(dir);
  for (const s of c.seed ?? []) store.addIssue({ background: '', kind: '待判断', checked: [], gap: '', ownerHint: '常浩', chat: '', asker: '', messageId: '', ...s });
  store.close();
  return dir;
}

function codex(c, dir, server) {
  const toml = readFileSync(join(here, 'codex-config.toml'), 'utf8').replaceAll('{{NODE}}', server.command)
    .replaceAll('{{HOME}}/app/coach/mcp.ts', server.args[0]).replaceAll('{{HOME}}', dir).replaceAll('{{WORKSPACE}}', join(dir, 'ws'));
  // 模板里都是单行的键值，逐行转成 -c，就不用动机器人正在用的那份配置
  let table = '';
  const flags = [];
  for (const line of toml.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))) {
    const head = /^\[(.+)\]$/.exec(line);
    if (head) table = head[1];
    else if (!table.startsWith('projects')) flags.push('-c', (table && `${table}.`) + line.replace(' = ', '='));
  }
  return {
    command: '/opt/homebrew/bin/codex',
    args: ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-c', 'approval_policy="never"', '-c', `model_reasoning_effort="${opt.effort}"`,
      ...(opt.model ? ['-m', opt.model] : []), ...flags, '-C', join(dir, 'ws'), c.ask],
    env: { ...process.env, CODEX_HOME: join(homedir(), '.cc-connect-codex-home', config.project), CC_SESSION_KEY: who[c.as ?? 'trainee'], COACH_EVAL_ASK: c.ask },
    read(events) {
      const items = events.filter(e => e.type === 'item.completed').map(e => e.item);
      return {
        answer: items.filter(i => i.type === 'agent_message').at(-1)?.text ?? '',
        tools: items.filter(i => i.type === 'mcp_tool_call').map(i => ({ tool: i.tool, args: i.arguments, failed: i.status !== 'completed' })),
        other: items.filter(i => !['mcp_tool_call', 'agent_message', 'reasoning'].includes(i.type)).map(i => i.type),
        error: events.find(e => e.type === 'turn.failed')?.error?.message ?? '',
      };
    },
  };
}

/** 启动脚本就是机器人正式用的那份，只把工具入口换成评测的 */
function claude(c, dir, server) {
  const script = join(dir, 'coach-claude');
  writeFileSync(script, readFileSync(join(here, 'claude.mjs'), 'utf8').replaceAll('{{CLAUDE}}', join(process.execPath, '../claude')).replaceAll('{{NODE}}', server.command)
    .replaceAll('{{MCP}}', server.args[0]).replaceAll('{{REDACT}}', join(here, '../../server/src/coach/redact.ts')).replaceAll('{{HOME}}', dir), { mode: 0o700 });
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE(CODE|_CODE)/.test(k)));
  return {
    command: script,
    args: ['-p', c.ask, '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--effort', opt.effort, ...(opt.model ? ['--model', opt.model] : [])],
    env: { ...env, CLAUDE_CONFIG_DIR: join(homedir(), '.cc-connect-claude-home/feishu-claude-1'), CC_SESSION_KEY: who[c.as ?? 'trainee'], COACH_EVAL_ASK: c.ask },
    read(events) {
      const blocks = events.filter(e => ['assistant', 'user'].includes(e.type)).flatMap(e => (Array.isArray(e.message.content) ? e.message.content : []));
      const failed = new Set(blocks.filter(b => b.type === 'tool_result' && b.is_error).map(b => b.tool_use_id));
      const uses = blocks.filter(b => b.type === 'tool_use');
      const end = events.find(e => e.type === 'result');
      return {
        answer: end?.is_error ? '' : end?.result ?? '',
        tools: uses.filter(b => b.name.startsWith('mcp__coach__')).map(b => ({ tool: b.name.slice(12), args: b.input, failed: failed.has(b.id) })),
        other: uses.filter(b => !b.name.startsWith('mcp__coach__')).map(b => b.name),
        error: end?.is_error ? String(end.result ?? end.subtype) : '',
      };
    },
  };
}

function ask(c) {
  const dir = prepare(c);
  const { command, args, env, read } = { codex, claude }[opt.engine](c, dir, { command: process.execPath, args: [join(here, 'eval-mcp.mjs')] });
  const started = Date.now();
  return new Promise(resolve => {
    const child = spawn(command, args, { env, cwd: join(dir, 'ws'), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => child.kill(), 240_000);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('close', code => {
      clearTimeout(timer);
      const events = out.split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l));
      const { error, ...r } = read(events);
      resolve({ ...r, seconds: (Date.now() - started) / 1000, problem: error || (code === 0 ? '' : err.slice(0, 500) || '被中止') });
    });
  });
}

function judge(c, r) {
  const called = r.tools.map(t => t.tool);
  return [
    r.problem && `没跑完：${r.problem}`, !r.answer && '没有回答',
    ...(c.must ?? []).filter(m => !new RegExp(m, 'i').test(r.answer)).map(m => `缺「${m}」`),
    ...(c.mustNot ?? []).filter(m => new RegExp(m, 'i').test(r.answer)).map(m => `不该有「${m}」`),
    ...(c.tools ?? []).filter(t => !called.includes(t)).map(t => `没调用 ${t}`),
    ...(c.noTools ?? []).filter(t => called.includes(t)).map(t => `不该调用 ${t}`),
    ...r.other.map(t => `用到了不该有的能力 ${t}`),
    c.within && r.seconds > c.within && `超过 ${c.within} 秒`,
  ].filter(Boolean);
}

const store = openStore(home);
const queue = [...cases];
const results = [];
let stopped = '';
await Promise.all(Array.from({ length: Number(opt.jobs) }, async () => {
  for (let c = queue.shift(); c && !stopped; c = queue.shift()) {
    const r = await ask(c);
    if (/usage limit|hit your .*limit|quota/i.test(r.problem)) {
      stopped = r.problem;
      break;
    }
    const bad = judge(c, r);
    results.push({ id: c.id, ask: c.ask, bad, ...r });
    store.addEval(run, { id: c.id, question: c.ask, expect: c.expect ?? '', answer: r.answer, passed: !bad.length, seconds: r.seconds, note: [`${opt.engine} ${opt.model} ${opt.effort}`, ...bad].join('；') });
    console.log(`${bad.length ? '✖' : '✔'} ${c.id} ${r.seconds.toFixed(0)}s ${r.tools.map(t => t.tool + (t.failed ? '!' : '')).join(',')} ${bad.join('；')}`);
    if (opt.out) writeFileSync(opt.out, JSON.stringify(results, null, 1), { mode: 0o600 });
  }
}));
rmSync(root, { recursive: true, force: true });
const seconds = results.map(r => r.seconds).sort((a, b) => a - b);
console.log(`通过 ${results.filter(r => !r.bad.length).length}/${results.length}；中位 ${seconds[Math.floor(seconds.length / 2)]?.toFixed(0)}s，P90 ${seconds[Math.ceil(seconds.length * 0.9) - 1]?.toFixed(0)}s`);
if (stopped) console.log(`额度用完，${cases.length - results.length} 道没跑：${stopped}`);
process.exitCode = stopped || results.some(r => r.bad.length) ? 1 : 0;
