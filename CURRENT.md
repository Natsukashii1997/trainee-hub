# 当前状态

当前阶段目标：PRD v4.0 阶段 0「地基」：飞书扫码登录、资源库、上传取用收藏、最小管理（[PRD v4.0](docs/PRD-v4.0.md) 第 8 节）。（2026-12-18 常浩回复「确认prd」，#104）

更新：2026-12-22。v4 的 #113、#115、#118、#120、#129 已合进 main；平台已装到阿里云服务器（原来跑 Tidings 的那台，Tidings 已下线），公网还没开。唯一下一步：常浩做 `natsukashii.cn` 的 ICP 备案，通过后按 [docs/部署.md](docs/部署.md)「备案通过后怎么开」开放。知识库同步（#127）和飞书收录的平台部分（#128）已合并并发布到服务器（飞书密钥 2026-12-22 已放到服务器，线上知识库 148 篇）；知识库只接「路觅管培知识库」一个空间，飞书答疑和收录用亚古兽（常浩 2026-12-22 定）。亚古兽答疑的 MCP 工具（#130）已合并并发布，还没装到亚古兽上，给谁用常浩 2026-12-22 说回头再定。样例截图、包内文件、填表类型、AI 辅助和首页滚动带（#132）已合并并发布。开公网前的准备（#134）：异地备份、一条命令开公网、安全审查的修复已做完、等合并；还差什么跑 `bash scripts/go-live.sh check`。之后还要：装亚古兽、把 AI 助手接到线上。用途标签管理、搜索范围、翻页、GitHub 项目页（#123）已合并并发布到服务器，项目数据每天自动传（#125）。

主线：TraineeOS v4.0 分享平台｜完成 1/7

- ✅ PRD v4.0 定稿：常浩 2026-12-18 回复「确认prd」（#104）
- ▶ 阶段 0 · 地基：飞书扫码登录、资源与版本、上传取用收藏、最小管理；界面开工前先请常浩定风格基调
- ▶ 阶段 1 · 分享好用：功能 04、01、07 已做；首页搜索和最近上新（滚动带）已做，「我的常用」放在「我的资源」里，不上首页（常浩 2026-12-22 定）
- ▶ 阶段 2 · 发现：aihot.news 与 GitHub Tidings 卡片（可与阶段 1 并行；依赖 github-tidings 取消登录，在那个仓库单独做）
- ▶ 阶段 3 · 知识：飞书知识库卡片、问答记录、三组搜索（平台侧已做，知识库 148 篇已同步；问答等亚古兽装上）
- ▶ 阶段 4 · 飞书联动：功能 12（平台和亚古兽的工具都已做，等常浩定放给谁用再装）
- ⏳ 阶段 5 · 实验：功能 05、积分
- ❓ 待常浩定（PRD v4.0 第 10 节）：旧模块处置、视觉风格、未登录能否浏览等，各自到点再问

以下是 v3.0 主线，已被 v4.0 取代（2026-12-18），留作记录；v3.0 的页面 issue（#73、#74、#76、#98、#99）待处置。

主线：TraineeOS 落地（v3.0）｜完成 4/8

- ✅ 文档合流到 v2.1（2026-11-14，三批 17 项决定，PR #62）
- ✅ PRD v3.0 总纲与思维评审（2026-11-18，[总纲](docs/PRD-v3.0-总纲.md)、[决策记录](docs/research/2026-11-18-v3/思维评审-决策记录.md)）
- ✅ 阶段零 · 定稿：总纲定稿，PRD 对照表、术语表、页面清单、AGENTS 同步（2026-11-18，未提交）
- ✅ 按页面推进的顺序与流程：常浩 2026-11-18 回复「按这个开工」
- ▶ 阶段一 · 第 1 页 里程碑详情：常浩 11-18 选 B 版；11-18 21:29 验收通过（回复「通过」），已提交，PR #77（文档）、#78（代码，叠在 #77 上），❓ 等常浩合并
- ⏳ 阶段一 · 第 2–8 页，之后两人试运行约两周（总纲 12.1）
  - 第 5 页「管培生首页」提前出了三版版式（常浩 11-18 要求：只留一张深色「下一步」，最新点评和等待点评合成「带教点评」，删焦点卡、贡献榜、推荐 AI 资产，苹果式视觉）：https://claude.ai/artifact/QpwzjSjY23BuHigUx7mXWp ，源文件 `docs/research/2026-11-18-v3/design/home-trainee.html`，❓ 等常浩挑版。保留的本周、进度、资料、团队动态、AI 发现与总纲 6.4、第 8 节（首页只答三件事，第一阶段不放日程、知识资料、AI 资产入口）不一致，等常浩定
  - 常浩 11-18 看过第一版预览后否掉：「改太多了，把原来好的地方也改掉了，到处是不对称的空隙」；只认可 B 版的横向周视图和 C 版的双圆环进度。要求忘掉苹果风格，回到工作台自己的 V3 柔光，只按他的四条要求（删焦点卡、留一张深色「下一步」、合并成「带教点评」、删贡献榜和推荐 AI 资产）重排。
  - 11-18 第二版已重做并发布到同一链接 https://claude.ai/artifact/QpwzjSjY23BuHigUx7mXWp （Version 2）：用演示页林夏首页的真实 DOM 和样式拼成，四列网格不变，每排卡片等高；A 原位替换、B 本周横排（本周 + 下周两行周视图）、C 右侧状态栏（进度竖排右列）。源文件 `docs/research/2026-11-18-v3/design/home-trainee.html`，生成脚本在同目录 `home-trainee-src/`。另一会话发过的 https://claude.ai/artifact/8Ya9hbVdQoDfXfPUYjTDbb 是第二版自查前的初稿，以 QpwzjSjY 为准。
  - ✅ 11-18 常浩选 **A 版**（经第 1 页会话转达原话「选 A 版」，他看的是 8Ya9 链接；两处 A 版只差团队动态卡的内部排法），已记进 `docs/页面清单.md` 第 5 行。同日常浩定：五张辅助卡第一阶段都保留；「带教点评」按 6.4 放在等带教的 + 这次要改的；总纲 6.4、第 8 节、变更记录已同步，#75 已写评论并勾掉 ①。
  - ✅ 11-18 接通（12.2 第 2 步）：首页查询补了下一步、在等带教的、这次要改的、本周、进度；管培生首页按 A 版接上，全量测试通过；常浩回复「按计划做」，验收回复「通过」（第 3 步），已提交，PR 叠在 #78 上，❓ 等常浩合并
- ⏳ 阶段二 · 验证并减少重复工作：界面上加人（硬期限是第三人入职前）、路径导入，其余按试运行证据选
- ⏳ 阶段三 · 支持阶段性的人才判断
- ⏳ 阶段四 · 人多之后的带教效率（实际出现积压时再开）
- ❓ 等常浩提供（总纲第 14 节 D–F）：两人的首个真实任务；切换边界确认；服务器环境（#19）与第三人入职时间
- ⏸ v2.1 的 C–G 阶段（#45–#51、#63–#71 的原切法）：2026-11-18 被 v3.0 取代，issue 待按页面重切；PR #61（#44 挑版）是否合并随第 1、2 页一起定
- ⏸ 从已有带教纪要里统计「重复反馈」：2026-11-18 常浩说先不做
- 📌 仓库与目录改名为同一个英文名：改名计划待常浩确认

## v4 · 从飞书收录的 Agent 工具、截图共用一份（2026-12-22，Claude，常浩「验收，继续开发剩下的功能」；PR #137，常浩同日回复「合并，然后继续开发剩下的功能」，#136）

- 时间：开工 `2026-12-22 16:19`。来由：对照 PRD v4.0，阶段 0–3 平台自己能做的都做了，阶段 5 要先有四周数据，还缺的是阶段 4 的 Agent 那一半。
- 改了哪些文件：`server/src/v4/` 新增 `feishuApp.ts`（应用令牌，从 `wiki.ts` 抽出来共用）、`feishuIm.ts`（取引用的消息、群成员，只读），`mcp.ts` 加 `capture` 工具；三个写入工具动手前先向飞书确认提问的那条是最新的；放行插件把 `capture` 纳入可信字段、多带发送人名字；拆掉通知原作者：平台的待通知接口、详情页的「还没通知原作者」都去掉；迁移 `0021` 和 `resources.ts`：发新版本沿用截图时只记存在哪一版，不再复制；`hardening.test.ts` 一条测试失败时也能退出；接入文档。
- 测试：后端 `ℹ pass 358` / `ℹ fail 0`；前端 `Tests  260 passed (260)`；`node --test tests/*.test.mjs` `ℹ pass 18` / `ℹ fail 0`；`npm run typecheck` 通过。改旧测试 3 处：放行插件多了发送人名字；MCP 起进程的测试不再继承全部环境变量，只给测试用的飞书应用；MCP 的测试都带上飞书替身。不通知原作者以后，删掉 `captures.test.ts` 原有的待通知测试，`hardening.test.ts` 查密钥用途改用收录接口。
- 实操：用亚古兽的飞书应用只读验过：权限都开了；它日志里最近 25 条消息，1 条是引用，查到了发送人、会话和名字，其余 24 条如实说没有引用。「提问的那条是不是最新」用它私聊里的 4 条真消息还原过：刚发完的放行，又发了下一条的拦下。故意改坏「对方不收就断开」，测试到点报错、进程正常退出。
- 没验的：没装到亚古兽上（放给谁用、群聊开不开，常浩定「回头再说」）；群里引用别人的消息没有真跑过。
- 独立审查（没参与写代码的 Claude，审 `27845e0`）不通过，两处要改：亚古兽忙时又来消息，会记到上一个人头上（P1，Hermes 没重写会话信息，问答和反馈早就有同样的问题）；发不到的通知攒满 50 条会堵住后面的（P2）。都已改，另补了测试、去掉多余的索引、写明退回旧版的影响。
- 复审 `b5a7e8f` 通过，另提两处中等问题：回报「发不到」后「已通知」会被拒、限频被当成发不到；新问题没记上时，「没用」会算到上一条。都已改，三处小问题也改了。待真机验：群里新开话题提问会不会被误拦。
- 常浩 2026-12-22 定：「首页不加」（「我的常用」不放首页，留在「我的资源」里）；「不需要通知原作者，所有的收录都不需要」。上面审查里关于通知的几条随之作废。库里 `resource.author_notified_at`（0015）没删，不再读写，退回旧版不受影响。
- 上一批（#134）：PR #135 已合并并发布，线上 `d1f180c`；AI 助手已接到线上，常浩在网页上试过，2026-12-22 回复「验收」。
- 本轮新坑：无。

## v4 · 开公网前的准备：异地备份、一条命令打开、安全审查（2026-12-22，Claude，常浩「正在备案中，不卡在这一步，继续」；PR #135 已合并并发布，#134）

- 时间：开工 `2026-12-22 13:12`。来由：备案审核期间，先把不靠公网的准备做完。
- 改了哪些文件：`scripts/pull-backup.mjs`、`scripts/server.mjs`、`scripts/go-live.sh`（新）；`scripts/schedule-projects.sh` 改名 `scripts/schedule.sh`，多管一个备份任务；迁移 `0020`；`server/src/members.ts`（新）；`server/src/v4/uploadSlots.ts` 改名 `limits.ts`；`http.ts`、`app.ts`、`index.ts`、`v4/` 里的 `qa.ts`、`resources.ts`、`resourceRoutes.ts`、`router.ts`、`session.ts`；管理页密钥多一个「给谁用」；部署、AI 助手、接口等文档。
- 安全审查（只读代码，另跑过解析片段）：没登录的人没有找到能读到数据的路；修了 8 处：碎 JSON 撑爆内存、历史版本全文都读、管理者和离职的人失效太慢、下载和上传占名额、密钥不分用途、每人文件上限 100 MB、登录限流。
- 测试：后端 `ℹ pass 352` / `ℹ fail 0`；前端分两份跑 `69 passed`、`191 passed`；`node --test tests/*.test.mjs` `ℹ pass 18` / `ℹ fail 0`；`npm run typecheck`、通用规则检查、构建通过。前端一次全跑有几条超时，每次不同，当时机器负载 40–280，本机用放宽的超时分两份跑全过。改旧测试 4 处：上传名额按人算、AI 助手的密钥要写用途（两处）、管理页测试加上「给谁用」。
- 实操：真从服务器拉了一份备份，校验值和目录都对；`go-live.sh check`、`close` 在服务器上演练过，没有改动；管理页在 1280、1440 生成过一把 AI 助手密钥（测试库）。
- 没验的：`go-live.sh open`（要等备案）；备份的每天自动任务没装（常浩 2026-12-22 定先不装，手动跑 `node scripts/pull-backup.mjs`）。备案号常浩看过预览，同日定先不放首页。
- 2026-12-22 独立审查（常浩定不用 Codex，由两位没参与写代码的 Claude 审 `5f40465`）：一页截图超过 4 张会有坏图（P1），已改成截图排队发；另修了打开公网失败时不一定关回去、线上不是最新版也让开、恢复旧备份漏迁移、同时上传能略超 100 MB、失效密钥在管理页看不出来。复审 `5912263` 两位都通过，之后只补了 P3：公网开没开也看 443 端口、连按两次取消不打断关闭、AI 助手断网时重交结果、没放密钥不装常驻。没修：发新版本沿用截图时每版各存一份，3 MB 的图约 33 版到上限，以后改成共用。
- AI 助手常驻（`scripts/ai-online.mjs`、`schedule.sh ai`）：常浩同日同意生成线上密钥、装开机常驻，已装好。
- 2026-12-22 续：飞书配置放到服务器（常浩同意），线上知识库同步到 148 篇，其中 134 篇有摘要；登录还差在飞书后台加回调地址。四个页面的功能在隔离测试库上用真浏览器走过一遍，都通过；「近 7 天」「近 30 天」涨星停在 12-18，因为 github-tidings 的上游缺 12-19 的数据。
- 与授权不一致之处：盘点时只读看过常浩的 `my-skills` 目录，想挑平台的开张内容；常浩说不用、自己会传，已停，没有打包、上传任何内容。
- 本轮新坑：L-10

## v4 · 补完剩下的页面内容、平台里的 AI 辅助（2026-12-22，Claude，常浩「把页面内容啥的都开发完」；PR #133 已合并并发布，#132）

- 时间：开工 `2026-12-22 12:09`。来由：对照 PRD v4.0 盘点，阶段 0–4 里平台自己能做的还差六块。
- 改了哪些文件：迁移 `0017`–`0019`；`server/src/v4/` 新增 `exampleImage.ts`、`ai.ts`、`aiWorker.ts`，改 `resources.ts`、`resourceRoutes.ts`、`skillPackage.ts`、`qa.ts`、`router.ts`；`web/src/v4/` 新增 `AiAssist.tsx`、`AiAccess.tsx`，改上传、详情、填表、管理、滚动带等；`docs/AI助手.md`（新）、PRD 第 5.2 和 11 节、AGENTS.md「AI 接入」。
- 测试：后端 `ℹ pass 336` / `ℹ fail 0`；前端 `Tests  260 passed (260)`；`node --test tests/*.test.mjs` 通过；`npm run typecheck`、通用规则检查通过。改旧测试 2 处：Skill 包信息多了文件清单；请求体上限从 15 MB 放宽到 19 MB。发布时要同步 `deploy/Caddyfile`。
- 实操：本机演示模式，真 Codex 各跑通一次（起草使用说明、建议变量），用建议、发布、填表、管理页都点过；Codex 读仓库里的图片被沙箱拦下。布局自查 1280、1440 共 14 个画面，首页滚动带边缘那条是误报，其余全过；WKWebView 未验。
- 默认执行方：Claude（常浩 2026-12-22「默认claude，合并」）。真 Claude 走通两个功能；提示里夹带「读本机文件」没有照做。
- 没验的：线上用 AI（要等开公网，AI 助手还没接线上）。
- 与授权不一致之处：无。遗留：首页要不要加「我的常用」、分享页重做版的样子，等常浩定。
- 本轮新坑：无

## v4 · 亚古兽答疑的 MCP 工具（2026-12-22，Claude，常浩「飞书答疑用亚古兽」「合并」；PR #131 已合并并发布，#130）

- 时间：开工 `2026-12-22 11:54`。来由：飞书答疑定了用亚古兽，它连平台还缺工具。
- 改了哪些文件：新增 `server/src/v4/mcp.ts`（搜平台、记问答、记反馈三个工具）、`integrations/hermes/traineehub-gate/`（亚古兽的放行插件，写入真的提问人）、`docs/亚古兽接入.md`；`server/src/v4/qa.ts` 加 Agent 搜索接口；`docs/Agent接口.md`、AGENTS.md 导航一行。
- 测试：后端 `ℹ pass 322` / `ℹ fail 0`；前端 `Tests  249 passed (249)`；`node --test tests/*.test.mjs` 通过；`npm run typecheck`、通用规则检查通过。
- 实操：MCP 起真进程、接真后端和测试库走通；插件用 Hermes 自己的会话模块试过，拿不到提问人就拦下。
- 没验的：在飞书里真问一次。亚古兽的配置没动，也没重启；装之前缺的三样见 `docs/亚古兽接入.md`。
- 与授权不一致之处：无。遗留：从飞书收录没做成工具，亚古兽群聊关着没法验。
- 本轮新坑：无

## v4 · 飞书知识库同步、从飞书收录的平台部分（2026-12-21，Claude，常浩「合并，然后继续开发剩下的功能」；PR #129 已合并并发布，#127、#128）

- 时间：开工 `2026-12-21 19:07`。来由：阶段 3 剩的知识库、阶段 4 的功能 12，外部条件没齐，先把平台这一侧做到只差授权。
- 改了哪些文件：迁移 `0014`、`0015`；`server/src/v4/`（新增 `wiki.ts`、`knowledge.ts`、`captures.ts`、`input.ts`，改 `resources.ts`、`qa.ts` 等）；`web/src/v4/`（新增 `Knowledge.tsx`、`Captures.tsx`，改管理、搜索、详情、我的资源、问答）；`docs/飞书知识库.md`（新）、`docs/Agent接口.md`、AGENTS.md 加一行。删掉占位页 `V4Soon`，首页没动。
- 测试：后端 `ℹ pass 318` / `ℹ fail 0`；前端 `Tests  249 passed (249)`；`npm run typecheck` 通过。改旧测试 3 处：占位页那条换成「没有的地址」，搜索替身加知识一组，恢复上架那条的假数据补上管理者能恢复。
- 实操：本机演示模式，用真实飞书应用同步一次，令牌正常，应用看得到 0 个空间（还没被加进去）；用真接口走通写候选、确认上架、原作者撤下、所有者和管理者恢复被拒、收进问答，临时数据已删。布局自查 1280、1440 共 10 个画面，长标题截断一处已修；WKWebView 未验。
- 没验的：真实知识库的内容同步、摘要效果（要先授权）；企业 Agent 调接口（Agent 还没有）。
- 与授权不一致之处：无。遗留：无。
- 2026-12-22 改：同步规则从「全员可见的空间」改成只收指定的一个空间（`FEISHU_WIKI_SPACE_ID`），跳过「成员成长档案」和「99｜历史归档」（`FEISHU_WIKI_SKIP`），快捷方式和普通文档一样读摘要；PRD 5.3 同步改了，迁移 `0016`。平台应用已加成这个空间的可阅读成员（常浩同日同意），真实内容已在本机同步验过。
- 本轮新坑：无

## #123 合并发布、GitHub 项目数据每天自动传（2026-12-21，Claude，常浩回复「合并，加每日更新」；#123、#125 已合并，#123 已发布）

- 时间：开工 `2026-12-21 18:45`。来由：#124 等合并；项目数据要手动导出，不跑就停住。
- 改了哪些文件：`scripts/schedule-projects.sh`（装、卸、看状态）；`scripts/export-projects.mjs` 日志带时间；`docs/部署.md`；本文件。
- 测试：没有动应用代码；`bash -n`、`node --test tests/*.test.mjs`、通用规则检查通过，其余由推送前钩子和 CI 跑。
- 发布与回读：#124 合并为 `92dd3f0`，同日 18:48 发布到服务器：迁移 `0013_v4_tag`，服务在跑；用线上代码以服务账号读数据文件，5 个榜、115 条；公网 5325、5330、5432、443 都不通。登录后的页面在服务器上没验（飞书登录还没配到服务器）。
- 本机常驻：launchd 任务 `cn.trainee-hub.projects` 已装，09:10、19:10、21:10、23:10 各跑一次；手动触发一次，退出码 0，服务器文件时间和内容一致。到点自动触发还没经历过。
- 与授权不一致之处：无。遗留：近 7、30 天涨星榜停在 12.18，是 github-tidings 的上游缺数据，要在那边处理。
- 本轮新坑：无

## v4 · 用途标签管理、搜索范围、翻页、GitHub 项目页（2026-12-21，Claude，常浩要求「你继续开发管培生工作台的功能和页面去」；已提交、等合并、未发布，#123）

- 时间：开工 `2026-12-21 17:50`。来由：对照 PRD v4.0，挑不缺外部条件的缺口先做。
- 改了哪些文件：
  - 用途标签：迁移 `0013_v4_tag.sql` 加 `resource_tag` 表，去掉写死的八个；`server/src/v4/tags.ts` 新增、改名、排序、删除，只给管理者；改名和并入时同一事务里改资源。管理页多「用途标签」一节。
  - 搜索和翻页：`server/src/v4/paging.ts`、`resources.ts`、`qa.ts`。资源搜索加查正文、作者、标签，标题命中的在前，空格分开的词要都命中；分享页和问答记录显示总数、能加载更多。
  - GitHub 项目：`scripts/export-projects.mjs` 从 github-tidings 的本机数据导出，`server/src/v4/projects.ts` 读文件，`web/src/v4/Projects.tsx` 显示。用法见 [docs/部署.md](docs/部署.md)「GitHub 项目数据」。
- 测试：`npx vitest run` `Tests  242 passed (242)`；`npm run test:server` 原样结果 `ℹ pass 291` / `ℹ fail 0`；`node --test tests/*.test.mjs` `ℹ pass 5` / `ℹ fail 0`；`npm run typecheck` 通过。改了两处旧测试：搜索框的名字；「标签和后端是同一份」不再适用，删掉。
- 验证：本机演示模式，造 55 条临时资源后在内置浏览器里真点：分享页 59 条，加载更多后全部显示、按钮消失；新增标签、把用着 55 个资源的标签并入新标签，数字跟着变。接口核对：只在正文里的词能搜到；普通成员调标签管理接口 403。临时资源已删、标签已还原。
- 截图：`~/Library/Application Support/trainee-hub/evidence/ui-preflight-20261221-180217-vw48Ue/`、`-180415-BCdxli/`、`-180520-YMSuBO/`，1280、1440 共 14 个画面全过。只做了电脑版，WKWebView 未验。
- 发布与回读：未发布。发布时要带 `SETUP=1`，再跑一次 `node scripts/export-projects.mjs --server`。
- 与授权不一致之处、遗留问题、范围外发现：
  - 代常浩定：项目卡片点进去跳 GitHub（PRD 原写跳 Tidings）｜因为：Tidings 网站 2026-12-21 已下线｜撤回：改 `projects.ts` 里拼链接的一行。
  - 代常浩定：删除还在用的标签必须选并入哪个｜因为：直接删会让资源丢掉分类，找不回来｜撤回：改 `tags.ts` 的 `remove`。
  - 遗留：项目数据要手动导出，每天自动推要在 Mac 上装定时任务，等常浩定。涨星榜停在 12.18：github-tidings 12-20 那次因上游缺数据没出成，不是本页的问题。
- 本轮新坑：无

## 部署到阿里云服务器，公网未开（2026-12-21，Claude，#121）

- 时间：开工 `2026-12-21 16:50`。来由：常浩定「tidings 下掉，之后这个服务器就是用这个管培生平台」「改成公网，不只是公司内网」，域名用他个人名义备案。
- 做了什么：Tidings 备份后停用，Mac 往服务器的推送关掉；后端多认一个正式域名（`PUBLIC_ORIGIN`）；加发布脚本、系统服务、每日备份、反向代理配置，说明在 [docs/部署.md](docs/部署.md)。
- 改了哪些文件：`server/src/app.ts`、`index.ts`、`publicOrigin.test.ts`；`deploy/`；`scripts/deploy.sh`；`docs/部署.md`；`AGENTS.md`、`docs/LESSONS.md`、本文件。
- 测试：见 PR。服务器上实测：页面经 SSH 隧道能开，未登录拦得住；坏版本自动退回；备份恢复到临时库一致；从外面连 5325、5330、5432、443 都不通，80 只回 404。
- 发布与回读：服务器跑的提交看 `/srv/trainee-hub/current` 指向；公网未开。
- 没做：飞书密钥没放到服务器，正式域名登录没验；备份没有异地副本；服务器没有重启过，开机自启没实测。
- 与授权不一致之处：无。范围外发现：发现页原计划接 Tidings 网站，现在网站没了，数据来源要另定。
- 本轮新坑：L-09

## v4 首页定稿、四个 PR 合并（2026-12-21，Claude，常浩回复「首页定稿，全部合并」；已提交，合并结果见各 PR，未发布）

- 时间：开工 `2026-12-21 15:30`。来由：首页从 12-19 起等常浩看观感，后面三个 PR 叠在它上面。
- 待登记（本项目没有 DECIDED.md）：2026-12-21 常浩定首页定稿，锁定。基线图 `docs/design/v4/首页-晴空蓝-1440x900-2026-12-19.png`，代码是 #113 的 `6fde0f8`；以后改首页外观、布局、文案都要先单独问他。
- 改了哪些文件：只改本文件。
- 测试：未单独跑，代码没动；每个 PR 变基后都由推送前钩子和 CI 跑全量。
- 发布与回读：未发布。
- 与授权不一致之处、遗留问题、范围外发现：无。
- 本轮新坑：无

## v4 第 5 批的一部分 · 问答记录、三组搜索、管理页（2026-12-21，Claude，常浩要求「不用送审了，就直接自己一直做。授权」；已提交、PR 叠在 #118 上、未合并，未发布）

- 时间：开工 `2026-12-21 15:08`。来由：PRD v4.0 第 5.3、5.5、7 节里不缺外部条件的部分（#119）。
- 改了哪些文件：
  - 迁移 `0012_v4_qa.sql`：`agent_key`、`qa_entry`、`member_day` 三张新表。没复用旧的 `qa_record`、`bot_client`，那两张绑着旧成员表。
  - `server/src/v4/qa.ts`：Agent 凭密钥写问答和反馈；成员搜问答、三组搜索；管理者写处理结果、看使用数据、生成和停用密钥。接口写法见 `docs/Agent接口.md`。
  - `web/src/v4/`：`Qa.tsx`、`Search.tsx`、`Admin.tsx`；首页搜索框改到 `/v4/search`，外观没动。
