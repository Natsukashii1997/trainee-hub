// GitHub Tidings 的取数进程（issue #216）：做一轮就退出，由 deploy/trainee-hub-projects.timer 每 15 分钟叫一次。
// 用法：node server/src/projects/main.ts。环境变量：DATABASE_URL、GITHUB_TOKEN（只读公开仓库；没有就先做不用它的几步）、
// PROJECTS_OUT（写到哪）、COVERS_FILE（Mac 传上来的封面）。
import { createPool } from '../db.ts';
import { createCollector } from './collect.ts';
import { writeOutput } from './output.ts';
import { createStore } from './store.ts';
import { createUpstream } from './upstream.ts';

const { PROJECTS_OUT: file, COVERS_FILE: coversFile = '', GITHUB_TOKEN: token = '' } = process.env;
if (!file) throw new Error('没有设置 PROJECTS_OUT：写到哪个文件');
const pool = createPool();
const store = createStore(pool);
const up = createUpstream({ token: token.replace(/\s/g, '') });
try {
  const failed = await createCollector({ store, up })();
  await writeOutput({ store, up, file, coversFile });
  console.log(failed.length ? `这一轮没做完：${failed.join('、')}，下一轮接着来` : '这一轮都做完了');
} finally {
  await pool.end();
}
