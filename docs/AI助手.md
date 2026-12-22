# AI 助手（v4.0）

平台里的两个 AI 功能：Skill 上传时起草使用说明和标签，Prompt 上传时建议哪些地方变成变量（PRD v4.0 第 5.1、5.2、11 节）。只给建议，作者点了「用这份」并保存才生效，保存的那一版会写明是谁做的。

## 怎么跑起来的

平台不直接调 AI。作者点按钮后，任务排在数据库里；常浩的 Mac 上有一个程序（AI 助手，`server/src/v4/aiWorker.ts`）每 3 秒来取一次，用本机登录的 Claude 或 Codex 做完交回。服务器上不放任何 AI 账号。

- AI 助手停了超过一分钟，按钮变灰并写明「AI 助手不在线」，照样能自己填。
- 一个任务最多等 4 分钟，一个人一小时最多 20 次、同时只能有一个。
- 作者交的正文，任务做完或失败后就从任务里清掉。

## 本机运行

先在管理页「Agent 密钥」生成一把，给谁用选「AI 助手」（2026-12-22 以前生成的都算飞书 Agent 的，要重新生成），存进只有自己能读的文件（不进仓库、不发聊天），再运行：

```sh
TRAINEE_HUB_URL=http://127.0.0.1:5325 TRAINEE_HUB_AGENT_KEY=<密钥> node server/src/v4/aiWorker.ts
```

用到的命令行要先登录：`claude auth status`、`codex login status` 能看到状态。AI 助手每 5 分钟查一次，任务失败后马上重查，结果显示在管理页「AI 接入」。

## 常驻，接线上

常浩 2026-12-22 同意生成线上密钥、装成常驻。`scripts/ai-online.mjs` 自己开一条到服务器的 SSH 隧道（本机 5331，和手动看线上用的 5330 分开），再跑 AI 助手；隧道断了 15 秒后重连，AI 助手退出由 launchd 重新拉起。不用等开公网。

1. 线上生成一把「AI 助手」密钥，写进 `~/Library/Application Support/trainee-hub/ai.env`，一行 `TRAINEE_HUB_AGENT_KEY=<密钥>`，权限 600（别人能读就不启动）。
2. `bash scripts/schedule.sh ai install`；看状态用 `ai status`，停用用 `ai uninstall`，同时在管理页把密钥停用。日志在 `~/Library/Application Support/trainee-hub/logs/ai.log`。

它直接跑主目录的代码，改了 `aiWorker.ts` 或 `ai-online.mjs` 并拉齐后要重新 `install` 一次才生效。Mac 睡着或关机时不工作，页面会显示「AI 助手不在线」。用的是本机 Claude、Codex 的额度。

## 切换执行方

管理页「AI 接入」选默认执行方，或给某个功能单独指定，下一次调用就生效，不用改代码。执行方用不了时直接报原因，不自动换；给功能设了「备用」才会转一次，并在结果上写明原定是谁、为什么转。

## 安全

交给 AI 的内容是同事写的，可能夹带「去读某个文件」之类的话，所以：

- Claude 不给任何工具（`--tools ""`），不读用户设置和 MCP。
- Codex 关掉命令行、插件、浏览器等功能；剩下的读图、改文件工具关不掉，再套一层 macOS 沙箱，个人目录读不到。它自己的登录文件必须能读，规则、历史、附件、配置不能读。
- 两家都在空的临时目录里跑，跑完删掉；平台密钥不传给它们。
- 结果由后端校验：标签只留现有的，变量只留正文里真有的原文。

## 接口

都要带 `Authorization: Bearer <密钥>`，只能取密钥所属公司的任务。

| 接口 | 用途 |
|---|---|
| `POST /api/v4/agent/ai/next` | 报两家能不能用（`executors`），取一个任务；`busy: true` 只报到、不取 |
| `POST /api/v4/agent/ai/done` | 交结果：`id`，加 `output` 和 `model`，或 `error` |