- 测试：`npx vitest run` `Tests  237 passed (237)`；`npm run test:server` 原样结果 `ℹ pass 273` / `ℹ fail 0`；`node --test tests/*.test.mjs` `ℹ pass 5` / `ℹ fail 0`；`npm run typecheck`、通用规则检查通过。
- 验证：无头 Chromium，演示模式。管理者周颖生成测试密钥，用它写入两条问答；许诺在首页搜「会议」，问答和工具两组都有结果；周颖给没答上来的一条写处理结果；停用密钥后再写返回 401。真实飞书 Agent 没接过。
- 截图：`~/Library/Application Support/trainee-hub/evidence/119-v4-qa/`（流程截图 3 张；ui-preflight 查 1280、1440 共 6 个画面全过）。只做了电脑版。
- 发布与回读：未发布。
- 与授权不一致之处、遗留问题、范围外发现：
  - 代常浩定：问答对全员可见，但不显示是谁问的，接口也不返回提问人｜因为：PRD 只说能搜能看，私聊里的提问带上名字可能让人不敢问｜撤回：在 `qa.ts` 的 `toQa` 里加上提问人。
  - 代常浩定：第 7 节的数字放在管理页，不发飞书卡片（PRD 写明二选一、开发时定）｜因为：不用对外发消息｜撤回：去掉 `Admin.tsx` 的使用数据一节。
  - 没做：飞书知识库卡片（等读取权限）；给正式 Agent 发密钥（要常浩确认用哪个 Agent）；用途标签管理。
  - 开发库多了两条测试问答和一个已停用的测试密钥。
- 本轮新坑：无

## v4 第 3、4 批 · 帮到我了、填表、Skill 自动读信息、AI 资讯（2026-12-21，Claude，常浩要求「不用送审了，就直接自己一直做。授权」；已提交、PR 叠在 #115 上、未合并，未发布）

- 时间：开工 `2026-12-21 15:00`。来由：第 1 批做完，接着做 PRD v4.0 阶段 1、2 里不缺外部条件的部分（#116、#117）。
- 改了哪些文件：
  - 帮到我了：迁移 `0011_v4_help.sql`；`resources.ts`、`resourceRoutes.ts` 新增 `PUT/DELETE /api/v4/resources/:id/help`，一人对一个资源只算一次，作者给自己点 403；详情带本周人数、心得，我的资源带本周帮到几位同事。本周从北京时间周一零点算。
  - 填表：`web/src/v4/variables.ts` 解析 `{{名称}}`、`{{名称 | textarea}}`、`:required`，`FillForm.tsx` 填完生成再复制，记一次 `form` 取用；作者中途发新版本时换成新表单，不拿旧表单硬套。
  - Skill：`web/src/v4/skillFile.ts` 在浏览器里读 ZIP 的文件列表和 `SKILL.md` 头部，拖文件夹会自动打成 ZIP；`Editor.tsx` 自动填标题和介绍，作者改过的不覆盖。
  - AI 资讯：`server/src/v4/news.ts` 取 aihot.news 的精选和最新日报并缓存，`GET /api/v4/discover/news`；`web/src/v4/Discover.tsx`。
- 测试：`npx vitest run` `Tests  234 passed (234)`；`npm run test:server` 原样结果 `ℹ pass 265` / `ℹ fail 0`；`node --test tests/*.test.mjs` `ℹ pass 5` / `ℹ fail 0`；`npm run typecheck`、`vite build`、通用规则检查通过。
- 验证：无头 Chromium，演示模式（本机开发库），两个测试身份走真流程。林夏上传带变量的 Prompt，许诺填表后系统剪贴板里就是填好的全文，再点「帮到我了」留心得，林夏在详情和我的资源里看到人数；真实拖入文件夹到发布成功 165 毫秒（不含人检查的时间），下载回来解开和原文件夹一致；发现页取到真的 30 条精选和 12 月 21 日日报，原文链接 200。AIHOT 详情页会拦自动化访问（返回 567），在内置浏览器里打开正常。
- 截图：`~/Library/Application Support/trainee-hub/evidence/116-v4-share-plus/`（流程截图 5 张；ui-preflight 查 1280、1440 共 14 个画面全过、没有提示）。只做了电脑版。
- 发布与回读：未发布。
- 与授权不一致之处、遗留问题、范围外发现：
  - 代常浩定：Skill 信息在浏览器里读（PRD 5.1 写明开工时定）｜因为：服务器可以继续不解压，读不出也不影响上传｜撤回：还原 `skillFile.ts` 和 `Editor.tsx`。
  - 代常浩定：AI 资讯不设定时任务，有人看且缓存满 5 分钟才取，每个接口一小时最多 12 次｜因为：对方限每小时 150 次，没人看时不用取｜撤回：改 `news.ts` 的 `MIN_GAP`。缓存在内存里，后端重启后重新取。
  - 没做：AI 生成使用说明、标签和变量建议（等定默认执行方，PRD 第 11 节）；从脚本里推断工具依赖（只读了 `allowed-tools`）；首页三块（会改首页一屏的版面，等常浩定）；GitHub Tidings（等那边取消登录）。
  - 开发库多了一条测试 Prompt（会议纪要整理）和一个测试 Skill（weekly-report），都属测试身份林夏。
- 本轮新坑：L-08（飞书换令牌接口版本，第 1 批真实登录时碰到）

## v4 第 1 批 · 页面接真接口：登录、分享、详情、上传、我的资源（2026-12-21，Claude，常浩要求「开始做第 1 批，把页面全部接上真接口」；已提交、PR 叠在 #113 上、未合并，未发布）

- 时间：开工 `2026-12-21 14:40`。来由：v4 后端接口已齐，前端此前一个接口都没调，本机也没有办法登录 v4（#114）。
- 改了哪些文件：
  - 后端 `server/src/v4/`：`demoLogin.ts` 新增三个测试身份（林夏、许诺、管理者周颖），只在演示模式能登录，非演示模式不认已有的测试会话；`router.ts` 登录成功或失败都回到 `/v4/login`，新增 `GET /api/v4/auth/options`、`POST /api/v4/auth/demo`；`resources.ts` 列表带效果样例开头 200 字、详情带下架人和原因、新增 `GET /api/v4/admin/unpublished`（只给管理者）；`feishu.ts` 不收企业标识 `demo`。
  - 前端 `web/src/v4/`：`api.ts` 接口层，`session.tsx` 登录状态与取数，`V4App.tsx` 路由和门口，`Login`、`Share`、`Detail`、`Editor`、`Mine` 五个页面，`parts.tsx` 共用小件，`pages.css` 全部样式（以后调外观只改它）。`TopNav.tsx` 只多一个可选的账号入口，首页不传。
  - 本机飞书配置：`scripts/dev.mjs` 启动时读仓库外的 `feishu.env`，只交给后端；录入办法见 `docs/飞书登录.md`。
- 测试：`npx vitest run` `Tests  223 passed (223)`；`npm run test:server` 原样结果 `ℹ pass 256` / `ℹ fail 0`；`node --test tests/*.test.mjs` `ℹ pass 5` / `ℹ fail 0`；`npm run typecheck`、`vite build`、通用规则检查通过。
- 验证：内置浏览器，演示模式 `npm run dev:all`（本机开发库，虚构数据）。林夏上传并发布 Prompt 和 Skill（缺样例被拦）；许诺搜到、复制、下载（校验值与原件一致）、收藏，下架、改信息、发版本都是 403；周颖填原因下架后许诺看不到、林夏看得到原因，再由周颖恢复；草稿对许诺不可见；发第 2 版后看旧版时复制到的仍是第 2 版。复制和下载是在页面里截住结果核对的，没有真的写系统剪贴板、没有落文件。另起非演示模式后端：测试身份接口 404，已有测试会话 401。
- 截图：`~/Library/Application Support/trainee-hub/evidence/114-v4-pages/`（ui-preflight 查 1280、1440 共 26 个画面全过，8 条提示是卡片有意限行，详情页能看全文）。只做了电脑版。
- 发布与回读：未发布。
- 与授权不一致之处、遗留问题、范围外发现：
  - 真实飞书登录已通（2026-12-21 15:00，常浩回复「授权」后由会话点授权）：常浩账号登录成功、头像姓名正确、管理者生效。过程中修了两处：换令牌接口从 v3 改为 v2（授权页带 PKCE 时飞书文档要求搭配 v2，v3 报 20049）；自己退出后不再把下一个登录的人送回上一个人的页面。只在常浩一个账号上验过，其他同事能不能登录还没试。
  - 审查：常浩 2026-12-21 说「不用送审了，就直接自己一直做」，本单不再送 ChatGPT；旧登录测试的 31 处改动已由 Codex 审过通过。
  - 管理者下架的资源，作者自己也能恢复上架；PRD v4.0 第 3、6 节字面允许，没改。
  - 列表最多给 50 条，没有翻页；页面上写明了。
  - 浏览器只在 https 或本机地址下允许网页写剪贴板：部署成内网 http 地址时「复制」会用不了，部署时要用 https。
  - 首页滚动带仍是示例文字，首页接真数据、变量表单、「帮到我了」、Skill 信息自动解析在第 3 批。
  - 开发库里留了四条测试资源（竞品速览、周报整理、会议纪要草稿、一条已下架的长文本）。
- 本轮新坑：无

## v4 首页 · 配色定为「晴空蓝」并换进首页（2026-12-19，Claude，常浩要求「你就在原版4色的基础上，把原来的那个深蓝换成现在的蓝就可以了，其他的3个颜色不用动」；已推到 PR #113，未合并，无需发布）

- 时间：开工 `2026-12-19 10:15`。
- 改了哪些文件：`web/src/v4/v4.css` 换成方案 B 的颜色和细节（搜索框蓝边、滚动带四色像素块、点阵到顶栏处淡出）；`pixelSim.ts` 点阵芯 `#0000ff` 换成 `#0070e0`，每档加浓淡 `alpha`，前三档仍是原来的 0.54，芯提到 0.9；`PixelField.tsx` 按档取浓淡；分享页预览换同一套颜色；配色预览只留定稿，候选的 `palettes.css` 已删。
- 待登记（本项目没有 DECIDED.md）：2026-12-19 常浩定配色 B「晴空蓝」+ 点阵原版四色、芯换 `#0070e0`；基线图 `docs/design/v4/首页-晴空蓝-1440x900-2026-12-19.png`，改前 `docs/design/v4/首页-换色前-1440x900-2026-12-19.png`；预览 https://claude.ai/artifact/GfjuGCPFTx7HFfzLKnrFq9 。
- 测试：`npm run typecheck` 0 个错误；`npx vitest run src/v4` `Tests  13 passed (13)`；完整测试由推送前钩子跑。
- 验证：无头 Chrome 打开正式路由 `/v4`，1440×900、1280×800 都是一屏、无报错；分享页预览 ui-preflight 1280、1440 全部通过（滚动带和卡片说明省略号按有意设计忽略）。
- 与授权不一致之处、遗留问题、范围外发现：分享页版式常浩还没验收，这次只换颜色。
  - 同日追加：常浩要求搜索框「改回这个主色系的蓝色。不要现在的红色」、光标「稍微细一点」、滚动带「改成图标」「不要彩色，大家都是这个灰色」。光标和小箭头改 `#0070e0`，光标宽 9px 改 3px；滚动带 12 个名字各配一个灰色线条图标（`web/src/v4/resourceIcons.tsx`，路径取自 Lucide，ISC 许可，不加依赖），测试加一条；分享页预览同步，并修正两张卡片图标没居中。`npx vitest run src/v4` `Tests  14 passed (14)`，基线图已更新。
- 本轮新坑：无。

## v4 首页 · 三套配色预览（2026-12-19，Claude，常浩要求「现在的白色和克莱因蓝的配置感觉有一点太扎眼了，我想要改一下这个色系，然后就改首页，我们拿首页看效果」；已推到 PR #113，未合并，等他选，无需发布）

- 时间：开工 `2026-12-19 09:50`。
- 改了哪些文件：`web/src/v4/v4.css`、`PixelField.tsx`、`cursorDust.ts` 把首页写死的颜色收成 `--v4-*` 变量，点阵和鼠标星尘从 `--v4-tier-0..3` 取色，默认值不变；新增 `docs/design/v4/配色预览/`（`palettes.css` 三套配色、`home.tsx` 挂正式首页、`shell.html` 切换外壳、`build.mjs` 打包、三张 1440×900 实拍）。
- 预览：https://claude.ai/artifact/GfjuGCPFTx7HFfzLKnrFq9 。A 深海蓝 #FFFFFE / #003791 / #9AA0A6；B 晴空蓝 #FDFDFE / #0099FF / #F6020A；C 午夜黑 #02070A / #0297DE / #FC734D。
- 测试：`npm run typecheck` 0 个错误；`npx vitest run src/v4` `Tests  13 passed (13)`；通用规则检查通过；完整测试由推送前钩子跑。
- 验证：无头 Chrome 1440×900 实拍三套，1280×800 只测了 C；都是一屏，无报错；标题、说明、按钮文字对比度最低 4.78。
- 与授权不一致之处、遗留问题、范围外发现：
  - 色卡「Amber Red」标的 #E0F354 是黄绿色，和红色块不符，按色块实际颜色取 #F6020A，待他确认。
  - B 的主按钮用 #0070E0，没有直接用 #0099FF（白字压上去对比度不够）。
  - 正式首页的颜色没换；选定后把那一套搬进 `v4.css`，再同步分享页预览。trainee-hub 没有 DECIDED.md，待登记。
  - 第二轮（同日）：常浩说「我比较倾向于 B 的方案」，但点阵「和原版相比层次差了很多」，要重调点阵并「基于 B 方案再去优化一下细节」。同一链接改为 B 的三种点阵（蒸汽波 `b-wave`、像素街机 `b-arcade`、原版四色 `b-origin`）加上一版对照；细节：logo 和主按钮统一 #0070E0，#0099FF 用于悬停和选中，搜索框悬停有蓝色描边和光圈，滚动带像素块用点阵四色，点阵到顶栏处淡出。无头 Chrome 1440×900、1280×800 三种都是一屏。点阵颜色待他选，配色尚未定稿。
- 本轮新坑：无。

## v4 首页 · 合入 Antigravity 细节打磨（2026-12-19，Claude，常浩要求「我用 Ant Gravity 已经优化到最佳了。去拿一下最新的这个首页，然后对齐一下」；已推到 PR #113，未合并，无需发布）

- 时间：开工 `2026-12-19 00:20`。
- 改了哪些文件：`claude/112-v4-home` 快进到 Antigravity 分支 `ag/112-v4-polish` 的 `d336854`（三次提交：按原站实测打磨点阵和交互细节；字体换冬青黑体、标题字重 300、标题改「一个人的探索，一群人的起点。」、滚动带 20px / 500；新增偏淡的鼠标像素星尘 `web/src/v4/cursorDust.ts`）；`AGENTS.md` v4 界面一行按现状改写；新增实拍 `docs/design/v4/首页-合入打磨后-1440x900-2026-12-19.png`。
- 测试：在 `ag/112-v4-polish` 上跑，`npm run typecheck` 0 个错误；`npm test` vitest `Tests  204 passed (204)`，后端 `ℹ pass 251` / `ℹ fail 0`，交接格式 `ℹ pass 5` / `ℹ fail 0`；通用规则检查通过。
- 验证：合入后 1440×900、1440×780、1440×700、1280×800 下 `scrollHeight` 都等于窗口高度（一屏）；1440×900 实拍见上。代码看过：鼠标监听只挂在 `.v4-stage` 上，卸载时移除，减少动态效果时不挂；没有新依赖。
- 与授权不一致之处、遗留问题、范围外发现：
  - 鼠标星尘和 12-18「不要跟着鼠标的点阵」字面不同；Antigravity 提交写「按负责人选定方案」，常浩本轮说「已经优化到最佳」，按他认可处理，AGENTS 已改写。
  - 标题现在是「一个人的探索，一群人的起点。」；常浩 12-18 晚说过这句「有点偏题」、定位是「分享、被看见」，新 slogan 还没选定，待他定。
  - 实拍里右上角有一团点阵贴着「上传分享」按钮，打磨版去掉了上一版顶栏一带不生成点阵的限制，未改，待他看。
  - 观感未经本人在本会话验收；trainee-hub 没有 DECIDED.md，待登记。
- 本轮新坑：无。

## v4 首页 · 按 base.org 1:1 复刻（2026-12-18，Claude，常浩要求「看下这个网站，我要1:1复刻作为管培生工作台的UI设计。先完成首页的复刻」，第二轮「上面那个通知，默认删除就好了……确保是那个 Chrome 网页打开是一屏……请深度审核后继续优化」；已提交，PR 待他看观感，无需发布）

- 时间：开工 `2026-12-18 22:01`。
- 改了哪些文件：`web/src/v4/`（HomeV4.tsx 页面、TopNav.tsx 顶栏、PixelField.tsx + pixelSim.ts 背景点阵、SearchPrompt.tsx 搜索框、Marquee.tsx 滚动带、v4.css、HomeV4.test.tsx 11 条）；`web/src/main.tsx`（加 `/v4`、`/v4/*` 两条路由，不套 v3 布局）；`AGENTS.md`（v4 界面一行改成已定的风格基调）；`docs/design/v4/` 两张基线截图。
- 代你定：新页面放 `/v4`，不替换现有 `/` 首页｜因为：v3 页面和测试还在，等 v4 四页都做完再整体接管｜撤回：说一声改成直接替换首页｜证据：`web/src/main.tsx`。
- 代你定：原站专有字体 baseSans 不能用，西文换仓库已有的 Geist，中文用苹方；标题字距沿用原站 -0.04em｜因为：字体有版权，Geist 是最接近的已装字体｜撤回：指定别的字体｜证据：`v4.css` 顶部变量。
- 代你定：文案（标题「团队的 AI 工具箱，拿来就能用。」、按钮、通告条、滚动带占位名字）是占位，样子照原站｜因为：原话只要求视觉 1:1，没给文案｜撤回：给文案直接换。
- 第二轮（同日）：去掉通告条；整页按窗口高度伸缩成一屏（900 高时与原站去掉通告条后位置一致，700–900 实测都不用滚动）；点阵按原站着色器参数重写（7.14px 方格、四档竖条黄 / 绿 / 紫 / 蓝、同档上下相连成圆头竖条，亮格约 1.6%，原站约 1.7%），中间放文字的一竖条不点亮；按钮细节按原站计算样式改（导航字号 16、右上按钮 14 号字和悬停画出箭杆、主按钮方块 18px 和悬停深蓝 #002982、次按钮悬停 #f8f8f8、搜索框图标 27px 和光标 #0052ff）；下拉收起时不再闪空框。
- 测试：见 PR 正文。
- 验证：1440×900 下逐项量坐标和原站一致（logo 152,58；导航 y=55；标题 249–377；说明 393；按钮 451；搜索框 444,585 552×53；标签 724；滚动带 760，宽 1136）；悬停底色 200ms 滑动、下拉跟随、箭头翻转在浏览器面板里实测；「点阵不听鼠标」测试临时加监听后变红，已还原。
- 截图：`docs/design/v4/首页-1440x900-2026-12-18.png`、`docs/design/v4/首页-1440x780-2026-12-18.png`、`docs/design/v4/首页-悬停分享-2026-12-18.png`（无界面 Chrome 按真实时间等 5 秒后截）。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：PRD 4.1 首页「我的常用」「最近上新」两块本轮没做，滚动带以后换成 Prompt 卡片时接「最近上新」；分享、知识、发现三页是占位。观感未验收，没登记已定内容（trainee-hub 没有 DECIDED.md）。
- 本轮新坑：无。

## v4 阶段 0 · Skill 上传即用（后端）（2026-12-18，Claude，常浩回复「skill不用这么复杂，就是上传就能用就行，不用审」；已合并 PR #111 → ff4748b，无需发布）

- 时间：开工 `2026-12-18 21:22`。来由：#109 审查指出 PRD 阶段 0 含 Skill 上传（转 #110）；PRD 原规定 Skill 要扫描才能上架和下载，而规则清单定在阶段 1，阶段 0 的 Skill 只能停在草稿。问常浩后，常浩定：Skill 上传就能用、不用审。
- 改了哪些文件：`docs/PRD-v4.0.md`（开头加修订记录；第 3、4、5.1、5.6、6、8、10、11 节删掉 Skill 扫描、三档、管理者放行，Skill 效果样例改选填）；`AGENTS.md`（v4 AI 功能清单删掉「Skill 扫描里的语义判断」）；`server/migrations/0010_v4_skill_package.sql`（版本加 `package` 等四列，正文非空改由应用层按类型检查）；`server/src/v4/skillPackage.ts`（文件包校验、下载响应头）；`server/src/v4/resources.ts`（版本内容和类型对得上、Skill 上架不要效果样例、`downloadPackage`）；`server/src/v4/resourceRoutes.ts`（收 skill、`POST /api/v4/resources/:id/download`、带包请求 15 MB 上限）；`server/src/v4/skills.test.ts`（9 条）；`server/src/v4/resources.test.ts`（一条旧断言改名）。
- 代你定：Skill 上传只收 ZIP、最大 10 MB；服务端只查 ZIP 目录结构是否完整（目录尾、目录条目、文件头位置），不解压、不读文件内容；同时最多 3 个带文件包的请求，满了回 503；下载用 POST（GET 会被别的网站一个链接触发、凭空多记下载）；包名只留文件名；上传后仍是草稿，所有者点发布（前端可做成「上传并发布」一步）｜因为：你说「上传就能用」，这几条只管存取安全，不加审核｜撤回：说一声改｜证据：skills.test.ts。
- 测试：见 PR 正文（`npm test` 原样结果）。
- 验证：先写测试，9 条里 6 条失败，再实现到全过。审查第 1 轮返修（TH111-P1-01 损坏 ZIP、P1-02 四列约束漏 size 为空）：测试先红（坏包放行、16 种组合放进 [0,11,15]、编码、503 共 4 条失败），修后 15 条全过；测试里造的 ZIP 用 Python zipfile 和 unzip -t 验过；两条下载并发测试临时去掉 share 锁后都失败，已还原。
- 截图：无界面改动。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：PRD 第 5.1 节功能 04（拖进去自动读 `SKILL.md` 生成上架信息）仍在阶段 1。
- 本轮新坑：无。

## v4 阶段 0 · Prompt 资源库（后端）（2026-12-18，Claude，常浩回复「开始」开阶段 0 后端；已合并 PR #109 → 34bd9f9，无需发布）

- 时间：开工 `2026-12-18 18:19`。来由：PRD v4.0 阶段 0「资源和版本、Prompt 粘贴上传、浏览、详情、复制、收藏、最小管理下架」（#107），叠在飞书登录（#106）之上。
- 改了哪些文件：`server/migrations/0009_v4_resource.sql`（`resource`、`resource_version`、`resource_favorite`、`resource_use`、`resource_event`；用途标签只收 PRD 第 2 节八个、最多三个）；`server/src/v4/resources.ts`（可见性、权限、状态流转、版本、取用、收藏、我的常用）；`server/src/v4/resourceRoutes.ts`（路径与请求体校验）；`server/src/v4/router.ts`（登录后交给资源库）；`server/src/v4/resources.test.ts`（17 条）。
- 接口：`GET/POST /api/v4/resources`、`GET /api/v4/resources/mine`、`GET /api/v4/home/latest`、`GET /api/v4/me/common`、`GET /api/v4/resources/:id`、`GET /api/v4/resources/:id/versions/:no`、`POST /api/v4/resources/:id/{versions,edit,publish,unpublish,restore,use}`、`PUT/DELETE /api/v4/favorites/:id`。
- 测试：见 PR 正文（`npm test` 原样结果）。
- 验证：先写测试跑出 12 条失败，再写实现到 13 条全过。
- 第 1 轮审查（ChatGPT，返修）：P1 取用没放进事务（刚下架还能取走、版本记录可能错配）→ 取用和收藏改成同一事务里 share 锁资源行、判可见、读版本、写记录；P2-01 当前版本和取用记录改联合外键，版本只能属于自己的资源；P2-02 Skill 上传转 #110。先补 4 条测试跑出红再修，17 条全过。
- 第 2 轮审查（ChatGPT，通过，受审 `7163650`）：P2-03 并发测试用固定等待可能假通过 → 合并前补改：改为轮询 `pg_blocking_pids` 确认请求已卡在锁上再放行；临时去掉取用、收藏的锁，3 条并发测试失败，已还原（补改未复审，见 PR 正文）。
- 截图：无界面改动。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：Skill 上传明确拒绝，转 #110（PRD 阶段 0 含「Skill 上传先不自动解析」，本单没做，阶段 0 要等 #110 做完才算齐）；「原作者撤下、只有本人能恢复」（PRD 5.6，飞书收录才有原作者）没做，到阶段 4 再加；变量表单（功能 01）、帮到我了（功能 07）属阶段 1。
- 本轮新坑：无。

## v4 阶段 0 · 成员与飞书扫码登录（后端）（2026-12-18，Claude，常浩回复「开始」开阶段 0 后端；已合并 PR #108 → 045b5af，无需发布）

- 时间：开工 `2026-12-18 18:13`。来由：PRD v4.0 阶段 0「地基」第一块；常浩同意先做不涉及界面的后端（#106）。
- 改了哪些文件：`server/migrations/0008_v4_member.sql`（新建 `member`、`login_attempt`、`member_session`，v4.0 成员独立于 v3.0 的 `app_user`）；`server/src/v4/feishu.ts`（飞书授权页地址、换令牌、读用户信息，凭据只从环境变量读）；`server/src/v4/session.ts`（一次性 state 与 PKCE、成员建档、会话，库里只存哈希）；`server/src/v4/router.ts`（`/api/v4/auth/feishu/start`、`callback`、`/api/v4/auth/logout`、`/api/v4/me`）；`server/src/http.ts`（回 JSON、读请求体、读 cookie 三个小工具给 v4 用；`app.ts` 里原有的同名函数没挪，推送前检查要求无测试保护的文件只做最小改动）；`server/src/app.ts`（只加 `/api/v4/*` 入口和可注入的飞书客户端，12 行）；`server/src/v4/login.test.ts`（32 条）；`docs/飞书登录.md`；`AGENTS.md` 导航表加一行。
- 测试：见 PR 正文（`npm test` 原样结果）。
- 验证：替身飞书跑完整流程；临时改坏企业校验、去掉 state 一次性限制，各让 1 条测试变红，已还原。
- 第 1 轮审查（ChatGPT，返修）：P1 登录回调没绑定发起的浏览器（登录 CSRF）→ 加浏览器绑定 cookie `th_login`，state 与绑定都对上才用掉；先补攻击测试跑出红再修，临时去掉比对时 3 条攻击测试变红，已还原。P2 中间态清理、飞书 HTTP 状态单独检查、存储说明更正，一并改了。
- 第 2 轮审查（ChatGPT，返修）：P1 同名 cookie 注入（兄弟子域写 Domain cookie 混进绑定）→ https 时绑定和会话 cookie 都用 `__Host-` 前缀，同名 cookie 出现不止一次一律当作没有，回调地址非本机必须 https；同一问题在会话 cookie 上也存在，一并修了。先补测试跑出 6 条红再修；临时改回「取第一个同名 cookie」时 3 条测试变红，已还原。
- 第 3 轮审查（ChatGPT，通过，受审 `d76218e`）：P2-04 飞书配置丢了时登出读错 cookie 名、吊销不了 `__Host-` 会话 → 合并前补改：登出时两种名字都吊销、都清（补改未复审，见 PR 正文）。真实飞书没有联调：需要常浩建好飞书应用并给出环境变量（docs/飞书登录.md）。
- 截图：无界面改动。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：v4.0 的演示登录（不经飞书的开发用身份）没做，界面开工前再加；会话没有续期，30 天到期要重新扫码。
- 本轮新坑：无。

