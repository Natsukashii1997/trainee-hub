# 管培生工作台（trainee-hub） 协作约定（Codex / Claude 必读）

团队的 AI 资源分享平台（2026-12-18 起，PRD v4.0）：分享 Prompt 和 Skill、获取企业知识和问答记录、发现 AI 资讯和开源项目；管培生在飞书里向 Agent 提问，在网站上搜索、取用、上传。进入顺序：本文件 → [CURRENT.md](CURRENT.md)（当前状态与唯一下一步）。需求以 [docs/PRD-v4.0.md](docs/PRD-v4.0.md) 为准；现有代码还是按 v3.0 写的，代码按 v4.0 阶段 0 改造前，下表里指向 PRD.md、总纲、页面清单的几行只用来理解现有代码。所有面向用户的文字用简体中文。本文件只放怎么开始和做什么事之前读哪份；操作细节在 [docs/OPERATIONS.md](docs/OPERATIONS.md)，按需读对应一节。

## 做什么事之前读哪份

| 要做的事 | 先读 |
|---|---|
| 改需求、加功能 | [docs/PRD-v4.0.md](docs/PRD-v4.0.md)（方向、页面、对象、六个功能、开发顺序；第 10 节是还没定的事）。旧的 [PRD-v3.0-总纲](docs/PRD-v3.0-总纲.md) 和 [PRD.md](docs/PRD.md) 已被取代，只用来理解现有代码 |
| 配飞书扫码登录、改 v4.0 登录与会话 | [docs/飞书登录.md](docs/飞书登录.md)（要在飞书开放平台做的事、环境变量、失败原因码）；代码在 `server/src/v4/` |
| 做 v4.0 的界面 | 风格基调：按 base.org 首页 1:1 复刻（常浩 2026-12-18 指定，#112，观感待他验收）；配色「晴空蓝」（常浩 2026-12-19 定）：底 `#fdfdfe`、蓝 `#0070e0`、悬停和选中 `#0099ff`，点阵四色黄 `#ebba00`、绿 `#a7e66b`、紫 `#cd99fd`、蓝 `#0070e0`，变量在 `v4.css` 的 `--v4-*`；样式和实测数值在 `web/src/v4/v4.css`，点阵画法在 `web/src/v4/pixelSim.ts`，路由 `/v4`，基线截图 `docs/design/v4/`。首页一屏放下、不要原站通告条；中文字体冬青黑体（Hiragino Sans GB）、标题字重 300；鼠标经过只有一层偏淡的像素星尘（`cursorDust.ts`，只监听舞台、减少动态效果时关闭），不做原站那圈跟着鼠标的蓝色点阵（常浩 2026-12-18 定，12-19 认可 Antigravity 打磨版） |
| 发布、服务器、备份恢复、对外开放 | [docs/部署.md](docs/部署.md)（备案通过前不对公网开放） |
| 同步飞书知识库：要开的权限、怎么把应用加进空间、收哪些不收哪些 | [docs/飞书知识库.md](docs/飞书知识库.md) |
| 把亚古兽接到平台（答疑） | [docs/亚古兽接入.md](docs/亚古兽接入.md) |
| 让飞书 Agent 把问答写进来、收录消息 | [docs/Agent接口.md](docs/Agent接口.md)（v4.0 的接口；旧的 `/bot/v1` 只在演示模式用） |
| 改平台里的 AI 功能、跑 AI 助手 | [docs/AI助手.md](docs/AI助手.md) |
| 写后端、加命令或查询 | v4.0 的新对象、新接口（资源、版本、收藏、取用记录、知识卡片等）只以 [docs/PRD-v4.0.md](docs/PRD-v4.0.md) 第 3–6 节为准，不沿用旧 PRD 的对象、命令和状态。旧 [docs/PRD.md](docs/PRD.md) 第 4、13 节和 [docs/骨架验收.md](docs/骨架验收.md) 只用来看懂、兼容现有代码，不是新需求依据 |
| 改现有（v3.0）界面 | 第一阶段按页面推进：顺序和每页的流程见 [总纲 12.2](docs/PRD-v3.0-总纲.md) 与 [docs/页面清单.md](docs/页面清单.md) 文首的 8 页；一页做完、常浩确认后再做下一页。[docs/页面清单.md](docs/页面清单.md)（每页级别 A/B/C、对象、命令）；[docs/PRD.md](docs/PRD.md) 附录 A 视觉规范（V3 柔光）；[web/src/components/README.md](web/src/components/README.md) 组件用法与示例页 `/dev/kit`；视觉基准 [v3-home.html](docs/research/2026-11-06-structure/design/v3-home.html) |
| 改数据、加规则或查询 | [web/src/data/README.md](web/src/data/README.md)（现有代码的全部导出；表里的「PRD」列指旧 PRD，是代码索引，不是 v4.0 的需求依据） |
| 排障、改脚本、装 launchd 或定时任务 | 先 `grep -n 关键词 docs/LESSONS.md`，再搜全局坑 `/Users/nat/Documents/ChatGPT/个人/work/agent-kit/LESSONS.md` |
| 加或改用到 AI 的功能、改机器人接口 | v4.0 的 AI 功能以 [docs/PRD-v4.0.md](docs/PRD-v4.0.md) 第 11 节为准，问答写入见第 5.3 节。下面「AI 接入」一节、旧 [docs/PRD.md](docs/PRD.md) 第 14、15 节和 [docs/机器人接口.md](docs/机器人接口.md) 描述的是现有代码（`aiAccess.test.ts` 按它们核对），只用来看懂现有接口和配置，旧的带教功能定义不直接沿用 |
| 用词（里程碑、培养节点、主带教等）；对照 TraineeOS 产品文档；迁移牛马之家带教 | [docs/GLOSSARY.md](docs/GLOSSARY.md)；[决定记录](docs/research/2026-11-14-traineeos/决定记录.md)；[牛马之家迁移对照表](docs/research/2026-11-14-traineeos/牛马之家迁移对照表.md) |
| 开需求、拆任务、实现、审查 | 下面「Agent skills」一节 |
| 写交接、验收别人的交接 | [docs/templates/handoff.md](docs/templates/handoff.md) 骨架；[OPERATIONS](docs/OPERATIONS.md)「交接写法」「报告与验收」 |

