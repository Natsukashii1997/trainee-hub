// 成员名单和停用（#134，docs/部署.md「有人离职」）：
//   node server/src/members.ts                       列出成员
//   node server/src/members.ts disable <成员编号>     停用：马上退出登录、不能再登录，生成的密钥一起失效；内容保留
//   node server/src/members.ts enable <成员编号>      恢复
import { createPool } from './db.ts';
import { listMembers, setDisabled } from './v4/session.ts';

const [action, id] = process.argv.slice(2);
if (action !== undefined && !((action === 'disable' || action === 'enable') && id)) {
  console.error('用法：node server/src/members.ts [disable|enable <成员编号>]');
  process.exit(2);
}
const pool = createPool();
try {
  if (action) {
    const name = await setDisabled(pool, id, action === 'disable');
    if (!name) throw new Error(`没有编号是 ${id} 的成员`);
    console.log(`${name}：${action === 'disable' ? '已停用' : '已恢复'}`);
  } else console.table(await listMembers(pool));
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
