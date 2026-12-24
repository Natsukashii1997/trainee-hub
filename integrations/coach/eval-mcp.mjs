// 评测用的工具入口：和正式的一样，只把飞书消息换成替身，不读也不发任何消息。由 eval.mjs 启动。
import { join } from 'node:path';
import { credentialsOf, loadConfig } from '../../server/src/coach/config.ts';
import { callerOf } from '../../server/src/coach/im.ts';
import { createSource, loadIndex } from '../../server/src/coach/kb.ts';
import { createCoach, serve, skillsIn } from '../../server/src/coach/mcp.ts';
import { fromEnv } from '../../server/src/coach/redact.ts';
import { openStore } from '../../server/src/coach/store.ts';

const home = process.env.COACH_HOME ?? '';
const config = loadConfig(home);
// 平台也是替身：看得出它会不会传、传的什么，不会真写到网站
const handle = async () => ({ result: { content: [{ type: 'text', text: '评测里不能用' }], isError: true } });
const platform = { handle, post: async (path, body) => { if (path !== '/prompts') throw new Error('评测里不写网站'); return { id: 'r1', title: body.title, path: '/v4/share/r1' }; } };
// 对话里只有这一问；答案不收
const ask = process.env.COACH_EVAL_ASK ?? '';
const history = { answer: () => '', asking: () => undefined, last: () => '', recent: () => [{ mine: false, text: ask }], replies: () => [] };
serve(createCoach({
  config, caller: callerOf(process.env.CC_SESSION_KEY), index: () => loadIndex(home), source: createSource(credentialsOf(config)), store: openStore(home), platform, history,
  skills: skillsIn(join(home, 'app/skills')),
  im: { trigger: async () => ({ messageId: 'om_eval', unionId: 'on_eval', name: '', thread: '', text: ask }), theirs: async () => [], reply: async () => { throw new Error('评测里不发消息'); }, send: async () => { throw new Error('评测里不发消息'); }, repliesTo: async () => [], reactions: async () => [] },
}), await fromEnv());
