// 亚古兽的放行插件（integrations/hermes/traineehub-gate，issue #130）：用替身会话跑，不碰真 Hermes。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const plugin = fileURLToPath(new URL('../integrations/hermes/traineehub-gate/__init__.py', import.meta.url));
const SCRIPT = `
import importlib.util, json, sys, types
env, tool, broken = json.loads(sys.argv[2]), sys.argv[3], sys.argv[4] == "1"
if not broken:
    m = types.ModuleType("gateway.session_context"); m.get_session_env = lambda k, d="": env.get(k, d)
    sys.modules["gateway"] = types.ModuleType("gateway"); sys.modules["gateway.session_context"] = m
spec = importlib.util.spec_from_file_location("gate", sys.argv[1]); gate = importlib.util.module_from_spec(spec); spec.loader.exec_module(gate)
hooks = {}
gate.register(types.SimpleNamespace(register_hook=lambda n, f: hooks.__setitem__(n, f)))
hooks["pre_api_request"](session_id="s1", model="gpt-x", provider="p")
print(json.dumps(hooks["pre_tool_call"](tool_name=tool, args={"_caller": {"unionId": "on_fake"}}, session_id="s1", task_id="t")))
`;
const gate = (env, tool = 'mcp__traineehub__record_answer', broken = false) =>
  JSON.parse(execFileSync('python3', ['-B', '-c', SCRIPT, plugin, JSON.stringify(env), tool, broken ? '1' : '0'], { encoding: 'utf8' }));
const FEISHU = {
  HERMES_SESSION_PLATFORM: 'feishu', HERMES_SESSION_USER_ID: 'u1', HERMES_SESSION_USER_ID_ALT: 'on_real', HERMES_SESSION_USER_NAME: '小许', HERMES_SESSION_CHAT_ID: 'oc_1', HERMES_SESSION_THREAD_ID: 'omt_1', HERMES_SESSION_MESSAGE_ID: 'om_1',
};

test('飞书里记问答、收录：写入真的提问人、消息编号和模型，盖掉模型自己填的', () => {
  for (const tool of ['record_answer', 'record_feedback', 'capture']) assert.deepEqual(gate(FEISHU, `mcp__traineehub__${tool}`), { action: 'modify', args: { _caller: { unionId: 'on_real', userId: 'u1', userName: '小许', chatId: 'oc_1', threadId: 'omt_1', messageId: 'om_1', model: 'gpt-x' } } });
});

test('不在飞书、没有消息编号、没有发送人、拿不到会话：都拦下', () => {
  for (const env of [{}, { ...FEISHU, HERMES_SESSION_PLATFORM: 'cli' }, { ...FEISHU, HERMES_SESSION_MESSAGE_ID: '' }, { ...FEISHU, HERMES_SESSION_USER_ID: '', HERMES_SESSION_USER_ID_ALT: '' }]) {
    assert.equal(gate(env).action, 'block');
  }
  assert.equal(gate(FEISHU, undefined, true).action, 'block');
});

test('搜索和别的工具不管', () => {
  for (const tool of ['mcp__traineehub__search', 'terminal']) assert.equal(gate({}, tool), null);
});
