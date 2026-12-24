// 机械邪龙兽-Coach 的回归评测（issue #160）：用仓库里的这一版角色、方法、工具和隔离配置，真跑一遍 Codex。
//   node integrations/coach/eval.mjs [--only 编号,编号] [--effort high] [--jobs 5] [--out 结果.json]
// 题目在 <COACH_HOME>/evals/cases.json（有内部内容，不进仓库），写法见 docs/机械邪龙兽接入.md。
// 登记、问答写进临时库，不污染正式的；不接平台，也没有可补答的人，所以不会往飞书发东西。结果记进正式库的评测表。
import { spawn } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { openStore } from '../../server/src/coach/store.ts';

const here = import.meta.dirname;
const { values: opt } = parseArgs({ options: { only: { type: 'string', default: '' }, effort: { type: 'string', default: 'high' }, jobs: { type: 'string', default: '5' }, out: { type: 'string', default: '' } } });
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
  const toml = readFileSync(join(here, 'codex-config.toml'), 'utf8').replaceAll('{{NODE}}', process.execPath)
    .replaceAll('{{HOME}}/app/coach/mcp.ts', join(here, '../../server/src/coach/mcp.ts')).replaceAll('{{HOME}}', dir).replaceAll('{{WORKSPACE}}', join(dir, 'ws'));
  // 模板里都是单行的键值，逐行转成 -c，就不用动机器人正在用的那份配置
  let table = '';
  const flags = [];
  for (const line of toml.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))) {
    const head = /^\[(.+)\]$/.exec(line);
    if (head) table = head[1];
    else if (!table.startsWith('projects')) flags.push('-c', (table && `${table}.`) + line.replace(' = ', '='));
  }
  return { dir, flags };
}

function ask(c) {
  const { dir, flags } = prepare(c);
  const env = { ...process.env, CODEX_HOME: join(homedir(), '.cc-connect-codex-home', config.project), CC_SESSION_KEY: who[c.as ?? 'trainee'] };
  const args = ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-c', `model_reasoning_effort="${opt.effort}"`,
    ...(process.env.COACH_MODEL ? ['-m', process.env.COACH_MODEL] : []), ...flags, '-C', join(dir, 'ws'), c.ask];
  const started = Date.now();
  return new Promise(resolve => {
    const child = spawn('/opt/homebrew/bin/codex', args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => child.kill(), 240_000);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('close', code => {
      clearTimeout(timer);
      const items = out.split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l)).filter(e => e.type === 'item.completed').map(e => e.item);
      const tools = items.filter(i => i.type === 'mcp_tool_call').map(i => ({ tool: i.tool, args: i.arguments, failed: i.status !== 'completed' }));
      const other = items.filter(i => !['mcp_tool_call', 'agent_message', 'reasoning'].includes(i.type)).map(i => i.type);
      resolve({ seconds: (Date.now() - started) / 1000, answer: items.filter(i => i.type === 'agent_message').at(-1)?.text ?? '', tools, other, problem: code === 0 ? '' : err.slice(-300) || '被中止' });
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
await Promise.all(Array.from({ length: Number(opt.jobs) }, async () => {
  for (let c = queue.shift(); c; c = queue.shift()) {
    const r = await ask(c);
    const bad = judge(c, r);
    results.push({ id: c.id, ask: c.ask, bad, ...r });
    store.addEval(run, { id: c.id, question: c.ask, expect: c.expect ?? '', answer: r.answer, passed: !bad.length, seconds: r.seconds, note: bad.join('；') });
    console.log(`${bad.length ? '✖' : '✔'} ${c.id} ${r.seconds.toFixed(0)}s ${r.tools.map(t => t.tool + (t.failed ? '!' : '')).join(',')} ${bad.join('；')}`);
    if (opt.out) writeFileSync(opt.out, JSON.stringify(results, null, 1), { mode: 0o600 });
  }
}));
rmSync(root, { recursive: true, force: true });
const seconds = results.map(r => r.seconds).sort((a, b) => a - b);
console.log(`通过 ${results.filter(r => !r.bad.length).length}/${results.length}；中位 ${seconds[Math.floor(seconds.length / 2)]?.toFixed(0)}s，P90 ${seconds[Math.ceil(seconds.length * 0.9) - 1]?.toFixed(0)}s`);
