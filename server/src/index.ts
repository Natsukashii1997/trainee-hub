// 后端入口：只监听 127.0.0.1（AGENTS.md 规则）。端口默认 5325，可用 PORT 改。
// 演示模式（PRD 2.2）：TRAINEE_HUB_DEMO=1 时打开，只能在本机地址上开（demo.ts）。
import { createApp, PROJECTS_FILE, readPublicOrigin } from './app.ts';
import { createPool } from './db.ts';
import { resolveDemo } from './demo.ts';
import { readFeishuConfig } from './v4/feishu.ts';
import { syncAdmins } from './v4/session.ts';
import { createSource } from './coach/kb.ts';
import { createWikiClient } from './v4/wiki.ts';
import { createProjects } from './v4/projects.ts';
import { createProjectsWatch } from './v4/projectsWatch.ts';
import { createWikiScan } from './v4/wikiScan.ts';

const port = Number(process.env.PORT ?? 5325);
let demo: boolean;
let publicOrigin: string | null;
try {
  demo = resolveDemo(process.env, '127.0.0.1'); // 监听地址与下面 listen 一致
  publicOrigin = readPublicOrigin(process.env, demo);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
const pool = createPool();
const feishu = readFeishuConfig(process.env);
if (feishu) {
  try {
    await syncAdmins(pool, feishu.adminOpenIds);
  } catch (e) {
    // 对不齐就不启动：不能让已经去掉的管理者还留着权限（systemd 会自动再试）
    console.error(`管理者名单没对齐，不启动：${(e as Error).message}`);
    process.exit(1);
  }
}
// 扫哪个知识空间、跳过哪些目录：docs/飞书知识库.md
const spaceId = process.env.FEISHU_WIKI_SPACE_ID?.trim();
const skip = (process.env.FEISHU_WIKI_SKIP ?? '').split(',').map(t => t.trim()).filter(Boolean);
const wikiScan = createWikiScan(pool, feishu && spaceId ? { wiki: createWikiClient(feishu), source: createSource(feishu), spaceId, skip, tenantKey: feishu.tenantKey } : null);
const projects = createProjects(process.env.PROJECTS_FILE || PROJECTS_FILE);
const server = createApp(pool, { demo, publicOrigin, wikiScan, projects });

server.on('error', err => {
  console.error(`后端启动失败：${err.message}`);
  process.exit(1);
});
// 演示模式只用合成数据，不去扫飞书
if (!demo) wikiScan.schedule();
if (!demo && feishu) createProjectsWatch(pool, projects, feishu).schedule();
server.listen(port, '127.0.0.1', () => // 来源校验见 app.ts
  console.log(`后端已启动：http://127.0.0.1:${port}（健康检查 /api/health；${demo ? '演示模式：可切换示例身份，只用合成数据' : '非演示模式：v4 用飞书登录，v3 业务接口一律拒绝'}${publicOrigin ? `；正式域名 ${publicOrigin}` : ''}）`));

for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => { server.close(); pool.end().finally(() => process.exit(0)); });