## PRD v4.0 转正：重新定位为团队 AI 资源分享平台（2026-12-18，Claude，常浩回复「确认prd」；已提交，PR 待合并，无需发布）

- 时间：开工 `2026-12-18 17:55`。来由：常浩 2026-12-18 在 Claude 会话里给出最终产品定位和六个想做的功能，要求先明确骨架和产品 PRD、不进开发和 UI；草案经他回复「确认prd」，同时要求开始做 UI 前先停下问他、由他确认整体风格基调（#104）。
- 改了哪些文件：`docs/PRD-v4.0.md`（新建：定位、四页结构、核心对象、六个功能定义、登录权限与最小管理、使用口径、六阶段开发顺序、不做什么、待定项、AI 接入表）；`docs/PRD.md`、`docs/PRD-v3.0-总纲.md`（文首加一行：方向已被 v4.0 取代，只说明现有代码）；`AGENTS.md`（入口描述改为 v4.0 定位，「改需求」指向 v4.0，新增「做 v4.0 的界面：先停下问常浩风格基调」一行，原「做界面」改名「改现有（v3.0）界面」）；`CURRENT.md`（阶段目标、更新、v4.0 主线和本节）。
- 测试：见 PR 正文（`npm test` 原样结果）。
- 验证：只改文档。PRD v4.0 里引用的外部事实 2026-12-18 读取核对过：Agent Skills 规范必填 `name`、`description`；Open WebUI 的 `{{名称 | textarea}}` 变量写法；aihot.news 的 JSON 接口（`/api/v1/items`、`/api/v1/dailies/latest`、`/api/v1/hot-topics`，以 `openapi-v1.json` 为准；`/api/v1/agent/*` 返回 Markdown，不用于同步）、组织内部免费使用并保留接口返回的来源信息、每分钟约 60 次限流与每小时 150 次暂停两条限额。第 1 轮 ChatGPT 审查（返修，P1 3、P2 5）已全部按台账处理。第 2 轮（返修，P1 1、P2 3）已按台账处理：AGENTS「AI 接入」拆成 v4.0 需求和 v3.0 现状两部分；Skill 扫描补破坏性、越权、混淆操作的拦截和上传包安全；资源加「草稿」状态、所有者和可见范围。第 3 轮通过（受审版本 `dd012a3`）；通过后顺手补了两条 P2：Skill 取用要求扫描完成且结果允许（草稿也一样），原作者「先发布、后通知」、可撤下且只有本人能恢复，并把「发布前是否先征得原作者同意」列进第 10 节待常浩定。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：草案里原写「确认后两份旧文档转入 `docs/history/`」，实际没有归档，因为 `web/src/data/aiAccess.test.ts` 按 `docs/PRD.md` 第 14、15 节核对现有代码，现在归档会让测试失效；改为代码按 v4.0 阶段 0 改造时一并归档（代你定，撤回：把两份文件移到 `docs/history/` 并改测试）。本仓库没有 `docs/DECIDED.md`，本次确认只记在 PRD v4.0 文首和本节。v3.0 的页面 issue 没有处置。github-tidings 取消登录是那个仓库的事，没做。
- 本轮新坑：无。

## #97 多维表格项目导入（导入代码与映射草案，从 #70 拆出）合并（2026-12-07，Claude 调度、Codex 写，协调会话转达的收口任务；已合并 PR #87 → e7a9860、无需发布）

- 时间：开工 `2026-12-07 15:15`。来由：12-01 Codex 写好、停在送审前的 PR #87，按工程流程变基、送审、返修后交合并执行器。
- 改了哪些文件：`server/src/import/bitable-projects.ts`（从本地导出的 JSON 预览并一次性导入「工作项目 → 项目」「任务事项 → 里程碑」，单事务、幂等、提交前对账）；`server/migrations/0006_import.sql`（事件来源加 import、新表 import_ref）；`docs/导入/多维表格项目映射.md`（映射草案与 3 个待常浩确认的问题）；`server/src/testdb.ts`、`server/src/seed.ts`、`scripts/db.mjs`、`scripts/db-env.mjs`（导入、清库、清测试库三道闸改为核对实际连上的库和本机实例身份号）；对应测试与虚构数据。
- 测试：`npm test` 原样结果：vitest `Tests  191 passed (191)`，后端 `ℹ pass 187` / `ℹ fail 0`，`tests/*.test.mjs` `ℹ pass 5` / `ℹ fail 0`；`npm run typecheck` 通过；合并后 main 上 CI `test` 通过。
- 验证：本机测试库（127.0.0.1:5433）跑全量；ChatGPT 工程审查 4 轮通过（审查链 r1a24f623a5c10，受审 9a6ce21，之后只补改一句注释和文档）。
- 截图：无界面改动。
- 发布与回读：无需发布；主目录检出的是 feat/ui-prototype，只用 `git fetch origin main:main` 更新了 main。
- 与授权不一致之处、遗留问题、范围外发现：行为变化——后端测试清空测试库、`npm run db:seed` 清库、导入写库，现在都要求本机 db.env 里有实例身份号（跑过 `npm run db:up` 就有）。真实导入留在 #70，执行前要常浩定映射文档里 3 个问题（已写在 #70 评论）。#88（#98 成果 GitHub 链接与日志链接）还没合：4 处原有测试改动要另一家模型审，`change-review` 在 Claude 会话里把作者认成 Claude、拒绝交 Claude 审，卡着。
- 本轮新坑：无。

## 返修 #17（PR #90 复审意见）：补齐按接入方吊销事务锁、C26 查询前来源授权与一次性密钥交付串行化（2026-12-02，Antigravity，按审查方 codex 的 3 条意见返修 PR #90；已提交到 `paios/night-2026-12-01-trainee-hub-17`、PR #90 待合并、无需发布）

- 时间：开工 `2026-12-02 08:41`。来由：按审查方 codex 对 PR #90 的 3 条修改意见返修：按接入方吊销与并发轮换共享事务锁、C26 在查询答疑记录前完成调用来源授权防止 403/404 存在性探测、前端一次性密钥交付与密钥变更串行化并按交付编号精确清除。
- 改了哪些文件：`server/src/bot.ts`（抽共用 `lockBotClientKey` 事务级咨询锁，`revokeBotKey` 与 `issueBotKey` 在更新前取得同一把按接入方事务锁，确保并发轮换与按接入方吊销严格串行化、不会返回 200 却残留新密钥）；`server/src/commands/index.ts`（`runCommand` 在调用 `handler` 查询业务表前先做粗粒度命令与调用来源 `authorize`，非机器人直接在事务外拦截，机器人在 `verifyBotInTx` 后立即校验，使网页登录者对不存在的答疑记录调用 C26 也返回 403 而非 404）；`web/src/pages/Admin.tsx`（`AIAccess` 以同步互斥 ref + `busyKeys` 状态串行化同一接入方的复制/下载/清除与签发/轮换/吊销并禁用相关按钮，一次性交付缓存绑定递增交付编号、仅清除本次交付对应的密钥，并在卸载后阻止晚到回调写状态）；`server/src/bot.test.ts`（补测按接入方吊销与并发轮换的锁屏障及真实并发回归、网页登录者及缺权限机器人对不存在记录调用 C26 返回 403）；`web/src/pages/AIAccess.test.tsx`（补测延迟剪贴板操作期间的交付/轮换/吊销串行锁定与防重复交付）；本文件。
- 测试：`npm run typecheck` 通过；`npm test` 原样结果：vitest `Test Files  17 passed (17)`、`Tests  191 passed (191)`，后端 `ℹ tests 164` / `ℹ pass 164` / `ℹ fail 0`，交接格式 `ℹ tests 2` / `ℹ pass 2` / `ℹ fail 0`；`npm run build` 通过（`✓ built in 724ms`）；共用规则检查 `通用规则检查通过`。
- 验证：本机 PostgreSQL 测试库（127.0.0.1:5433）跑全量前后端测试与 vitest 组件测试，核对 3 条审查意见均有对应自动化回归测试覆盖并通过。
- 截图：无。
- 发布与回读：未发布（无需发布）。
- 与授权不一致之处、遗留问题、范围外发现：同类核查了 `server/src/bot.ts` 其余 `bot_client` 写操作（仅 `issueBotKey` 与 `revokeBotKey` 变更密钥生命周期，均已共享 `lockBotClientKey`）、`server/src/commands/index.ts` 全部业务命令均已前置命令级与来源级授权、`web/src/pages/Admin.tsx` 其余位置无一次性密钥交付与 `writeClipboard` 调用。
- 本轮新坑：无。

## 返修 #17（PR #90 审查意见）：去除密钥明文渲染、轮换继承权限、吊销并发提示与回执强制尝试匹配（2026-12-02，Antigravity，按审查方 codex 的 4 条意见返修 PR #90 并变基到最新 `origin/main`；已提交到 `paios/night-2026-12-01-trainee-hub-17`、PR #90 待合并、无需发布）

- 时间：开工 `2026-12-02 08:23`。来由：变基 PR #90 到最新 `origin/main`（`69090cb`），并按审查方 codex 提出的 4 项修改意见返修：去掉页面 `CopyBox` 明文密钥渲染、轮换省略 `scopes` 默认继承旧密钥权限、并发轮换下吊销不误报成功、同 `externalRef` 重试时强制匹配 `attemptReceiptId`。
- 改了哪些文件：`web/src/pages/Admin.tsx`（去除 `CopyBox` 明文密钥渲染，改为优先一次性写入剪贴板、剪贴板不可用时仅在内存 ref 中提供一次性复制/下载交付按钮且页面 DOM 绝不出现明文，只显示「已配置 / 未配置」状态；`handleRevoke` 在 `revokedCount === 0` 且回读仍有生效密钥时刷新状态与勾选权限、弹出 `role="alert"` 提示密钥已在其他会话被轮换并要求重新确认当前密钥）；`server/src/bot.ts`（`issueBotKey` 轮换时省略 `scopes`/`name`/`memberIds` 默认继承当前生效密钥，不再将受限密钥升级为三项全权限）；`server/src/commands/qa.ts`（C26 对 `verified` 及 `sent_unverified` 后的 `failed` 强制要求并匹配当前 `attemptReceiptId`，幂等重放也严格核对 `target_receipt_id`）；`web/src/pages/AIAccess.test.tsx`、`server/src/bot.test.ts`（更新与补齐一次性交付不明文渲染、剪贴板不可用下载兜底、并发轮换吊销、只读密钥省略 `scopes` 轮换后仍不能写入、同 `externalRef` 重试迟到回执拦截等回归测试）；`docs/机器人接口.md`、本文件。
- 测试：`npm run typecheck` 通过；`npm test` 原样结果：vitest `Test Files  17 passed (17)`、`Tests  190 passed (190)`，后端 `ℹ tests 163` / `ℹ pass 163` / `ℹ fail 0`，交接格式 `ℹ tests 2` / `ℹ pass 2` / `ℹ fail 0`；`npm run build` 通过（`✓ built in 484ms`）；共用规则检查 `通用规则检查通过`。
- 验证：本机 PostgreSQL 测试库（127.0.0.1:5433）跑全量前后端集成测试与 vitest 组件测试，核对 4 项审查意见均有对应自动化测试覆盖并通过。
- 截图：无。
- 发布与回读：未发布（无需发布）。
- 与授权不一致之处、遗留问题、范围外发现：同类排查了本 PR 涉及的前端组件与后端接口——`Admin.tsx` 其余 `CopyBox` 仅用于公开 AI 资产安装指令、`server/src/bot.ts` 轮换省略 `name`/`memberIds` 一并继承旧值、`C26` 幂等重放同步严格校验 `target_receipt_id`，`C23` 改稿已强制校验 `basedOnVersion`。
- 本轮新坑：无。

## 实现 #17：机器人接口最小版（亚古兽）与首轮审查返修（2026-12-02，Antigravity，夜间任务授权完成 issue #17 及 PR #90 审查修改；已提交到 `paios/night-2026-12-01-trainee-hub-17`、PR #90 待合并、无需发布）

- 时间：开工 `2026-12-02 00:37`，返修 `2026-12-02 03:29`（`date '+%F %H:%M'` 记录）。来由：完成 #17（PRD v2.1 第 14、15.2、15.5 节；v3.0 总纲第 9、12.3 节第二阶段候选），并全部修完 PR #90 第一轮审查（codex）提出的 12 项问题。
- 改了哪些文件：`server/migrations/0007_bot_api.sql`（新建 `bot_client`、`qa_record`、`qa_answer`、`qa_receipt`；`source_url` 与 `qa_receipt.idempotency_key` 非空，`qa_record.current_delivery_receipt_id` 与 `qa_receipt.target_receipt_id` 绑定发送尝试）；`server/src/authorize.ts`（登记 C23/C26、C26 仅限具 `receipts:write` 权限的机器人、`relatedScopes` 统一校验关联对象访问权）；`server/src/commands/kit.ts`、`server/src/commands/index.ts`、`server/src/commands/qa.ts`（事务内复核密钥 `verifyBotInTx`、事件日志写 `visibility: 'owner'`、C23 必填校验 `sourceUrl` 与需改稿 `basedOnVersion`/`basedOnReviewedAt` 绑定、C26 强制去重键与发送尝试绑定）；`server/src/views/growth.ts`（成长时间线按事件可见范围过滤私人答疑事件，防同项目其他管培生看到）；`server/src/bot.ts`、`server/src/app.ts`（非演示模式拒绝 `/bot/v1/*`、事务内 `FOR SHARE` 锁与吊销/轮换串行化、`issueBotKey` 乐观校验 `expectedActiveClientId` 且轮换保留 `memberIds`、上下文移除 `openActions`、`denyBot`/`unauthBot` 统一在 `try` 内 `await`）；`web/src/data/server.ts`、`web/src/data/aiAccess.ts`、`web/src/pages/Admin.tsx`（密钥状态读回前禁用操作不显示「未配置」、区分首次签发与轮换并保留成员范围、答疑按总纲标二期/第二阶段候选）；`docs/PRD.md`、`AGENTS.md`、`docs/机器人接口.md`、`web/src/data/README.md`；`server/src/bot.test.ts`、`server/src/auth.test.ts`、`web/src/data/aiAccess.test.ts`、`web/src/pages/AIAccess.test.tsx`、本文件。
- 测试：`npm run typecheck` 通过；`npm test` 原样结果 vitest `Tests  176 passed (176)`、后端 `ℹ pass 144` / `ℹ fail 0`、交接格式与规则 `ℹ pass 6` / `ℹ fail 0`、`通用规则检查通过`；`npm run build` 通过。
- 验证：本机 PostgreSQL 测试库（127.0.0.1:5433）连库跑全量测试，覆盖非演示门禁、并发吊销行锁串行化、拒绝日志写入故障、关联对象越权留痕、同项目时间线隔离、改稿旧请求晚到、回执旧尝试晚到、网页调 C26 被拒；前端组件与一致性测试覆盖未读回状态禁操作、首次签发/轮换保留成员范围及三处 AI 接入阶段一致。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：迁移编号取 `0007` 以避开开放 PR #88（`0005`）和 #87（`0006`）；`C24` 审核答案与 `C25` 归档审核属 #67；当前 `/bot/v1/*` 依 PRD 2.2 仅在演示模式开放，非演示模式待飞书登录与 R1 对象级权限就绪后放开。
- 本轮新坑：无。

## CI 检出的 agent-kit 升到 #187 合并提交（2026-12-02，Claude，agent-kit#186 会话转来：共用规则检查补了骨架多出的两条；已提交，PR #95 经审查一轮通过、2026-12-02 由合并执行器按策略合并为 `45dd42e`，合并后 main 上 CI 通过、无需发布）

- 时间：开工 `2026-12-02 08:40`。来由：agent-kit#187 已合并（`5a2340a4931c91853db933279e6ea1be3fa8a5a4`），共用规则检查新增「只做电脑版」（本分支新加的窄屏断点、先手机后电脑的类、汉堡菜单、底部标签栏会被拦）和 origin/main 与 HEAD 没共同提交时报 nobase。
- 改了哪些文件：`.github/workflows/ci.yml`（检出 agent-kit 的 ref 从 `c8351074…`（#141）改成 `5a2340a4…`（#187））。来信第 2 条「本仓库检出加 `fetch-depth: 0`」已随 #84 合进 main，不用再改。
- 测试：`npm test` 原样结果见 PR；共用规则检查新版（`5a2340a`）和旧版（`c8351074`）对本分支都输出 `通用规则检查通过`；临时加一行 `@media (max-width: 600px)` 到 `web/src/`，新版报 `通用规则检查未通过：1 处`（只做电脑版），删掉后恢复。
- 验证：本机；CI 以 PR 当前提交为准。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：本仓库暂无点名要手机版的页面，`scripts/hooks.json` 不加 `mobileOk`。
- 本轮新坑：无。

## #49 B 级原型归位按 v3.0 收窄：导航只留第一阶段页面（2026-12-02，Claude，夜间批量任务点名做 #49、开 PR 不合并；已提交到 `paios/night-2026-12-01-trainee-hub-49`、PR 待合并、无需发布）

- 时间：开工 `2026-12-02 01:40`。来由：#49 原范围（B 级页面全部从导航进入、补交接/复盘/案例原型）已被总纲 12.3 和 issue 评论改成「冻结的页面直接不出现，不再做原型」；main 上侧栏和顶栏仍是 v2.1 的全部入口，和总纲第 8 节不一致。
- 改了哪些文件：`web/src/components/Layout.tsx`（侧栏改由 `navGroups` 按总纲第 8 节给出：首页、项目（管培生叫「我的项目」）、我带的人（带教）、成员与带教（管理）；顶栏去掉日程、待办；管培生底部身份块不再链到成长档案；删掉随之没用的待办数、日程数计算）；`web/src/components/Layout.test.tsx`（新增 3 条）；`web/src/pages/Misc.tsx`（占位页：项目列表、项目详情改指 #74、#73，冻结页写「第一阶段不做」，去掉「第 3 步」「关键节点」旧说法）；`web/src/styles/app.css`（删顶栏切面按钮和侧栏「以后」灰显的样式；身份块悬停只对链接生效）；`web/src/data/server.ts`（删只给顶栏计数用的 `TodoView`、`todoCount`）；`web/src/picks.tsx`、`web/src/pages/Home.test.tsx`、`web/src/pages/Milestone.test.tsx`（删顶栏待办数的接口桩）；`docs/页面清单.md`、`web/src/components/README.md`、`docs/PRD.md` 文首对照表（同步导航现状）。
- 测试：`npm test` 原样结果：vitest `Tests  178 passed (178)`，后端 `ℹ pass 130` / `ℹ fail 0`，`node --test tests/*.test.mjs` `ℹ pass 6` / `ℹ fail 0`，`通用规则检查通过`；`npm run typecheck` 无报错。
- 验证：数据库用独立的临时实例（`TRAINEE_HUB_HOME` 指证据目录下的临时目录、端口 25549，跑完已停并删除），没有碰 5433 上的开发库和测试库；演示模式起前后端，用无头 Chromium（替身）1440×900 分别以林夏、周颖登录看首页：林夏侧栏只有首页、我的项目，周颖多出我带的人、成员与带教，两人顶栏都没有日程、待办。
- 截图：`~/Library/Application Support/trainee-hub/evidence/2026-12-02-issue49/trainee.png`、`mentor-admin.png`。
- 发布与回读：未发布（无需发布）。
- 与授权不一致之处、遗留问题、范围外发现：① #49 原来的三条验收标准已被 v3.0 取代，按「冻结页面不出现」做，原型一个没补。② 冻结页面的路由都留着（第二阶段前重切再定去留，删旧代码归 #50）。③ 还会从可见页面点进冻结页面的地方没动：带教和管理员首页（第 4 页 #46 整页重做）、成员与带教页的二级标签（PR #92 正在改同一行，避免冲突）。④ 工作日日历、AI 与接入按总纲第 8 节属第二阶段，侧栏不再显示，只能从地址进入；PR #89、#90 正在做这两页，到时要加回入口。AGENTS.md「AI 接入」一节写的「界面在管理区『AI 与接入』页」仍成立（路由还在），没改。⑤ 挑版页独立入口 `picks.tsx` 用的是同一个侧栏，重新构建时侧栏会变成新导航；已发布的挑版 Artifact 没重发，不受影响。⑥ 收尾停开发服务时用了 `pkill -f "node scripts/dev.mjs"`（全局坑 G-32），开工前 5320、5325 端口空闲，应没有别的会话在跑同一命令。
- 本轮新坑：无。

## 规则检查改用 agent-kit 共用实现（#83，2026-11-30，Claude，agent-kit 深度梳理批阅单第 8 项，常浩 2026-11-27 批；已提交，PR #84 于 2026-12-02 经合并执行器按策略合并为 `d1b1006`、无需发布）

- 时间：开工 `2026-11-30 11:25`（本轮接手变基与收尾；最初的改动在 11-28、11-29）。来由：规则检查只在 agent-kit `git-hooks/` 留一份，本仓库不再留副本。
- 改了哪些文件：`.github/workflows/ci.yml`（检出 agent-kit 合并提交 `c8351074dfab12a2781d45f4f6f7f79cea97ad88` 跑共用规则检查，跑完删掉；12-02 审查第 1 轮 TH84-P2-01：本仓库检出改为 `fetch-depth: 0`，规则检查前先 `git rev-parse --verify origin/main`，原来的浅克隆里没有 origin/main，「大改动」一条会静默跳过）；`scripts/hooks.json`（本仓库的扫描目录和依赖白名单）；删 `scripts/check-rules.mjs`、`tests/check-rules.test.mjs`；`package.json`（`npm test` 不再跑规则检查）；`server/src/index.ts`（`listen` 行补注释）；`AGENTS.md`、`docs/LESSONS.md`、`web/src/data/README.md`（指向旧脚本的说法改成共用实现）。
- 测试：变基到 `a5234b8` 后 `npm test` 原样结果 vitest `Tests  175 passed (175)`、后端 `ℹ pass 130` / `ℹ fail 0`、交接格式 `ℹ pass 2` / `ℹ fail 0`；共用规则检查（`c8351074`）`通用规则检查通过`；`npm run typecheck` 退出码 0。
- 验证：本机测试库与 CI；CI 以 PR 当前提交为准。「大改动」一条本机三种情况（共用实现 `c8351074`，本分支加 100 个新文件）：完整历史、没有对照节 → `通用规则检查未通过：1 处`、退出码 1；补上「## 改前改后功能对照」→ `通用规则检查通过`；`--depth 1` 浅克隆（同 CI 原来的检出）→ `git rev-parse --verify origin/main` 报 `fatal: Needed a single revision`，规则检查照样「通过」，即原来的缺口。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：改了 `.github/`；2026-12-02 起改 CI 工作流不再算合并执行器的例外（agent-kit《工程流程》第 5 节），审查第 2 轮通过后交执行器合并。合并后 main 上的 CI（push 触发）`git rev-parse --verify origin/main` 得到 `d1b1006`、`通用规则检查通过`。
- 本轮新坑：无。

## 返修 #21（PR #89 第 2 轮审查）：修复日程页条件返回后的 React hooks 顺序并补组件回归测试（2026-12-02，Antigravity，按审查方 claude 意见返修 PR #89；已提交到 `paios/night-2026-12-01-trainee-hub-21`、PR 待合并、无需发布）

- 时间：开工 `2026-12-02 03:50`。来由：按 PR #89 第二轮独立审查（claude）的 2 项 React hooks 违规意见返修。
- 改了哪些文件：
  - `web/src/pages/Schedule.tsx`：将 `ScheduleWeek` 中的 `useState(nextStationWorkdays)` 与 `useEffect` 挪到 `if (!w)` 提前返回之前（无权限或无下一站时在 effect 内清空并返回）；将 `ScheduleRotation` 中的 `useState(nextSwitchWorkdays)` 与 `useEffect` 挪到 `if (!hasPeriods)` 提前返回之前，并在顶部按需计算 `nextSwitch`，避免身份切换或排期空/非空切换时触发 React hooks 数量不匹配崩溃。
  - `web/src/pages/WorkdayCalendar.test.tsx`：给测试桩补 `POST /api/demo/login` 并在 `afterEach` 清理 `localStorage`；新增 3 条回归测试覆盖「我的本周」管培生 ↔ 带教/管理员双向原地切换身份不崩溃，以及「轮岗排期」排期数据空 ↔ 非空切换不崩溃且正常触发服务端推算。
  - `CURRENT.md`：顶部补记本轮交接。
- 测试：`npm test` 原样结果：vitest `Test Files  16 passed (16)`、`Tests  184 passed (184)`；后端 `ℹ pass 147` / `ℹ fail 0`；交接格式与规则检查 `ℹ pass 6` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 通过；`npm run build` 通过（`✓ built in 342ms`）。
- 验证：本机隔离测试库（`127.0.0.1:5433` `trainee_hub_test`）跑全量前后端测试、类型检查与构建；前端 vitest + jsdom 覆盖身份双向切换与排期空/非空切换。
- 截图：无（未开启浏览器预览）。
- 发布与回读：未发布（无需发布）。
- 与授权不一致之处、遗留问题、范围外发现：同类排查了本 PR 改动的全部前端组件（`web/src/pages/Schedule.tsx`、`web/src/pages/Growth.tsx`、`web/src/pages/Admin.tsx` 中的 `HandoffPage`、`StationDrawer`、`WorkdayCalendar` 等全部 hooks 调用），确认其余 hooks 均位于组件顶部提前返回之前。
- 本轮新坑：无。

## 返修 #21（PR #89）：统一服务端工作日推算、修复切月旧数据与编辑复活、强制时区并保留换站日标记（2026-12-02，Antigravity，续做 PR #89 审查意见；已提交到 `paios/night-2026-12-01-trainee-hub-21`、PR 待合并、无需发布）

- 时间：开工 `2026-12-02 03:29`。来由：按 PR #89 第一轮独立审查（codex）的 5 项必改意见返修。
- 改了哪些文件：
  - `server/src/workday.ts`、`server/src/workday.test.ts`：`parseIso` 新增 `isValidIsoWithTz` 校验，要求时刻带显式时区（`Z` 或 `±HH:MM`）且为合法公历日期，消除无时区字符串按部署机器时区解释的偏差；补 `UTC` / `America/Los_Angeles` / `Asia/Shanghai` 子进程跨时区测试。
  - `server/src/workdayCalendar.ts`、`server/src/app.ts`、`server/src/workdayCalendar.test.ts`：`PUT /api/workday-calendar/:date` 改为 `updateWorkdayCalendarEntry`，只更新现存记录，目标不存在或已被另一标签页删除时返回 404 且不写库不写事件；新增 `POST /api/workday-calendar/calculate` 统一服务端推算接口（支持 `addWorkdays` / `shiftWorkdays` / `workdaysBetween` / `rollToWorkday` / `isWorkday`），按数据库最新日历实时推算并补回归与复算集成测试。
  - `web/src/data/server.ts`、`web/src/data/api.ts`、`web/src/data/README.md`、`web/src/pages/Admin.tsx`、`web/src/pages/Growth.tsx`、`web/src/pages/Schedule.tsx`、`web/src/pages/WorkdayCalendar.test.tsx`：前端新增 `calculateWorkday` 与 `fetchHandoverDueAt`；管理页「按当前日历推算」、排期调整抽屉、交接要点页（`HandoffPage`）及日程换站倒计时统一调用 `/api/workday-calendar/calculate`（无后端原型单测回退本地计算）；工作日日历页严格校验返回月份与所选月份一致，读取中或读取失败时不显示上月记录并禁用添加/编辑/删除与日历格点击；保留管理员视角的月历换站日标记与图例；补齐 6 项前端集成/回归测试（含新增 2026-11-27 假期后交接要点页复算为 11.30）。
