// AI 助手（PRD v4.0 第 11 节，issue #132）：在有 Claude、Codex 登录的 Mac 上跑，到平台取任务，用本机 CLI 做完交回。
// 任务里有同事写的文字，可能夹带「去读某个文件」之类的话，所以两家都关掉工具；Codex 关不干净，再套一层系统沙箱，读不到个人目录。
// 用法和安装见 docs/AI助手.md。
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

type Executor = 'claude' | 'codex';
export interface Task { id: string; executor: Executor; prompt: string; schema: unknown; timeoutMs?: number }
export interface Health { ok: boolean; detail: string; checkedAt: string }
export type Outcome = { output: unknown; model: string } | { error: string; model: string };
interface Ran { code: number | null; out: string; err: string }
export type Run = (command: string, args: string[], options: { cwd: string; input: string; timeout: number }) => Promise<Ran>;

const RUN_MS = 170_000;
const POLL_MS = 3000;
const CHECK_MS = 5 * 60_000;

/** 只传找得到程序、连得上网所需的变量：平台密钥和别的凭据不进 CLI */
const KEEP = ['PATH', 'HOME', 'USER', 'LANG', 'TMPDIR', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'no_proxy'];
const cleanEnv = () => Object.fromEntries(KEEP.flatMap(k => (process.env[k] ? [[k, process.env[k]]] : [])));

/** launchd 拉起时没有代理变量，照 macOS 系统设置补上；每次现读，中途开关代理也跟得上 */
export function proxyOf(scutil: string): Record<string, string> {
  const at = (k: string) => scutil.match(new RegExp(`^\\s*${k} : (\\S+)$`, 'm'))?.[1];
  if (at('HTTPSEnable') !== '1' || !at('HTTPSProxy') || !at('HTTPSPort')) return {};
  const url = `http://${at('HTTPSProxy')}:${at('HTTPSPort')}`;
  return { HTTPS_PROXY: url, HTTP_PROXY: url, NO_PROXY: 'localhost,127.0.0.1,::1' };
}
const systemProxy = () => new Promise<Record<string, string>>(resolve => {
  if (process.platform !== 'darwin' || process.env.HTTPS_PROXY || process.env.https_proxy) return resolve({});
  execFile('/usr/sbin/scutil', ['--proxy'], { timeout: 5000 }, (e, out) => resolve(e ? {} : proxyOf(out)));
});

