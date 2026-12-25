// 把机械邪龙兽-Coach 装到这台 Mac 上，或者切换它用的执行端（issue #160）。说明：docs/机械邪龙兽接入.md。
//   node integrations/coach/install.mjs                              只看会改什么
//   node integrations/coach/install.mjs --apply                      装程序、角色、方法和知识库定时更新
//   node integrations/coach/install.mjs --engine claude --apply      同上，再把执行端切到 Claude Code（或 codex），并重启 CC Connect
// 被改的文件先备份成 .bak-<时间>。切换后有机器人连不上，自动退回原配置。
// 程序装到「~/Library/Application Support」下，因为 launchd 读不了「文稿」文件夹。
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { rewriteProject } from './cc-config.mjs';

const { values: { apply, engine } } = parseArgs({ options: { apply: { type: 'boolean', default: false }, engine: { type: 'string', default: '' } } });
const here = import.meta.dirname;
const repo = join(here, '../..');
const home = join(homedir(), 'Library/Application Support/trainee-hub/coach');
if (!existsSync(join(home, 'config.json'))) {
  console.error(`先建 ${home}/config.json，写法见 docs/机械邪龙兽接入.md`);
  process.exit(1);
}
const { project, owner, ccConfig } = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
const ccLog = join(dirname(ccConfig), 'logs/cc-connect.log');
const workspace = join(homedir(), '.cc-connect-workspaces', project);
const codexHome = join(homedir(), '.cc-connect-codex-home', project);
// 路径里不能有空格，CC Connect 会按空格拆命令
const claudeCommand = join(homedir(), '.cc-connect/bin/coach-claude');
const label = 'com.trainee-hub.coach-kb-sync';
const plist = join(homedir(), 'Library/LaunchAgents', `${label}.plist`);
const domain = `gui/${process.getuid()}`;
const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);

const fill = text => text.replaceAll('{{NODE}}', process.execPath).replaceAll('{{CLAUDE}}', join(process.execPath, '../claude'))
  .replaceAll('{{MCP}}', join(home, 'app/coach/mcp.ts')).replaceAll('{{REDACT}}', join(home, 'app/coach/redact.ts')).replaceAll('{{HOME}}', home).replaceAll('{{WORKSPACE}}', workspace);
const read = name => readFileSync(join(here, name), 'utf8');
const xml = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

function put(path, text, mode = 0o600) {
  const old = existsSync(path) ? readFileSync(path, 'utf8') : null;
  console.log(`${old === null ? '新建' : old === text ? '不变' : '更新'} ${path}`);
  if (!apply || old === text) return false;
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  if (old !== null) copyFileSync(path, `${path}.bak-${stamp}`);
  writeFileSync(path, text, { mode });
  chmodSync(path, mode);
  return true;
}

/** 角色和方法由本机受管发布时，正式位置是指向已发布版本的链接：不覆盖，重建 app 时原样保留 */
function managed(path) {
  if (!lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) return null;
  console.log(`受管 ${path}（不改，走受管发布）`);
  return readlinkSync(path);
}

/** 卸载要等它真的没了再装回去，马上装会报 5（全局坑 G-18） */
async function reload() {
  const loaded = () => {
    try {
      execFileSync('launchctl', ['print', `${domain}/${label}`], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  };
  if (loaded()) execFileSync('launchctl', ['bootout', `${domain}/${label}`]);
  for (let i = 0; loaded() && i < 40; i++) await sleep(250);
  execFileSync('launchctl', ['bootstrap', domain, plist]);
}

/** 重启 CC Connect，等每个项目都报「platform ready」 */
async function restart(toml) {
  const names = toml.split(/^\[\[projects\]\]$/m).slice(1).map(b => /^name = "(.+)"$/m.exec(b)?.[1]);
  const from = statSync(ccLog).size;
  execFileSync('launchctl', ['kickstart', '-k', `${domain}/com.cc-connect.service`]);
  let missing = names;
  for (let i = 0; missing.length && i < 60; i++) {
    await sleep(1000);
    const size = statSync(ccLog).size;
    const fresh = readFileSync(ccLog).subarray(size < from ? 0 : from).toString();
    missing = names.filter(n => !new RegExp(`platform ready" project=${n} `).test(fresh));
  }
  return missing;
}

const role = join(workspace, 'AGENTS.md');
if (!managed(role)) put(role, read('AGENTS.md'));
put(join(codexHome, 'config.toml'), fill(read('codex-config.toml')));
put(claudeCommand, fill(read('claude.mjs')), 0o700);
put(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array><string>${xml(process.execPath)}</string><string>${xml(join(home, 'app/coach/sync.ts'))}</string></array>
  <key>EnvironmentVariables</key><dict><key>COACH_HOME</key><string>${xml(home)}</string></dict>
  <key>StartInterval</key><integer>7200</integer>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>${xml(join(home, 'sync.log'))}</string>
  <key>StandardErrorPath</key><string>${xml(join(home, 'sync.log'))}</string>
</dict></plist>
`);

const skills = managed(join(home, 'app/skills'));
console.log(`更新 ${home}/app`);
if (apply) {
  const next = join(home, `app.${process.pid}`);
  mkdirSync(join(next, 'v4'), { recursive: true, mode: 0o700 });
  writeFileSync(join(next, 'package.json'), '{ "type": "module" }\n');
  cpSync(join(repo, 'server/src/coach'), join(next, 'coach'), { recursive: true, filter: f => !f.endsWith('.test.ts') });
  for (const f of ['feishuApp.ts', 'feishuIm.ts', 'mcp.ts', 'wiki.ts']) copyFileSync(join(repo, 'server/src/v4', f), join(next, 'v4', f));
  if (skills) symlinkSync(skills, join(next, 'skills'));
  else cpSync(join(here, 'skills'), join(next, 'skills'), { recursive: true });
  const old = join(home, 'app.old');
  rmSync(old, { recursive: true, force: true });
  if (existsSync(join(home, 'app'))) renameSync(join(home, 'app'), old);
  renameSync(next, join(home, 'app'));
  await reload();
  console.log(`知识库索引在后台更新，日志：${join(home, 'sync.log')}`);
}

if (engine) {
  // 下面几步缺一样就没法确认切换成功，先查好再动配置
  if (!existsSync(ccLog)) throw new Error(`找不到 CC Connect 的日志 ${ccLog}，没有切换`);
  execFileSync('launchctl', ['print', `${domain}/com.cc-connect.service`], { stdio: 'ignore' });
  const tried = toml => restart(toml).catch(e => [`重启出错（${e.message}）`]);
  const before = readFileSync(ccConfig, 'utf8');
  const after = rewriteProject(before, project, engine, { owner, workspace, codexHome, claudeCommand, claudeHome: join(homedir(), '.cc-connect-claude-home/feishu-claude-1') });
  if (put(ccConfig, after)) {
    const missing = await tried(after);
    if (missing.length) {
      writeFileSync(ccConfig, before, { mode: 0o600 });
      const still = await tried(before);
      console.error(`切换失败，这些机器人没连上：${missing.join('、')}。已退回原配置${still.length ? `，但仍没连上：${still.join('、')}` : '，全部重新连上'}`);
      process.exit(1);
    }
    console.log(`执行端已是 ${engine}，全部机器人已连上。进行中的会话要发 /new 才用上新设置`);
  }
}
