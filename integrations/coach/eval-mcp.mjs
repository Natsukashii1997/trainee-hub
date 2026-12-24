// 评测用的工具入口：和正式的一样，只把飞书消息换成替身，不读也不发任何消息。由 eval.mjs 启动。
import { join } from 'node:path';
import { credentialsOf, loadConfig } from '../../server/src/coach/config.ts';
import { callerOf } from '../../server/src/coach/im.ts';
import { createSource, loadIndex } from '../../server/src/coach/kb.ts';
import { createCoach, serve, skillsIn } from '../../server/src/coach/mcp.ts';
import { redactor } from '../../server/src/coach/redact.ts';
import { openStore } from '../../server/src/coach/store.ts';

const home = process.env.COACH_HOME ?? '';
const config = loadConfig(home);
serve(createCoach({
  config, caller: callerOf(process.env.CC_SESSION_KEY), index: () => loadIndex(home), source: createSource(credentialsOf(config)), store: openStore(home), platform: null,
  skills: skillsIn(join(home, 'app/skills')),
  im: { trigger: async () => ({ messageId: 'om_eval', unionId: 'on_eval', name: '', thread: '' }), unionId: async () => 'on_eval', reply: async () => { throw new Error('评测里不发消息'); } },
}), process.env.COACH_ACCOUNT ? await redactor(process.env.COACH_ACCOUNT) : undefined);