项目长出接口、样式、发布等文档后，在这张表里加一行。

## 分工

- 以用户每轮明确授权的范围为准；授权外的不做。
- 一次只做一件授权的事；范围外的问题记进交接，不顺手修。
- 并行的会话各开独立 worktree，不在同一目录改代码；做不到时照全局坑 G-04，只提交自己的改动。

## 运行

```sh
npm install                      # 首次装依赖
npm run dev:all                  # 一条命令：数据库（没建就建、没起就起）→ 迁移 → 后端 127.0.0.1:5325 + 前端 127.0.0.1:5320；Ctrl-C 停后端和前端
npm run dev                      # 只起前端（127.0.0.1:5320，/api 代理到后端；后端没起时顶栏显示「后端连不上」）
npm run dev:server               # 只起后端（改代码自动重启）
TRAINEE_HUB_DEMO=1 npm run dev:all  # 演示模式起开发环境：可经 /api/demo/login 切换示例身份；不设时业务接口一律 401（PRD 2.2）
npm run db:up                    # 建库并启动开发库（幂等）；db:stop 停止；db:migrate 执行迁移（幂等）
TRAINEE_HUB_DEMO=1 npm run db:seed  # 清空本机开发库、从头迁移、写入虚构示例数据（只在演示模式下运行，PRD 4.1）
npm test                         # vitest + 后端测试（连真测试库，会先 db:up）+ 交接格式，提交前跑；通用规则检查在推送前钩子和 CI 上跑，本机单跑用下面第三条
npm run typecheck                # 前端与后端（server/tsconfig.json）的 tsc --noEmit
node --test tests/*.test.mjs     # 交接格式
node ~/Library/Application\ Support/agent-kit/runtime/git-hooks/check-rules.mjs .   # 只跑通用规则检查（共用实现在 agent-kit git-hooks/，本仓库设置在 scripts/hooks.json）
git config core.hooksPath scripts/hooks   # 装提交、推送前的必经检查（每个克隆一次；只转发到 agent-kit，本机先在 agent-kit 跑 node tools/install.mjs --apply；不用 --no-verify 绕过）
```

