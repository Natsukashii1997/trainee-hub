// 把机械邪龙兽-Coach 装到这台 Mac 上（issue #160）。说明：docs/机械邪龙兽接入.md。
//   node integrations/coach/install.mjs            只看会改什么
//   node integrations/coach/install.mjs --apply    真的装；被改的文件先备份成 .bak-<时间>
// 不碰 CC Connect 的配置，也不重启它。程序装到「~/Library/Application Support」下，因为 launchd 读不了「文稿」文件夹。
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const here = import.meta.dirname;
const repo = join(here, '../..');
const home = join(homedir(), 'Library/Application Support/trainee-hub/coach');
const apply = process.argv.includes('--apply');
if (!existsSync(join(home, 'config.json'))) {
  console.error(`先建 ${home}/config.json，写法见 docs/机械邪龙兽接入.md`);
  process.exit(1);
}
const { project } = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
const workspace = join(homedir(), '.cc-connect-workspaces', project);
const codexHome = join(homedir(), '.cc-connect-codex-home', project);
const label = 'com.trainee-hub.coach-kb-sync';
const plist = join(homedir(), 'Library/LaunchAgents', `${label}.plist`);
const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);

const fill = text => text.replaceAll('{{NODE}}', process.execPath).replaceAll('{{HOME}}', home).replaceAll('{{WORKSPACE}}', workspace);
const xml = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const files = [
  [join(workspace, 'AGENTS.md'), readFileSync(join(here, 'AGENTS.md'), 'utf8')],
  [join(codexHome, 'config.toml'), fill(readFileSync(join(here, 'codex-config.toml'), 'utf8'))],
  [plist, `<?xml version="1.0" encoding="UTF-8"?>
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
`],
];

for (const [path, text] of files) {
  if (!existsSync(dirname(path))) throw new Error(`目录不存在：${dirname(path)}`);
  const old = existsSync(path) ? readFileSync(path, 'utf8') : null;
  console.log(`${old === null ? '新建' : old === text ? '不变' : '更新'} ${path}`);
  if (!apply || old === text) continue;
  if (old !== null) copyFileSync(path, `${path}.bak-${stamp}`);
  writeFileSync(path, text, { mode: 0o600 });
}
console.log(`${apply ? '更新' : '会更新'} ${home}/app`);
if (apply) {
  const next = join(home, `app.${process.pid}`);
  mkdirSync(join(next, 'v4'), { recursive: true, mode: 0o700 });
  writeFileSync(join(next, 'package.json'), '{ "type": "module" }\n');
  cpSync(join(repo, 'server/src/coach'), join(next, 'coach'), { recursive: true, filter: f => !f.endsWith('.test.ts') });
  for (const f of ['feishuApp.ts', 'feishuIm.ts', 'mcp.ts', 'wiki.ts']) copyFileSync(join(repo, 'server/src/v4', f), join(next, 'v4', f));
  cpSync(join(here, 'skills'), join(next, 'skills'), { recursive: true });
  const old = join(home, 'app.old');
  rmSync(old, { recursive: true, force: true });
  if (existsSync(join(home, 'app'))) renameSync(join(home, 'app'), old);
  renameSync(next, join(home, 'app'));
  const domain = `gui/${process.getuid()}`;
  try {
    execFileSync('launchctl', ['bootout', `${domain}/${label}`], { stdio: 'ignore' });
  } catch { /* 本来就没装 */ }
  execFileSync('launchctl', ['bootstrap', domain, plist]);
  console.log('装好了。知识库索引在后台更新，日志：', join(home, 'sync.log'));
}