- 测试：`npm test` 原样结果：vitest `Test Files  16 passed (16)`、`Tests  181 passed (181)`；后端 `ℹ pass 147` / `ℹ fail 0`；交接格式与规则检查 `ℹ pass 6` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 通过；`npm run build` 通过（`✓ built in 334ms`）。
- 验证：本机隔离测试库（`127.0.0.1:5433` `trainee_hub_test`）跑全量前后端测试与跨时区子进程测试；前端 vitest + jsdom 覆盖新增 11-27 假期后交接页复算、切月失败/加载中禁用、旧表单编辑 404、管理员换站日标记与非管理员隐藏。
- 截图：无（未开启浏览器预览）。
- 发布与回读：未发布（无需发布）。
- 与授权不一致之处、遗留问题、范围外发现：同类排查了 `server/src/commands/kit.ts`（已强制显式时区）及前端调用 `workdayCalendar()` / `workdaysBetween` 的业务页面（一并接入 `AdjustDrawer`、`HandoffPage`、`Schedule.tsx` 倒计时）；前端内存规则引擎 `web/src/data/rules.ts`、`actions.ts` 属同步 B 级原型数据层，未越界重构。
- 本轮新坑：无。

## 完成 #21：工作日日历后端持久化、推算工具与管理页接通（2026-12-02，Antigravity，夜间任务授权完成 issue #21 并开 PR；已提交到 `paios/night-2026-12-01-trainee-hub-21`、PR 待合并、无需发布）

- 时间：开工 `2026-12-02 00:37`（`date '+%F %H:%M'` 记录）。来由：完成 GitHub issue #21「工作日日历」，为后续截止规则与顺延提供服务端真数据与统一北京时间工作日推算。
- 改了哪些文件：`server/migrations/0005_workday_calendar.sql`（新建 `workday_calendar` 表：`date` 主键保证同一天只有一条、`is_workday`、`name` 非空、`is_sample` 示例标记及维护留痕）；`server/src/workday.ts`（新建服务端北京时间工作日推算工具 `isWorkday` / `shiftWorkdays` / `addWorkdays` / `rollToWorkday` / `workdaysBetween`、`isValidYmd` / `isValidMonth`、数据库实时推算辅助及 2026 Q4–2027 年初示例数据常量）；`server/src/seed.ts`（`seedDemo` 写入标明 `is_sample = true` 的示例假期与调休数据）；`server/src/authorize.ts`（统一授权入口新增 `kind: 'admin'` 管理员写权限判断，普通带教与管培生均 403）；`server/src/workdayCalendar.ts` 与 `server/src/app.ts`（新增 `/api/workday-calendar` 按月/按范围读取与管理员增删改接口，写操作入 `event_log`、不自动改动已落成任务/里程碑截止）；`server/src/workday.test.ts` 与 `server/src/workdayCalendar.test.ts`（覆盖跨周末、跨国庆、调休周末、负偏移、北京时间零点边界、表约束、权限矩阵与日历改动生效边界）；`web/src/data/server.ts`、`web/src/data/README.md`、`web/src/pages/Admin.tsx`、`web/src/pages/WorkdayCalendar.test.tsx`（`/admin/calendar` 接真实后端，支持按月查看、快捷跳转、示例标记与管理员抽屉增删改，非管理员只读查看）。
- 测试：`npm test` 原样结果：vitest `Test Files  16 passed (16)` `Tests  177 passed (177)`；后端 `ℹ pass 145` / `ℹ fail 0`；交接格式与规则检查 `ℹ pass 6` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 通过；`npm run build` 通过（`✓ built in 382ms`）。
- 验证：本机隔离测试库（`127.0.0.1:5433` `trainee_hub_test`）跑全量前后端测试与构建；前端页面经 vitest + jsdom 测试管理员增删改与非管理员只读。
- 截图：无（按 V3 柔光既有组件改造原 `/admin/calendar` 页，未开启浏览器预览）。
- 发布与回读：未发布（无需发布）。
- 与授权不一致之处、遗留问题、范围外发现：① PRD v2.1/v3.0 未给工作日日历分配 Cxx 命令号，因此新增 `/api/workday-calendar` REST 接口并在 `authorize.ts` 新增 `kind: 'admin'`，保留既有 20 条命令与骨架测试不冲突；② 同类搜索检查了 `web/src/lib/workday.ts`、`server/src/commands/growth.ts` 与所有 `workdayCalendar` 引用，前端其余 B 级原型页仍读内存示例数据，本次不越界改动，`growth.ts` 日期校验属安全审计 L01 待常浩定，本次未动。
- 本轮新坑：无。

## 修 #85：首页「本周」测试不再随今天是哪天变（2026-11-30，Claude，agent-kit 深度梳理第 8 项会话派来，任务点名修 #85 并合并；已提交到 `claude/85-week-test-dates`、PR 待合并、无需发布）

- 时间：开工 `2026-11-30 10:20`。来由：11-30 起 main 上 `views.test.ts`「管培生首页 v3.0」失败（种子 ms-1-2 截止 `2026-12-04` 落进本周），挡住所有 PR 的 CI，包括 #84。
- 改了哪些文件：`server/src/views/views.test.ts`（ms-1-1 照旧放本周三；林夏其他里程碑、本周截止的任务、最晚开放的任务一律挪到下周三；离北京时间零点不到 1 分钟先等过零点，免得中途跨天跨周）；`server/src/commands/growth.test.ts`（审查第 1 轮查出：C17 反例里写死的 `2030-01-01` 到 2030 年会失效、`2026-11-01` 在那天之前跑会失效，改成按今天加减天数）；`docs/LESSONS.md`（新增 L-07）。种子没改：日期是演示故事的一部分，按 `DEMO_TODAY` 写的。
- 测试：`npm test` 原样结果 vitest `Tests  175 passed (175)`、后端 `ℹ pass 130` / `ℹ fail 0`、交接格式与规则检查通过；`npm run typecheck` 通过。
- 验证：本机开发库（127.0.0.1:5433 测试库）跑全量；没法把数据库时钟拨到以后的日期实测，改法按构造保证任何一天都只剩 ms-1-1 在本周。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：同类搜了全部后端测试里写死的日期；第一遍漏了 `growth.test.ts` 的两处（ChatGPT 审查查出，已一并改），其余都是命令入参或建表数据，断言按 `now()` 算，不随今天变。
- 本轮新坑：L-07。

## PR #61（#44 挑版）并入最新 main，挑版页样式定格（2026-11-20，Claude，常浩清 PR 积压时回「你继续做就行了」；已提交到 `claude/44-layout-picks`、PR #61 待合并、无需发布）

- 时间：开工 `2026-11-20 11:07`（收尾时记录，实际约早 40 分钟开工）。来由：PR #61 自 11-14 起和 main 有冲突一直没合；总纲 12.3 定了它的去向（项目详情 B 版第一阶段就用、首页由新页面取代并沿用 B′ 的卡片和视觉、成长档案留到第三阶段），main 的页面清单第 2 页写着「版式用 #44 选定的 B 版」，但这份选定记录和参考实现只在未合并的分支上。
- 改了哪些文件：合并 main 进分支，冲突两处：`CURRENT.md`（以 main 为底，把本分支 11-14 的两节插回 #43 那一节之前）、`web/src/pages/Home.tsx`（取 main）。`web/src/pages/dev/picksFrozenCss.ts`（新增：挑版页用的首页、成长档案页样式，定格在 `e7aa9e0` 的版本）；`web/src/pages/dev/Picks.tsx`（改从这个文件取样式，不再从 `Home.tsx`、`Team.tsx` 引入）；`web/src/pages/Home.tsx`、`web/src/pages/Team.tsx`（撤掉本分支加的 `export const CSS`，和 main 完全一致）；`docs/页面清单.md`（「关键页版式（#44 选定）」一节补上 v3.0 之后这张表怎么用，去掉「等附录 A 强调块确认」的旧说法）。
- 测试：`npm test` 原样结果：vitest `Tests  175 passed (175)`，后端 `ℹ pass 130` / `ℹ fail 0`，`node --test tests/*.test.mjs` `ℹ pass 6` / `ℹ fail 0`；`npm run typecheck` 无报错。
- 验证：数据库用独立的临时实例（`TRAINEE_HUB_HOME` 指临时目录、端口 5467，跑完已停并删除），没有碰 5433 上的开发库和测试库。挑版页合并前后对照：`npx vite build --config vite.picks.config.ts` 各构建一份（合并前 `e7aa9e0`、合并后本分支），本机静态服务打开，1440×900，四个页面 × 四个版本 × 五种状态共 80 个组合，逐个比对页面上每个元素的位置和尺寸。只并入 main、不做定格时，管培生首页 A、B、C 三版 15 个组合全部变了（借用的首页样式在第 5 页重做时改过）；定格后 80 个组合全部一致。
- 截图：只在会话里看过合并后的项目详情 B 版和管培生首页 B 版，未保存。
- 发布与回读：未发布（无需发布）。挑版页的 Artifact https://claude.ai/artifact/Hiow43UWGnUhCMmgDhEfzz 没有重新发布，仍是 11-14 的版本 3。
- 与授权不一致之处、遗留问题、范围外发现：① 「定格样式」是我加的，原 PR 没有；不做的话合并后挑版页里已选定的首页版式会走样。② PR 正文仍写 `Part of #44`，没有改成自动关闭；#44 剩下的「附录 A 强调块」一条已被总纲第 8 节取代，要不要关 #44 由常浩定。③ 项目还没有 `docs/DECIDED.md`（已定内容登记表），#44 的选定目前只登记在页面清单里。④ `.claude/worktrees/73-project-detail` 有别的会话在做第 2 页，本次没有动它；合并后它要解 `CURRENT.md` 的冲突。
- 本轮新坑：无。

## 安全审计 PR #72 按独立审查返修并变基（2026-11-20，Claude，常浩清 PR 积压时回「你来修」；已提交到 `codex/audit-fix-1118`、PR #72 待合并、无需发布）

- 时间：开工 `2026-11-20 06:44`（取证据目录的创建时间）。来由：11-20 独立审查结论「修完再合」：和 main 有 2 处冲突；变基后 H02「失败恢复重置前的数据」不覆盖 main 后来加的演示故事。
- 改了哪些文件：`server/src/seed.ts`（新增 `seedAll`：`npm run db:seed` 分两段，重置失败报「库里的数据没有变」，演示故事失败报「示例数据已重置、故事没写完、重跑即可」；入口改用它）；`server/src/reset-security.test.ts`（造故障连接池的写法提成 `failing`，补 2 条用例）；`server/src/permissions-security.test.ts`（标题不再写死「19 条命令」）；`.github/workflows/ci.yml` 不再改（main 已自己固定 ubuntu-24.04，本 PR 那次改动变基后为空）；本节。
- 测试：`npm test` 原样结果：vitest `Tests  103 passed (103)`，后端 `ℹ pass 130` / `ℹ fail 0`，`node --test tests/*.test.mjs` `ℹ pass 6` / `ℹ fail 0`，`通用规则检查通过`；`npm run typecheck` 无报错。
- 验证：数据库用独立的临时实例（`TRAINEE_HUB_HOME` 指临时目录、端口 25473），没有碰本机开发库和测试库；日志在 `~/Library/Application Support/trainee-hub/evidence/2026-11-20-pr72-fix/`。
- 截图：无（无界面改动）。
- 发布与回读：未发布（无需发布）。
- 与授权不一致之处、遗留问题、范围外发现：① **没有把演示故事放进重置的事务**（审查给的第一种修法）：故事靠各步提交时间分先后，同一个事务里 `now()` 是同一个值（L-05），放进去会把故事的先后顺序弄乱；改用第二种，把两段的保证写清并在报错里说明。也就是说：故事中途失败时，重置前的数据已经没有了。要做到完全可恢复得换做法（先把旧 schema 改名留着、成功后再删），没做，等常浩定。② 审查的其余 4 项没修：500 日志只剩错误码（是取舍，要常浩定）、含 NUL 的输入仍返回 500、`migrate` 的 `transaction` 参数不校验调用方在事务里、测试夹具小问题里除标题外的两处。③ PR 正文「要常浩定的事」4 条和 M05、L02、L03 仍未动。
- 本轮新坑：无。


## LESSONS 升级行补层级词、加规则检查（2026-11-19，Claude，跨项目复盘收尾子 agent，常浩批了「老项目接入 LESSONS 升级行检查：一次补齐」；已提交到 `claude/lessons-level`、PR 待合并、无需发布）

- 时间：开工 `2026-11-19 10:18`（`date '+%F %H:%M'` 记录）。来由：跨项目复盘 D 批，各项目 LESSONS 的「升级」行统一带层级词，并由规则检查守住。
- 改了哪些文件：`scripts/check-rules.mjs`（加 `lessons` 规则：每条 `## L-xx` 要有以〔结构〕〔机检〕〔体检〕〔文字〕〔提醒〕开头的「- 升级：」一行，写法照起步骨架）；`tests/check-rules.test.mjs`（加 1 条测试：缺升级行、升级行不带层级词各报一次，格式样例和合规条目不误报）；`docs/LESSONS.md`（「怎么升级」补一条层级词要求，格式样例改成「〔提醒〕未升级。」，与起步骨架一致）；L-01～L-04 的升级行补层级词（原文保留）：L-01〔提醒〕未升级、待批积压清单组 14；L-02〔结构〕部分升级（`scripts/db.mjs` 起库统一带 `LC_ALL`，写明不覆盖的情形）；L-03、L-04〔提醒〕未升级。`.github/workflows/ci.yml` 改为固定 `runs-on: ubuntu-24.04`（与 PR #77、#78、#79 同一行：11-18 起 `ubuntu-latest` 换成 26.04，不带 PostgreSQL 16，本 PR 的 CI 第一次跑在 `test:server` 找不到 `initdb`）。另修起步骨架带来的漏报：判断占位标题前先去掉反引号里的内容（标题里的 `<all_urls>` 之类原来会让整条不查），写法同 chatgpt-clipper#10（`cd80285`），并加 1 条测试；骨架本身由主会话另行处理。本节交接。
- 测试：`npm test` 改前：vitest `Tests 96 passed (96)`，后端 `ℹ pass 108` / `ℹ fail 0`，`node --test tests/*.test.mjs` `ℹ pass 4` / `ℹ fail 0`，`通用规则检查通过`；改后：vitest `Tests 96 passed (96)`，后端 `ℹ pass 108` / `ℹ fail 0`，`node --test tests/*.test.mjs` `ℹ pass 6` / `ℹ fail 0`，`通用规则检查通过`。中间态（加了规则、LESSONS 还没补）`node scripts/check-rules.mjs` 报 4 处（L-01～L-04 升级行不带层级词），证据 `新规则在补齐前的报错.log`。
- 验证：在 worktree `~/Sandbox/worktrees/trainee-hub-lessons-level` 里跑；改前改后日志在 `~/Library/Application Support/trainee-hub/evidence/2026-11-19-lessons-level/`。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：L-02 定〔结构〕部分升级是按代码现状判断，拿不准，在 PR 里单列；积压清单只列了 L-01（推断：清单按 `feat/ui-prototype` 分支统计，那里只有 L-01），L-02～L-04 按现状判断。规则检查经 `npm test` 接进了 CI（`.github/workflows/ci.yml`），PR 时会跑。
- 本轮新坑：无。

## 第 5 页「管培生首页」按 A 版接通并验收通过（2026-11-18，Claude，常浩选 A 版并定「五张卡都留」「带教点评按 6.4 换」，回复「按计划做」「通过」；已提交、无需发布）

- 时间：开工 `2026-11-18 21:05`。来由：总纲 12.2 第 2 步，按常浩选定的 A 版把管培生首页接上后端。
- 改了哪些文件：
  - `server/src/views/work.ts`：管培生首页查询新增 `next`（深色卡：未完成的下一步行动，没有时是主推项目的当前里程碑；第二条做「做完接着做」）、`waiting`（等评审的成果 + 未响应的受阻）、`toFix`（待验证的反馈，最新 3 条 + 总数，带项目编号拼链接）、`week`（本周截止的里程碑与培养任务、本周和下周的换站）、`growth`（培养天数、路径任务应完成与已通过、阶段、轮岗各站、当前站与下一站）；原有字段不变。
  - `server/src/views/views.test.ts`：新增一条首页测试，覆盖上面五组字段、修改再交前后的变化、受阻响应后不再算在等带教。
  - `web/src/pages/Home.tsx`：管培生首页改为读后端（`/api/views/home`），按 A 版排：深色「下一步」卡（就地「标记已处理」走 C09）、「带教点评」（左在等带教的、右这次要改的）、本周时间轴、进度双圆环；资料、团队动态显示「第二阶段接入」，AI 发现只留 Tidings 外链；删掉焦点卡、贡献榜、推荐 AI 资产，以及指向第一阶段没有的页面的链接（日程、成长、AI 资产库）。带教、管理员首页没动。
  - `web/src/pages/Home.test.tsx`（新）：3 条前端测试（三件事与去掉的模块、C09 不再需要必须写原因、已交时显示在等谁评审）。
  - 本文件。
- 测试：`npm test` 原样结果：vitest `Test Files 14 passed (14)` `Tests 103 passed (103)`；后端 `ℹ pass 118` `ℹ fail 0`；`node --test tests/*.test.mjs` `ℹ pass 4` `ℹ fail 0`；`通用规则检查通过`。`npm run typecheck` 无报错。
- 验证：本机演示环境（`prd-v3-demo`，127.0.0.1:5320 / 5325，演示库），以林夏身份打开首页，1440 宽截图对照 A 版预览两轮：第一轮修了「下一站 定」（站名去「岗」只用在站名链上）和等评审时标题不准；第二轮通过，各行卡片等高（第 1、2 行合计 523px 与本周、进度齐平，第 3 行 249px）。演示数据里林夏本周没有截止、没有未完成的行动，所以本周显示空状态、深色卡显示「已交，等周颖评审」；有行动、做完接着做、C09 的样子由前端测试覆盖，没有改演示数据去造。看完已切回周颖身份。
- 截图：`~/Library/Application Support/trainee-hub/evidence/2026-11-18-page5-home/home-lin-1440-round1.jpg`、`home-lin-1440-round2.jpg`。
- 发布与回读：未发布。
- 与授权不一致之处、遗留问题：演示服务中途被停过（不是本会话停的），本会话用 `prd-v3-demo` 重新起了一份。分支：常浩验收回复「通过」后，在共用分支 `claude/prd-v3` 上提交本页改动（没切分支），推到远端 `claude/75-trainee-home`，PR 的 base 是第 1 页的 `claude/45-milestone-detail`（叠在 #78 上）；#78 合并后把 base 改回 main。
- 本轮新坑：无。

## 第 1 页「里程碑详情」验收通过，提交并开两个 PR（2026-11-18，Claude，常浩回复「按推荐开工」「通过」；已提交、无需发布）

- 时间：开工 `2026-11-18 21:30`（`date '+%F %H:%M'` 记录）。★ 来由：常浩确认分批计划（验收 → 两个 PR → 第 2 页），用演示数据走完第 1 页后回复「通过」。
- 改了哪些文件：本节和顶部「更新」「主线」两行。其余是把上两节已列的改动分两次提交：① v3.0 文档（总纲、PRD、页面清单、术语表、AGENTS、`docs/research/2026-11-18-v3/`）；② 第 1 页代码与本文件、`docs/LESSONS.md`（L-05）。
- 测试：在只含这两次提交（`d00a257`、`179d0ba`）的临时工作区里跑，不含首页会话未提交的 `server/src/views/work.ts` 等。`npm test` 原样结果 vitest `Tests  100 passed (100)`、后端 `ℹ pass 117` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0。日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-18-45/npm-test-commit-179d0ba.log`、`typecheck-commit-179d0ba.log`。
- 验证：验收前执行 `TRAINEE_HUB_DEMO=1 npm run db:seed` 恢复演示数据、起 `prd-v3-demo`，以周颖身份打开 `/projects/pj-1/milestones/ms-1-1`，1440 宽截图确认「待评审 · 第 2 版」、无横向溢出；之后由常浩本人走完验收。
- 截图：无新增（上一节的三张仍在 `~/Library/Application Support/trainee-hub/evidence/2026-11-18-45/`）。
- 发布与回读：未发布（本机原型）。推送：`d00a257` → `claude/prd-v3-docs`，开 [PR #77](https://github.com/Natsukashii1997/trainee-hub/pull/77)（base main）；`179d0ba` → `claude/45-milestone-detail`，开 [PR #78](https://github.com/Natsukashii1997/trainee-hub/pull/78)（base `claude/prd-v3-docs`，Closes #45）。#77 若按 squash 合并，#78 要先变基到 main 再改 base。
- 与授权不一致之处、遗留问题、范围外发现：
  - 首页会话（第 5 页）和本会话共用这个工作区和分支。它在总纲 6.4、第 8 节、`docs/页面清单.md` 第 5 行、本文件主线里写的第 5 页定版与「五张卡都保留」的决定是文档，随文档 PR 一起提交；它的接通代码（`server/src/views/work.ts`、`server/src/views/views.test.ts` 等）没有提交，留给它自己的 PR。首页设计稿 `docs/research/2026-11-18-v3/design/home-trainee.html` 与 `home-trainee-src/` 随文档 PR 提交，因为页面清单引用了它。
  - 「当前阶段目标」那一行的改写仍等常浩点头。
  - 开 PR 后 CI 全红：GitHub 当天把 `ubuntu-latest` 换成 26.04，没有 PostgreSQL 16（见 L-06）。`ci.yml` 改为 `runs-on: ubuntu-24.04`，提交 `14f2079` 推到 #77，同一改动拣到 #78。
  - 11-19：#77 的分支被变基到含 #80–#82 的 main，#78 出现冲突。按 Auto-fix 合并 `origin/claude/prd-v3-docs`：CURRENT.md 保留两边（LESSONS 升级那一节放在本节之上），LESSONS 的 L-05、L-06 升级行补层级词〔提醒〕（新规则要求）。合并后全量测试里 `Milestone.test.tsx` 第 1 条时过时不过（机器忙时首屏等不到、或整条超 5 秒），给首屏查找放宽到 5 秒、整文件超时 15 秒，连跑 5 次全过；`npm test` vitest `100 passed`、后端 `ℹ pass 117`、交接与规则 `ℹ pass 6`，typecheck 通过，日志 `evidence/2026-11-18-45/npm-test-merge-78.log`。
- 本轮新坑：L-06。

## 第 1 页「里程碑详情」按 B 版接通：任务标准、分条反馈与验证（2026-11-18，Claude，常浩回复「B」选定版式；未提交、无需发布）

- 时间：开工 `2026-11-18 13:48`（`date '+%F %H:%M'` 记录）。★ 来由：常浩在三版预览里选了 B「一条时间线」，按总纲 12.2 第 2 步接通第 1 页（#45）。
- 改了哪些文件：
  - 后端：新建 `server/migrations/0004_feedback.sql`（`milestone` 加常见失误、升级条件、样例链接；新表 `feedback_item`、`feedback_verification`）；新建 `server/src/commands/feedback.ts`（反馈与验证的校验和写入）；`commands/review.ts`（C08 收 `feedback` 分条反馈和 `verifications` 顺手验证；新命令 C40 验证反馈）；`authorize.ts`（登记 C40，只有带教能执行）；`views/shared.ts`（`feedbackItems`；成果时间线带反馈条目和在这一版上做的验证，按身份裁剪）；`views/projects.ts`（里程碑详情加任务标准三项、项目带教、口头反馈、待验证反馈、`verifiableFeedbackIds`）；`seed.ts`（示例里程碑写任务标准；新增 `seedStory` 演示故事，只在 `npm run db:seed` 时写）。
  - 前端：新建 `web/src/pages/Milestone.tsx`（B 版时间线；带教评审面板、管培生提交与修改再交、受阻、下一步行动）；`main.tsx` 路由换成新页面；`Misc.tsx` 去掉 P3 占位；`styles/app.css` 加 `ms-` 前缀的页面样式。
  - 测试：新建 `server/src/commands/feedback.test.ts`（9 条）、`web/src/pages/Milestone.test.tsx`（4 条）；`server/src/auth.test.ts` 命令数 19 → 20。
  - 文档：`docs/页面清单.md`（第 1 页记下选定 B 版与独立页面；P3 不再是侧滑面板）、`docs/LESSONS.md`（L-05）、本文件。
  - 外部写入：#45 正文的版式一句改为「整页选定 B 版、做成独立页面」，第 ① 步勾上；改前改后正文在 `~/Library/Application Support/trainee-hub/evidence/2026-11-18-45/issue-45-改前.md`、`issue-45-改后.md`，回读与改后文件一致（只差末尾换行）。
- 测试：`npm test` 原样结果 vitest `Tests  100 passed (100)`、后端 `ℹ pass 117` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0。日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-18-45/npm-test.log`、`typecheck.log`。
- 验证：本工作区起 `PORT=5325 TRAINEE_HUB_DEMO=1 npm run dev:all`（前端 127.0.0.1:5320），`npm run db:seed` 写入演示故事，内置浏览器 1440×900。用真实点击和输入走了一整轮：周颖评第 2 版，3 条待验证里选「已改善」「仍存在」各一条，新写一条反馈并勾「下次验证」、填两个标签、选性质，结论「需改进」→ 切到林夏，「这次要改的」列 3 条，填链接和修改说明交第 3 版 → 切回周颖，3 条全选「已改善」，结论「达标」，勾选认定两人的任务 → 库里核对：里程碑已通过，验证记录 5 条（第 2 版 2 条、第 3 版 3 条）、两条认定、事件 C06×1 C07×2 C08×3 C40×5。另在第二个里程碑上标记受阻、解除受阻。检查页面无横向溢出、字体已加载。看页面时修了：深色卡片里标签看不清；同一事务写的几条反馈顺序乱（加序号列）；口头反馈和第 2 版时间只差不到 1 毫秒，页面判断出错（见 L-05）；切换演示身份后页面不刷新，可能拿着上一个身份的数据（改为按身份重取）。验证完重新执行了 `db:seed`，演示数据回到「第 2 版等周颖评审」。
- 截图：`~/Library/Application Support/trainee-hub/evidence/2026-11-18-45/`：`1-带教-评审第2版-待验证3条.jpg`、`2-带教-逐条验证并写新反馈.jpg`、`3-管培生-时间线顶部.jpg`。
- 发布与回读：未发布（本机原型）。
- 与授权不一致之处、遗留问题、范围外发现：
  - 常浩只回复了「B」。上一轮另外问的两件事没有明确答复，按推荐处理：里程碑详情做成独立页面（B 版本来就按独立页面画）；**没有提交**，因为提交要常浩点头。
  - C03（新建里程碑时写任务标准三项）按总纲和 #73 放在第 2 页，本页只展示。示例数据里只有「问题定义」写了常见失误等三项，「分流方案验证」显示「还没写」。
  - 口头反馈的入口（C29）在第 6 页；演示故事里那条口头反馈由初始化脚本直接写库，没有对应事件。
  - 页面上「已等 N 天」按自然日算；总纲 6.3 带教首页要按工作日，第 4 页再统一。
  - 反馈条目属于这一版的提交人。多人项目里另一位成员看不到别人的反馈条目，但仍看得到评审结论（v2.1 行为不变），已写测试。
  - 带教在评审时没选验证结果的反馈留到下一次，不强制每条都选。
  - 关键问题、带教判断（v2.1 的深反馈两栏）页面只展示不再填写，分条反馈取代了它们；要不要从命令里去掉，等第 2–6 页都做完再定。
  - 主目录 `.claude/launch.json`（不入库）加了 `prd-v3-demo` 一条；预览只认会话起始目录的这份文件，不认工作区里的。
  - `npm run db:seed` 会清空本机开发库（各工作区共用），本轮执行了 4 次，里面只有虚构数据。