export const runCli: Run = async (command, args, { cwd, input, timeout }) => {
  const env = { ...(await systemProxy()), ...cleanEnv() };
  return new Promise(resolve => {
    const child = spawn(command, args, { cwd, env, timeout, killSignal: 'SIGKILL' });
    let out = '';
    let err = '';
    child.stdout.on('data', d => { out += String(d); });
    child.stderr.on('data', d => { err = (err + String(d)).slice(-4000); });
    child.on('error', e => resolve({ code: null, out, err: (e as NodeJS.ErrnoException).code === 'ENOENT' ? '没有安装' : e.message }));
    child.on('close', (code, signal) => resolve({ code, out, err: signal ? '超时了' : err }));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const parse = (s: string): unknown => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

export async function check(run: Run, now = () => new Date()): Promise<Record<Executor, Health>> {
  const options = { cwd: tmpdir(), input: '', timeout: 20_000 };
  const [claude, codex] = await Promise.all([run('claude', ['auth', 'status'], options), run('codex', ['login', 'status'], options)]);
  const checkedAt = now().toISOString();
  const missing = (r: Ran) => r.err === '没有安装';
  const claudeOk = obj(parse(claude.out)).loggedIn === true;
  return {
    claude: { ok: claudeOk, detail: claudeOk ? '' : missing(claude) ? '没有安装' : '没有登录', checkedAt },
    codex: { ok: codex.code === 0, detail: codex.code === 0 ? '' : missing(codex) ? '没有安装' : '没有登录', checkedAt },
  };
}

const CODEX_OFF = [
  'shell_tool', 'unified_exec', 'shell_snapshot', 'hooks', 'plugins', 'apps', 'multi_agent', 'multi_agent_v2', 'memories', 'browser_use', 'browser_use_external',
  'in_app_browser', 'computer_use', 'image_generation', 'tool_suggest', 'skill_mcp_dependency_install', 'workspace_dependencies',
];

/** 个人目录一律不让读；Codex 自己的目录只留登录和运行状态，规则、历史、附件、配置都不让读 */
export function sandboxProfile(home: string): string {
  const q = (p: string) => JSON.stringify(p);
  const codex = `${home}/.codex`;
  const hidden = ['sessions', 'archived_sessions', 'memories', 'skills', 'rules', 'attachments', 'backups', 'automations'].map(d => `(subpath ${q(`${codex}/${d}`)})`);
  return [
    '(version 1)', '(allow default)',
    `(deny file-read-data (subpath ${q(home)}))`,
    `(allow file-read-data (subpath ${q(codex)}))`,
    `(deny file-read-data (regex #"^${codex.replace(/[.]/g, '\\.')}/(AGENTS|config|history|auth\\.json\\.)") ${hidden.join(' ')})`,
  ].join('\n');
}

async function codex(run: Run, t: Task, dir: string): Promise<Outcome> {
  await writeFile(join(dir, 'schema.json'), JSON.stringify(t.schema));
  await writeFile(join(dir, 'box.sb'), sandboxProfile(homedir()));
  const args = [
    '-f', join(dir, 'box.sb'), 'codex', 'exec', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', '-s', 'read-only', '-C', dir,
    ...CODEX_OFF.flatMap(f => ['-c', `features.${f}=false`]), '-c', 'web_search="disabled"', '-c', 'approval_policy="never"', '-c', 'project_doc_max_bytes=0',
    '--output-schema', join(dir, 'schema.json'), '-o', join(dir, 'out.json'), '-',
  ];
  const r = await run('/usr/bin/sandbox-exec', args, { cwd: dir, input: t.prompt, timeout: t.timeoutMs ?? RUN_MS });
  // 没指定模型时用的是默认模型，开头几行会写明
  const model = r.err.match(/^model: (\S+)/m)?.[1] ?? '';
  if (r.code !== 0) return { error: `Codex 没跑成：${reason(r)}`, model };
  const output = parse(await readFile(join(dir, 'out.json'), 'utf8').catch(() => ''));
  return output ? { output, model } : { error: 'Codex 没有给出结果', model };
}

async function claude(run: Run, t: Task, dir: string): Promise<Outcome> {
  const r = await run('claude', [
    '-p', '--safe-mode', '--tools', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence',
    '--system-prompt', '你是文本处理程序，只输出要求的 JSON。', '--output-format', 'json', '--json-schema', JSON.stringify(t.schema),
  ], { cwd: dir, input: t.prompt, timeout: t.timeoutMs ?? RUN_MS });
  const body = obj(parse(r.out));
  const model = Object.keys(obj(body.modelUsage))[0] ?? '';
  if (r.code !== 0 || body.is_error) return { error: `Claude 没跑成：${typeof body.result === 'string' ? body.result.slice(0, 200) : reason(r)}`, model };
  return body.structured_output ? { output: body.structured_output, model } : { error: 'Claude 没有给出结果', model };
}
const reason = (r: Ran) => r.err.trim().split('\n').at(-1)?.slice(0, 200) || `退出码 ${r.code}`;

/** 做一个任务：在空的临时目录里跑，跑完删掉 */
export async function work(run: Run, t: Task): Promise<Outcome> {
  const dir = await mkdtemp(join(tmpdir(), 'traineehub-ai-'));
  try {
    return await (t.executor === 'claude' ? claude : codex)(run, t, dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** 平台收到了但不收（4xx）：再交也没用 */
class Refused extends Error {}
const HAND_IN_TRIES = 12;

export function createWorker({ base, key, run = runCli, get = fetch, retryMs = 15_000 }: { base: string; key: string; run?: Run; get?: typeof fetch; retryMs?: number }) {
  let executors: Record<Executor, Health> | null = null;
  let checkedAt = 0;
  async function post(path: string, body: unknown): Promise<Record<string, unknown>> {
    const res = await get(`${base.replace(/\/$/, '')}/api/v4/agent/ai/${path}`, {
      method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
    });
    const data = obj(await res.json().catch(() => null));
    if (!res.ok) throw new (res.status < 500 ? Refused : Error)(`平台回了 ${res.status}：${typeof data.error === 'string' ? data.error : ''}`);
    return data;
  }
  /** 报一次状态、取一个任务；做了返回 true */
  return async function turn(): Promise<boolean> {
    if (!executors || Date.now() - checkedAt > CHECK_MS) {
      executors = await check(run);
      checkedAt = Date.now();
    }
    const task = (await post('next', { executors })).task as Task | null;
    if (!task) return false;
    // 做的时候照样每隔一会儿报到，不然平台会以为助手掉线了
    const beat = setInterval(() => void post('next', { executors, busy: true }).catch(() => {}), 20_000);
    const outcome = await work(run, task).finally(() => clearInterval(beat));
    // 跑失败可能是刚掉了登录，下一轮马上重查
    if ('error' in outcome) checkedAt = 0;
    // 额度已经用掉了：交的时候正好断网就隔一会儿再交，任务过期后平台会拒收
    for (let n = 1; ; n++) {
      try {
        await post('done', { id: task.id, ...outcome });
        break;
      } catch (e) {
        if (e instanceof Refused || n >= HAND_IN_TRIES) throw e;
        await new Promise(resolve => setTimeout(resolve, retryMs));
      }
    }
    console.log(`${new Date().toISOString()} ${task.executor} ${'error' in outcome ? `失败：${outcome.error}` : '完成'}`);
    return true;
  };
}

if (import.meta.main) {
  const { TRAINEE_HUB_URL: base = '', TRAINEE_HUB_AGENT_KEY: key = '' } = process.env;
  if (!base || !key) {
    console.error('缺环境变量：TRAINEE_HUB_URL、TRAINEE_HUB_AGENT_KEY');
    process.exit(1);
  }
  const turn = createWorker({ base, key });
  let last = '';
  for (;;) {
    let wait = POLL_MS;
    try {
      if (await turn()) wait = 0;
      last = '';
    } catch (e) {
      // 连不上时一直是同一句，只记第一次；慢一点再试
      const message = (e as Error).message;
      if (message !== last) console.error(`${new Date().toISOString()} ${message}`);
      last = message;
      wait = 15_000;
    }
    await new Promise(resolve => setTimeout(resolve, wait));
  }
}