数据库：本机 Homebrew PostgreSQL 16（`brew install postgresql@16`），但不用 Homebrew 的默认实例，`scripts/db.mjs` 给本项目单独建一个：

- 数据目录、日志、连接串都在仓库外的 `~/Library/Application Support/trainee-hub/`（`pgdata/`、`postgres.log`、`db.env`）；首次 `db:up` 时 `initdb` 建库、生成随机密码，建开发库 `trainee_hub` 和测试库 `trainee_hub_test`。
- 只监听 127.0.0.1:5433，不建 Unix 套接字，不装开机自启；电脑重启后再跑一次 `npm run dev:all` 或 `npm run db:up`。
- 连接串从环境变量 `DATABASE_URL`、`TEST_DATABASE_URL` 读；`node scripts/db.mjs exec -- <命令>` 会从 `db.env` 读入后再执行（环境里已设的不覆盖）。手工连库：`node scripts/db.mjs exec -- sh -c 'psql "$DATABASE_URL"'`。
- 迁移放 `server/migrations/NNNN_名称.sql`，按文件名顺序执行，执行过的记在 `schema_migrations`；已执行的迁移不再改，要改表就新加一条。
- 后端测试每次会清空测试库再从头迁移，只对库名以 `_test` 结尾的库这么做。
- 服务器上不用 Docker，直接装 Node 和 PostgreSQL，见 [docs/部署.md](docs/部署.md)。

## Agent skills

开发流程用 Matt Pocock skills（`~/.agents/skills/`）：大活走 `to-spec` → `to-tickets` → `implement` / `tdd` → `code-review` → PR；小改（一张 issue、一天内做完）跳过 `to-spec`。Claude 用 `/技能名`，Codex 用 `$技能名`；这几个技能只在点名时加载，不会自动触发。

### Issue tracker

需求、规格与任务用本仓库 GitHub Issues。见 `docs/agents/issue-tracker.md`。

### Triage labels

五个默认分流标签。见 `docs/agents/triage-labels.md`。

### Domain docs

single-context：根目录 `GLOSSARY.md` 与 `docs/adr/`，用到时再建。见 `docs/agents/domain.md`。

改动怎么走、分支怎么起名、交接写在哪、怎么合并：见 `/Users/nat/Documents/ChatGPT/个人/work/agent-kit/工程流程.md`。

## 规则

- 验证用的备份、日志等证据放 `~/Library/Application Support/trainee-hub/evidence/`，不放 `/tmp`（全局坑 G-01）；私人数据与完整日志不进仓库。
- 本机服务只监听 127.0.0.1；新增依赖先改 `scripts/hooks.json` 的 `checkRules.allowedDeps`，并在交接里说明理由（`check-rules` 会查）。
- 只做电脑版（≥1280px），不做窄屏适配；要加手机版须用户明确提出。
- 可见性规则（产出、点评、考核只给本人、带教人、管理员）在服务端执行，不能只靠前端隐藏。骨架期例外：只在演示模式（本机、合成数据）下运行，统一授权入口里带教放行全部、管培生只看本人（PRD 2.2、2.3）；非演示模式在第二轮完成飞书登录与对象级权限前一律拒绝，真实数据进来前必须完成（PRD 下篇 R1）。
- 页面上的时间经统一的格式化函数按北京时间显示，不直接截取 ISO 字符串（全局坑 G-02，`check-rules` 会查）。

## AI 接入

全局规则 P-13 的项目落地。本节分两部分：先写 v4.0 要做的 AI 功能（需求依据），再写现有代码的 AI 接入现状（只描述现状，不是需求）。

### v4.0 的 AI 功能（需求依据）

以 [docs/PRD-v4.0.md](docs/PRD-v4.0.md) 第 11 节为准，这里只列名字：Skill 上架信息补全、Prompt 变量建议、飞书收录内容提取、飞书答疑。执行方在设置里可切换 Claude / Codex（飞书两项由企业 Agent 负责），所有 AI 产出要有人确认才生效。