- 本轮新坑：L-05。

## 第 1 页「里程碑详情」出三版版式，issue 按页面重切（2026-11-18，Claude，常浩回复「按这个开工」；未提交、已发布 Artifact 预览）

- 时间：开工 `2026-11-18 13:20`（按会话记录估计）。★ 来由：常浩确认总纲 12.2 的 8 页顺序和每页流程，按流程第 1 步给第 1 页出版式。
- 改了哪些文件：新建 `docs/research/2026-11-18-v3/design/page1-milestone.html`（三版信息组织方式，同一页切换：A 标准常驻、B 一条时间线、C 判断台；各有带教「评审第 2 版」和管培生「准备再交」两种视角；样式变量和卡片、按钮、胶囊的写法取自 `web/src/styles/app.css`；示例数据虚构）；本文件。外部写入：GitHub issue 按页面重切，由子 agent 执行，映射见总纲 12.3，已完成：改写 #45（第 1 页）、#46（第 4 页）、#48（第 7 页），新开 #73（第 2 页）、#74（第 3 页）、#75（第 5 页）、#76（第 6 页），#2、#19 各加一条评论（第 8 页），另有 19 张旧票各加一条去向评论（#47、#49、#50、#51、#63、#21、#64、#65、#66、#17、#67、#68、#70、#69、#71、#6、#13、#18、#44），都没有关闭。
- 测试：`node --test tests/*.test.mjs` 原样结果 `ℹ pass 4` / `ℹ fail 0`。未改代码，未跑 `npm test`（上一节同日跑过，全部通过）。
- 验证：本机静态服务（127.0.0.1:5392，只监听本机）在内置浏览器里打开。1440×900 下三版 × 两种视角逐个切换，用脚本查横向溢出和元素内溢出，全部为零；字体 Geist、Manrope 已加载后再看。截图看了 A 带教、A 管培生、B 带教（底部）、C 带教。真实点击「仍存在」后状态变化正确；选结论、点「提交评审」后提示「还有 2 条上次的反馈没验证…」正确。手机宽度 375 下六个视图无横向滚动，C 版截图看过。第一轮修了深色块里链接、版本标、引用、验证按钮的对比度；第二轮修了结论分段控件被拉满、提交按钮与说明贴在一起、管培生视角漏了「需要行动」的那条反馈。
- 截图：只在会话里看过，未保存。
- 发布与回读：Artifact https://claude.ai/artifact/U5jHVxWg1RfzrTYwDsL6Gq （版本 1，仅常浩本人可见）；发布后没有在浏览器里再打开线上版本。
- 与授权不一致之处、遗留问题、范围外发现：
  - 里程碑详情在 v2.1 的页面清单里是项目详情内的侧滑面板；内容多了任务标准、反馈与验证之后，三版都按独立页面画，这一点等常浩挑版时一并确认。
  - 预览用的本机静态服务：在主目录的 `.claude/launch.json`（不入库）里加了一条 `design-v3`（端口 5392）。原有的 `design-static` 指向一个已不存在的旧会话目录，未动。
  - 第 14 节 D–F 仍缺常浩提供。
  - issue 重切的核对：子 agent 逐张回读过；主会话用 `gh issue list` 核对了 7 张页面票的标题和标签，抽查了 #45 的正文开头和 #19 的评论，其余没有逐张再读。#45、#46、#48 的原正文和全部终稿、评论原文备份在 `~/Library/Application Support/trainee-hub/evidence/2026-11-18-issue-recut/`。
  - **接手会话的逐张核对（2026-11-18 13:41–13:50，Claude 新会话，只读，没有改任何 issue）：** `gh issue list --state all` 全量 58 张，页面票 7 张（#45、#73、#74、#46、#75、#76、#48）各一张、没有重复开票，标题、标签（都是 `ready-for-agent`）与总纲 12.3 的编号一致；7 张正文全文读过，三步流程、命令编号、`Blocked by`（#73←#45，#74←#73，#46←#74，#75←#46，#76←#45，#48 无）都在。21 张加评论的票（#2、#19 加上面 19 张）逐张 `gh issue view`，今天的评论每张恰好 1 条，内容与去向映射一致，没有重复评论；都没有关闭。备份目录里 7 个 `err-*.txt` 都是 0 字节。核对中看到两处要在挑版时一起定：① #45 写的是「整体随项目详情 B 版，只给任务标准、反馈与验证两个区块出版式」，已发布的预览是三版整页，定版后按选定结果改 #45 这两句；② 交接里写「第 1 页含 C03 改」，#45、#73 和总纲 12.2 写的是 C03 的写入在第 2 页、第 1 页只加字段和展示，以总纲和 issue 为准。另：`web/src/main.tsx` 里 `/projects/:id/milestones/:mid` 已经是一条独立路由（现为占位页 P3），里程碑详情做成独立页面不用新增路由。
  - 重切时留下、要在做到对应页时请常浩定的几处：第 3、7 页是沿用现有原型还是出 3 版；#46 原来的待办页和决策看板信号不在 8 页里，没有去处；第 1 页没有写「提炼能力证据」（C16）入口；第 6 页是只展示验证结果还是也能发起验证；里程碑三个新字段的写入放在第 2 页（第 1 页只展示）是子 agent 的推断。
  - 子 agent 在每张页面票里加了一行 8 页的编号索引，不在交代范围内，保留了。
  - 总纲 12.3 原来把「#48 的其余部分」写在第二阶段，和能力模型放第三阶段对不上；已改为能力项页随第三阶段。
  - issue 里引用的 `docs/PRD-v3.0-总纲.md` 还只在本分支的工作区里，合并前从 GitHub 点不到。
- 本轮新坑：无。

## PRD v3.0 定稿并排出按页面推进的计划（2026-11-18，Claude，常浩回复「ABC 按新推荐」「按页面推进」；未提交、无需发布）

- 时间：开工 `2026-11-18 13:15`（`date '+%F %H:%M'` 记录）。★ 来由：常浩确认评审后的 A、B、C 三条，并要求按页面推进。
- 改了哪些文件：
  - `docs/PRD-v3.0-草案.md` 改名为 `docs/PRD-v3.0-总纲.md`：状态改为定稿；写明和 PRD 正文怎么配合；第 14 节记下三次确认的原话，A–C 标为已定，D–F 标为还需常浩提供；新增 12.2「按页面推进」（流程和 8 页的顺序）；12.3 的 issue 去向改为按页面切；第 9 节改为设置页暂时沿用现有内容。
  - `docs/PRD.md`：标题改 v3.0；文首加「以总纲为准」的说明和各节效力对照表；修订记录加 v3.0 一条；附录 A 强调块一条改为「放这一页最重要的行动」。正文其余部分和章节编号不变。
  - `docs/页面清单.md`：标题改 v3.0，文首加第一阶段 8 页的顺序表；原清单保留作参考。
  - `docs/GLOSSARY.md`：期次改为可选的批次标签；新增任务标准、反馈条目、下次验证、验证、待我判断、可托付活动、独立性判断。
  - `AGENTS.md`：导航表两行（改需求先读总纲；做界面按页面推进）。「AI 接入」一节未动。
  - `docs/research/2026-11-18-v3/思维评审-决策记录.md`、本文件：链接改到总纲；本文件更新行、主线、本节。
