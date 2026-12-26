// GitHub Tidings 停更提醒（issue #216）：每小时看一眼发现页读到的数据，有榜晚了一次更新以上就在飞书私聊告诉管理者，补上了再说一声。
// 放在网站进程里：取数进程自己没跑起来也发现得了。
import type pg from 'pg';
import type { BoardId } from '../projects/days.ts';
import { createStore } from '../projects/store.ts';
import type { FeishuConfig } from './feishu.ts';
import { createFeishuApp } from './feishuApp.ts';
import type { Projects } from './projects.ts';

const NAMES: Record<BoardId, string> = { picks: '精选', d7: '近 7 天涨星榜', d30: '近 30 天涨星榜', skills: '历史榜' };
const EVERY = 3600e3;
const FIRST = 60e3;
/** 取数进程 15 分钟一轮，这么久没有记录就是没在跑 */
const SILENT = 2 * 3600e3;

export function createProjectsWatch(pool: pg.Pool, projects: Pick<Projects, 'read'>, config: FeishuConfig, get: typeof fetch = fetch, now = () => new Date()) {
  const app = createFeishuApp(config, message => new Error(message), get);
  const store = createStore(pool);
  async function tell(text: string) {
    const errors: Error[] = [];
    for (const openId of config.adminOpenIds) {
      const { status, body } = await app.request('/im/v1/messages?receive_id_type=open_id', { receive_id: openId, msg_type: 'text', content: JSON.stringify({ text }) });
      if (body.code !== 0) errors.push(new Error(`飞书没收下提醒（${Number(body.code ?? 0) || `HTTP ${status}`}）`));
    }
    // 有人收到就算说过了，不然收到的人每小时又收一条
    if (errors.length && errors.length === config.adminOpenIds.size) throw errors[0];
    for (const e of errors) console.error(`GitHub Tidings 停更提醒有人没收到：${e.message}`);
  }
  async function why(): Promise<string> {
    const last = await store.get('status', 'last');
    if (!last) return '';
    if (now().getTime() - Date.parse(last.at) > SILENT) return '\n服务器上的取数程序超过两小时没有运行。';
    return last.failed.length ? `\n最近一次没做成的：\n${last.failed.slice(0, 5).map(f => `${f.step}：${f.reason}`).join('\n')}` : '';
  }
  /** 提醒发出去了才记下来，没发成下个小时再发 */
  async function check() {
    const { boards } = await projects.read();
    // 一份数据都没有的是还没配好，不算停更
    if (!boards.length) return;
    const late = boards.filter(b => b.late);
    const told = (await store.get('alert', 'late'))?.late ?? [];
    if (late.some(b => !told.includes(b.id))) {
      await tell(`GitHub Tidings 超过一天没更新：\n${late.map(b => `${NAMES[b.id]}停在 ${b.day}`).join('\n')}\n会一直自动重试，补上了再告诉你。${await why()}`);
    } else if (told.length && !late.length) await tell('GitHub Tidings 的数据补上了，几个榜都是最新的。');
    else if (told.length === late.length) return;
    await store.put('alert', 'late', { late: late.map(b => b.id) });
  }
  return {
    check,
    schedule() {
      const run = () => { check().catch(e => console.error(`GitHub Tidings 停更检查没做成：${(e as Error).message}`)); };
      setTimeout(run, FIRST).unref();
      setInterval(run, EVERY).unref();
    },
  };
}