前两项已做（#132）：设置在管理页「AI 接入」（`/v4/admin`，代码 `web/src/v4/AiAccess.tsx`、`server/src/v4/ai.ts`），经 Mac 上的 AI 助手用本机 CLI 执行，默认 Claude，怎么跑见 [docs/AI助手.md](docs/AI助手.md)。加 AI 功能时，设置页的功能清单和 PRD 第 11 节一起改。下面的「现状」只描述 v3.0 页面，退役 v3.0 时一起删。

### 现有代码（v3.0）的 AI 接入现状（只描述 v3.0 页面，不是 v4.0 需求）

下面的内容和现有代码、设置页一致，`web/src/data/aiAccess.test.ts` 按它核对。功能清单里的带教类功能（推荐 AI 资产、带教反馈草稿、轻测等）属于 v3.0，v4.0 不再推进，不要照着实现；详细规则在旧 [docs/PRD.md](docs/PRD.md) 第 15 节，界面在管理区「AI 与接入」页（只对管理者显示）。

- **本应用当前不调用 AI；v3.0 第一阶段也没有 AI 写入（旧总纲第 9、12.3 节）。** 默认执行方：无（以后接入时支持 Claude、Codex，现在都是「未启用」）。AI 产出只来自外部的亚古兽（常浩的企业分身），经机器人接口写入草稿、带教审核后生效（PRD v2.1）；答疑答案草稿与机器人接口最小版（#17）为第二阶段候选，当前最小接口仅在演示模式可联调。
- 现有代码里的功能清单（阶段按 v3.0 总纲 9、12.3 标；B = 可交互原型，C = 远期，见旧 PRD 第 15 节；v4.0 不再推进）：

| 功能 | 级别 | 执行方 | 接入方式 | 读哪些数据 | 产出写到哪里 |
|---|---|---|---|---|---|
| 这一步可以用 · 推荐 AI 资产 | B | 无，规则推荐 | 无 | 推荐资产、项目类型、资产使用记录 | 只显示，不存 |
| 答疑答案草稿 | 第二阶段候选 | 亚古兽（底层模型在其 Hermes 配置里切换，本页不可切） | Hermes 派单：亚古兽凭密钥写入 | 亚古兽自己读飞书日志；工作台只给工作上下文 | `qa_record`，每版答案带留痕 |
| 带教反馈草稿 | 试点后 | 亚古兽 | Hermes 派单 | 同上 | 草稿，审核后才进评审或下一步行动 |
| 资料卡片摘要 | C | 无，截取文档开头 | 无 | 飞书文档 | `resource_card` |
| 轻测 | C | 无（题目留在机器人里） | 对外开放：机器人写成绩 | 无 | `quiz_result` |

- 对外开放：带教机器人接口（HTTP 接口，不是 MCP），对亚古兽开放；读写范围见 PRD 第 14 节，按密钥的权限范围逐项开；在「AI 与接入」页吊销密钥即关闭。
- 数据对象：AI 资产库（人工贡献、管理者审核，不是 AI 产出）；Tidings 入口（只跳转，不取数据）。
- 硬性要求（v3.0 和 v4.0 都适用）：AI 产出必须带执行方、接入方式、模型、时间、审核人的留痕，缺执行方的接口拒收；密钥只存哈希，页面只显示「已配置 / 未配置」，不进仓库；以后新加 AI 功能，默认同时支持 Claude 和 Codex，执行方不可用时直接报错、指向设置页，不自动换家（PRD 15.4）。

## 交接格式

每轮完成后，在 CURRENT.md 顶部新增一节（旧节保留在下面，过长时归档到 `docs/history/`），骨架照抄 [docs/templates/handoff.md](docs/templates/handoff.md)；`tests/handoff-format.test.mjs` 会检查顶部一节有没有日期、「时间：开工」「测试：」「本轮新坑：」三行，新坑编号在 LESSONS 里要存在。每一行怎么写、报告与验收的防伪造五条见 [OPERATIONS](docs/OPERATIONS.md)「交接写法」「报告与验收」；没做就写「未做」。