- 测试：`npm test` 原样结果 vitest `Tests  96 passed (96)`、后端 `ℹ pass 108` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 通过。日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-18-prd-v3-npm-test.log`。
- 验证：只改文档。用脚本按原文锚点替换，每处断言恰好命中一处。`aiAccess.test.ts` 会读 `docs/PRD.md` 和 `AGENTS.md` 核对 AI 功能名，全量测试通过说明这两处没被改坏。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  - **没有照上一轮说的「用总纲整份替换 `docs/PRD.md`、v2.1 存档」做。** 原因：`aiAccess.test.ts` 直接读 `docs/PRD.md`，`AGENTS.md`、页面清单、骨架验收、issue 里有几十处按现有章节编号的引用，整份替换会让测试失败、引用失效。改为总纲单独成文、PRD 正文保留并加对照表，冲突时以总纲为准。
  - 附录 A 强调块一条是已定内容，这次改了：常浩 2026-11-18 说当前内容都可以推翻，并确认了含这一条的草案方向；此前单独发过的改动确认因主线调整没有得到答复。
  - 「当前阶段目标」一行没有直接改写，只在下面加了说明，等常浩确认新的一行。
  - issue 没有动。按页面重切是外部写入，等常浩确认 12.2 的页面顺序后执行。
  - 设置页（`aiAccess.ts`）和 `AGENTS.md`「AI 接入」里的级别标注仍是 v2.1 的口径，随第一阶段做设置页时三处一起改。
  - 工作区装了依赖（`npm ci`），`node_modules` 不进仓库。
- 本轮新坑：无。

## PRD v3.0 草案按思维评审修订（2026-11-18，Claude，常浩回复「都按推荐」含定稿前送评审；未提交、无需发布）

- 时间：开工 `2026-11-18 13:02`（`date '+%F %H:%M'` 记录）。★ 来由：ChatGPT 的思维评审回信经驿窗转回（评审出口：成熟退出），按 thinking-review 逐条处理意见并修订草案。
- 改了哪些文件：`docs/PRD-v3.0-总纲.md`（整篇改写为评审后修订稿：问题重述为三个目标与四个假设；不设北极星；第一阶段收窄为「任务与标准 → 提交 → 反馈 → 再次验证」；模式库、自检、预审、纪要回流降为按证据再定的候选；带教首页只放必须判断的事；能力模型改为三态加「可指导他人」；加「发展性反馈与阶段性评估分开」原则；路线与试运行门槛；第 14 节改为 A–F）；`docs/research/2026-11-18-v3/思维评审-决策记录.md`（评审经过、逐条处理、最终决策、重开条件，状态改为已退出）；本文件。
- 测试：`node --test tests/*.test.mjs` 原样结果 `ℹ pass 4` / `ℹ fail 0`；`node scripts/check-rules.mjs` 输出 `通用规则检查通过`。未跑 `npm test`，原因：只改文档，工作区没装依赖。
- 验证：只改文档。评审 15 条重要意见逐条给了处理（14 条采纳、1 条部分采纳并说明事实修正：初始化脚本只在演示模式运行，不能用来导入真实成员）。用 `gh issue view` 核对了 #45、#19 的内容。修订稿没有再送评审（评审已收口）。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  - 修订稿改了常浩上午点过头的三条（能力模型、第一阶段与切换方式、加人界面的时点），已在草案第 14 节 A–C 单独列出等他再确认。
  - 真实使用卡在登录和部署上，#19 仍缺服务器信息，已列为风险第一条并请常浩提供（F）。
  - 草案仍未替换 `docs/PRD.md`，issue、术语表、页面清单、`AGENTS.md` 未动。
- 本轮新坑：无。

## PRD v3.0 草案：按「带教杠杆」重新梳理（2026-11-18，Claude，常浩要求「依据最新的思考和判断重新梳理，当前所有内容都可以推翻」；未提交、无需发布）

- 时间：开工 `2026-11-18 12:41`（`date '+%F %H:%M'` 记录）。★ 来由：常浩把 11-14 那份《TraineeOS》PDF 又发了一次（与仓库存档逐字节相同），说明管培生会增加、要能操作、带教只有他一人，要求不默认问题定义正确、找底层需求、跨领域对照后重新梳理 PRD。
- 改了哪些文件：新建 `docs/PRD-v3.0-总纲.md`（问题重述、定位与指标、两个回路、九块功能、对象与命令 C27–C39、信息架构、AI 接入、跨领域对照、相对 v2.1 的改动、四阶段路线、风险、等常浩定的 6 条）；本文件（更新行、主线、本节）。`docs/PRD.md`（v2.1）未动，仍是实现依据。
- 测试：`node --test tests/*.test.mjs` 原样结果 `ℹ pass 4` / `ℹ fail 0`；`node scripts/check-rules.mjs` 输出 `通用规则检查通过`。未跑 `npm test`（vitest 与后端测试），原因：只改文档，新工作区没装依赖。
- 验证：只改文档。写之前读了 `origin/main` 上的 PRD v2.1 上篇全文、下篇 R1–R9、决定记录、牛马之家迁移对照表、页面清单、术语表，以及常浩知识库里的「AI 管培生项目」经历档案（受限，草案里没有引原文）。草案里的事实性说法（已合并的 #35–#43、命令编号、issue 编号、v2.1 章节号）逐条对过；底层需求、容量估算、可托付活动初稿是推断或估算，文中已标。没有做独立评审。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  - 草案没有替换 `docs/PRD.md`，没有改 issue、术语表、页面清单、`AGENTS.md`「AI 接入」一节；这些等常浩确认草案后在「阶段零 · 定稿」做。
  - 按 thinking-review 判断属于 A 类（方向性改动）。常浩同日回复「都按推荐」后已送审：新建 `docs/research/2026-11-18-v3/思维评审-决策记录.md` 和 `送审包-第1次.md`，经驿窗发给 ChatGPT（接力 `h1a1ed002f6101`）；知识库里受限的内容只写了摘要，没有外发原文。回信未到。
  - 上一轮向常浩发过 PR #61 的两条确认（首页 B′、附录 A 强调块），常浩随后说明不按现在的主线走，这两条搁置；草案第 8 节把强调块的规定一并改了，随草案确认。
  - 项目主目录的 checkout 停在已合并的旧分支 `feat/ui-prototype`（PRD 还是 v1.1，落后 main 17 个提交），本轮在新工作区 `.claude/worktrees/prd-v3`（分支 `claude/prd-v3`，从 `origin/main` 开）里写，主目录未动。
  - PR #72（Codex 11-17 的安全审计，草稿）本轮没有读到内容（GitHub 连接超时）。
- 本轮新坑：无。

## 安全审计 11-18：故障原子性、异常脱敏与权限回归（2026-11-17，Codex，常浩授权审计修复并开 PR；本轮提交分支、无需发布）

- 时间：开工 `2026-11-17 18:01`（`date '+%F %H:%M'` 记录）。本轮以 `origin/main` 的 `76be41e` 为起点，在 `codex/audit-fix-1118` 独立 worktree 执行。
- 改了哪些文件：`server/src/seed.ts`、`migrate.ts` 将清库、迁移、示例数据纳入同一事务；`app.ts`、`db.ts` 脱敏异常并处理坏 Cookie；`views/index.ts` 处理非法 URL 编码；新增 `security.test.ts`、`reset-security.test.ts`、`permissions-security.test.ts`，共 10 条回归与权限测试；本文件记录交接。
- 测试：隔离环境 `TRAINEE_HUB_HOME=本轮证据目录/db PGPORT_TRAINEE_HUB=25433 npm test` 原样结果 `Tests  96 passed (96)`，后端 `ℹ pass 118` / `ℹ fail 0`，交接及规则 `ℹ pass 4` / `ℹ fail 0`，`通用规则检查通过`；`npm run typecheck`、`npm run build` 退出码 0。原子性回归先 `ℹ pass 0` / `ℹ fail 2` 后 `ℹ pass 2` / `ℹ fail 0`，异常回归先 `ℹ pass 0` / `ℹ fail 5` 后 `ℹ pass 5` / `ℹ fail 0`。
- 验证：只用新建的 `127.0.0.1:25433` PostgreSQL、合成数据及随机 HTTP 端口，原开发库和共享测试库未清空。HTTP 矩阵覆盖正式模式 4 种身份 Cookie × 11 条查询及 19 条命令，以及演示模式本人、他人、普通带教、管理者、未开通身份。H02 经独立只读控制流与内存故障注入复核。
- 截图：无，未修改界面。
- 发布与回读：草稿 PR #72 已创建（https://github.com/Natsukashii1997/trainee-hub/pull/72），代码提交 `5349df5`。首轮 CI 因 ubuntu-latest 缺 PostgreSQL 16 失败，追加修改 `.github/workflows/ci.yml` 固定 Ubuntu 24.04 并预检查 PostgreSQL 版本；这是本轮顺手修复。提交 `9188bdc` 的 CI 运行 `44064273595` 已通过，确认 PostgreSQL 16.15、前端 96、后端 118、交接与规则 4 条通过。无需发布。
- 与授权不一致之处、遗留问题、范围外发现：H01 清库目标过宽为高风险，收紧允许的本机数据库与实际目标核对规则会改变既有行为，按用户要求列需常浩决定；M03 服务端成果 URL 来源与协议校验、M06 已定顶栏待办读取失败的未知态、L01 非法日期自动归一列待决定。M05 初始化中断破坏连接文件后的恢复属于完整生命周期改造，超出本轮小改范围；L02 客户端成功响应结构缺校验、L03 合成数据原型嵌套成绩裁剪不完整列专项遗留。以上新增发现由独立代理完整补读前端后提出，主代理已用纯内存探针复跑确认，证据为 `frontend-audit-probes.log`。飞书登录、正式最小权限、飞书及牛马之家导入目前尚未实现，继续按原项目主线推进。首轮基线后端 107 通过 / 1 连接超时，首轮新增矩阵错误地期待带教有自己的管培生路径，已更正为 404 后全量复跑通过，两份首败日志均保留。
- 本轮新坑：无。

### 主线：本轮安全审计｜完成 4/6

- ✅ 核对规格与独立 worktree，起点 `76be41e`。
- ✅ 审计复现与本轮修复，7 条回归先失败后通过，另补 3 条权限测试。
- ✅ 全量回归，审计报告在 `~/Sandbox/2026-11-17-codex-quota/audits/trainee-hub.md`，日志在 `~/Library/Application Support/trainee-hub/evidence/2026-11-17-security/`。
- ✅ 推送 `codex/audit-fix-1118` 并创建草稿 PR #72；会话结束清理 worktree 的回读记在外部审计报告，分支保留。
- ❓ H01、M03、M06、L01 的行为或已定界面变化等待常浩决定，详见报告。
- 📌 M05 初始化生命周期专项、L02 客户端响应校验、L03 原型嵌套成绩裁剪本轮未修，持续登记。此处不改变原 TraineeOS 项目阶段与待办。

## PRD v2.1：并入 TraineeOS 产品文档与牛马之家迁移（2026-11-14，Claude，常浩分三批逐条确认 17 项决定并要求写 PRD v2.1；未提交、无需发布）

- 时间：开工 `2026-11-14 19:20`（按会话记录估计）。★ 来由：常浩给出 ChatGPT 写的《TraineeOS｜AI 管培生培养与实践工作台》作为最新梳理，要求深度梳理并给后续行动路径；经对照、Fable 5.2 独立评审、三批确认后写入 PRD。
- 改了哪些文件：
  - `docs/PRD.md`：升 v2.1。修订记录；1.3 分工加亚古兽与牛马之家；1.6 TraineeOS 愿景与模块对照；2.4 主带教 / 业务带教 / 项目带教；3.4 培养节点与里程碑；项目侧「关键节点 / 节点」全文改「里程碑」；4.2 新命令 C20–C26 及前置条件、答疑记录三组状态；6.1、6.2 培养节点字段与调整安排；7.1 GitHub 链接；7.4 评审方式；10.1 入口对齐七模块；第 12 节 Q&A 合集与知识三类；第 13 节新增 `review_method`、`qa_record`、`bot_client` 等字段；第 14、15 节亚古兽接入；第 16 节集成失败要显示；第 17 节改为 A–G 七个阶段；第 18 节更新待定。
  - `docs/页面清单.md`：升 v2.1；G1 入口；T1 排期视图与 C20；T2 改名培养节点详情；新增 T8 带教答疑、M11 评审方式；K5 改 Q&A 合集；M9 接口密钥。
  - 新建 `docs/GLOSSARY.md`（术语表）、`docs/research/2026-11-14-traineeos/`（`决定记录.md`、`牛马之家迁移对照表.md`、原文 `TraineeOS-产品文档.pdf`）。
  - `docs/骨架验收.md`：「关键节点 / 节点」改「里程碑」（只换术语）。
  - `AGENTS.md`：导航表加一行；「AI 接入」一节按 PRD 第 15 节改为亚古兽。
  - 设置页数据（「三处一致」由 `aiAccess.test.ts` 强制）：`web/src/data/aiAccess.ts` 把「FAQ 答案」改为「答疑答案草稿」（执行方亚古兽、接入方式 Hermes 派单），新增「带教反馈草稿」，对外开放的接入方改为亚古兽；`web/src/pages/Admin.tsx` 图标表补 `feedback`；`aiAccess.test.ts`、`pages/AIAccess.test.tsx` 跟着改断言。
  - 本文件。
- 测试：`npm test` 原样结果 vitest `Tests  96 passed (96)`、后端 `ℹ pass 108` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 通过。
- 验证：只改文档。用 Python 按原文锚点替换（每处断言恰好一处命中），改完 grep 查「关键节点」「FAQ」残留；Fable 5.2 子 agent 独立评审过方案（不是评审本次文档）。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  - 设置页的「一期 / 二期」标签仍是旧口径（答疑答案草稿暂标「一期」），按原计划随 U8 / N1 改成 PRD v2.1 的阶段。
  - 界面文案仍是「关键节点 / 任务详情 / 管培生工作台」，按决定记录 N1 随 #49 改。
  - 「当前阶段目标」一行：常浩 2026-11-14 回复「阶段目标按建议改」，已改为「PRD v2.1 落地：C 页面框架 → D 迁移对等 → F 切换试点」。
  - `claude/44-layout-picks` 分支的 CURRENT.md 顶部也改过，两边合并时要解冲突。
  - issue 重切：常浩 2026-11-14 批准「issue 按方案重切」后执行。新开 #63–#71（N1–N5、N7–N10），改写 #17 为 N6、改写 #2（去掉「同事」）、#21 改 ready-for-agent；#18、#21、#49、#6、#13 各加一条说明。逐张回读标题、标签与正文开头，评论无重复。执行时 GitHub 连接多次超时（本机代理 127.0.0.1:8086），每次失败都先查重再重试。
- 本轮新坑：无。

## 首页在 B 版上做减法（B′ 优化），发布到挑版页（2026-11-14，Claude，常浩说「保留上一个版本，我确定的 B 版，然后开始逐页优化，先把首页发给我确认」；已本地提交、未推送、已发布 Artifact）

- 时间：开工 `2026-11-14 16:10`（按会话记录估计）。★ 来由：常浩觉得首页乱、组件形式重复、内容偏多；先试了三种新风格（https://claude.ai/artifact/ATDpqWm6rZpdnQMA2npCTn ，A 静光 / B 批注 / C 站台），常浩认为不如原来，改为保留 V3 柔光与 B 版结构，逐页优化。
- 改了哪些文件：
  - `web/src/pages/dev/picksKit.tsx`：新增 `ProgressLean`（我的进度只留时间进度、培养五站、当前站）、`ProjectLean`（主推项目只留节点链和一行验收标准）；`CoordCard`、`CoverageCard`、`SwitchCard` 加 `lean`（去掉底部说明小字），`AssetCard` 加 `lean`（不放安装命令，改「去看看」）。
  - `web/src/pages/dev/PicksHome.tsx`：`TraineeB`、`MentorB` 加 `lean` 开关，B′ 与 B 共用一份代码；`HOME_VERSIONS` 两种首页各加第 4 版「B′ 优化」。
  - `web/src/pages/dev/Picks.tsx`：版本条加「B′ 优化」及说明；首页默认打开 B′，其他页仍默认 B；切到没有 B′ 的页面时回到 B；带教首页的身份改为 `admin`（周颖），修 #43 之后切到带教首页侧栏显示吴桐、主体是周颖的错位。
  - `web/src/picks.tsx`：#43 之后外壳从后端取演示身份，挑版独立页没有后端，侧栏不显示；加一份只在本入口生效的示例接口（四个身份、演示登录、待办数），起始身份按 `?p=` 选。
  - `web/src/pages/dev/Picks.test.tsx`：渲染测试覆盖 B′ 五种状态；新增一条「B′ 里能力证据只出现一次、不放安装命令、没有阶段条」。
- 测试：`npm test` 原样结果 vitest `Tests  168 passed (168)`、后端 `ℹ pass 108` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0。日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-14-44/npm-test-home-lean.log`。
- 验证：`npx vite build --config vite.picks.config.ts` 构建后用本机静态服务打开，1440×900：管培生首页 B′ 看了需修改、受阻、空数据三种状态，带教首页 B′ 看了待评审；真实点击「首页 · 带教」「首页 · 管培生」「B 行动」「B′ 优化」切换，侧栏身份与主体一致（林夏 / 周颖），B 有两处「能力证据」和安装命令、B′ 各只剩一处和没有；无控制台报错、无横向溢出。修了两处：我的进度卡中间空一大段（改为均匀分布）、推荐卡副标题写死节点名。
- 截图：只在会话里看过，未保存。
- 发布与回读：挑版页 https://claude.ai/artifact/Hiow43UWGnUhCMmgDhEfzz 更新为版本 3（标签「首页 B′ 优化」），删掉旧的两个构建文件；线上未在浏览器重新打开（内置浏览器未登录 claude.ai）。
- 与授权不一致之处、遗留问题、范围外发现：
  - 带教首页 B 本身信息不多，B′ 只去掉了换站卡底部说明，改动很小。
  - 示例接口的待办数按人固定（林夏 1、周颖 2），不随五种状态变化。
  - 附录 A「全屏唯一强调块」一条仍未改，等首页确认后一起处理。
  - 本机主目录 `.claude/launch.json` 加了一条 `design-static`（静态预览，端口 5390，不进仓库）。
- 本轮新坑：无。

## #44 关键页挑版：常浩选定 B 版，写进页面清单（2026-11-14，Claude，常浩在挑版页回复「B」；已提交、无需发布）

- 时间：开工 `2026-11-14 15:45`（按会话记录估计）。★ 来由：#44 挑版页（https://claude.ai/artifact/Hiow43UWGnUhCMmgDhEfzz ，11-09 已按现有组件重做发布）等常浩选版；常浩回复「B」，按四个页面都选 B 版理解。
- 改了哪些文件：
  - `docs/页面清单.md`：新增「关键页版式（#44 选定）」一节：W1 行动为中心、W2 按事、P2 总览分栏、T3 能力证据主线，各写信息怎么组织和强调块位置；内容逐块对照 `web/src/pages/dev/` 里 B 版代码核对。
  - `web/src/components/Layout.tsx`：变基到 main（含 #43）时与挑版提交冲突：取 main 的新外壳，只补回 `export function Sidebar`（挑版独立入口要用）。
  - 本文件。挑版的两个提交（预览页、组件重做版）随变基一起带上，提交说明见 `git log`。
- 测试：`npm test` 原样结果 vitest `Tests  157 passed (157)`（原 96 条 + 挑版 61 条）、后端 `ℹ pass 108` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 通过。日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-14-44/npm-test.log`。
- 验证：只改文档和一处导出，没有界面变化；页面清单内容对照 B 版代码核对（`PicksHome.tsx` 的 `TraineeB`、`MentorB`，`PicksProject.tsx` 的 `ProjectB`，`PicksProfile.tsx` 的 `ProfileB`）。挑版 Artifact 已核对发布的是组件版构建（`assets/picks-*.js`），内置浏览器未登录 claude.ai，没有实际打开。
- 截图：无。
- 发布与回读：无需发布（挑版 Artifact 未重新发布）。
- 与授权不一致之处、遗留问题、范围外发现：
  - 「B」按四个页面都选 B 理解，常浩如果只指首页，改页面清单这一节即可。
  - PRD 附录 A「全屏唯一强调块：深墨色『这一步可以用』」是已定内容；选 B 版后首页强调块实际是「最重要的下一步」「待我判断」，与这条不符。按规则单独发「改动确认」，未改附录 A，#44 验收第 3 条未完成。
  - 合入 #43 后，挑版独立入口（`web/picks.html`）的外壳改为从后端取身份，没有后端时会显示连不上；本机 `/dev/picks` 仍可用。以后若要重新发布挑版 Artifact，需要给独立入口加演示身份。
  - 主目录停在已合并的 `feat/ui-prototype` 分支，有一个未纳入版本管理的 `docs/产品说明.md`；worktree `serene-rubin-a28633`、`ai-access-design-eb6bcd` 对应的 PR #27、#32 已合并，可清理。均未动。
- 本轮新坑：无。

## #43 导航与外壳重排（2026-11-09，Claude，常浩确认第 3 步分批计划并回复「确认，开工」；已提交、无需发布）

- 时间：开工 `2026-11-08 23:46`（按会话记录估计）。★ 来由：第 3 步第 2 批，按页面清单「全局」G1–G4 重排侧栏、顶栏，演示身份改从后端取。
- 改了哪些文件：
  - `web/src/data/server.ts`（新建）：调后端的一层：`fetchMe`、`fetchIdentities`、`demoLogin`、`demoLogout`、`view`、`command`、`todoCount`，失败抛 `ServerError`（中文原因 + 状态码）。`data/api.ts` 转出它，页面仍只从 `api.ts` import；`data/README.md` 补第 8 条。
  - `web/src/components/ui.tsx`：`SessionProvider` 改为从后端取身份，状态分 loading / in / anon / closed（非演示模式）/ offline；保留旧页面兼容层 `role`、`me`、`setRole`（B 级旧页面在 #49 归位前继续用）。
  - `web/src/components/Layout.tsx`：侧栏四个工作域 + 管理区（只对有管理权限的带教显示），C 级入口（FAQ、以后）灰显；顶栏：演示身份切换（G3，只在演示模式出现，自绘弹出菜单）、搜索与通知占位、日程、待办数（来自后端 `view('todo')`）；没登录转 `/login`，连不上后端时提示启动命令。
  - `web/src/main.tsx`：按资产处置清单第 1 节换新路由；旧地址（`/growth/me`、`/growth/board`、`/growth/handoff/:id`、`/team`、`/team/:id`、`/ai/*`、`/admin/soon`、`/incentive`）重定向到新地址；还没做的 P1–P3、T5、K2、K3、K5、M2 放占位页。
  - `web/src/pages/Misc.tsx`：`Login` 重写为演示登录（G4）：演示模式列出后端的示例身份，点选进入；非演示模式显示「未开放」；连不上后端时给启动命令。新增 `Pending` 占位组件，写明在第 3 步哪张 issue 实现。
  - `web/src/styles/app.css`：顶栏面包屑右侧留白、演示身份按钮与菜单样式。
  - `docs/LESSONS.md`：L-04；本文件。
- 测试：`npm test` 原样结果 vitest `Tests  96 passed (96)`、后端 `ℹ pass 108` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-09-43/npm-test.log`、`typecheck.log`）。交接里说的「vitest 只有 8 个文件 43 条」开工时复查：同一分支 `npx vitest run` 是 12 个文件 96 条，数量对得上，之前的数字应是只跑了部分文件。
- 验证：
  - 环境：`TRAINEE_HUB_DEMO=1 npm run db:seed` 重置开发库后，后端 127.0.0.1:5325 演示模式；5320 被别的会话的 vite 占着，前端改开在 5371（做法见 L-04），窗口 1440×900。
  - 第一轮：在登录页真实点击「林夏」进入，侧栏是管培生版（我的路径、成长档案、路径总览，无管理区），待办 0 与后端 `view('todo')` 一致；打开顶栏「演示身份」菜单真实点击「周颖」，侧栏换成带教版并出现管理区（M1–M10 顺序与页面清单一致），待办 1（待确认立项 1）与后端一致。8 个旧地址逐个打开，全部落到新地址。原生 select 的弹出层点不到、按键也没切换成功，改成自绘菜单后才用真实点击切换成功。
  - 第二轮：从周颖真实点击切回林夏，出现「已切换为林夏」提示；点侧栏「项目」「知识资料」进入占位页；修了三处：登录卡与菜单里头像被拉宽、「以后」名称和灰标重复、占位卡贴着标题区。修完后重看登录页，真实点击「吴桐」（无管理权限的带教）进入，侧栏没有管理区。
  - 非演示模式：去掉演示开关重启后端，打开 `/projects` 被转到 `/login`，显示「未开放」，没有侧栏和身份切换。
- 截图：`~/Library/Application Support/trainee-hub/evidence/2026-11-09-43/`：`0-演示登录页.jpg`、`1-切到周颖-带教侧栏.jpg`、`2-身份菜单.png`、`3-切回林夏-提示.jpg`、`4-占位页K2.jpg`、`5-非演示-未开放.jpg`、`6-吴桐-无管理区.jpg`。
- 发布与回读：未发布（本机原型，无发布流程）。
- 与授权不一致之处、遗留问题、范围外发现：
  - 页面清单 G2 写「头像进入自己的成长档案」；带教没有成长档案，侧栏底部头像对带教改为进「我带的人」。请常浩确认，或在页面清单里注明。
  - 首页、待办页内容仍是 v1.1 原型（读前端示例数据），#46 换；旧页面里的链接还指向旧地址，靠重定向能到，#49 归位时改。
  - 旧页面靠兼容层拿 `role` / `me`：周颖有管理权限时 `role` 是 'admin'、`me` 是周颖的示例用户，所以带教首页显示的是旧的管理员视角。#46 重做首页时去掉。
- 本轮新坑：L-04 ★

## #42 A 级查询（2026-11-08，Claude，常浩确认第 2 步分批计划，并回复「合并」（PR #58）；已提交、无需发布）

- 时间：开工 `2026-11-08 23:15`（按会话记录估计）。★ 来由：施工第 2 步最后一张票，给 A 级页面提供直接查事实对象的查询。
- 改了哪些文件：
  - 新建 `server/src/views/`，入口是 `GET /api/views/…`，路由表在 `views/index.ts`：
    - `work.ts`：
      - `home`：管培生版给当前站、主推项目与当前节点、最重要的下一步、受阻与待评审、最新反馈、能力证据覆盖。带教版给待我判断、我带的人（每人一行，带受阻和连续需改进两个风险标记）；有管理权限时加决策看板。
      - `todo`：四类待办。
      - `dashboard`：两条基础信号，各带标签和口径说明。
    - `projects.ts`：
      - `projects`：管培生只看自己参与的项目。
      - `projects/:id`：成员、站、项目带教、节点、关联任务、最近评审、未完成行动、结论。
      - `milestones/:id`：截止调整、版本时间线（评审、行动、认定）、受阻与响应、关联任务。
    - `growth.ts`：
      - `path`、`path/:userId`：我的路径。
      - `tasks/:id`：任务详情。
      - `people/:id`：成长档案。「通过的成果」按 PRD 8.4 口径；能力证据按能力项列出，每条能点回节点或任务和版本。
      - `people/:id/timeline`：时间线，包含本人参与项目的项目事件。
    - `shared.ts`：共用片段。`need()` 统一调 `authorize()`；列表用 `readScope()` 裁剪；日期字段一律转成 `YYYY-MM-DD`。
  - `server/src/authorize.ts`：读取授权加 `mentorOnly`，用于只给带教看的内容（决策看板），管培生读取时返回 403；其他规则不变。
  - `server/src/app.ts`：接上 `/api/views/` 入口，只支持 GET，错误码和命令一致。
  - 新建 `server/src/views/views.test.ts`，共 11 条测试：
    - 待办四类随命令变化，每类都和直接查事实对象的结果对比；含骨架验收第 4 项「响应后受阻待响应消失」。
    - 两种首页与决策看板。
    - 项目、节点、任务详情与我的路径。
    - 成长档案「通过的成果」口径；能力证据按能力项列出并点回来源（骨架验收第 6 项）。
    - 时间线包含参与项目的事件、不含别的项目。
    - 授权的 403 / 404，以及 HTTP 层的 200 / 401 / 403 / 404 / 405。
  - 本文件。
- 测试：`npm test` 原样结果 vitest `Tests  96 passed (96)`、后端 `ℹ pass 108` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-42/npm-test.log`、`typecheck.log`）。
- 验证：
  - 反例改了三处：受阻待响应把「已响应」也算进去；通过的成果不看评审结论；时间线只看本人事件。`views.test.ts` 变为 `ℹ pass 8` / `ℹ fail 3`（`evidence/2026-11-08-42/counterexample.txt`）。按 L-03 从 `cp` 的备份恢复，恢复后用 `diff` 确认与备份一致。
  - 第 2 步三条验收：
    1. 接口全程：`conclusion.test.ts` 走 HTTP，从 C01 立项一路到 C16 能力证据。
    2. 骨架验收八项：第 1–6 项有自动化测试；第 8 项在 #35、#36 已覆盖（`auth.test.ts`、`skeleton.test.ts`）；第 7 项只能在界面上验，留给第 3 步。
    3. `npm test` 全量通过。
- 截图：无（只改后端）。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  1. 管培生只能看自己参与的项目详情；PRD 2.3 说的「项目基本信息全员可见」，骨架期没有单独开放。
  2. 「我带的人」按生效中的任何范围带教关系算，所以吴桐带许诺的站或项目时，许诺也算吴桐带的人。连续需改进的风险按本人参与的项目和本人的任务算，所以 pj-1 的节点连续两次需改进，参与者许诺也会被标风险。
  3. 嵌套在 JSON 里的时间（如认定时间、最新版本）是数据库给的 `+00:00` 格式，顶层时间是 `Z` 格式。两种都是带时区的 ISO，前端统一用格式化函数显示即可。
  4. 骨架期所有带教都能看决策看板接口；首页只给有管理权限的带教附上看板。
  5. `blocker.test.ts`、`growth.test.ts` 里原有的 SQL 断言保留；对应的查询断言加在 `views.test.ts`。
- 本轮新坑：无。

## #41 命令：能力证据、带教关系、能力项（C16–C18）（2026-11-08，Claude，常浩确认第 2 步分批计划，并回复「合并」（PR #57）；已提交、无需发布）

- 时间：开工 `2026-11-08 23:00`（按会话记录估计）。★ 来由：施工第 2 步第七张票，补齐最后三条命令。
- 改了哪些文件：
  - 新建 `server/src/commands/growth.ts`：
    - C16 提炼能力证据：来源可以是成果版本、评审或带教观察。来源必须与这位管培生有关：本人提交的成果、本人任务上的成果、本人参与项目里的成果，以及对这些成果的评审，否则返回 409。证据链五栏按需填。直接记为已确认，确认人是操作的带教。能力项必须是启用中的。
    - C17 指定或更换带教：同一管培生、同一范围、同一对象上还没结束的关系，结束日写成新关系的开始日（常浩确认的默认做法 2）。开始日不填时取北京时间今天。站必须在这位管培生的路径上；项目范围要求管培生是项目成员。同一位带教重复指定、或已有更晚开始的关系时拒绝。
    - C18 维护能力项：新增是版本 1；修改时另存新版本、旧版本停用，已有证据仍指向旧版本；也可以只停用。同名的启用项拒绝。
    - C17、C18 骨架期所有带教都能执行（默认做法 3）。
  - `server/src/commands/index.ts`：登记三条命令。
  - 新建 `server/src/commands/growth.test.ts`，共 7 条测试：骨架验收第 6 项、来源无关的反例、换带教前后的负责人快照、C17 与 C18 的反例。
  - `server/src/commands/review.test.ts`：第 3 项的「提交后更换带教」改为走 C17，不再直接改库。
  - `server/src/commands/conclusion.test.ts`：第 1 项全程末尾补上 C16，现在是立项一路到能力证据，并核对证据能点回节点和版本。
  - `server/src/commands/project.test.ts`：19 条命令都实现了，去掉「还没实现的命令 404」这条断言。
  - 本文件。
- 测试：`npm test` 原样结果 vitest `Tests  96 passed (96)`、后端 `ℹ pass 97` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-41/npm-test.log`、`typecheck.log`）。
- 验证：反例是让「来源是否相关」恒为真，同时让 C17 不结束旧关系，`growth.test.ts` 变为 `ℹ pass 5` / `ℹ fail 2`（`evidence/2026-11-08-41/counterexample.txt`）。按 L-03 从 `cp` 的备份恢复，恢复后用 `diff` 确认与备份一致。
- 截图：无（只改后端）。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  1. 骨架验收第 6 项里「成长档案按能力项列出」，测试里先用 SQL 直接查；#42 做好成长档案查询后，改成走查询。
  2. 用户名单里只有两位带教，所以「同一天换带教」的测试用周颖和吴桐互换。
  3. 能力项改名后，旧名字的版本 1 还在库里。如果之后有人新建一个和那个已停用旧名同名的能力项，会撞上 `unique (name, version)`，由数据库兜底返回 409。骨架期不处理。
- 本轮新坑：无。

## #40 命令：结项与业务验证（C14、C15、C19）（2026-11-08，Claude，常浩确认第 2 步分批计划，并回复「合并」（PR #56）；已提交、无需发布）

- 时间：开工 `2026-11-08 22:45`（按会话记录估计）。★ 来由：施工第 2 步第六张票，交付结论与业务验证分开记，结项后可补记验证。
- 改了哪些文件：
  - 新建 `server/src/commands/conclusion.ts`：
    - C14 填写项目结论：只有主责管培生（和带教）能填，可以多次保存。交付证据只能选本项目节点的成果版本。不传验证状态时，保留已有的业务验证，免得再次保存时冲掉补记的结果。项目结束后不能再改结论。
    - C15 确认结项：完成要求项目推进中且已有结论；中止要写原因，草拟或推进中都能中止。返回未结的节点清单（只提示，不拦）。
    - C19 补记业务验证：要已有结论；只改验证四个字段，记补记人和时间；事件里写改前、改后的值；结项后仍可用。
    - 验证结论只在「已验证」时填，时间只收带时区的 ISO。
  - `server/src/commands/index.ts`：登记三条命令。
  - 新建 `server/src/commands/conclusion.test.ts`，共 6 条测试：
    - 骨架验收第 1 项全程，走 HTTP 接口，从 C01 立项到 C15 结项，每步核对状态；
    - 第 5 项；
    - 再次保存结论时保留已补记的验证；
    - 三条命令的前置条件与输入反例。
  - `server/src/commands/review.test.ts`：分组名改成「骨架验收第 2 项」，因为第 1 项的全程已移到 `conclusion.test.ts`。
  - `server/src/commands/project.test.ts`：「还没实现的命令 404」的例子从 C14 改成 C16。
  - 本文件。
- 测试：`npm test` 原样结果 vitest `Tests  96 passed (96)`、后端 `ℹ pass 90` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-40/npm-test.log`、`typecheck.log`）。
- 验证：反例是去掉「完成结项要已有结论」，同时让 C19 不记补记人，`conclusion.test.ts` 变为 `ℹ pass 4` / `ℹ fail 2`（`evidence/2026-11-08-40/counterexample.txt`）。按 L-03 从 `cp` 的备份恢复，恢复后用 `diff` 确认与备份一致。
- 截图：无（只改后端）。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  1. 新加了一条 PRD 4.5 没写的约束：项目结束后不能再用 C14 改结论，只能用 C19 补记验证。理由是结项时的交付结论要作为历史保留。
  2. 骨架验收第 1 项的全程测试，在 #41 末尾补上「提炼能力证据」。
- 本轮新坑：无。

## #39 命令：受阻（C10–C12）（2026-11-08，Claude，常浩确认第 2 步分批计划，并回复「CI 过了就合并」（PR #55）；已提交、无需发布）

- 时间：开工 `2026-11-08 22:30`（按会话记录估计）。★ 来由：施工第 2 步第五张票，受阻标记、响应、解除三件事分开记。
- 改了哪些文件：
  - 新建 `server/src/commands/blocker.ts`：
    - C10 标记受阻：节点不能是已通过、已取消，也不能已有未解除的受阻记录。处理责任人默认是项目带教，用 #38 的 `projectMentor` 推出，也可以指定。
    - C11 响应受阻：只有带教能做，可以多次；受阻记录变为已响应，仍算受阻。
    - C12 解除受阻：记解除人、时间、说明（说明可空）；从未响应直接解除也可以。
    - 节点的「受阻」是标记（有未解除的受阻记录），三条命令都不改节点状态。
  - `server/src/commands/project.ts`：导出 `lockMilestone`、`STATUS_CN` 供受阻命令复用，函数本身没改。
  - `server/src/commands/index.ts`：登记三条命令。
  - 新建 `server/src/commands/blocker.test.ts`，共 6 条测试：骨架验收第 4 项，处理责任人默认值，一个节点最多一条未解除，已通过或已取消不能标受阻，以及输入与授权的反例。
  - `server/src/commands/project.test.ts`：「还没实现的命令 404」的例子从 C10 改成 C14。
  - 本文件。
- 测试：`npm test` 原样结果 vitest `Tests  96 passed (96)`、后端 `ℹ pass 84` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-39/npm-test.log`、`typecheck.log`）。
- 验证：反例是放开「已通过的节点不能标受阻」，同时让响应不改受阻记录状态，`blocker.test.ts` 变为 `ℹ pass 4` / `ℹ fail 2`（`evidence/2026-11-08-39/counterexample.txt`）。按 L-03 从 `cp` 的备份恢复，恢复后 `grep` 确认已改回。
- 截图：无（只改后端）。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  1. 骨架验收第 4 项里「待办的受阻待响应消失」要等 #42 的待办查询做好，再补进测试；本票只验证受阻记录的状态。
  2. 项目已结束时能不能标受阻，PRD 4.5 没写，本票不拦。
- 本轮新坑：无。

## #38 命令：成果、评审、下一步行动、认定（C06–C09）（2026-11-08，Claude，常浩确认第 2 步分批计划「按计划开工」，含三条默认做法；已提交、无需发布）

- 时间：开工 `2026-11-08 22:12`（按会话记录估计）。★ 来由：施工第 2 步第四张票，打通「提交 → 评审 → 下一步行动 → 认定」。
- 改了哪些文件：
  - 新建 `server/src/mentor.ts`：按 PRD 2.4 从带教关系推出负责人。`projectMentor`（主责在该项目的带教 → 主责的默认带教 → 管理者），#39 的受阻处理人、#42 的「项目带教」也用它；`stationMentor`（任务所属站的带教 → 默认带教 → 管理者）。按北京时间当天判断关系是否生效；同一天两条都生效时取开始日较晚的那条（换带教当天）。
  - 新建 `server/src/commands/review.ts`，实现四条命令：
    - C06 提交成果：只挂一个节点或一个任务；推出评审负责人存快照；对象 → 待评审。
    - C07 修改再交：必须针对最新一版的评审；修改说明必填；负责人重新推出；上一版评审下未完成的「修改再交」行动自动完成，完成依据 = 新版本。
    - C08 评审：写评审、下一步行动（三种类型，负责人按 PRD 7.3 给默认值）、认定（只在通过时、只认该节点关联且未认定的任务，被认定任务 → 已通过）。节点成果默认深反馈，任务成果默认轻反馈。评审人记实际操作人，快照不改。
    - C09 处理下一步行动：已完成 / 不再需要（后者必须写原因）。
  - `server/src/commands/index.ts`：登记四条命令。
  - 新建 `server/src/commands/review.test.ts`，共 10 条测试：骨架验收第 1 项（走 HTTP 接口，到评审通过为止）、第 2 项、第 3 项，以及四条命令的前置条件反例。
  - `server/src/commands/project.test.ts`：「还没实现的命令 404」的例子从 C06 改成 C10。
  - 本文件。
- 测试：`npm test` 原样结果 vitest `Tests  96 passed (96)`、后端 `ℹ pass 78` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-38/npm-test.log`、`typecheck.log`）。
- 验证：
  - 反例：把 C07 自动完成的行动类型改成「建议」，同时把换带教当天的取值改成取开始日较早的那条，`review.test.ts` 变为 `ℹ pass 8` / `ℹ fail 2`（`evidence/2026-11-08-38/counterexample.txt`）。按 L-03 先 `cp` 备份，从备份恢复，恢复后 `grep` 确认已改回。
  - 测试里的带教关系日期都按「北京时间今天」相对设定，不依赖示例数据里写死的日期（mt-3 的站带教 11-11 结束）。
- 截图：无（只改后端）。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  1. 骨架验收第 1 项的后半段（填写结论 → 结项）在 #40 补进同一条测试。
  2. 第 3 项「提交后更换带教」现在是在库里直接改带教关系；#41 做完 C17 后改成走命令。
  3. 加了两条 PRD 4.5 没明写、但由业务含义推出的约束：「修改再交」行动只能用在需改进的评审里（否则永远不会自动完成）；对象已有成果版本时不能再用 C06，要用 C07。
  4. 骨架期带教也能执行 C06、C07（PRD 2.3 放行全部），这时提交人记为带教。
  5. 输入校验（400）仍排在授权（403）之前，和 #37 一致。
  6. 这次全量测试没再出现测试库连接超时。
- 本轮新坑：无。

## #37 命令：项目与节点（C01–C05、C13）（2026-11-08，Claude，常浩回复「CI 过了就合并」（PR #53），按施工路线接着做；PR 待开、无需发布）

- 时间：开工 `2026-11-08 23:50`（按会话记录估计）。★ 来由：#36 合并后接着做第 2 步第三张票，并定下业务命令的统一写法。
- 改了哪些文件：
  - 新建 `server/src/commands/index.ts`，是命令执行器 `runCommand`。每条命令在一个事务里依次做：prepare（校验输入、锁对象、算出相关管培生）→ `authorize()` → 前置条件（409）→ apply → 写事件日志（类型 = 命令编号）。失败就整条回滚，不写事件。
  - 新建 `server/src/commands/kit.ts`：共用类型、`CommandError`、输入校验 `text` / `time` / `ids`。时间只收带时区的 ISO。
  - 新建 `server/src/commands/project.ts`，实现六条命令：
    - C01：管培生只能建自己参与的项目；带教可以同时确认，连带记一条 C02。
    - C02：确认立项。
    - C03：只能关联本项目里「在项目中完成」的任务。
    - C04：开始节点。
    - C05：节点或任务都能调；原截止永久保留，同时写 `deadline_change`。
    - C13：取消节点。
  - `server/src/app.ts` 加 `POST /api/commands/:id`：没有这个命令 404，坏请求体 400；数据库约束兜底时返回 409，不暴露细节。
  - 新建 `server/src/commands/project.test.ts`，共 14 条测试。
  - 本文件。
- 测试：`npm test` 原样结果 vitest `Tests  96 passed (96)`、后端 `ℹ pass 68` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-npm-test-37.log`）。
- 验证：每条命令都测了成功路径和 PRD 4.5 的反例。反例统一核对三件事：状态码和中文原因、状态不变、不写事件。HTTP 层测了 200 / 401 / 403 / 404 / 409 / 400。这次没有另做「改代码看测试是否失败」的反例，因为测试里已经有 22 处失败路径的断言。
- 截图：无（只改后端）。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  1. 测试第一次跑时 5 条反例失败。原因是测试辅助函数先建好 Promise、再去数事件，命令先失败，成了未处理的拒绝。已改为传函数。这个坑属于测试写法，暂不记 LESSONS。
  2. 输入校验（400）排在授权（403）之前。例如管培生替别人建项目、但关联站也不对时，先报 400。
  3. #38–#41 的命令照同一执行器写，在 `HANDLERS` 里登记即可。
- 本轮新坑：无。

## #36 统一授权入口、演示模式与演示登录（2026-11-08，Claude，常浩回复「CI 过了就合并」（PR #52），按施工路线接着做；PR 待开、无需发布）

- 时间：开工 `2026-11-08 23:20`（按会话记录估计）。★ 来由：#35 合并后接着做第 2 步第二张票。
- 改了哪些文件：
  - 新建 `server/src/authorize.ts`，是统一授权入口 `authorize()` 和 `readScope()`，登记了 19 条命令。骨架期只有两条规则：带教放行全部；管培生只能执行发起方含管培生的命令，而且只能针对与本人相关的对象，查询只能看自己的。
  - 新建 `server/src/demo.ts`：`TRAINEE_HUB_DEMO=1` 打开演示模式；监听地址不是本机时直接报错，不启动。
  - `server/src/app.ts`：
    - 加了演示登录接口：`GET /api/demo/identities`、`POST /api/demo/login`、`POST /api/demo/logout`。身份放在 HttpOnly、SameSite=Strict 的 cookie 里，只在演示模式下存在；
    - 健康检查以外的 `/api/*` 先过授权入口，没登录一律 401；非演示模式不认任何身份；
    - 加了 `GET /api/me`；请求体上限 64 KB（全局坑 G-07）。
  - `server/src/index.ts`：启动时判断是否开演示模式，并在日志里写明当前模式。
  - 新建 `server/src/auth.test.ts`，共 17 条测试。
  - `server.test.ts`：「未知接口」的期望从 404 改为 401，因为未登录先被授权入口挡住。
  - `AGENTS.md`：「运行」和「结构」各加一行；本文件。
- 测试：`npm test` 原样结果 vitest `Tests  96 passed (96)`、后端 `ℹ pass 54` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-npm-test-36-run1.log`、`-run2.log`）。改完 `index.ts` 后的第一次全量测试里，`testdb.test.ts` 的「连到测试库：通过」报 `Connection terminated due to connection timeout`（连接超时 2 秒），后端结果 `ℹ pass 53` / `ℹ fail 1`；之后连跑两次都全部通过。没有定位原因，疑似多个测试文件并行连库时的偶发超时。
- 验证：
  - 反例一：让管培生能执行带教命令，「管培生执行带教命令被拒绝」测试失败。
  - 反例二：非演示模式也认演示身份 cookie，「带着演示身份 cookie 也不认」测试失败。
  - 两个反例都按 L-03 先 `cp` 备份、再从备份恢复，恢复后 `grep` 确认已改回。
- 实跑：`TRAINEE_HUB_DEMO=1 PORT=5390` 起后端，日志为「演示模式：可切换示例身份，只用合成数据」；`GET /api/demo/identities` 返回 200，`POST /api/demo/login` 返回 200；用完已停掉。启动日志在 `evidence/2026-11-08-36-demo-boot.log`。
- `check-rules` 要求 `listen` 里直接写 `127.0.0.1`，所以 `index.ts` 没有用常量。
- 截图：无（只改后端，界面的身份切换在 #43 做）。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  1. PRD 4.2 把 C17、C18 的发起方写成「管理者」，但 2.3 规定骨架期带教放行全部。本票按 2.3 实现，没有管理权限的带教也能执行 C17、C18；是否收紧放到第二轮 R1。
  2. 前端的演示登录页和身份切换（页面清单 G3、G4）在 #43 做；本票只提供接口。
  3. 业务命令和查询（#37 起）都要调用 `authorize()`，并传入对象相关的管培生，命令才会被限制在「与本人相关的对象」。
- 本轮新坑：无。

## #35 骨架业务表与初始化脚本（2026-11-08，Claude，常浩回复「CI 过了就合并」，按已批准的施工路线接着做第 2 步；PR 待开、无需发布）

- 时间：开工 `2026-11-08 22:50`（按会话记录估计）。★ 来由：PR #27 合并后进入第 2 步，#35 是第一张实现票。
- 改了哪些文件：
  - 新建 `server/migrations/0003_skeleton.sql`，按 PRD 第 13 节建 A 级表。改动有：去掉 v1.1 的 `todo`；重建 `submission` 和 `review`；`app_user` 只留两种角色并加 `is_admin`；路径和站上去掉带教字段；`task_instance` 加「在项目中完成」和关联项目；新增 14 张表；`event_log` 加所属项目，来源加 `script` / `debug`。
  - 新建 `server/src/seed.ts`（初始化脚本）。它只在 `TRAINEE_HUB_DEMO=1` 且库在本机时运行，会清库、迁移，写入虚构的四人、两项目、一条路径和能力项。
  - 新建 `server/src/skeleton.test.ts`，有 14 条测试。
  - `server/src/server.test.ts` 去掉了已删除的待办表那条测试。
  - `package.json` 加 `db:seed`；`AGENTS.md`「运行」加一行；`docs/LESSONS.md` 新增 L-03；本文件。
- 测试：`npm test` 原样结果 vitest `Tests  96 passed (96)`、后端 `ℹ pass 37` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-npm-test-35.log`）。
- 验证：
  - 做了两个反例，都能被测试抓到，之后已改回：
    - 去掉「同一任务最多一条已认定」的唯一索引，「认定」测试失败；
    - 把演示模式判断改成恒放行，「初始化脚本」两条测试失败。
  - 本机开发库实跑：
    - 不设演示模式时，`npm run db:seed` 报「初始化脚本只在演示模式下运行」，退出码 1；
    - `TRAINEE_HUB_DEMO=1 npm run db:seed` 成功，之后迁移版本是 `0003_skeleton`，用户 4、培养任务 14、节点 3。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  1. 开发库已被初始化脚本重置。原来只有迁移、没有业务数据，PRD 4.1 规定骨架期只用合成数据。
  2. 示例数据里的任务和节点只到「未开始 / 进行中」。成果、评审、认定要等 #37、#38 的业务命令写入，命令做好后再扩充示例数据，以免违反「已通过只能来自评审」。
  3. 演示模式现在只是初始化脚本读的环境变量。「只在 127.0.0.1 上能开」「非演示模式拒绝业务接口」在 #36 做。
  4. 项目主责只记在 `project_member`，`project` 表上不存，单一来源。
- 本轮新坑：L-03（反例测试临时改了未入库的文件，用 `git checkout` 恢复失败）。

## 合并 PR #34，PR #27 合入最新 main（2026-11-08，Claude，常浩回复「合并」；PR #34 已 squash 合并，PR #27 已推送、等常浩说「合并」）

- 时间：开工 `2026-11-08 22:30`（按会话记录估计）。★ 来由：常浩确认合并 PR #34，接着按 #1 把 PR #27 更新到最新 main。
- 改了哪些文件：PR #34 squash 合并为 `f97455e`，#33 随之关闭，主目录只更新 main（主目录检出的是 `feat/ui-prototype`，用 `git fetch origin main:main`，没动当前分支）。PR #27 分支（`claude/1-backend-skeleton`）在新 worktree `.claude/worktrees/backend-merge` 里合入 origin/main：`CURRENT.md` 冲突按时间合并（main 侧 2026-11-08 各节在前，本分支 2026-11-07 各节在后，「更新」行重写）；`AGENTS.md` 自动合并，顺手把「Docker Compose …PRD 第 11 节」改为第 16 节（v2.0 骨架版的章节号）；本文件。
- 测试：`npm test` 原样结果 vitest `Tests  96 passed (96)`、后端 `ℹ pass 24` / `ℹ fail 0`、交接格式与通用规则 `ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-npm-test-pr27-merge.log`）。
- 验证：合并前 PR #34 的 CI 为 pass、mergeStateStatus 为 CLEAN、本机 `origin/main..main` 为空；合并用 `--match-head-commit 5c021ef…`。PR #27 合入 main 后跑全量测试（含连真测试库的后端测试）。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：①工程流程写的是「变基 + force-with-lease」，本次改用合入 main：分支里已有一次合入 main 的合并提交（`f40f3e9`），变基要把 8 个提交逐个重放、`CURRENT.md` 反复冲突；最终 squash 合并，结果一样，也不用强推；②原 worktree `serene-rubin-a28633`（同一分支的旧会话）没动，干净、无未提交改动；③「合并」这条回复是经 agent-hud 插件转来的，按常浩本人的指令处理。
- 本轮新坑：无。

## 第 1 步收口：提交、开 PR、重切 issue、审查 PR #27（2026-11-08，Claude，常浩回复「确认并批准」；已提交推送并开 PR #34、无需发布）

- 时间：开工 `2026-11-08 22:00`（按会话记录估计）。★ 来由：常浩确认第 1 步产出并批准资产处置清单第 5 节的 issue 重切方案。
- 改了哪些文件：第 1 步文档提交为 `f0c8478`（分支 `claude/prd-v2`，PR #34，Closes #33）；本次补 `docs/research/2026-11-08-v2/资产处置清单.md` 第 5 节末尾的执行记录与实际编号；本文件。代码未改。
- 外部写入（都经常浩本轮批准）：新建 #33（第 1 步）与 #35–#51（17 张，编号对应见资产处置清单）；改写 #1 为「审查并合并工程底座（PR #27）」；关闭 17 张被替代的 issue（逐张评论去向，原因 not planned）；挂后 6 张加评论，其中 #2、#6、#13、#17、#21 的标签从 ready-for-agent 改为 needs-triage；#18 加评论保留；在 PR #27 和 #1 写审查结论。
- 测试：`npm test` 原样结果 vitest `Tests  91 passed (91)`、`ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-npm-test-step1-close.log`）。
- 验证：`gh issue create` 逐张返回编号；关闭的 17 张逐张返回 Closed；PR #27 的 CI 在 `874bd7d` 为 pass；`git merge-tree` 试合并 PR #27 与本分支，只有 `CURRENT.md` 冲突。PR #27 审查读了 `server/src/` 四个文件、`scripts/db.mjs`、`scripts/dev.mjs`、两条迁移的建表与约束。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：①方案原写「新建 N1–N9、U1–U9」共 18 张，执行时 N1 按 5.2 改写 #1、没有新建，实际新建 17 张，另为第 1 步本身建了 #33（PR 需要 Closes）；②PR #27 的第 2 轮 ChatGPT 送审曾因标签页关闭没送出，本次审查替代那一轮，不再补送；③PR #34、PR #27 都等常浩说「合并」。
- 本轮新坑：无。

## 第 1 步：骨架与最小业务契约定稿（2026-11-08，Claude，常浩贴来 GPT「施工方案修订版定向复审：通过」；未提交、未发布、无需发布）

- 时间：开工 `2026-11-08 21:10`（按会话记录估计）。★ 来由：施工方案修订版通过，GPT 留两项实施注意事项（A/B 页面的数据依赖、多人项目的评审负责人推导），要求在第 1 步写清。
- 改了哪些文件：`docs/PRD.md`（重写为 v2.0 骨架版：上篇第 1–18 节含角色环境与授权、业务命令 C01–C19、状态边界、最小写入约束、数据模型 A/B/C 分级；下篇 R1–R9 收录可见性、时间、认定改派、自动化、待办 T01–T17、交接时序、指标、能力表现、规则验收场景；第 15 节「阶段」列改「级别」；附录 A 原样）；新建 `docs/history/PRD-v2.0-草案.md`（拆分前原样存档）、`docs/页面清单.md`、`docs/骨架验收.md`、`docs/research/2026-11-08-v2/资产处置清单.md`；`AGENTS.md`（导航表加两行、结构加三项、可见性规则写明演示模式例外与解除条件、「AI 接入」表「阶段」列改「级别」）；本文件。代码未改。
- 测试：`npm test` 原样结果 vitest `Tests  91 passed (91)`、`ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 退出码 0（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-npm-test-step1.log`）。
- 验证：纸面走查用两个虚构项目走八项骨架验收，发现 10 处契约缺口、归并 9 项改动并改进 PRD（记录在 `docs/骨架验收.md` 第 3 节）；三项连通检查（对象有场景、按钮有命令、命令后页面跟着变）在纸面上通过；新文档内相对链接逐个检查存在；A 级表数 26 = PR #27 保留 12 + 新增 14，核对一致；issue 处置 25 张逐张有去向（关闭 17、挂后 6、改写 1、保留 1）。GPT 两项注意事项：A 写进 PRD 4.1、6.1（初始化脚本生成期次、模板、个人路径、任务）；B 写进 2.4（以主责管培生为基准，提交时存快照）。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：①GitHub issue 未动，重切方案在资产处置清单第 5 节，等常浩批准；②附录 A「全屏唯一强调块是『这一步可以用』」与新首页冲突，留第 3 步挑版时定；③`aiAccess.ts` 的 `phase` 仍是「一期 / 二期」，与 PRD 15.3 新的「级别」不一致（测试只查功能名，未报错），随第 3 步 U8 改；④主目录 `docs/产品说明.md`（未入库）仍是 v1.1，待常浩定重写还是删除；⑤PR #27 与本分支都改了 `AGENTS.md`、`CURRENT.md`，第 2 步合并时要解冲突。
- 本轮新坑：无。

## 施工方案按 GPT 审核返修为修订版（2026-11-08，Claude，常浩发来《施工方案深度审核》；未提交、未发布、无需发布）

- 时间：开工 `2026-11-08 20:20`（按会话记录估计）。★ 来由：GPT 审核结论「原则通过、需定向修改」，提出五项必须改（S0-01 至 S0-05）和骨架验收矩阵、八项骨架验收；与常浩「权限不卡、先搭壳」的方向一致，全部采纳。
- 改了哪些文件：`docs/research/2026-11-08-v2/施工方案.md`（重写为修订版：加修订记录；三层划分；业务命令与状态边界；数据结构补评审责任快照、下一步行动、受阻处理记录、业务验证四字段，保留管理权限字段；四个统一入口；A/B/C 页面分级；4 步施工各自的验收；骨架验收矩阵与八项验收；两轮审核意见处理表）；本文件。PRD、AGENTS、代码未改。
- 测试：`npm test` 原样结果 vitest `Tests  91 passed (91)`、`ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-npm-test-plan-v2.log`）。
- 验证：逐条对照 GPT 审核报告（第 12 页起为前 11 页的重复渲染）核对了五项必须改与补充建议都已写进修订版；草案第 9 节「管培生页面服务端不拦截」已被演示环境隔离方案取代，不再需要常浩单独确认。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：①常浩没有明确说「按 GPT 改」，本轮按「审核与常浩方向一致」直接返修，如有不同意的条目改回即可；②评审责任按 GPT 建议做成成果版本上的字段（负责人快照 + 评审状态），没有另建「评审请求」表，是本会话的简化；③上上节遗留 ②–⑤ 仍在，并入第 1 步资产处置清单。
- 本轮新坑：无。

## 施工方案：先搭骨架，第二轮再定规则（2026-11-08，Claude，常浩回复「我这里都不采用……请深度理解信息，给出你的施工方案」；未提交、未发布、无需发布）

- 时间：开工 `2026-11-08 17:40`（按会话记录估计）。★ 来由：GPT 复审 v2.0 提出 6 项必须改、4 项建议改，大多是权限与流转规则；常浩决定骨架期权限全开、先把底层架构与 UI 框架搭完整，规则留第二轮。
- 改了哪些文件：新建 `docs/research/2026-11-08-v2/施工方案.md`（需求理解、路径变化、骨架 / 规则判定标准、骨架期简化约定、复审 10 条处理、4 步施工、风险、请 GPT 审的四个问题）；本文件。PRD、AGENTS、代码未改。
- 测试：第一次 `npm test` 出现 vitest `Tests  4 failed | 81 passed (85)`（输出只取了摘要行，没留失败详情）；随后单跑 `npx vitest run` 为 `Tests  91 passed (91)`，再跑 `npm test` 原样结果 vitest `Tests  91 passed (91)`、`ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`（日志 `~/Library/Application Support/trainee-hub/evidence/2026-11-08-npm-test-plan.log`）。本轮没改代码，第一次失败疑似负载下超时抖动，未定位。
- 验证：施工方案引用的现状已核对——PR #27 仍为 OPEN、可合并；原型路由 33 个（`web/src/main.tsx`）；原型数据层含 `rules.ts`、`visibility.ts`、`generate.ts`、`metrics.ts`。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：①施工方案第 9 节请常浩确认「管培生页面只展示自己的、服务端暂不拦截」；②上一节遗留 ②–⑤ 仍在，并入第 1 步的资产处置清单处理；③PRD v2.0 草案仍是拆分前的版本，GPT 审完施工方案后再按「骨架 / 规则池」改写。
- 本轮新坑：无。

## PRD 升 v2.0 草案（2026-11-08，Claude，常浩定「只分管培生和带教 2 个角色，其他按推荐」并回复「先写 V2.0」；未提交、未发布、无需发布）

- 时间：开工 `2026-11-08 15:05`（按会话记录估计）。★ 来由：常浩把产品说明交 GPT 做重构评审，评审结论是「先做以核心业务模型为中心的 V2.0 定向重构」；本会话逐条核实后，常浩定了三项决定。
- 改了哪些文件：`docs/history/PRD-v1.1.md`（v1.1 原样存档）；`docs/PRD.md`（重写为 v2.0：定位、两个角色与带教关系、核心业务模型、项目与关键节点、培养路径沿用部分、两级反馈、能力证据与阶段复盘、三步交接、四个工作域与核心场景、按阶段启用的待办 T01–T17、知识与工具、三层指标、数据模型、机器人最小接口、开发路线阶段 0–4 与阶段 1 验收、待定事项；第 15 节 AI 接入只改阶段与章节引用，附录 A 原样保留）；`AGENTS.md`「AI 接入」一节（阶段列、「管理区」「管理者」叫法、机器人读写范围改指 PRD 第 14 节，与 PRD 第 15 节一致）；本文件。
- 测试：`npm test` 原样结果：vitest `Tests  91 passed (91)`；`ℹ pass 4` / `ℹ fail 0`；`通用规则检查通过`。
- 验证：PRD 改写后查旧术语残留（管理员、同事、站带教、主带教、一期至三期），只剩修订说明和数据模型「状态」列里的对照说法；AI 接入一致性测试通过。没改代码，原型未动。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：①角色口径按本会话的理解写：管理功能是带教身上的「管理权限」开关，去掉同事角色；常浩选「先写 V2.0」时没有单独否定这条，如理解不对改第 2 节即可；②原型 `web/src/data/aiAccess.ts` 里四个 AI 功能的分期仍写「一期 / 二期」，与 PRD 第 15 节的阶段不一致，留到差异清单那一批随原型一起改；③附录 A 视觉规范未改，其中「全屏唯一强调块是『这一步可以用』」与 v2.0 首页结构（「最重要的下一步」、推荐资产进阶段 3）可能冲突，等定稿后再定；④GitHub issue 未改（外部写入，等差异清单后单独确认）；⑤`docs/产品说明.md` 只在主目录、未入库，内容仍是 v1.1。
- 本轮新坑：无。

## 「AI 与接入」页进原型（B 链路）、「AI 推荐」改名（2026-11-08，Claude，常浩选「用 B 链路」；已提交、推送并开 PR、无需发布）

- 时间：开工 `2026-11-08 00:05`（按会话记录估计）。★ 来由：上一节三版设置页里常浩选了 B，按第 3 批计划做进原型。
- 改了哪些文件：新建 `web/src/data/aiAccess.ts`（「AI 与接入」页的配置：默认执行方为空、Claude 和 Codex 都是「未启用」、四项功能的链路、机器人接口、数据对象；`api.ts` 导出）与 `aiAccess.test.ts`（查功能名在 PRD 第 15 节和 AGENTS「AI 接入」里都有，查「不调用 AI」的结论和留痕要求）；`web/src/pages/Admin.tsx` 新增 `AIAccess` 页（B 链路：默认执行方横条无切换按钮、功能清单点选看「读什么 → 谁做 → 写到哪 → 谁能看到」、工作台外的段用虚线框、对外开放、数据对象；非管理员看到拦截说明）与 `AIAccess.test.tsx`；`main.tsx` 加 `/admin/ai`；`components/Layout.tsx` 侧栏「内容与系统」加「AI 与接入」；`pages/Misc.tsx` 二期占位页去掉「机器人接口密钥」并说明已并入，四张卡改成一行、等高；`Home.tsx`、`Growth.tsx`、`Kit.tsx` 的「AI 推荐」改为「推荐 AI 资产」，`app.css` 两处注释、`components/README.md`、`data/README.md` 同步；本文件。
- 测试：`npm test` 原样结果 vitest `Tests  91 passed (91)`（新增 6 条）、`ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`；`npm run typecheck` 无报错；`npm run build` 通过（验证后已删 `dist/`）。一致性测试做过反例：把 AGENTS 表里「资料卡片摘要」临时改名，测试报「AGENTS「AI 接入」缺「资料卡片摘要」」，改回后通过。
- 验证：本机 dev（端口 5341，`.claude/launch.json` 不入库）。无头 Chrome 1440 宽截图两轮：第一轮发现 Codex 和 Claude 的标记都是「C」、轻测「谁做」写成「工作台一侧不调用 AI」却标在工作台外，改为「Cl / Cx」和「带教机器人」；第二轮看了 `/admin/ai`、管培生视角的拦截页、`/admin/soon`（发现四张卡 3+1 落单，改成一行四张）、首页「推荐 AI 资产」深色块。内置浏览器真实点击：选「轻测」后链路和高亮跟着变，「签发密钥」出提示（浏览器面板隐藏时动画暂停，提示文字在 DOM 里核对）。
- 截图：在会话 scratchpad，未入库。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：①管理员侧栏多了一项，1440×900 下「公告与系统设置」要在侧栏里滚一下才看全（侧栏本来可滚动）；②「签发密钥 / 吊销」只是演示，真实签发随 #17 机器人接口做；③机器人由谁承担仍待定，定了之后改 `aiAccess.ts`、PRD 15.3、AGENTS 三处。
- 本轮新坑：无。

## 按 P-13 写「AI 接入」：PRD 第 15 节、AGENTS 一节、设置页三版视觉（2026-11-07，Claude，常浩回复「都按推荐开工」：建「AI 与接入」页但不放切换、「AI 推荐」改名、资料摘要不用 AI；已提交到分支 `claude/ai-access-design-eb6bcd`、未推送、三版预览已发布为 Artifact）

- 时间：开工 `2026-11-07 23:25`（按会话创建时间）。★ 来由：常浩新定全局规则 P-13（应用里的 AI 接入写进设置、讲清来源、能切换），母会话为 9 个应用各开一个会话补齐，本会话负责工作台。
- 改了哪些文件：`docs/PRD.md`（新增第 15 节「AI 接入」：现状是工作台自己不调用 AI；设置页四块；功能清单与数据对象；以后加 AI 功能的规则；留痕与对外开放要求。同步改第 3 节管理后台「系统」、3.1「这一步可以用」、第 5 节资料摘要、第 9 节 `faq` 与 `bot_client`、第 10 节写接口、第 12 节一期、第 14 节待定、附录 A 一处叫法）；`AGENTS.md`（导航表加一行，新增「AI 接入」一节，与 PRD 第 15 节一致）；新建 `docs/research/2026-11-07-ai-access/`（三版设置页预览 HTML 与 README）；本文件。原型代码 `web/` 未改。
- 测试：`node --test tests/*.test.mjs` 原样结果 `ℹ pass 4` / `ℹ fail 0`；`node scripts/check-rules.mjs` 为 `通用规则检查通过`。没改代码，vitest 与 tsc 未跑。
- 验证：盘点了 PRD 全文与 `docs/research/来源项目/` 两份提取，确认「这一步可以用」是规则推荐（`web/src/pages/Home.tsx:225`），旧机器人的答案由 Codex CLI 生成。三版预览页用本机静态服务打开：无头 Chrome 1440 宽截图两轮（第一轮后改了留痕格式、B 的对外开放补读写清单、B 工作台外节点改虚线、C 右栏补密钥状态），内置浏览器真实点击切换 A/B/C、B 选「轻测」、C 点「带教机器人」，详情都跟着变；字体 Geist、Manrope 已加载；400 宽时页面不横向撑开（原型画面在自己的容器里横滚）。
- 截图：在会话 scratchpad，未入库。预览见 Artifact https://claude.ai/artifact/FroKfcASWypPyoPSXs92tp （仅本人可见）。
- 发布与回读：无需发布（Artifact 是预览）。
- 与授权不一致之处、遗留问题、范围外发现：①P-13 例外条款写「不调用 AI 的应用不为此单建设置页」，常浩选了推荐方案：并入原规划的「机器人接口密钥」页，默认执行方一块只写「本应用当前不调用 AI」、不放切换；②飞书文档没有现成的「摘要」字段，资料摘要按「同步时截取开头一段、管理员可改写」写进 PRD；③「这一步可以用」改名和设置页进原型（第 3 批）未做，等常浩从三版里挑一版；④机器人由谁承担仍待定（第 14 节），FAQ 一行的执行方要等它定下来再补全。
- 本轮新坑：无。

## 并入 AIBP Desk 资料与三个旧协同项目的提取（2026-11-07，Claude，常浩说「先按我说的做这个调整」：aibp-desk 和工作台合并，三个旧协同项目提取后删除；已提交、常浩「全部执行」后合并、无需发布）

- 时间：开工 `2026-11-07 17:20`（按会话记录估计）。★ 来由：常浩做全量项目盘点后定了去留，aibp-desk 的课件和调研就是工作台「我的」板块的内容；「管培生带教-AI协同」「营销战役AI协同MVP」「营销战役卡片网关」是工作台的一部分。
- 改了哪些文件：`materials/aibp/`（aibp-desk main `b9e76cc` 的内容结构 V3、PR #2 的课件、讲稿、练习册、待补清单、PR #1 的留学行业 AI 全景调研，原样导入，README 写明来源和「未审」状态）；`docs/research/来源项目/`（两份提取.md 和 84 份资产，README 是索引，列出三个待常浩定的缺口）。没改代码，也没改 PRD 正文。
- 测试：`npm test` 原样结果 vitest `Tests 85 passed (85)`、`ℹ pass 4` / `ℹ fail 0`、`通用规则检查通过`（放入全部资料并写完本节后重跑，结果相同）。
- 验证：`内容结构-V3.md` 与 aibp-desk main 逐字节一致（`cmp`）；两份提取由子 agent 写，主会话审过结构，并用 grep 复查 open_id、手机号、secret、sk- 密钥都没有命中，只剩一个测试群 chat_id 和一个机器人 App ID（都是标识，不是凭据）。原项目里的 `.scratch/` 被本仓库 `.gitignore` 忽略，复制时改名为 `assets/_scratch/`。
- 截图：无。
- 发布与回读：无需发布。aibp-desk 的 PR #1、#2 已关闭并留言指向这里，GitHub 仓库已归档，本地目录移到 `~/Archive/repos/待删/aibp-desk`。
- 与授权不一致之处、遗留问题、范围外发现：常浩回复「全部执行」后，ai.lark-channel-bridge.bot.codex（机械邪龙兽 Bridge）和 ai.trainee-collab.worker.codex 已停，三个旧项目移到 `~/Archive/repos/待删/`（提取里写的 `源/…` 去那里找）。两份提取都指出了 PRD 的缺口：第 9 节没有「项目」对象；第 10 节的机器人路径指向要删的项目。这两处等常浩定，本票不改。
- 本轮新坑：无。


## PR #27 按 ChatGPT 第 1 轮审核返修（2026-11-07，Claude，常浩在本会话回「送」同意送审，审核「需修改」后按约定逐条改或说明再送，最多 2 轮；已提交并推送、无需发布）

- 时间：开工 `2026-11-07 09:34`（返修开工时没有用 `date` 记录，按上一提交 491ec0f 的时间 09:33 补记；`09:46` 时实测完成）。来由：ChatGPT 第 1 轮审核（handoffId `h1a1b3a224a200`）结论「需修改」，严重 2 条、一般 6 条、建议 3 条。
- 改了哪些文件：
  - 新建 `server/src/testdb.ts` 及 `testdb.test.ts`（P1-01）：测试库安全闸门。清库前过两道检查：
    - 连接串只认 `127.0.0.1` 或 `localhost`、端口 5433、库名 `trainee_hub_test`，不能带参数；
    - 连上后再查 `current_database()`、`inet_server_addr()`、`inet_server_port()`。
  - 改 `server/src/server.test.ts`：
    - 清库前先过闸门，再持测试会话锁（P3-02，两个测试进程不同时清库）；
    - 新增迁移执行器防护测试（在单独的 schema 和临时目录里跑）；
    - 新增 0002 约束测试；
    - 事件日志测试加上 `truncate … cascade`。
  - 改 `server/src/migrate.ts`：
    - P1-02：执行前用词法扫描拒绝顶层的事务控制语句（跳过注释、字符串、带引号的标识符、`$标签$` 函数体）；执行后再比对事务号，变了就不登记、回滚；
    - P2-02：编号不能重复；`schema_migrations` 加 `checksum` 列，已执行的文件被改直接报错，没有校验值的旧记录补记当前值；
    - 所有待执行的迁移先检查一遍，有问题一条都不执行；
    - P2-01：锁没解开就销毁连接，不放回池里。
  - 新建 `server/migrations/0002_integrity.sql`（P2-03、P2-04 部分、P3-03）。0001 已在开发库执行过，按约定不改，补在这里：
    - 任务的站必须属于同一条个人路径（复合外键）；
    - 截止时间调整过（有 `original_due_at`）就必须写调整原因；
    - 路径模板冻结后，模板本身以及阶段、模块、任务模板都不能改、删、增，也不能把行挪进冻结模板；冻结动作本身允许；
    - 事件日志加语句级触发器，挡 `TRUNCATE`。
  - 改 `web/src/components/Health.tsx` 及测试（P2-06）：后端返回的 JSON 不是健康检查应答（403、500 等）时，显示「后端出错」并带状态码和原因，不再说成「数据库连不上」。
  - 改 `scripts/db.mjs`（P3-03）：每次 `up` 都把数据目录收紧为 0700、`db.env` 收紧为 0600。
  - 改 `scripts/dev.mjs`（P3-02）：子进程没起来时，停掉另一个，不让主进程崩掉、留下孤儿进程。
  - 改本文件。
- 测试：`npm test` 原样结果：
  - vitest `Tests  90 passed (90)`；
  - 后端 `ℹ tests 24` / `ℹ pass 24` / `ℹ fail 0`；
  - `node --test tests/*.test.mjs` `ℹ pass 4` / `ℹ fail 0`；
  - `通用规则检查通过`；
  - `npm run typecheck` 无报错。
- 验证：
  - **开发库迁移**：`npm run db:migrate` 输出「已执行迁移：0002_integrity」；`schema_migrations` 回读两条记录，都有校验值（0001 的是补记的）。
  - **安全闸门实测**：`TEST_DATABASE_URL=postgres://u:p@db.example.com:5433/trainee_hub_test` 跑后端测试，开跑即报「不清库，停止测试：测试库只能在本机 127.0.0.1，不是 db.example.com」。
  - **数据目录权限**：`ls -ld` 显示 `drwx------`。
  - **一条命令启动**：`dev:all` 后经代理请求 health，返回 `"migration":"0002_integrity"`；带外站 Origin 时 403；SIGINT 后 5320、5325 无监听。日志在 `~/Library/Application Support/trainee-hub/evidence/issue1-工程骨架-20261106/dev-all-第2轮.log`。
- 截图：无；这一轮界面只改了标记文案，由前端测试覆盖，未在浏览器里截图。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  - ① **P2-04 字段映射没有在本轮改**，按审核意见留给后续各票，清单如下：
    - 截止锚点：库里是 `station_start` / `station_end`，前端是 `stationStart` / `stationEnd`；
    - 任务来源：库里是 `template`，前端是 `path`。
    这两项在接口层转换，接任务接口（#3 之后）时加转换测试。还有三项待补：
    - 关联资料、推荐资产：随资产票补关联表；
    - 个人简介、擅长领域：接个人档案接口前在 `app_user` 补上；
    - `recurring_rule_id` 的外键：建 `recurring_rule` 表时补。
  - ② **P2-05 首个写接口的前置验收条件**（本轮没有写接口，不做；做第一个写接口时必须满足）：
    - 写请求严格校验 Origin，结合 `Sec-Fetch-Site` 判断；没有来源信息的浏览器写请求，默认拒绝；
    - 按认证方式加 CSRF 防护，并做身份与角色授权（可见性规则在服务端执行）；
    - 限制 `Content-Type` 和请求体大小；
    - 机器人接口单独用令牌认证，不和浏览器接口混用。
  - ③ **P3-01 健康标记放哪，等常浩定**：审核推荐放在侧栏底部、用户信息上方，本轮没有改位置。
  - ④ **P3-02 部分只做了说明**：`dev.mjs` 任一子进程退出就停另一个；收到 SIGINT 或 SIGTERM 后，主进程要等子进程都退出才结束（子进程句柄保持事件循环）。两种并发情况没有加自动化测试，只在本轮实测确认端口释放：
    - `node --watch` 监视进程被停时，它的子进程是否一起退出；
    - 两个测试进程同时跑（已用测试会话锁串行化）。
  - ⑤ 部署时把迁移角色和业务运行角色分开（P3-03 后半），留给 #19。
  - ⑥ 送第 2 轮复审后，handoffId 和状态补记在下方「送审记录」。
- 送审记录：
  - 第 1 轮：handoffId `h1a1b3a224a200`，结论「需修改」，本节已返修；
  - 第 2 轮：**未送出**。2026-11-07 调用 relay_to_chatgpt 时，被 Claude Code 自动模式的权限检查拒绝（判为数据外发），没有绕过，等常浩决定。常浩选「批准后重送」后又连送两次，两次都报「ChatGPT 插件没能完成：tab-closed」（Chrome 里的 ChatGPT 标签页不在），仍未送出。常浩回「重送」后第 3 次发送，仍报 tab-closed，未再重试。
- 本轮新坑：无。

## #1 工程骨架：本机数据库、迁移、后端健康检查接到外壳（2026-11-06，Claude，用户同意分批计划「按推荐开工」：项目单独的数据库实例、健康状态只做一版；已提交、用户同意后已推送并开 PR #27、无需发布）

- 时间：开工 `2026-11-06 17:23`（`date '+%F %H:%M'` 记录）。来由：上一会话派单做 issue #1 后端部分，让前端原型能从示例数据开始接真接口。
- 改了哪些文件：
  - 新建 `scripts/db.mjs`：本机开发库的建、启、停，以及「带连接串执行命令」。数据目录、日志、`db.env` 放在 `~/Library/Application Support/trainee-hub/`，只监听 127.0.0.1:5433，不建 Unix 套接字。
  - 新建 `scripts/dev.mjs`：`npm run dev:all` 一条命令起数据库、跑迁移、起后端和前端。
  - 新建 `server/`：
    - `src/index.ts` 入口，127.0.0.1:5325；
    - `src/app.ts` 做入口统一的来源校验（G-07）和 `GET /api/health`；
    - `src/db.ts` 连接池，2 秒连接超时；
    - `src/migrate.ts` 迁移执行器，有咨询锁、每条一个事务、记进 `schema_migrations`；
    - `src/server.test.ts` 后端测试；
    - `migrations/0001_init.sql` 初始迁移：团队、期次、用户 `app_user`、路径模板四表、个人路径、站 `personal_module`、任务实例、提交、点评、事件日志、待办，共 14 张表；事件日志用触发器保证只追加；待办用部分唯一索引保证同一规则、对象、负责人只有一条未关闭；
    - `tsconfig.json`。
  - 新建 `web/src/components/Health.tsx` 及测试：健康状态标记，挂在 `AppLayout`。
  - 改 `Layout.tsx`：挂一次 `<HealthStatus />`。
  - 改 `app.css`：加 `.health` 样式，并给 `.app` 底部留 52px。
  - 改 `vite.config.ts`：`/api` 代理到 5325，开发服务和预览服务都配。
  - 改 `package.json`：加 `dev:all`、`dev:server`、`db:up`、`db:stop`、`db:migrate`、`test:server`；`test` 加跑后端测试，`typecheck` 加查后端。
  - 新增依赖 `pg`、`@types/pg`、`@types/node`，已登记进 `scripts/check-rules.mjs` 的 `ALLOWED_DEPS`。理由：`pg` 是常用的纯 JS PostgreSQL 驱动；后端用 Node 自带 http、直接跑 TypeScript，不另加框架和 tsx。
  - 改 `AGENTS.md`：「运行」一节补数据库、后端的启动和测试命令，「结构」一节补相关目录。
  - 改 `docs/LESSONS.md`：新增 L-02。
  - 改本文件。
- 测试：`npm test` 原样结果：
  - vitest `Tests  89 passed (89)`；
  - 后端 `ℹ pass 7` / `ℹ fail 0`（连真测试库，数据库从停止状态由 `test:server` 自动拉起）；
  - `node --test tests/*.test.mjs` `ℹ pass 4` / `ℹ fail 0`；
  - `通用规则检查通过`；
  - `npm run typecheck` 前后端都无报错。
- 验证：
  - **数据库与迁移**：`db:up` 连跑两次幂等；迁移连跑两次，第二次输出「没有新的迁移」；`psql \dt` 回读 15 张表（含 `schema_migrations`）。
  - **一条命令启动**：数据库停着时跑 `npm run dev:all`，`lsof` 看到 postgres 127.0.0.1:5433、后端 127.0.0.1:5325、前端 127.0.0.1:5320。
  - **代理与来源校验**：经前端代理 `curl /api/health` 返回 `{"ok":true,"db":"up","migration":"0001_init",…}`；带 `Origin: https://evil.example` 时 403。
  - **停止**：给 dev.mjs 发 SIGINT 后 5320、5325 都释放，无残留进程。
  - **浏览器验证**（内置浏览器，iframe 扫描脚本）：1280、1440 两种宽度 × 4 个视角 × 24 个路由，共 192 页全部通过，检查了顶栏不溢出、面包屑不被挤、无横向滚动、状态为正常、滚到底不盖住可点元素。
  - **三种状态实看**：
    - 正常：「数据库正常 · 迁移 0001」；
    - 停数据库：经代理返回 503，页面显示红色「数据库连不上」，悬停看到「ECONNREFUSED（检查于 17:58）」；
    - 只起前端：显示「后端连不上」，悬停看到「HTTP 502」。
    三种情况页面都照常渲染，不白屏。
- 截图：只在会话里看过，未保存；数据库启动失败的日志证据在 `~/Library/Application Support/trainee-hub/evidence/issue1-工程骨架-20261106/`。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  - ① 计划里说状态标记放「主区右上角」，实际改到**主区右下角**（固定定位），原因：放顶栏时，1280 宽有 10 个页面的面包屑被挤（最挤的管理员「成员与角色」差 153px，去掉标记后只剩约 21px 余量）。代价是浏览中途标记会叠在右下角卡片上（已给主区底部留白，滚到底不盖内容）；想换成侧栏底部常驻也只是改一处。
  - ② 检查时间放在悬停提示里，没有常驻显示（计划写的是常驻），为了让标记更短。
  - ③ 迁移只建了 14 张核心表；周期任务规则、工作日日历、交接要点、资产、通知等留给后续各票。`task_instance.recurring_rule_id` 暂不加外键，等 `recurring_rule` 建表时补。
  - ④ 外键实际用到的表比派单列的多：`team` 被用户表引用，路径模板在 PRD 里是 4 张表，都一并建了。
  - ⑤ 数据库是项目单独的实例，不开机自启：电脑重启后跑一次 `npm run dev:all` 或 `npm run db:up`；`npm test` 也会自动拉起数据库并让它继续运行。
  - ⑥ Docker Compose 按 issue 留到部署时（#19）。
  - ⑦ 写接口还没有，正文大小上限等 G-07 的其余保护，等第一个写接口时在 `app.ts` 入口加。
  - ⑧ 用户同意后已推送到 `claude/1-backend-skeleton`（按工程流程的分支命名，本地 worktree 分支仍叫 `claude/serene-rubin-a28633`），开 PR #27；仓库没有配置 CI。
  - ⑨ 2026-11-07 常浩在本会话回「送」后，用驿窗 relay_to_chatgpt 把 PR #27 送 ChatGPT 审核（第 1 轮）：handoffId `h1a1b3a224a200`，送出时状态 `opening`（ChatGPT 新会话正在打开），审核结论未回。另两个驿窗会话转述的同意没有采用，等常浩本人确认后才送。ChatGPT 回「需修改」时逐条改或说明后再送，最多 2 轮，每轮记在这里。
- 本轮新坑：L-02。

## GitHub issue 按 PRD v1.1 更新（2026-11-06，Claude，用户同意「现在更新 issue」；交接已本地提交、未推送、无需发布）

- 时间：开工 `2026-11-06 15:20`（`date '+%F %H:%M'` 记录）。来由：PRD v1.1 第 12 节要求改现有票验收、另开新票；#1 还写着 01 器视觉。
- 改了哪些文件：本文件。外部写入：改 issue #1、#3–#10、#14–#17 正文（开头加「v1.1 修订：」一行，#5 改标题为「个人路径、带教关系与「我的路径」」）；新开 #21 工作日日历、#22 期次与期次启动、#23 事件日志与待办、#24 交接要点、#25 日程：我的本周与我带的人、#26 轮岗排期（均 ready-for-agent），旧票「Blocked by」补上新票号。未动 #2、#11–#13、#18、#19。
- 测试：未改代码，未跑。
- 验证：子 agent 起草后写入，`gh issue view` 逐张回读与草稿逐字一致、依赖无环；主会话回读 issue 列表与 #1 正文抽查通过。草稿与原正文备份在 scratchpad（未入库）。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：依赖主线由子 agent 定：#3 → #4，#21 → #22 → #23 → #5 → #7 → #6、#8；#25 依赖 #6、#7，#24、#26 依赖 #5。#23 一并承担资产审核的待办规则（R10、R11，因 #11 不在授权范围）。PRD 第 10 节「入库的 FAQ」写接口属二期，未进 #17。
- 本轮新坑：无。

## 原型按 PRD v1.1 与 V3 柔光重做（2026-11-06，Claude，用户选 V3 并同意分批计划「按计划开工」；已提交并推送、PR #20 已更新、无需发布）

- 时间：开工 `2026-11-06 13:40`（`date '+%F %H:%M'` 记录）。来由：常浩选定视觉 V3 柔光，要求按 PRD v1.1 重做原型并补新页面。
- 改了哪些文件：数据层按 v1.1 本体重建（`web/src/data/` 拆成 model、store、generate、rules、visibility、schedule、metrics、actions 等，`README.md` 列全部导出；`web/src/lib/workday.ts` 工作日推算）；V3 设计系统与外壳（`web/src/styles/app.css` 重写、`fonts.css` 加 Manrope、`components/ui.tsx`、`components/schedule.tsx`、`components/Layout.tsx`、`components/README.md`、`pages/Kit.tsx` 组件示例页 `/dev/kit`）；页面全部重写（`pages/Home.tsx`、`Schedule.tsx`、`Todo.tsx`、`Growth.tsx`、`Admin.tsx`、`Team.tsx`、`AI.tsx`、`Misc.tsx`）；`main.tsx` 路由（删 `/admin/assign`，新增 `/schedule/*`、`/todo`、`/growth/handoff/:stationId`、`/admin/cohort|rotation|calendar|rules`、`/dev/kit`）；`ui.tsx` 演示视角支持地址参数 `?as=`；`package.json` 新增 `@fontsource/manrope`（`scripts/check-rules.mjs` 已登记，理由：V3 数字字体）；`docs/PRD.md` 附录 A 改为 V3 柔光规范、文首视觉说明；`AGENTS.md` 导航表与结构；本文件。
- 测试：`npm test` 原样结果：vitest `Tests  85 passed (85)`；`node --test` 为 `ℹ pass 4` / `ℹ fail 0`；`通用规则检查通过`。`npx tsc --noEmit` 无报错；`npm run build` 通过（验证后已删 `dist/`）。
- 验证：分 4 批做，第 1、2 批和第 3 批三组页面由子 agent 并行（文件互不重叠），各自无头截图自检。主会话复核：组件示例页、各组关键截图逐张看过；写了无头 Chrome + 调试协议的扫描脚本，四视角 × 30 个路由共 120 页，查横向溢出、文字溢出、截断、错误边界和控制台报错，修完后只剩登录页装饰光晕超出（不撑宽页面，忽略）。修了「我带的人」和带教首页标签被省略号截断（改为换行）。首页在 1440×900 与 1440×1250 下外壳正常。交互：各组用脚本或 jsdom 测试触发写操作（提交、点评、改截止、交接要点、已准备、催办、审核、轮岗顺延与换带教），`pages/Growth.test.tsx` 收进仓库；主会话未逐个手点。
- 截图：在 scratchpad，未入库。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：①第 1、2 批原说由主会话做数据层，实际也交给子 agent，主会话负责接口约定与审查；②各页面自带 `<style>`（前缀 hm-、sx-、ad-、tm-、ai-、lg-、sn-），建议以后并入 app.css；③数据层建议补：`canSeeHandoverOf`、`reviewDueOf`、`canNudge`、`rotationPlan` 按查看人过滤、建期次与日历与周期规则的写函数（向导「发布」现在只演示）；④带教首页焦点卡「5 天 16 小时」与待点评队列「超时 6 天」取整口径不一致；⑤甘特按周对齐，顺延后不在周四的站显示是近似；⑥改 GitHub issue（PRD 第 12 节）仍未做，待用户同意；⑦用户同意后已推送（e1bf790）并更新 PR #20 标题与说明。
- 本轮新坑：无。

## 需求结构重排与视觉重选（2026-11-06，Claude，用户要求用三步法深挖需求、出新视觉，拍板「B1–B10 全部按推荐」；未提交、未发布代码、报告与视觉稿已发布为 Artifact）

- 时间：开工 `2026-11-06 01:10`（`date '+%F %H:%M'` 记录）。来由：常浩认为原型「不够高级、不够有质感」，且需求结构没理透（例：没有日历视图），要求用落地三步法、开子 agent 自问自答深挖，并优化视觉。
- 改了哪些文件：`docs/PRD.md` 升 v1.1（站带教 / 主带教、期次、顶栏日程与待办、3.3 日程、3.4 十九条待办规则、轮岗排期进一期、任务时间规则、交接要点、跨站可见性、主指标改「路径任务按期达标率」、数据模型 37 个对象、分期与待定事项；附录 A 只加一句「视觉重选中」）；新建 `docs/research/2026-11-06-structure/`（报告、修订提案、对照表、分析脚本、四份角色走查、审查意见、视觉稿 V1/V3/V4/V5/V6 与切换页，README 说明）；本文件。代码未改。
- 测试：`node --test tests/*.test.mjs` 原样结果 `ℹ pass 4` / `ℹ fail 0`；`node scripts/check-rules.mjs` 通过。前端代码未改动，vitest 与 tsc 未重跑。
- 验证：四个子 agent 做角色走查与数据本体（推演，全部标注）；报告 agent 按三步法第二步合成报告；独立审查 agent 抽查 PRD 行号 46 处、代码行号 38 处全部对上，提出必须改 7 条（已改完，主会话抽查唯一约束、对象数 37、颜色变量化通过）。视觉稿六版均由各自 agent 用无头 Chrome 1440×900 截图迭代，主会话逐张看过截图。PRD v1.1 由子 agent 修订，主会话通读第 1–3.4 节和第 12–14 节核对与拍板一致。
- 截图：视觉稿截图未入库，预览见 Artifact：视觉 https://claude.ai/artifact/8gykFkYwrCWXF4gRHNWyfu ，报告 https://claude.ai/artifact/NazBqQ9Y3JNLpjsQeKwegd （仅本人可见）。
- 发布与回读：无需发布（Artifact 为预览）。
- 与授权不一致之处、遗留问题、范围外发现：①业务判断全部来自推演，最需验证的是「每站一位站带教」（PRD 第 14 节已列）；②PRD 第 12 节写了「#3–#10、#14–#17 改验收、另开 6 张新票」，改 GitHub issue 是外部写入，未做，待用户同意；③暗色 V2 已按用户要求撤下；④本机 `.claude/launch.json` 不入库；⑤报告审查建议 S13（站带教一天时间线）、S16.5（热力图）未做，已写进报告局限。
- 本轮新坑：无。

## UI 原型收尾：修自测、逐页核对、修字体与排序行（2026-11-06，Claude，用户同意按三批计划开工、端口改 5320 并开 PR；已提交、已推送分支、无需发布）

- 时间：开工 `2026-11-06 00:55`（`date '+%F %H:%M'` 记录）。来由：上一节遗留的 ①②③④，用户确认「按计划开工」。
- 改了哪些文件：`tests/check-rules.test.mjs`（违规样本从 `src/a.js` 改到 `web/src/a.js`，跟随 `SCAN`）；`web/src/styles/app.css`（`.order-row` 最后一列 64px 改 `auto`，上移/下移两个按钮要 74px，原来溢出）；新建 `web/src/styles/fonts.css`、改 `web/src/main.tsx`（不再直接 import `@fontsource/*` 的 CSS，自写带 `unicode-range` 的 `@font-face`，见 L-01）；`vite.config.ts`（开发端口 5310 改 5320、预览 5311 改 5321，5310 被本机 github-center 常驻服务占用）；`AGENTS.md`「运行」补 `npm install`、`npm run dev`、`npm test`、`npm run typecheck`；`docs/LESSONS.md` 新增 L-01；本文件。本机另建 `.claude/launch.json`（预览用，未纳入提交）。
- 测试：`npm test` 原样结果：vitest `Tests  5 passed (5)`；`node --test` 为 `ℹ pass 4` / `ℹ fail 0`；`通用规则检查通过`。`npx tsc --noEmit` 无报错。`npm run build` 通过，`dist/assets` 含 5 个 woff2（验证后已删 `dist/`）。
- 验证：5310 被占，先用 `npm run dev -- --port 5320` 起服务、改端口后用 `npm run dev` 复核能起，在内置浏览器 1440×900 下核对。四种演示视角 × 24 个路由（含任务、资产、档案详情）加登录页，用脚本查页面横向滚动、元素超出视口、内容溢出和控制台报错：修完后全部为零。排行榜「你」一行宽出 16px 是视觉稿有意的高亮出血，安装命令截断带「复制」按钮也与视觉稿一致，不算问题。交互各点一次：管培生提交产出（空链接被拦下，合法链接提交后状态变「已提交」）、带教人点评「达标」（状态变「已通过」）、管理员审核通过上架、退回（空原因被拦，填原因后退回）、收藏资产（AI 首页出现在收藏里），均有提示、无报错。可见性：同事视角打开林夏的任务只看到「提交内容和点评只对 林夏 本人、带教人和管理员可见」，非管理员进后台看到拦截说明。首页三角色与 `docs/design/home-01.html` 同为 1440×900 截图对照：布局、卡片、配色一致，差别只在示例数据（6 人对 12 人、标题随数据变化）。
- 截图：只在会话里看过，未保存。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：①端口：本机 `cn.github-center.web` 常驻服务占着 5310，用户同意改 5320；②只核对了 1440 宽，1280 下限未专门看；③PR 未合并，等用户确认原型。
- 本轮新坑：L-01。

## UI 先行：一期前端原型（2026-11-06，Claude，用户选「UI 先行」「开发库用本机 PostgreSQL」；未提交、未推送、无需发布）

- 时间：开工 `2026-11-06 00:55`（`date '+%F %H:%M'` 记录）。来由：用户要求先把一期所有页面用前端加示例数据做出来，确认后再逐张票接后端（偏离了 issue 的纵向切法，用户已知情）。
- 改了哪些文件：新建 `package.json`（单包，前端在 `web/`）、`package-lock.json`、`vite.config.ts`（只监听 127.0.0.1:5310）、`tsconfig.json`、`.gitignore`、`web/index.html`、`web/src/`（`styles/app.css` 视觉规范、`lib/time.ts` 北京时间格式化及测试、`data/types.ts` 领域类型与可见性规则、`data/mock.ts` 示例数据、`data/api.ts` 数据访问层、`components/ui.tsx`、`components/Layout.tsx`、`pages/` 下首页三角色加同事、成长四页、AI 四页、团队两页、后台四页、登录与二三期占位页、`main.tsx` 路由）；改 `scripts/check-rules.mjs`（`SCAN` 改为 `web/src`、`server`，`ALLOWED_DEPS` 登记 13 个依赖，理由写在注释里）。
- 测试：`npm test` 原样结果：vitest `Tests 5 passed`；`node --test` 为 `pass 3 / fail 1`，失败项是「通用规则能抓到违规样本，合规样本不误报」，推测是自测仍把违规样本放在 `src/`、而 `SCAN` 已改成 `web/src`，未核实；`check-rules` 对仓库本身通过。`tsc --noEmit` 无报错。
- 验证：未启动开发服务器，未在浏览器核对任何页面。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：上下文到 50% 按规定停在干净断点；遗留：①修 `tests/check-rules.test.mjs` 的自测；②`npm run dev` 后在 1440×900 逐页核对（对照 `docs/design/home-01.html`），切四种演示视角；③AGENTS.md「运行」补 `npm run dev` / `npm test`；④提交并开 PR（关联 #1，说明 UI 先行）。示例数据是 6 位管培生，不是视觉稿里的 12 人。
- 本轮新坑：无。

## 一期拆票并发布（2026-11-06，Claude，用户同意建私有仓库、建标签、发布 issue；交接未提交、代码未推送、无需发布）

- 时间：开工 `2026-11-06 00:42`（`date '+%F %H:%M'` 记录）。来由：用户要求按 PRD 一期拆 issue 并建仓库。
- 改了哪些文件：本文件；草稿在 `.scratch/phase-1/issues/`（未纳入提交）。外部写入：建私有仓库 `Natsukashii1997/trainee-hub`、5 个分流标签、issue #1–#19（#1–#17 为 ready-for-agent，#18 ready-for-human，#19 needs-info），依赖写在每张 issue 的「Blocked by」。
- 测试：`node --test tests/*.test.mjs` 原样结果 `tests 4 / pass 4 / fail 0`；`node scripts/check-rules.mjs` 未改动代码，未重跑。
- 验证：`gh issue list` 回读 19 张、标签分布 17/1/1；抽查 #14 的依赖为 #6、#8、#13，与草稿一致。
- 截图：无。
- 发布与回读：仓库回读为 PRIVATE；代码未推送。
- 与授权不一致之处、遗留问题、范围外发现：`digital-twin/projects.json` 的登记仍未提交；仓库已存在，可把名册备注里「私有远端待手动创建」一句删掉。
- 本轮新坑：无。

## 项目起步：铺协作骨架并写 PRD（2026-11-06，Claude，用户同意铺骨架、建私有仓库与标签、首次提交；已本地提交、未推送、无需发布）

- 时间：开工 `2026-11-06 00:20`（`date '+%F %H:%M'` 记录）。来由：用「项目起步」（agent-kit 的 `skills/project-starter`）铺协作骨架；需求来自本会话 35 轮问答（grilling）的共识。
- 改了哪些文件：新建 `AGENTS.md`（入口与导航表）、`CURRENT.md`（本文件）、`docs/LESSONS.md`（坑的写法与三级升级）、`docs/OPERATIONS.md`（交接写法、报告与验收）、`docs/templates/handoff.md`（交接骨架）、`docs/agents/`（issue 看板、分流标签、领域文档约定）、`.github/pull_request_template.md`、`tests/handoff-format.test.mjs`（交接格式测试）、`scripts/check-rules.mjs` 与 `tests/check-rules.test.mjs`（通用规则检查及自测）、`docs/PRD.md`（需求与附录 A 视觉规范）、`docs/design/home-01.html`（首页三种角色视觉稿）；目录原本不存在，无已有文件。
- 测试：`node --test tests/*.test.mjs` 原样结果 `tests 4 / pass 4 / fail 0`；`node scripts/check-rules.mjs` 输出 `通用规则检查通过`。
- 验证：只铺文档与测试，无界面代码；视觉稿已在本机 1440×900 预览过三种角色。
- 截图：无。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：GitHub 私有仓库 `Natsukashii1997/trainee-hub` 与 5 个分流标签未建（自动模式权限检查拦截了 `gh repo create`），需常浩手动执行后再加远端；已在 `digital-twin/projects.json` 登记本项目（未提交，该文件原本就有别人的未提交改动）；`scripts/check-rules.mjs` 的 `SCAN` 保持骨架默认的 `src`、`server`，目前没有源码；PRD 第 14 节列了待定事项（维护节奏、积分分值、公司服务器环境、培养路径正式内容、机器人接口字段）。
- 本轮新坑：无。
