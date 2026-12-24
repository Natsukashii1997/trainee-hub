// CC Connect 配置里机械邪龙兽这一段的写法（issue #160）。只重写这个项目，飞书应用那一节（含凭据、谁能用）和别的项目一字不动。
const ENGINES = {
  codex: p => `type = "codex"

[projects.agent.options]
cmd = "/opt/homebrew/bin/codex"
work_dir = "${p.workspace}"
codex_home = "${p.codexHome}"
mode = "suggest"
model = "gpt-6.3-astra"
reasoning_effort = "high"
`,
  // 登录借用机械暴龙兽的那份：会话分开存，机器人也没有读文件的工具
  claude: p => `type = "claudecode"

[projects.agent.options]
cmd = "${p.claudeCommand}"
work_dir = "${p.workspace}"
mode = "dontAsk"
model = "claude-opus-5-6"
reasoning_effort = "high"

[projects.agent.options.env]
CLAUDE_CONFIG_DIR = "${p.claudeHome}"
`,
};

export function rewriteProject(toml, project, engine, paths) {
  if (!Object.hasOwn(ENGINES, engine)) throw new Error(`执行端只能是 ${Object.keys(ENGINES).join('、')}`);
  const parts = toml.split(/^(?=\[\[projects\]\]$)/m);
  const at = parts.map((b, i) => (new RegExp(`^name = "${project}"$`, 'm').test(b) && b.startsWith('[[projects]]') ? i : -1)).filter(i => i >= 0);
  if (at.length !== 1) throw new Error(`CC Connect 配置里找不到唯一的项目 ${project}`);
  const cut = parts[at[0]].search(/^\[\[projects\.platforms\]\]$/m);
  if (cut < 0) throw new Error(`项目 ${project} 没有飞书应用那一节`);
  parts[at[0]] = `[[projects]]
name = "${project}"
filter_external_sessions = true
# 下面到飞书应用那一节之前，由 trainee-hub 的 integrations/coach/install.mjs 写，要改去那边改
reply_footer = false

[projects.display]
mode = "quiet"

[projects.users]
default_role = "member"

[projects.users.roles.admin]
user_ids = ["${paths.owner}"]

[projects.users.roles.member]
user_ids = ["*"]
disabled_commands = ["*"]

[projects.agent]
${ENGINES[engine](paths)}
${parts[at[0]].slice(cut)}`;
  return parts.join('');
}
