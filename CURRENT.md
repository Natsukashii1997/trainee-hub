# 当前状态

当前阶段目标：PRD v4.0 阶段 0「地基」：飞书扫码登录、资源库、上传取用收藏、最小管理（[PRD v4.0](docs/PRD-v4.0.md) 第 8 节）。（2026-12-18 常浩回复「确认prd」，#104）

更新：2026-12-27。**网站已对外开放：https://natsukashii.cn**，用飞书登录，只收同一个飞书企业、并且在应用可用范围里的人。线上是 `f7e4880`（12-27 00:04 起，#219 左上角品牌标识 A2 与浏览器图标套组；此前是 `bb9b6fd`，12-26 23:15 起，#217 GitHub Tidings 服务器取数试跑，页面不变；此前是 `e870f35`，21:32 起，#215 页头统一 B 版、FAQ 按提问人筛选、AI News 更新胶囊与轻盈高频页头点阵；此前是 `9fdec65`，20:23 起，#213 全站视觉精修与 8 项主题呼应动效；再之前是 `5e4a3f4`，18:56 起，#211 动效第二批；再之前是 `d301fea`，18:09 起，#209 动效；再之前是 `f89a2e4`，15:30 起，#207 全站细节打磨；再之前是 `e7ac80d`，10:49 起，含 #202/#203 分享详情「使用示范」6 套预置组件库与后台空闲生成管道，以及 #198/#200、#199/#201、#196/#197、#190–#195，迁移到 `0032_v4_demo_spec`）。飞书应用的可用范围 2026-12-25 14:09 起是企业全部成员，已有 3 位同事登录。唯一下一步：2027-01-24 前由常浩办公安联网备案。以下是以前的记录：2026-12-24。`natsukashii.cn` 的 ICP 备案已通过，公网还没开；平台在阿里云服务器上。这个站改成常浩和几个朋友用的个人分享网站，知识库改成 LLM Wiki（#161）。#161 的 PR 2026-12-24 17:43 已合并并发布到服务器，第一次扫描已完成，AI 正在整理。#168 的 PR 2026-12-25 00:18 合并并发布。#170 的 PR 2026-12-25 02:20 合并并发布，线上重扫完成。唯一下一步：#172（每页每周拿飞书原文核对）审查通过后合并、发布。以下是 12-23 以前的记录：知识库同步（#127）和飞书收录的平台部分（#128）已合并并发布到服务器（飞书密钥 2026-12-22 已放到服务器，线上知识库 148 篇）；知识库只接「路觅管培知识库」一个空间，飞书答疑和收录用亚古兽（常浩 2026-12-22 定）。亚古兽答疑的 MCP 工具（#130）已合并并发布，还没装到亚古兽上，给谁用常浩 2026-12-22 说回头再定。样例截图、包内文件、填表类型、AI 辅助和首页滚动带（#132）已合并并发布。开公网前的准备（#134）：异地备份、一条命令开公网、安全审查的修复已合并并发布；还差什么跑 `bash scripts/go-live.sh check`。AI 助手 2026-12-22 已接到线上；之后还要装亚古兽。用途标签管理、搜索范围、翻页、GitHub 项目页（#123）已合并并发布到服务器，项目数据每天自动传（#125）。发现页两个栏目 AI News（#142）、GitHub Tidings（#144）的新版都已发布。单独的登录页已去掉，首页右上角是「登录」（#150，2026-12-23 发布并验收）。2026-12-23 对着 PRD 走完全流程，查出的问题已修好并发布（#152、#154、#156）。

主线：GitHub Tidings 并进平台（#216）｜完成 2/6

- ✅ 取数、出榜、写简介、停更提醒的代码（2026-12-26，本机用真实数据和现在的榜单逐条比过，四个榜名单、名次一致）
- ✅ 审查、合并、发布，服务器上开始取数（2026-12-26 23:15，`bb9b6fd`；页面仍读旧的，历史榜 50 个和旧的一致）
- ❓ 服务器用的只读 GitHub token：要常浩亲手建
- ⏳ 试跑 3 天，从放好 token 那天算起；服务器的 `project_doc`（kind 为 board）和旧站都按天留着榜单，到时逐天比，脚本在 `evidence/projects-216/compare.mjs`
- ⏳ 切换：页面改读新的
- ⏳ 停旧站（每日更新、网页、导出）和周报，代码和数据不删；清掉平台里的旧导出脚本

主线：TraineeOS v4.0 分享平台｜完成 2/7

- ✅ PRD v4.0 定稿：常浩 2026-12-18 回复「确认prd」（#104）
- ▶ 阶段 0 · 地基：飞书扫码登录、资源与版本、上传取用收藏、最小管理；界面开工前先请常浩定风格基调
- ▶ 阶段 1 · 分享好用：功能 04、01、07 已做；首页搜索和最近上新（滚动带）已做，「我的常用」放在「我的资源」里，不上首页（常浩 2026-12-22 定）
- ✅ 阶段 2 · 发现：AI News「速读」（#142）、GitHub Tidings 卡片切换加两个榜（#144）都已上线。对着 PRD 第 8 节的标准「发现页每天有新内容，点进去能打开原文」查过（2026-12-23）：线上取到的 AI News 27 条里当天的有 10 条，都带原文链接；GitHub Tidings 每天四次自动传，101 个链接打得开 100 个，另一个当天被 GitHub 下架
- ▶ 阶段 3 · 知识：飞书知识库卡片、问答记录、三组搜索（平台侧已做，知识库 148 篇已同步；机械邪龙兽的问答 2026-12-24 起自动写进来）
- ▶ 阶段 4 · 飞书联动：功能 12（机械邪龙兽-Coach 已在飞书跑通；常浩 2026-12-25 定先开放给一名内部管培生，按普通成员权限，不对外部用户开放，当天已生效。还没有这名成员的真实提问记录；要不要扩大范围由常浩定）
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

## v4.0 左上角品牌标识升级为 A2「蓝方伴侣·像素拆分重组」及浏览器图标套组同步（2026-12-26，Antigravity，常浩看过三版方案页后回复「选择A2」；PR #219 已合并，12-27 00:04 已上线，常浩 12-27 看过线上回复「验收」）

- 时间：开工 `2026-12-26 23:18`。来由：#218（落实常浩选定的 A2 方案，替换过具象的「归帆灯海」帆船图标，回归纯净平面晴空蓝方块 + 对称白胶囊眼，并增加四色像素拆分重组动效与同步浏览器图标套组）。已登记 DECIDED.md 一行并标注旧行取代。
- 改了哪些文件：
  - `web/src/v4/TopNav.tsx`、`web/src/v4/v4.css`：新增 `BrandLogo` 组件替换原 `.v4-sail-logo` SVG——`30×30px`、`border-radius: 8px` 纯净晴空蓝 `#0070e0` 平面方块与对称白胶囊眼；仅在 `.v4-root` 容器内监听 `pointermove`/`pointerleave` 做克制眼神微跟随（不挂全局 `window`/`document` 监听），配备随机自然眨眼、悬停弯眼微笑迸四色微像素火花，以及点击（含子页点回首页承接）与闲置偶发触发的 4 根首页同源四色像素竖条解构重组动效；`prefers-reduced-motion: reduce` 下全关、后台暂停、卸载全量清理定时器与监听。
  - `web/public/favicon.svg`、`web/public/favicon-32.png`、`web/public/apple-touch-icon.png`、`web/public/icon-512.png`：同步重绘为纯净晴空蓝方块 + 光学居中对称白胶囊眼套组（`favicon.svg` 兼顾深浅标签页，`apple-touch-icon.png` 为 iOS 满铺蓝底）。
  - `web/src/v4/BrandLogo.test.tsx`、`docs/DECIDED.md`、`docs/design/v4/左上角品牌标识-三版-2026-12-26.html`、`docs/design/v4/品牌标识-A2像素拆分重组-1440-2026-12-26.png`。
- 测试：`npm run typecheck` 通过；`npx vitest run` 原样结果 `Test Files  48 passed (48)` / `Tests  599 passed (599)`；`npm run test:server` 原样结果 `ℹ tests 612` / `ℹ pass 612` / `ℹ fail 0`；`node --test tests/*.test.mjs` 原样结果 `ℹ tests 29` / `ℹ pass 29` / `ℹ fail 0`；`check-rules` 通过；`npm run build` 通过。（返修后重跑）
- 审查：第 1 轮（受审 `4586e8e`）1 条 P1、3 条 P2、3 条 P3，已全部返修：P1 是 `<StrictMode>` 下从子页点回首页后 `.fx-split` 卡死，改用路由 `state` 承接、独立 `useEffect` 按 1120ms 复位；其余为修饰键和非左键点击不触发、切后台真正停掉定时器、失焦时眼神归零、每次调度复查减少动态效果、样式里的蓝色收成变量并清掉多余过渡、补全单测。返修自测时另发现并修掉一处：承接标记留在浏览历史里，刷新或后退会重播拆分，现在只认点击跳转。第 2 轮（受审 `81b32cb`，没参与编写的 Claude）通过，P0、P1 都是 0。
- 验证：本机编译 `dist/` 用 `chrome-headless-shell` 在 1440×900 实拍并量测首页与分享页：Logo 为 `30×30px`、`rgb(0, 112, 224)`、`radius: 8px`、`2` 白眼 + `4` 四色竖条；点击立即触发 `.fx-split` 显现四色像素波；分享页 `logoLeft === h1Left === 146.5px` 零误差左对齐；0 横向溢出、0 报错。返修后用 `chrome-headless-shell` 在开发版（`<StrictMode>` 双跑）和打包版各测一遍，接口用假数据：子页点回首页会承接拆分并复位，首页点击拆分并复位，刷新、后退不重播，减少动态效果时不拆分，尺寸、颜色、左边线不变。未在真实 Safari 标签页图标缓存刷新后实测。
- 截图：三版对比页 `docs/design/v4/左上角品牌标识-三版-2026-12-26.html`，基线截图 `docs/design/v4/品牌标识-A2像素拆分重组-1440-2026-12-26.png`，其余拆分态与分享页对齐图在 `evidence/logo-a2-live-2026-12-26/`。
- 发布与回读：2026-12-27 00:04 切到 `f7e4880`（备份 `/var/backups/trainee-hub/release-20261227-000447.dump`，没有新迁移），`/api/health` 正常。线上 `favicon.svg`、`favicon-32.png`、`apple-touch-icon.png`、`icon-512.png` 与仓库逐字节一致。`chrome-headless-shell` 1440×900：未登录首页（真接口）标识 `30×30px`、`rgb(0, 112, 224)`、圆角 `8px`，点击拆分并复位，没有脚本报错，控制台只有未登录的 401 和演示接口的 404；分享页要登录，用线上前端加假登录数据测，标识与标题左边线同为 `146.5px`，回首页承接拆分并复位，刷新不重播，0 报错。截图 `evidence/logo-a2-live-2026-12-26/live-*.png`。退回：服务器切回 `bb9b6fd`。
- 与授权不一致之处、遗留问题、范围外发现：审查留下 2 条 P2、1 条 P3，都不影响使用：`BrandLogo.test.tsx` 的 StrictMode 单测抓不住原来的卡死问题（两条路由复用同一个 `TopNav`，给两个 `div` 加不同的 `key` 即可）；切后台、减少动态效果、卸载的几处清理没有单测保护；从子页点标识回首页后直接退出登录会多播一次拆分。首页 1:1 结构与冬青黑体 300、分享页 280ms 发牌入场、书签丝带收藏、页头统一与点阵均未改动。
- 本轮新坑：无

### 改前改后功能对照

| 原有功能 | 改后状态 | 核对方式 |
|---|---|---|
| 点击左上角 Logo 返回首页 `/v4` 且保留无障碍标签 `${SITE_NAME} 首页` | 保持不变；点击同时触发 A2 四色像素拆分重组（子页回首页自动承接），减少动态效果时纯导航无动效 | `web/src/v4/BrandLogo.test.tsx`（7/7） |
| 首页不在全局 `window`/`document` 挂指针监听（`HomeV4.test.tsx` 约束） | 保持不变；Logo 视线追踪仅绑定在 `.v4-root` 容器并随卸载清理 | `web/src/v4/HomeV4.test.tsx`（17/17） |
| 顶栏与正文左轴精确对齐、浏览器图标套组齐全 | `30×30px` 精确左对齐（`146.5px`），`favicon.svg`/`favicon-32.png`/`apple-touch-icon.png`/`icon-512.png` 全量同步 | 1440px 无头 Chromium 实测与图标目视核验 |

## GitHub Tidings 的取数并进平台，先试跑（2026-12-26，Claude，常浩看过方案后回复「按方案做，周报停」；PR #217 已合并，23:15 已上线，服务器开始试跑，页面仍读旧数据）

- 时间：开工 `2026-12-26 21:52`。来由：#216，旧站取数不稳：代理一断就全断、缺一小时整天作废、一天只补 2 次。
- 改了哪些文件：
  - `server/src/projects/`（新）：取数进程，每 15 分钟一轮，只补缺的；规则照搬旧站。
  - `server/src/v4/projectsAuto.ts`、`ai.ts`：中文简介和精选归类走 AI 助手，和知识库整理、使用示范轮着做。
  - `server/src/v4/projectsWatch.ts`、`projects.ts`、`web/src/v4/ProjectBoards.tsx`、`Projects.tsx`：错过一整次更新时页面写明数据停在几号，飞书私聊提醒管理者。
  - `scripts/push-covers.mjs`、`net.mjs`、`schedule.sh`：封面图在 Mac 上做好传过去；`deploy/trainee-hub-projects.*`、`setup.sh`：服务器定时。
  - `server/migrations/0033_v4_projects.sql`；`docs/部署.md`、`PRD-v4.0.md`、`AI助手.md`、`AI接入.md`、`DECIDED.md`、`AGENTS.md`。更正了「大陆服务器连不上 GitHub」这句没实测过的话。
- 测试：`node --test "server/src/**/*.test.ts"` 原样结果 `ℹ pass 612` / `ℹ fail 0`；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 29` / `ℹ fail 0`；`npx vitest run` 原样结果 `Tests  592 passed (592)`。
- 审查：没参与编写的 Claude 审 `30a8b04`，结论通过（P0、P1 都是 0）；6 条 P2 修了 5 条、补了 1 条文档：缺好几个小时的一天不当成齐了、星数历史缺一段的算没核到、token 不对或被拒绝时这一轮不再发、一步最多 10 分钟、几个管理者里有人收不到不重复发、旧历史要先导入。
- 验证：本机临时库导入旧站历史数据，用真实上游跑：和线上同一期逐条比，近 7 天 20 个、近 30 天 19 个、精选 35 个、历史榜 50 个，名单和名次全部一致，新增星数差几颗到十几颗（两边取数时间不同）。断网跑一轮、恢复后中途强杀、再跑，补齐后结果仍一致。真 Claude 写简介和归类各试过。没验：服务器上长期取数稳不稳，要看试跑。
- 截图：`evidence/projects-216/`（正常、停更，1280 和 1440）。
- 发布与回读：23:15 切到 `bb9b6fd`（备份 `/var/backups/trainee-hub/release-20261226-231529.dump`，新迁移 `0033_v4_projects`），`/api/health` 正常。旧历史已导入服务器的新表（32 天事件、31 天总星数、3180 个仓库、752 条简介）。第一轮取数 1 分 45 秒，内存最高 102 MB；没有 token，历史榜出了，涨星榜和精选在等。Mac 上装了 `cn.trainee-hub.covers`（卸载 `bash scripts/schedule.sh covers uninstall`）。退回：服务器 `systemctl disable --now trainee-hub-projects.timer`，页面不受影响。
- 与授权不一致之处、遗留问题、范围外发现：简介只读 README，不再读仓库里的其他文档和 SKILL.md；没有 README、介绍又很短的仓库显示原文。试跑期间如果旧站停更，飞书提醒里列的原因是新取数程序的，对不上旧站；切换后就一致。
- 本轮新坑：无

## v4.0 页头统一（B 版）、FAQ 按提问人筛选、AI News 更新胶囊与轻盈高频页头点阵（2026-12-26，Antigravity，常浩看过三版对比页后选 B 并指定 FAQ 按提问人筛选与轻盈高频页头点阵，回复「合并」；PR #215 已合并，21:32 已上线，线上实观等常浩验收）

- 时间：开工 `2026-12-26 21:04`。来由：#214（落实常浩选定的 B 版统一双行页头、FAQ 按人名筛选、AI News 更新胶囊与校准后的清浅高频页头流动点阵）。已登记 DECIDED.md 一行。
- 改了哪些文件：
  - `server/src/v4/qa.ts`、`server/src/v4/coachQa.ts`：`GET /api/v4/qa` 新增 `asker` 精确过滤与当前身份可见范围聚合的 `askers` 名单（不泄露常浩私密问答人名）；`GET /api/v4/coach/featured` 新增 `askerName` 过滤与精选提问人 `askers` 名单。
  - `web/src/v4/api.ts`、`web/src/v4/Qa.tsx`、`web/src/v4/Featured.tsx`：FAQ「全部」与「精选」第二行统一采用与分享页同款的 `.v4-uses` 横向「提问人」筛选条（首位「全部人员」，后面动态列真实提问人），彻底消除原 FAQ「全部」下方 68px 白色空洞；「精选」保留渠道筛选在第一行工具区。
  - `web/src/v4/Knowledge.tsx`：知识库第二行主题筛选从下拉胶囊改为与分享页、FAQ 同款的横向无框文字标签条（`全部主题` + 各主题）。
  - `web/src/v4/Discover.tsx`、`web/src/v4/Projects.tsx`：`AI News` 标题旁补齐与 `GitHub Tidings` 同款的 `● MM.DD 更新` 胶囊（经 `fmtDate` 按北京时间格式化）及底边 `1px` 分隔线（`<PageHead line />`），双发现页镜像对齐。
  - `web/src/v4/pages.css`、`web/src/v4/ambient.tsx`：子页 `.v4-h1` 校准为 `"Geist Sans", "PingFang SC", "Hiragino Sans GB"` / `font-weight: 500` / `letter-spacing: 0` 对齐中英视觉字重（首页冬青黑体 300 不变）；收紧 `.v4-head-sub` 高度；`SubAmbient` 保留上一版清浅单格圆角竖条与四色设定，舞台扩展至整个顶部 210px 页头通栏白底带、提高至 16 路并发流与 0.46 轻透度（文字区柔光避让）并延续页头鼠标轻柔星尘。
  - `server/src/v4/coachQa.test.ts`、`web/src/v4/Qa.test.tsx`、`web/src/v4/V4App.test.tsx`、`docs/DECIDED.md`、`docs/design/v4/页头统一与流动点阵-三版-2026-12-26.html`。
- 测试：`npm run typecheck` 通过；`npx vitest run` 原样结果 `Test Files  47 passed (47)` / `Tests  591 passed (591)`；`npm run test:server` 原样结果 `ℹ tests 573` / `ℹ pass 573` / `ℹ fail 0`；`node --test tests/*.test.mjs` 原样结果 `ℹ tests 28` / `ℹ pass 28` / `ℹ fail 0`；`check-rules` 通过；`npm run build` 通过。
- 验证：本机编译 `dist/` 用 `chrome-headless-shell` 在 1440 宽实拍并测量 FAQ、知识库、AI News 三页：H1 均为 `30px / weight 500`，FAQ 与知识库页头高度严格同为 `100px`，FAQ 展示 `全部人员 / 胡贵兰 / 林瑶 / 杨菲` 横向筛选，AI News 展示 `12.26 更新` 胶囊与底线，清浅页头流动点阵可见度自然且不压文字、Logo 与账号区，0 溢出、0 报错。未在 Safari 或登录后真实数据上验过。
- 审查：独立审查员第 1 轮审 `796872d`（返修：1 条 P1 外部日期非法校验、3 条 P2、1 条 P3），全部修齐于 `3adc1ed`；第 2 轮复核 `3adc1ed` **通过**（P0/P1 清零，全部 P2/P3 关闭）；`change-review.mjs` 5 项测试改动机审全部通过；`CI/test` 绿灯。
- 截图：三版对比页 `docs/design/v4/页头统一与流动点阵-三版-2026-12-26.html`，实装基线图 `docs/design/v4/页头统一-FAQ按人名筛选-1440-2026-12-26.png`、`docs/design/v4/页头统一-AI-News更新胶囊-1440-2026-12-26.png`；其余在 `evidence/header-unify-214/` 与 `evidence/three-versions-2026-12-26-r2/`。
- 发布与回读：21:32 切换至 `e870f35`（备份 `/var/backups/trainee-hub/release-20261226-213241.dump`，无新迁移，当前迁移 `0032_v4_demo_spec`）；`/api/health` 返回 `{"ok":true,"db":"up","migration":"0032_v4_demo_spec"}`，未登录 `GET /api/v4/qa` 返回 `401`。用无头 Chromium（`chrome-headless-shell`）实测线上 `https://natsukashii.cn/v4/knowledge/qa` 与 `/v4/discover`（拦接口注合成数据）：FAQ 标题 `fontWeight: 500`、页头高度 `100px`、横向展示 `全部人员 / 胡贵兰 / 林瑶 / 杨菲`、页头点阵画布 `210px`；AI News 标题 `fontWeight: 500`、展示 `12.26 更新` 胶囊与底边锚线；无横向溢出、0 报错。未用登录态核验真实数据。回滚：`bash scripts/deploy.sh 9fdec65`。
- 与授权不一致之处、遗留问题、范围外发现：无未授权改动；首页 1:1 结构与冬青黑体 300、分享页 280ms 卡片墙发牌、书签丝带收藏均未改动。
- 本轮新坑：无

### 改前改后功能对照

| 原有功能 | 改后状态 | 核对方式 |
|---|---|---|
| FAQ 全部与精选可见性隔离（本人私密问答仅本人可见） | 保持不变；新增的提问人名单 `askers` 与 `?asker=` 筛选严格遵守同源 `qa_audience` 隔离 | `server/src/v4/coachQa.test.ts`（16/16）、独立审查第 1/2 轮核验 |
| 知识库主题筛选、搜索与全部/WIKI 切换 | 主题筛选改为与分享页同款的横向文字标签，URL 与过滤行为不变 | `Knowledge.test.tsx`、`V4App.test.tsx` |
| AI News 卡片堆叠、来源与失败降级提示 | 保持不变；新增北京时间 `● MM.DD 更新` 胶囊与底线，并补非法外部日期防护 | `Discover.test.tsx`（4/4）、线上实测 |
| 首页与分享页锁定项（冬青黑体 300、280ms 卡片墙、书签丝带） | 未改动 | `styles.test.ts`、`motion.test.tsx`、`git diff` |

## v4.0 全站获奖级视觉精修与 8 项主题呼应动效（2026-12-26，Antigravity，常浩看过独立 HTML 验收页后回复「全部保留」并确认收藏保留原书签丝带；PR #213 已合并，20:23 已上线，线上实观等常浩验收）

- 时间：开工 `2026-12-26 19:09`。来由：#212（按获奖级网站品质标准自检精修并加入与首页四色像素场呼应的 8 项动效）。已登记 DECIDED.md 两行。
- 改了哪些文件：
  - `web/src/v4/ambient.tsx`（新）：切页顶部四色像素潮汐条（`RouteTide`）、子页左右外缘轻柔四色像素漂流（`SubAmbient`，仅落在两侧安全留白带、不可见或减动效自动暂停）、复制/下载像素礼花（`burstPixels`）、卡片光标微光斑与主按钮磁吸（`useMicroCraft`）。
  - `web/src/v4/TopNav.tsx`、`web/src/v4/v4.css`：顶栏激活项蓝色像素滑标（首页隐藏）；首页滚动带文字加深至 `--v4-strip: #415467`（4.5:1+ 对比度）；主按钮斜向扫光与磁吸位移变量。
  - `web/src/v4/V4App.tsx`、`web/src/v4/shell.tsx`：接入全站微交互与切页潮汐、子页边缘像素漂流、内容带底部极轻冷雾呼吸层。
  - `web/src/v4/Markdown.tsx`、`web/src/v4/KnowledgePage.tsx`、`web/src/v4/Knowledge.tsx`：新增 `extractHeadings` 与标题锚点；知识库正文升级为 760px + 268px 双栏阅读，配顶部四色阅读进度条、随滚动滑动的右侧目录光标、`最近变化` 分隔与 `来源` 外链箭头；知识卡片新增 6 色确定性主题色点（`topicPaint`）与悬停右上箭头。
  - `web/src/v4/parts.tsx`、`web/src/v4/ShareCard.tsx`：统一资源卡抬头与去套框左引线排版；复制/下载接入 `burstPixels` 四色像素礼花；收藏保持原有 `<Bookmark />` 书签丝带图标不变。
  - `web/src/v4/Qa.tsx`、`web/src/v4/Trail.tsx`、`web/src/v4/Search.tsx`、`web/src/v4/Admin.tsx`、`web/src/v4/AiAccess.tsx`、`web/src/v4/newsKind.tsx`、`web/src/v4/NewsDeck.tsx`：FAQ 语义徽章与展开液态蓝线；时间线轴线展开、条目交错与当前条双波纹信标；搜索空查询态与分组计数；管理页用量表等宽右对齐与零值降噪；AI News「观点」改为 `peach`（朝霞柔杏色）。
  - `web/src/v4/pages.css`：全套双栏、视觉精修与 8 项动效样式（含分享蓝卡青蓝荧光笔、弹窗与时间线景深退让、三拍焦点入场及完整 `prefers-reduced-motion` 覆盖），未改动 `Masonry.tsx` 与 `.v4-tile` 280ms 发牌入场。
  - `web/src/v4/styles.test.ts`、`web/src/v4/Markdown.test.tsx`、`web/src/v4/pages.test.tsx`、`web/src/v4/motion.test.tsx`：更新演出白名单并补充新功能测试；新增 `docs/design/v4/全站视觉与动效验收-2026-12-26.html` 与三张 1440px 基线截图，更新 `docs/DECIDED.md`、`AGENTS.md`。
- 测试：`npx vitest run` 原样结果 `Test Files  47 passed (47)` / `Tests  588 passed (588)`；`npm run test:server` 原样结果 `ℹ tests 572` / `ℹ pass 572` / `ℹ fail 0`；`node --test tests/*.test.mjs` 原样结果 `ℹ tests 28` / `ℹ pass 28` / `ℹ fail 0`；`npm run typecheck`、`npm run build`、`check-rules` 退出码均为 0。
- 验证：本机编译 `dist/` 并用 Playwright `chrome-headless-shell` 拦截 `/api/v4/*` 注入虚构数据，在 `1280 / 1440 / 1920` 三档宽度核验全部 10 个核心路由与独立验收 HTML：`overflow: false`、`headerH: 64`、`logoLeft === h1Left`（67 / 147 / 387px）、`h1Top: 84`、`h1Font: 30px`、0 报错；逐项检视双栏目录、像素礼花、边缘点阵安全留白带（不压文字与 Logo）、AI News 观点色与书签丝带。未在 Safari 或登录后真实数据上验证，未测帧率。
- 审查：独立审查员第 1 轮审 `19502db`（返修：1 条 P0、3 条 P1、6 条 P2、2 条 P3）+ `change-review.mjs` 审原有测试改动（`styles.test.ts` 白名单过宽），全部 12 项修齐于 `f2caa05`；第 2 轮独立复核 `f2caa05` **通过**（P0/P1 清零，全部 P2/P3 关闭，未引入新阻断）；`change-review.mjs` 3 项测试改动机审全部通过；`CI/test` 绿灯。
- 截图：`docs/design/v4/视觉动效-知识正文双栏-1440-2026-12-26.png`、`docs/design/v4/视觉动效-分享与微光点阵-1440-2026-12-26.png`、`docs/design/v4/视觉动效-AI-News观点色-1440-2026-12-26.png`；交互验收页 `docs/design/v4/全站视觉与动效验收-2026-12-26.html`（镜像在 `evidence/award-motion-preview/`）。
- 发布与回读：20:23 切换至 `9fdec65`（备份 `/var/backups/trainee-hub/release-20261226-202335.dump`，无新迁移，当前迁移 `0032_v4_demo_spec`）；`/api/health` 返回 `{"ok":true,"db":"up","migration":"0032_v4_demo_spec"}`，未登录 `GET /api/v4/resources` 返回 `401`，线上 `V4App-CJArsG74.js` 与 `V4App-DFbilp84.css` 与 `f2caa05` 构建产物哈希完全一致。用无头 Chromium（`chrome-headless-shell`）实测线上 `https://natsukashii.cn/v4/share`（拦接口注合成数据）：顶栏与主内容 `z-index: auto`、「发现」下拉菜单 `elementFromPoint` 命中菜单内部不遮挡、`.v4-wall` 动画为 `none` 且卡片墙过渡 `0.28s`、收藏图标保持书签丝带（`M6 3h12v18l-6-4.5L6 21z`）、`RouteTide`/`SubAmbient`/顶栏蓝标均生效、无横向溢出、0 报错。未用登录态核验真实数据。回滚：`bash scripts/deploy.sh 5e4a3f4`。
- 与授权不一致之处、遗留问题、范围外发现：无未授权改动；首页 1:1 结构、像素星尘及分享页 280ms 发牌入场均未修改；收藏保持原书签丝带。
- 本轮新坑：无

### 改前改后功能对照

| 原有功能 | 改后状态 | 核对方式 |
|---|---|---|
| 首页 1:1 复刻结构、四色点阵与像素星尘 | 不变；滚动带文字加深至 `--v4-strip: #415467` 提升对比度，主按钮新增磁吸与斜向扫光 | `git diff`、1280/1440/1920 核验 |
| 分享页卡片墙 280ms 发牌入场与书签丝带收藏 | 完全不变；新增复制/下载四色像素礼花，蓝卡换高对比青蓝荧光笔 | `styles.test.ts`、`motion.test.tsx`、线上 `https://natsukashii.cn/v4/share` 实测 |
| 顶栏导航与下拉菜单、账号菜单 | 保留原交互与定位；新增子页晴空蓝像素滑标与跨页四色像素潮汐条 | 线上实测 `elementFromPoint` 命中下拉菜单内部 |
| 知识库正文、最近变化与来源 | 升级为 760px + 268px 双栏阅读，新增顶部阅读进度条与滚动联动目录滑标 | `Markdown.test.tsx`、`pages.test.tsx`、1440px 截图 |
| AI News / GitHub Tidings / FAQ / 时间线 / 搜索 / 管理页 | 交互与接口不变；AI News「观点」启用 `peach` 色，弹窗与时间线新增景深退让、FAQ 展开蓝线与时间线双波纹信标 | `npx vitest run`（588/588）、`npm run test:server`（572/572） |

## v4.0 动效第二批：去掉一条后合拢、书签和菜单开合、新发布高光、统一时长（2026-12-26，Claude，常浩看过样片后回复「都要，做进正式版」；PR #211 已合并，18:56 已上线，观感等常浩验收）

- 时间：开工 `2026-12-26 18:35`（正式版）。来由：#210。已登记 DECIDED.md 两行。
- 改了哪些文件：
  - `web/src/v4/motion.tsx`：`useSwap` 加 `gather`（去掉一条时等它淡完再合拢）和 `rows`（表格行，换位也滑）；新加 `Swap`、`useFold`（一次展开一条）、`Pop`（小菜单开合）。
  - `web/src/v4/fresh.ts`（新）：记住刚发布的资源，卡片亮过就忘。`Editor.tsx`、`BatchStudio.tsx` 发布后记下，`ShareCard.tsx` 亮一次。
  - `Mine.tsx`、`Captures.tsx`、`Admin.tsx`、`Detail.tsx`、`V4App.tsx`：接上这几个小件。
  - `pages.css`：对应样式；时长收成五档，成套的演出（卡片墙、AI News 翻牌、GitHub 扇形卡片、榜单画线）除外。`Masonry.tsx`、`.v4-tile`、`v4.css`（首页和顶栏）没动。
  - `motion.test.tsx`、`styles.test.ts` 加条目；`docs/DECIDED.md`、`AGENTS.md`、`docs/design/v4/动效-*.png` 两张。
- 测试：`npx vitest run` 原样结果 `Test Files  47 passed (47)` / `Tests  584 passed (584)`；`npm run test:server` 原样结果 `ℹ tests 572` / `ℹ pass 572` / `ℹ fail 0`；`npm run typecheck`、`npm run build`、`node --test tests/*.test.mjs`、`check-rules` 都通过。
- 验证：虚构数据的本机样片页，无头 Chromium，1440 宽，按真实时间逐帧量过位置：去掉一条、标签换位、删标签、批量条目展开和去掉都是先淡后合拢、没有叠在一起的帧，连点后没有残影。卡片墙入场拿 `origin/main` 和新版逐帧对：首次加载、加载更多、切回全部、发布后回来，280ms 发牌过程内全部一致；首次加载有两张卡片在 280ms 以后会再挪一次位置，`origin/main` 也这样，它按真实时钟走，两边偶尔对不齐。没在 Safari、真实数据上验过，没测帧率。
- 审查：独立 Claude 审 `06f684e`、复核 `bc52f57`（通过，P0/P1 清零）。第一次审，无 P0，1 条 P1：管理页删标签时，淡出的那一行被压在区块白底下面，看着是直接消失；已修，并按像素比对过修前（画出 0 像素）和修后（看得见），另外三处去掉一条的淡出本来就看得见。1 条 P2、3 条 P3 没改，见遗留。
- 截图：见 `docs/design/v4/动效-*.png`；其余在 `evidence/motion-demo-2/`。
- 发布与回读：18:56 切换至 `5e4a3f4`（备份 `/var/backups/trainee-hub/release-20261226-185613.dump`，无新迁移）；`/api/health` 正常，线上 `V4App` 的样式和脚本与本机同版构建哈希一致，未登录取资源返回 401。用无头 Chromium 打开线上页面、在浏览器里拦下接口换成虚构数据：恢复上架、标签换位、删标签、批量条目开合、发布后亮一下、账号菜单和「更多」菜单都放了动画，没有残影留下，Esc 先只关菜单；卡片墙从同一个左上角起点摊开、过渡 280ms；无报错。没有用登录身份看过真实数据。回滚：`bash scripts/deploy.sh d301fea`。
- 与授权不一致之处、遗留问题、范围外发现：（P2）批量条目在动画途中再去掉一条，残影和中间的条目会短暂跳位，随后自己恢复；（P3）批量条目的残影低 2px；`useFold` 中途反向、和 `useSwap` 叠用、发布后调 `markFresh` 没有自动测试；高光还没放完就打开又关掉那张卡片，收尾可能再闪一下（推断，未复现）；删标签时区块先缩短，最后一行会露在外面约 0.2 秒；列表只剩最后一条时，去掉后直接换成空状态，没有淡出。
- 本轮新坑：无

## v4.0 动效：卡片展开成详情、列表切换、收藏反馈、点阵加载（2026-12-26，Claude，用户看过样片后确认按样片做、加载用 C，并指定分享页卡片墙的入场不许改；PR #209 已合并，18:09 已上线，观感等常浩验收）

- 时间：开工 `2026-12-26 17:45`（正式版）。来由：#208。已登记 DECIDED.md 两行。
- 改了哪些文件：
  - `web/src/v4/motion.tsx`（新）：`useSwap`、`SwapGrid`（列表换内容）、`Bookmark`、`Roll`、`Loading`。不加动画库，用 CSS 和浏览器自带的 `element.animate`。
  - `web/src/v4/DetailModal.tsx`（新，从 `Detail.tsx` 搬出来重写）：弹窗从点的那张卡片长出来，关掉缩回去；正文没到时先有标题和点阵；卡片已经不在眼前时原地淡掉。独立页 `/v4/share/:id` 不变。
  - `Share.tsx`、`ShareCard.tsx`、`parts.tsx`、`Knowledge.tsx`、`Search.tsx`、`Qa.tsx`、`Featured.tsx`、`V4App.tsx`：接上这几个小件；点收藏图标马上变，没存上会退回去。
  - `session.tsx`、`qaPages.ts`：多给一个 `stale`（换了条件、结果还没回来），这时旧内容变淡；自己刷新、加载更多不变淡。
  - `pages.css`：对应样式，减少动态效果时全关、加载显示文字。`Masonry.tsx` 和 `.v4-tile` 没动。
  - `motion.test.tsx`、`motion.fake.ts`（新），`Share.test.tsx`、`styles.test.ts` 加条目；`docs/DECIDED.md`、`AGENTS.md`、`docs/design/v4/动效-*.png` 三张。
- 测试：`npx vitest run` 原样结果 `Test Files  47 passed (47)` / `Tests  577 passed (577)`；`npm run test:server` 原样结果 `ℹ tests 572` / `ℹ pass 572` / `ℹ fail 0`；`npm run typecheck`、`node --test tests/*.test.mjs`、`check-rules` 退出码都是 0。
- 验证：虚构数据的本机实测台，无头 Chromium，1440 宽。卡片墙入场拿 `origin/main` 的代码和新版逐帧对：首次加载、重新加载、加载更多、换筛选、网慢时换筛选共 567 个采样，每张卡片的位置、大小、透明度全部一致。弹窗展开和关闭逐帧看过；连点、途中关闭、快速连切后没有残影和卡住的隐藏卡片；减少动态效果时能开能关。没在 Safari、真实数据上验过，没测帧率。
- 审查：独立 Claude 审 `f373197`（`ec3b734` 只改了提交说明，内容相同），无 P0/P1，4 条 P2 全部补改，P3 改了 1 条（补改未复审）：变淡的 120ms 延迟被别的样式盖掉，取数再快也会闪；FAQ「精选」漏接列表过渡；保护卡片墙的测试拦不住叠加的动画；`stale` 和弹窗取数失败没有测试；FAQ 残影期间最后一行多一条底线。补改后用 7 种改坏的写法试过，测试都能拦住。留 1 条 P3（推断，未复现）：极快连切时，还没浮出来的条目被换走，残影可能闪一下。
- 截图：见 `docs/design/v4/动效-*.png`；其余在 `evidence/motion-demo/`。
- 发布与回读：18:09 切换至 `d301fea`（备份 `/var/backups/trainee-hub/release-20261226-180907.dump`，无新迁移）；`/api/health` 正常，线上 `V4App` 的样式和脚本与本机同版构建哈希一致，未登录取资源返回 401。用无头 Chromium 打开线上页面、在浏览器里拦下接口换成虚构数据：卡片从同一个左上角起点摊开、过渡 280ms，弹窗长到 920×606、能关，加载是 25 格点阵，无报错。没有用登录身份看过真实数据。回滚：`bash scripts/deploy.sh f89a2e4`。
- 与授权不一致之处、遗留问题、范围外发现：样片里分享页换筛选的变淡和淡出没有做进来，按用户要求整面卡片墙保持原样。
- 本轮新坑：无

## v4.0 全站细节打磨：对齐、字号圆角刻度、对比度、进退场动效（2026-12-26，Claude，用户要求按获奖级网站的标准自检并持续优化，以线上最新版为准；PR #207 已合并，15:30 已上线，观感等常浩验收）

- 时间：开工 `2026-12-26 13:00`（工作树建立时间）。来由：#206。只在现有版式里精修，锁定的布局、交互、配色和文案都没改，首页文件没动。
- 改了哪些文件：
  - `web/src/v4/pages.css`：字号从半像素收到整数档，圆角收到六档加全圆，开头写明刻度；修好没定义的 `--v4-font`；补对比度；Tidings 两个榜的表头等高，主卡和头像的投影不再被裁出硬边；详情弹窗、上传页左右两栏的标题行对齐；折叠的原生三角换成站内同款尖角；FAQ 行悬停、右侧入口静止时更轻；内容进场、FAQ 展开收起、时间线和弹窗退场；管理页「停用」和「已停用」对齐。
  - `web/src/v4/parts.tsx`：`useLeave`（先放完退场动画再收，减少动态效果时立刻收）、`keepFocus`（弹层里 Tab 不跑到底下的页面）。`Detail.tsx`、`Qa.tsx`、`Trail.tsx`、`qaParts.tsx` 用上这两个；详情弹窗打开时焦点进弹窗。
  - `web/src/v4/styles.test.ts`（新）：查字号、圆角只用定好的几档，变量都有定义。`leave.test.tsx`（新）：查退场只收一次、途中变了不收、收不掉会恢复。`Share.test.tsx` 加一条，`Qa.test.tsx` 加两条。
  - `docs/DECIDED.md`、`AGENTS.md`、`docs/design/v4/细节打磨-*.png` 三张。
- 测试：`npx vitest run` 原样结果 `Test Files  46 passed (46)` / `Tests  564 passed (564)`；`npm run test:server` 原样结果 `ℹ tests 572` / `ℹ pass 572` / `ℹ fail 0`；`npm run typecheck`、`node --test tests/*.test.mjs`、`check-rules` 退出码都是 0。
- 验证：改前版（和线上文件哈希一致）和改后版接同一份虚构数据的本机假接口（5341、5342），无头 Chromium 实拍 18 个页面和状态 × 1280、1440、1920，另看了空态、报错、加载中、未登录、悬停、键盘操作。标题左边线和高度三种宽度每页一致。按真实底色取样，1440 宽下低于 4.5 的文字从 101 处降到两类：首页滚动带（3.54，首页已定稿没动）、分享蓝卡标题压着荧光笔的下半截（2.93 提到 3.6，再调荧光笔就看不见了）。减少动态效果时 7 个页面没有在跑的动画。没在真实数据、Safari 上验过。
- 交付前自查（ui-preflight，1280、1440，只做电脑版）：14 页。不通过两类都是误报：首页滚动带的字本来就要滚出画面；管理页「操作」表头和按钮的字是对齐的，脚本量的是按钮的透明外框。没有设排除项。报告在 `evidence/206/after-preflight/`。这次没有新加界面文字。
- 审查：独立 Claude 审 `72fb810`，无 P0/P1，6 条 P2 全部补改（补改未复审）：收起途中后退会卡住的行；换分类和榜单提示重放进场动画；失效密钥的「停用」压住前面的字；两层时间线关闭途中按 Esc 只关一层；字号取整后多出来的截断（用真实公开资讯量过，每页不多于改前）；测试拦不住的四种改坏，现在都拦得住。
- 截图：仓库内三张见上；全部改前改后在 `evidence/206/`。
- 发布与回读：15:30 切换至 `f89a2e4`（备份 `/var/backups/trainee-hub/release-20261226-153053.dump`，无新迁移，当前迁移 `0032_v4_demo_spec`）；回读 `https://natsukashii.cn/api/health` 正常，线上 `V4App` 的样式和脚本与验证过的构建哈希一致，未登录取问答返回 401。没有用登录身份在线上看过登录后的页面。回滚：`bash scripts/deploy.sh c90bdb2`。
- 与授权不一致之处、遗留问题、范围外发现：无未授权改动。留给用户定的：首页滚动带文字对比度 3.54；知识库正文页 1440 宽时右侧约三分之一空着；AI News「技巧」和「观点」同色。
- 本轮新坑：无

### 改前改后功能对照

| 原有功能 | 改后状态 | 核对方式 |
|---|---|---|
| FAQ 点一行展开、再点收起，返回时恢复展开的几条和滚动位置 | 不变，多了动画；恢复的那几条直接展开，不放动画 | `Qa.test.tsx`、真浏览器量高度 |
| 时间线按 Esc、点遮罩、点关闭都能关，焦点回到原按钮 | 不变，先放 180ms 退场 | `Qa.test.tsx` |
| 分享详情弹窗 920×606、56% / 44%，Esc 关闭，收藏同步回列表 | 不变；打开时焦点进弹窗，Tab 只在里面转 | `Share.test.tsx`、真浏览器按 Tab 15 次 |
| 各页布局、配色变量、文案、接口 | 没改 | `git diff`、前后截图对比 |

## 分享详情「使用示范」预置组件库与空闲生成管道（2026-12-26，Claude，常浩确认 6 套模板方案及 Codex 评审收敛稿后回复「开工」；PR #203 已合并，10:49 已发布回读通过）

- 时间：开工 `2026-12-26 09:50`。来由：常浩要求将分享详情右侧「使用示范」做成前端预置组件库、提前离线生成一次存库以节省等待时间与 token，并按 Codex 评审意见收敛为 6 套紧凑组件 + 4 字段闭环 Schema + 空闲按需拉取管道。#202。已登记 DECIDED.md。
- 改了哪些文件：
  - `server/migrations/0032_v4_demo_spec.sql`：`resource_version` 新增 `demo_spec jsonb`、`demo_status`、`demo_ai_task_id`、`demo_req_id`、`demo_attempts`、`demo_next_at`、`demo_context` 与待生成局部索引；`ai_setting` 与 `ai_task` 扩展 `'demo'` 功能位。
  - `server/src/v4/demoSpec.ts`、`demoAuto.ts`：定义 4 字段通用闭环 JSON Schema（兼容 Claude/Codex）、`sanitizeDemoContext` 脱敏限长、`checkDemoOutput` 语义/字数/敏感泄露强校验（支持显式 `skip`）；实现空闲拉取 `queueDemo`、`settleDemos`、`applyDemo`、`failDemo`（45s 短超时、最多 3 次指数退避、`demo_req_id` 防迟到写回、失败保留旧示范不清空）及 `requestDemoRegenerate`/`hideDemo`。
  - `server/src/v4/ai.ts`、`aiWorker.ts`：拆出交互任务与后台任务，拒绝成员实时入口直调 `demo`；`/api/v4/agent/ai/next` 在交互任务清空后公平交替拉取 `wiki` 与 `demo` 并透传短超时 `timeoutMs`。
  - `server/src/v4/resources.ts`、`resourceRoutes.ts`：ZIP Skill 发布/发新版可选携带前端提取并经服务端二次脱敏的 `demoContext`（结算即清空）；详情返回 `demoSpec`/`demoStatus`/`demoRunning`/`canGenerateDemo`/`demoAi`/`canEditDemo`；新增 `POST/DELETE /api/v4/resources/:id/demo`（仅所有者/管理员，下架同时清 `demo_req_id`）。
  - `web/src/v4/demo/DemoStage.tsx`、`web/src/v4/Detail.tsx`、`web/src/v4/Editor.tsx`、`web/src/v4/AiAccess.tsx`、`web/src/v4/api.ts`、`web/src/v4/pages.css`：实现 `compare`、`before_after`、`steps`、`clarify`、`insights`、`dialogue` 6 套纯 React 文本组件（零 HTML 注入）；严格遵循「作者手工样例/截图 > 自动示范 > Skill 包卡片 > 空态」优先级；Skill 有示范时包文件清单默认折叠；底栏版本弹层补诚实 `demoAi` 留痕；管理页增加「模拟示范」配置行。
  - `web/src/v4/demo/DemoStage.test.tsx`、`server/src/v4/demo.test.ts`、`server/src/v4/ai.test.ts`、`docs/DECIDED.md`、`docs/design/v4/分享详情-使用示范对比-1440-2026-12-26.png`、`docs/design/v4/分享详情-Skill流程示意-1440-2026-12-26.png`。
- 测试：`npm run typecheck` 通过；`vitest run` 原样结果 `Test Files  44 passed (44)` / `Tests  556 passed (556)`；`npm run test:server` 原样结果 `ℹ tests 571` / `ℹ pass 571` / `ℹ fail 0`；`node --test tests/*.test.mjs` 原样结果 `ℹ tests 28` / `ℹ pass 28` / `ℹ fail 0`；`npm run build` 无报错。
- 验证：本机编译 `dist/` 后经 Playwright `chrome-headless-shell` 在 `1440×900` 与 `1280×820` 实拍全部 6 套示范组件（含 Skill ZIP 6 文件折叠态），确认 0 横向溢出、Prompt 5 套一屏零纵向滚动、Skill `steps` 清晰展示流程示意与默认折叠文件清单、`重新生成` 与 `隐藏示范` 交互请求与状态切换正常。
- 截图：`docs/design/v4/分享详情-使用示范对比-1440-2026-12-26.png`、`docs/design/v4/分享详情-Skill流程示意-1440-2026-12-26.png`（合成数据）。
- 发布与回读：10:49 切换至 `e7ac80d`（备份 `/var/backups/trainee-hub/release-20261226-104901.dump`，已执行迁移 `0032_v4_demo_spec`）；回读 `https://natsukashii.cn/api/health` 返回 `{"ok":true,"db":"up","migration":"0032_v4_demo_spec"}`，未登录 `POST /api/v4/resources/nonexistent/demo` 返回 `401`，线上 `/assets/V4App-BZMwzA1D.css` 已含 `.v4-demo-*` 样式、`/assets/V4App-BrPU24YO.js` 已含「模拟示例 / 流程示意 / 重新生成 / 隐藏示范」。本机 AI 助手进程已在轮询补齐存量已上架资源示范（如需立即启用 45s 短超时，重启本机 `aiWorker` 即可）。回滚命令：`bash scripts/deploy.sh b55f1e5`。
- 与授权不一致之处、遗留问题、范围外发现：无未授权改动。`server/src/v4/ai.test.ts:68` 同步纳入新功能位 `'demo'`（走改现有测试审查）。已有线上已上架资源的示范将在上线迁移后由 AI 助手空闲轮询逐条补齐，不阻塞实时功能。
- 本轮新坑：无

### 改前改后功能对照

| 原有功能 | 改后状态 | 核对方式 |
|---|---|---|
| 未填写手工样例的 Prompt / Skill 详情右侧仅显示「暂无使用示范」或包信息 | 后台空闲期离线生成 6 套预置组件之一并存库，查看零 token 零延迟；`steps` 标「流程示意」，其余标「模拟示例」；支持显式跳过不硬凑 | `DemoStage.test.tsx`、`demo.test.ts` 与 1440/1280 实拍 |
| 作者手工填写的样例输入/输出/截图 | 保持最高优先级，不入后台队列、绝不被自动示范覆盖 | `demo.test.ts`、`Detail.tsx` |
| 成员实时 AI 归类/拆条/补全 | 与后台 `demo` 完全隔离，交互任务始终优先，不占成员每小时限额 | `demo.test.ts`、`ai.test.ts` |
| 示范管理与 AI 留痕 | 仅所有者或管理员可点「重新生成 / 隐藏示范」（重生成失败保留旧示范，隐藏或下架拦截迟到写回）；底栏如实标明「模拟示例由 AI 自动生成」 | `demo.test.ts` 与 1440 实屏交互核验 |

## 知识下拉收成两项；FAQ 分全部和精选；知识库分全部和 WIKI；清掉多余说明（2026-12-26，Claude，常浩当天看线上页面后逐条提的要求，看过对比图后回复「合并」；PR #200 已合并，09:13 已发布回读通过，常浩同日回复「验收」）

- 时间：开工 `2026-12-26 07:44`（工作树建立时间）。来由：常浩附三张线上截图，要求下拉只留「知识库」「FAQ」，FAQ 切换改「全部 / 精选」并删掉「答得没用」「没答上来」，知识库切换改「全部 / WIKI」，多余说明全删。#198。
- 改了哪些文件：
  - `web/src/v4/Qa.tsx`、`Featured.tsx`：FAQ 页承载两个切换和追问时间线，精选只剩列表；旧地址 `/v4/knowledge/featured` 自动转。`coachParts.tsx`、`Trail.tsx`、`qaParts.tsx`、`session.tsx`、`api.ts`、`V4App.tsx` 跟着改。
  - `web/src/v4/TopNav.tsx`、`Search.tsx`：下拉两项，搜索那一组改叫 FAQ。
  - `web/src/v4/Knowledge.tsx`、`KnowledgeEdit.tsx`：「全部 / WIKI」现在取同一份数据（常浩选「先一样，以后再分」）；草稿挪到更新记录。
  - `AiAccess.tsx`、`Captures.tsx`、`Detail.tsx`、`Editor.tsx`、`FillForm.tsx`、`Mine.tsx`：删说明文字。提醒后果、报错、格式、限制、状态的话按 2026-12-25 的锁定留着。
  - `server/src/v4/qa.ts`：删 `filter` 参数；`/api/v4/qa` 只给带教负责人本人多带 `askerId`、`threadId`，其他人和其他接口都不带；FAQ 列表能按提问人的名字搜，站内搜索不变。
  - `docs/PRD-v4.0.md`、`docs/DECIDED.md`、`AGENTS.md`、`docs/design/v4/` 四张截图。
- 测试：`npx vitest run` 原样结果 `Test Files  43 passed (43)` / `Tests  549 passed (549)`（合入 #201 后）；`npm run test:server` 原样结果 `ℹ tests 565` / `ℹ pass 565` / `ℹ fail 0`；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；前后端 `tsc --noEmit` 无输出；通用规则检查通过。
- 验证：本机单独的试用库 `trainee_hub_198`（全是虚构数据）、端口 5340，新旧两版接同一份数据，用无头 Chromium 按负责人和普通成员两种身份走 35 项，全过：切换、搜索词保留、旧地址转向、时间线从两处进、普通成员看不到精选也没去取、直接取回 403、返回里没有编号；1280、1440、1920 三种宽度三个画面的标题和内容带位置一致，没有横向滚动。飞书真实登录没走。
- 截图：`docs/design/v4/FAQ-全部-1440-2026-12-26.png`、`FAQ-精选-1440-2026-12-26.png`、`知识库-全部和WIKI-1440-2026-12-26.png`、`顶栏-知识下拉两项-1440-2026-12-26.png`；改前改后对比在仓库外 `evidence/198/`。
- 发布与回读：09:13 切换至 `b55f1e5`（备份 `/var/backups/trainee-hub/release-20261226-091312.dump`，无新迁移，当前迁移 `0031_v4_paints_expand`）；回读 `https://natsukashii.cn/api/health` 返回 `{"ok":true,"db":"up","migration":"0031_v4_paints_expand"}`，服务没有重启和告警，没登录取问答、精选、知识库都是 401；浏览器实际加载的 `V4App-BkHE-kX5.js` 里旧的说明和筛选文字都没有了，新的搜索框文字和「WIKI」都在。登录后的线上页面 Claude 没核对（内置浏览器没有登录），由常浩自己看，2026-12-26 回复「验收」。回滚命令：`bash scripts/deploy.sh 0221161`。
- 与授权不一致之处、遗留问题、范围外发现：无未授权改动。代定的几条记在 `docs/DECIDED.md` 当天第三行。独立 Claude 审查一轮通过（受审 `aecc172`，P0、P1 为 0），之后的补改未复审。遗留（审查提的 P2、P3，没改）：从「全部」打开时间线时如果权限刚被撤，下面的列表要等下次刷新才更新；更新记录页的来源、进度取不到时草稿也看不到，草稿不能搜；旧地址 `/v4/knowledge?status=draft` 直接显示全部页面。老版 v3 的登录状态接口 `/api/me` 在 v4 页面上仍会返回一次 401，改前就有，不影响使用。
- 本轮新坑：无

### 改前改后功能对照

| 原有功能 | 改后状态 | 核对方式 |
|---|---|---|
| 下拉三项：知识库、问答记录、精选问答 | 两项：知识库、FAQ | 真页面 |
| 问答记录的「答得没用」「没答上来」筛选 | 按要求删除，那些问答仍在「全部」里 | 真页面、接口测试 |
| 精选问答单独一页，含「全部记录」 | 并进 FAQ 的「精选」；「全部记录」取消，由「全部」代替；已撤回和隔离的问答不再列出，只在时间线里出现；「全部」没有群聊 / 私聊筛选，「精选」里有 | 真页面、`Qa.test.tsx` |
| 追问时间线从精选页和全部记录进 | 从 FAQ 的「全部」和「精选」进，仍只给带教负责人 | 真页面、`coachQa.test.ts` |
| 知识库「已发布 / 草稿」 | 改为「全部 / WIKI」；草稿在「更新记录」页，仍只有管理者看得到 | 真页面、`V4App.test.tsx` |

## GitHub Tidings 3D 精选舞台与热门双榜深度视觉精修（2026-12-26，Claude，常浩看过 1440px 首屏与双榜精修方案预览后回复「确认」并确认「合并」；PR #201 已合并，08:16 已发布回读通过）

- 时间：开工 `2026-12-26 08:00`。来由：常浩要求对 `/v4/discover/github` 基于全站一致性、细节层次感、呼吸感与秩序感做整体视觉精修，确认方案与 1440px 预览图后进入开发上线。#199。已登记 DECIDED.md。
- 改了哪些文件：
  - `web/src/v4/Projects.tsx`：页头数据更新日期改为柔和冷雾微标 `.v4-tidings-date`（带晴空蓝微点，保留 `MM.DD 更新` 文案）。
  - `web/src/v4/ProjectFlow.tsx`：优化侧翼旋转角（`±26°/31°/35°`）与通透亮度/饱和度曲线；主卡新增与封面层分离的极细星轨弧线层 `.v4-flow-arcs` 及分类微点。
  - `web/src/v4/ProjectBoards.tsx`：「热门榜单」区头补齐真实数量统计（`N 个项目 · M 个 Skill`）；历史榜右上角去掉重复「累计安装」改为简洁 `TOP N`；走势图框精调为 `76×26` 与双榜新列宽对齐。
  - `web/src/v4/pages.css`：页头补底边锚线；3D 舞台视野收束至 `1180px` 主轴视野、统一 `22px` 圆角与 `1.5px` 顶部高光，侧翼改用轻柔冷雾景深与抛物线落差，主卡由顶向下自然承接消除 `75px` 死白空洞并去掉「适用功能」灰蓝套框改用 `2px` 左引线清单；双榜白卡统一 `22px` 圆角与 `32px` 中缝，去掉第 1 名渐变大底条和左榜数值胶囊框，统一 10 行 `58px` 精密秩序、瓷白头像框、文字脊柱分隔线与 `5px` 占比条。
  - `web/src/v4/ProjectFlow.test.tsx`、`web/src/v4/ProjectBoards.test.tsx`、`docs/DECIDED.md`、`docs/design/v4/GitHub-Tidings-1440-2026-12-26.png`、`docs/design/v4/GitHub-Tidings-榜单-1440-2026-12-26.png`。
- 测试：`npm run typecheck` 通过；`npm test` 全过（Vitest 42 组 540 项 + 后端测试 + 脚本测试 `ℹ pass 28` / `ℹ fail 0`）；`npm run build` 无报错。
- 验证：本机编译 `dist/` 后经 Playwright `chrome-headless-shell` 在 `1440×940` 与 `1280×900` 实拍浅色头像主卡（`superpowers`）、深色截图主卡（`claude-code`）及完整双榜，确认 0 横向溢出、主卡绝对居中（0px 偏差）、双榜精确 `32px` 中缝、长项目名与简介无提前截断、深浅卡文字对比度清晰。
- 截图：`docs/design/v4/GitHub-Tidings-1440-2026-12-26.png`、`docs/design/v4/GitHub-Tidings-榜单-1440-2026-12-26.png`（合成数据）。
- 发布与回读：08:16 切换至 `0221161`（备份 `/var/backups/trainee-hub/release-20261226-081608.dump`，无新迁移，当前迁移 `0031_v4_paints_expand`）；回读 `https://natsukashii.cn/api/health` 返回 `{"ok":true,"db":"up","migration":"0031_v4_paints_expand"}`，线上样式 `/assets/V4App-Cdx7-1XO.css` 已确认含 `.v4-tidings-date`、`.v4-flow-arcs`、`.v4-ranks-count`、`.v4-board-card`。回滚命令：`bash scripts/deploy.sh 49148be`。
- 与授权不一致之处、遗留问题、范围外发现：无未授权改动。
- 本轮新坑：无

### 改前改后功能对照

| 原有功能 | 改后状态 | 核对方式 |
|---|---|---|
| 页头更新日期纯灰小字、无底边锚线 | 升级为冷雾圆角微标 + 底边锚线，与 AI News 页头秩序一致 | `Projects.test.tsx` 与 1440/1280 实拍 |
| 3D 精选主卡头像下方大段空洞、适用功能带灰蓝套框、侧翼压暗发脏且视野外溢 | 主卡自然承接消除空洞、去掉套框改用 `2px` 左引线 + 星轨弧线，侧翼清透退后并收束进主轴视野，圆角统一 `22px` | `ProjectFlow.test.tsx` 与深浅主卡 1440/1280 实拍 |
| 热门双榜右榜重复「累计安装」、第 1 名多层蓝块过噪、左榜胶囊数值与右榜裸字分裂 | 区头补真实数量与锚线；右榜改 `TOP N`；去掉第 1 名渐变大底条与左榜数值胶囊，统一 `58px` 精密双榜与 `5px` 占比条 | `ProjectBoards.test.tsx` 与双榜 1440 实拍 |

## AI News 50/50 绝对中轴、等尺寸错位叠卡与极简目录精修（2026-12-26，Claude，常浩选定方案 A 并回复「Merge」确认合并；PR #197 已合并，02:01 已发布回读通过）

- 时间：开工 `2026-12-26 01:44`。来由：常浩反馈 AI News 上半区与下方「更多资讯」不对齐、叠卡不明显，对比三版后选定方案 A 并定稿等尺寸错位叠卡、看原文左移避让水印、仅保留月日与右侧单色平滑横条。#196。已登记 DECIDED.md。
- 改了哪些文件：
  - `web/src/v4/NewsDeck.tsx`：主卡补入装饰背景层 `.v4-deck-art`（右上星轨弧线 + 右下渐隐刊号虚影），顶栏角标加重当前序号；主卡与下方「更多资讯」的发布日期统一改用 `fmtDate`（只留 `MM.DD`）；右侧目录改为白卡内嵌 `.v4-deck-queue-inner` 承接平滑滑轨，条目移除 `<wbr>` 避免单行截断误换行并补 `title` 完整悬停提示。
  - `web/src/v4/pages.css`：`.v4-deck` 改为 50/50 均分（`gap: 48px`、`456px` 等高）与下方 `.v4-ed-grid` 严格共轴；左侧三张卡等尺寸 `calc(100% - 22px) × 432px` 向右下错开 `(+11px,+12px)` / `(+22px,+24px)` 并重配进出场动效；升级 6 套分类色卡多层渐变、双级字号标题、左引线摘要与「看原文 ↗」左轴排布；右侧白卡目录采用单一柔和浅灰蓝平滑横条（`#eef4fa`，无左竖线、无彩色变底）。
  - `web/src/v4/NewsDeck.test.tsx`、`docs/DECIDED.md`、`docs/design/v4/AI-News-1440-2026-12-26.png`。
- 测试：`npx vitest run` 原样结果 `Test Files  42 passed (42)` / `Tests  538 passed (538)`；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；`npm run typecheck` 与 `npm run build` 无报错；改动 `NewsDeck.tsx` / `pages.css` 后重跑 `NewsDeck.test.tsx` 原样结果 `Tests  39 passed (39)`。
- 验证：本机编译 `dist/` 后经 Playwright `chrome-headless-shell` 在 1440×940 与 1280×900 实拍 AI News（暖阳行业卡 + 切至钴蓝模型卡），DOM 几何实测左轴 `147px`、中缝 `691px–739px`（精确 `48px`）、右轴 `1283px` 与下方「更多资讯」0px 偏差，左右等高 `456px`，三层叠卡等尺寸 `522×432`，`看原文 ↗` 距右下水印 `72px–97px` 无重合，右侧 10 条全部严格单行且滑条纵向位移流畅。
- 截图：`docs/design/v4/AI-News-1440-2026-12-26.png`（合成数据）。
- 发布与回读：02:01 切换至 `49148be`（备份 `/var/backups/trainee-hub/release-20261226-020132.dump`，无新迁移，当前迁移 `0031_v4_paints_expand`）；回读 `https://natsukashii.cn/api/health` 返回 `{"ok":true,"db":"up","migration":"0031_v4_paints_expand"}`，线上样式 `/assets/V4App-DpU9hf2i.css` 已确认含 `.v4-deck-ghost-num`、`.v4-deck-queue-inner`、`#eef4fa`。回滚命令：`bash scripts/deploy.sh bc23533`。
- 与授权不一致之处、遗留问题、范围外发现：无未授权改动。
- 本轮新坑：无

### 改前改后功能对照

| 原有功能 | 改后状态 | 核对方式 |
|---|---|---|
| AI News 上半区左宽右窄（`1fr 388px`）与下方不对齐 | 改为严格 50/50 中轴（`gap: 48px`、`456px` 等高），左右边界和中缝与下方「更多资讯」完全重合 | 1440/1280 实拍与 DOM 几何测量 |
| 左侧叠卡逐层 `scaleX` 缩窄、卡片单层平面感较弱 | 改为三张等尺寸卡向右下实体错位叠放；升级多层氛围渐变、星轨弧线、渐隐刊号水印、双级字号标题与左引线摘要 | 1440/1280 实拍与 `NewsDeck.test.tsx` |
| 发布日期带具体时分（`MM.DD HH:MM`）且「看原文」在右下角 | 主卡与「更多资讯」统一只留月日（`MM.DD`）；「看原文 ↗」左移紧贴来源日期彻底避开右下水印 | `NewsDeck.test.tsx` 与 1440/1280 实拍 |
| 右侧目录无白底框架、多行排布参差 | 收进 456px 等高白卡、无序号纯色点严格单行省略，选中态为单一柔和浅灰蓝平滑上下位移横条 | 1440/1280 实拍与点击滑轨验证 |

## Skill 卡片丝光微折角（方案 B）与上传页批量/Skill AI 进度条对齐（2026-12-26，Claude，常浩对比三版后回复「选B，其他按你推荐」，上线后回复「验收」；PR #195 已合并，00:52 已发布回读通过）

- 时间：开工 `2026-12-26 00:37`。来由：常浩实测线上后反馈四处体验问题，并对比 Skill 卡片三版后选定方案 B「丝光微折角」、同意其余三项上传页优化。#194。已登记 DECIDED.md。
- 改了哪些文件：
  - `web/src/v4/ShareCard.tsx`、`web/src/v4/pages.css`：Skill 卡片改用方案 B（右上角 32px 工艺折页切角 + 8 色柔和斜向丝光渐变 + 保留右下极淡虚影），移除 1px 内框、角标、点阵及副标题前小图标；收藏按钮与同步标签在 Skill 卡上自动左移避让折角。
  - `web/src/v4/studio.tsx`：新增纯 CSS 缓动模拟进度条 `AiProgressBar`，并为 `StudioPreview` 增加批量叠卡背板 `stacked`。
  - `web/src/v4/BatchStudio.tsx`：拆分前右侧常驻叠卡预览框架与 8 色色板；AI 解析中顶部展示流光进度条，展开书签内「一句话介绍」与标签进入流光骨架/虚线扫描态，收起书签显示逐条生成流光条。
  - `web/src/v4/Editor.tsx`：将 Skill（ZIP 与 GitHub）的 AI 解析条统一收进顶部来源框底栏（与 Prompt 输入框底栏 100% 对齐并带模拟进度条），移除左下角孤立 `AI 正在解析…`。
  - `web/src/v4/ShareCard.test.tsx`、`web/src/v4/BatchStudio.test.tsx`、`docs/DECIDED.md`、`docs/design/v4/分享页-Skill丝光微折角-1440-2026-12-26.png`。
- 测试：`npx vitest run` 原样结果 `Test Files  42 passed (42)` / `Tests  538 passed (538)`；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；`npm run typecheck` 与 `npm run build` 无报错；`check-rules.mjs` 输出 `通用规则检查通过`。
- 验证：本机编译 `dist/` 后经 Playwright `chrome-headless-shell` 在 1440×900 实拍分享页（Prompt × Skill 丝光微折角深浅卡）、批量上传拆分前叠卡框架、批量上传解析态及 Skill 上传对齐底栏，逐张核查视觉与排版无异常，并实测点击 Skill 丝光折角卡正文正常展开详情弹窗。
- 截图：`docs/design/v4/分享页-Skill丝光微折角-1440-2026-12-26.png`（合成数据）。
- 发布与回读：00:52 切换至 `bc23533`（备份 `/var/backups/trainee-hub/release-20261226-005247.dump`，无新迁移，当前迁移 `0031_v4_paints_expand`）；回读 `https://natsukashii.cn/api/health` 返回 `{"ok":true,"db":"up","migration":"0031_v4_paints_expand"}`，线上新样式 `/assets/V4App-CD2iLlRV.css` 已确认含 `.v4-skill-fold`、`.v4-skill-sheen`、`.v4-ai-progress-fill`、`.v4-batch-ai-bar` 且无旧点阵/内框样式；00:59 常浩回复「验收」。回滚命令：`bash scripts/deploy.sh 929e335`。
- 与授权不一致之处、遗留问题、范围外发现：无未授权改动。
- 本轮新坑：无

### 改前改后功能对照

| 原有功能 | 改后状态 | 核对方式 |
|---|---|---|
| Skill 卡片点阵与 1px 内框、副标题小图标 | 升级为方案 B「丝光微折角」，去掉内框/点阵/副标题图标，收藏与同步标左移避让 | `ShareCard.test.tsx`、线上 CSS 与 1440 截图、常浩验收 |
| 批量上传拆分前右侧留空 | 右侧补齐叠卡预览框架与 8 色色板 | `BatchStudio.test.tsx`、1440 截图、常浩验收 |
| 批量上传与 Skill 上传 AI 解析反馈 | 批量增加顶部与逐条书签流光进度/骨架；Skill 解析条收进顶部来源框底栏，三处统一模拟进度条 | `BatchStudio.test.tsx`、1440 截图、常浩验收 |

## 修复分享页卡片 z-index 遮挡导致无法点击展开详情弹窗（2026-12-26，Claude，常浩反馈「不能点击 prompt 卡片的弹出面板」，上线后验收通过；PR #193 已合并，00:15 已发布回读通过）

- 时间：开工 `2026-12-26 00:04`。来由：上线 #190 后常浩反馈分享页 Prompt 卡片点不开弹窗，定位到 `.v4-tile-head` / `.v4-tile-visual` / `.v4-tile-foot` 新增了 `z-index: 2` 盖住了全卡点击热区 `.v4-tile-hit`（`z-index: 1`）。#192。
- 改了哪些文件：
  - `web/src/v4/pages.css`：移除 `.v4-tile-head` / `.v4-tile-visual` / `.v4-tile-foot` 的数值 `z-index`（保留 `position: relative` 压过 `z-index: 0` 的 Skill 装饰层而不建堆叠上下文），让 `.v4-tile-hit`（`z-index: 1`）恢复整卡点击，收藏和取用按钮（`z-index: 2`）继续浮在最上层。
  - `web/src/v4/ShareCard.test.tsx`：新增回归测试，校验全卡热区点击触发 `onOpen` 且内容三层不得声明 `z-index` 压过 `.v4-tile-hit`。
- 测试：`npx vitest run` 原样结果 `Test Files  42 passed (42)` / `Tests  537 passed (537)`；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；`npm run typecheck` 与 `npm run build` 无报错；`check-rules.mjs` 输出 `通用规则检查通过`。
- 验证：本机编译 `dist/` 后用 Playwright `chrome-headless-shell` 真实浏览器点击 Prompt 卡片正文中心坐标（`document.elementFromPoint` 确认命中 `.v4-tile-hit`），实测成功展开 `920 × 606` 详情弹窗，且收藏/复制按钮独立可点。
- 截图：本机实拍验证弹窗展开态（合成数据，未新增仓库截图）。
- 发布与回读：00:15 切换至 `929e335`（备份 `/var/backups/trainee-hub/release-20261226-001537.dump`），回读线上样式 `/assets/V4App-Dz4YE0gb.css` 确认 `.v4-tile-head/.v4-tile-visual/.v4-tile-foot` 无数值 `z-index`、`.v4-tile-hit` 为 `z-index: 1; cursor: pointer`。回滚命令：`bash scripts/deploy.sh 4544876`。
- 与授权不一致之处、遗留问题、范围外发现：已排查 `pages.css` 其余覆盖层（`.v4-ed-title a::after` 等），无同类遮挡。
- 本轮新坑：无

## v4 视觉升级：品牌图标、详情弹窗、8 色与 Skill 精密卡、上传与柔色书签批量上传（2026-12-25，Claude，常浩逐项确认四块方案后回复「合并」；PR #191 已合并，23:54 已发布回读通过，随 #194 一并验收）

- 时间：开工 `2026-12-25 23:12`。来由：常浩在本会话依次定稿「归帆灯海」品牌图标与图标套组、920×606 双栏资源详情弹窗、上传页细节与柔色书签批量上传、8 色卡片色板与 Skill 版本二精密卡，并指令本批全部上线。#190。已登记 DECIDED.md。
- 改了哪些文件：
  - 品牌图标与 Favicon：`web/public/favicon.svg`、`favicon-32.png`、`apple-touch-icon.png`、`icon-512.png`、`manifest.webmanifest`、`web/index.html`、`web/src/v4/TopNav.tsx`、`web/src/v4/v4.css`。
  - 8 色色板与 Skill 精密卡（版本二）：`server/migrations/0031_v4_paints_expand.sql`、`server/src/v4/resources.ts`、`web/src/v4/api.ts`、`web/src/v4/cover.ts`、`web/src/v4/ShareCard.tsx`、`web/src/v4/pages.css`。
  - 详情弹窗面板（920×606）：`web/src/v4/Detail.tsx`、`web/src/v4/Share.tsx`、`web/src/lib/time.ts`。
  - 上传页与柔色书签批量上传：`web/src/v4/Editor.tsx`、`web/src/v4/BatchStudio.tsx`。
  - 测试与文档：`server/src/v4/resources.test.ts`、`web/src/v4/ShareCard.test.tsx`、`Share.test.tsx`、`BatchStudio.test.tsx`、`pages.test.tsx`、`V4App.test.tsx`、`docs/DECIDED.md`、`docs/design/v4/` 三张基线图。
- 测试：`npx vitest run` 原样结果 `Test Files  42 passed (42)` / `Tests  536 passed (536)`；`npm run test:server` 原样结果 `ℹ pass 565` / `ℹ fail 0`（连真测试库执行迁移 `0031_v4_paints_expand.sql`）；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；`npm run typecheck` 与 `npm run build` 无报错；`check-rules.mjs` 输出 `通用规则检查通过`。
- 验证：本机编译 `dist/` 后经隔离临时端口服务 + 合成数据，用 Playwright `chrome-headless-shell` 在 1440×900 与 1280×820 实拍分享页（Prompt / Skill ZIP / Skill GitHub / 新增 `peach` 与 `white`）、920×606 详情页与上传页，逐张核查排版与层级无异常。独立双轴审查（Standards + Spec）查出的 5 项阻塞与 6 项细节（`DetailModal` 状态同步时机、深色卡同步标签对比度、预览占位文案、ARIA 菜单语义、管理员看草稿空菜单、8 色批量轮换、变量识别提示、`manifest.webmanifest`、token 复用与减弱动效）已全部修复并重跑全套测试与打包。
- 截图：`docs/design/v4/分享页-8色与Skill精密卡-1440-2026-12-25.png`、`docs/design/v4/分享详情-920弹窗-1440-2026-12-25.png`、`docs/design/v4/上传页-细化与8色-1440-2026-12-25.png`（均为合成数据）。
- 发布与回读：23:54 切换至 `4544876`（备份 `/var/backups/trainee-hub/release-20261225-235411.dump`，已执行迁移 `0031_v4_paints_expand`）；回读 `https://natsukashii.cn/api/health` 返回 `{"ok":true,"db":"up","migration":"0031_v4_paints_expand"}`，`/api/v4/resources` 未登录返回 401，`/favicon.svg`、`/favicon-32.png`、`/apple-touch-icon.png`、`/icon-512.png`、`/manifest.webmanifest` 均返回 200，`/v4` 已切换新 HTML 与资源包。回滚命令：`bash scripts/deploy.sh 9032548`（迁移为放宽约束，代码可直接回退）。
- 与授权不一致之处、遗留问题、范围外发现：无未授权改动；现有测试中 `pages.test.tsx` / `V4App.test.tsx` / `BatchStudio.test.tsx` 随已确认的交互与 8 色轮换同步更新。
- 本轮新坑：无

### 改前改后功能对照

| 原有功能 | 改后状态 | 核对方式 |
|---|---|---|
| 顶栏品牌标与浏览器图标 | 换为「归帆灯海」矢量图标与完整 Favicon / Manifest 套组 | 线上 `/favicon.svg`、`/apple-touch-icon.png`、`/manifest.webmanifest` 均 200 |
| 分享墙 6 色卡片与 Skill 卡片 | 扩展至 8 色（新增 `peach`、`white`，原 6 色名不变）；Skill 升级版本二精密内框点阵卡 | `resources.test.ts`、`ShareCard.test.tsx`、1440/1280 截图 |
| 资源详情页与「帮到我了」 | 点击卡片展开 920×606 双栏弹窗且保留 `/v4/share/:id` 直链；按确认移除「帮到我了」 | `Share.test.tsx`、`pages.test.tsx`、`V4App.test.tsx` |
| 单条上传与批量上传 | 保留粘贴优先结构、拉长预览卡并补 AI 解析态；批量上传改为无外框柔色书签与 8 色轮换 | `Editor.test.tsx`、`BatchStudio.test.tsx`、1440 截图 |

## 问答记录实名、精选问答和追问时间线（2026-12-25，Claude，常浩给了前端开发说明；PR #189 已合并，22:02 已发布，等常浩看过回「验收」）

- 时间：开工 `2026-12-25 17:34`。来由：常浩给出《机械邪龙兽 · 问答记录与精选问答题库》，页面和前端测试归 Claude，机器人、采集、数据库、后端接口归 Codex（后端 #184、#187 已在线上）。#188。
- 改了哪些文件：
  - 问答记录和站内搜索：`Qa.tsx`、`Search.tsx`、`qaParts.tsx`（一条问答怎么显示）、`qaPages.ts`（按页取数、取消过期请求、切回来刷新、返回时恢复）。
  - 精选问答：`Featured.tsx`、`Trail.tsx`（追问时间线）、`coachParts.tsx`；入口在 `TopNav.tsx` 和问答记录页，路由在 `V4App.tsx`。
  - `session.tsx`：能不能看精选跟着登录走，换人、退出、过期时一起清掉。`api.ts`：成员问答和管理记录分成两种类型。
  - `Markdown.tsx`：补表格、分隔线、整行斜体、列表套列表（编号照原文）、写在一行里的代码块，网址直接能点，图片换成链接；知识库页面一起生效。
  - `docs/DECIDED.md` 登记三行，`docs/PRD-v4.0.md` 第 5.3 节同步。
- 测试：`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；`npx vitest run` `Tests  533 passed (533)`；后端 `npm run test:server` `ℹ pass 565` / `ℹ fail 0`；`npm run typecheck` 无报错。新测试 `Qa.test.tsx` 39 条，`Markdown.test.tsx` 增到 27 条。故意改坏代码三批：10 处全拦住；第 1 轮返修后 13 处，第一遍拦住 11 处，放过的 2 处补了测试，再跑都拦住；第 2 轮返修后 7 处全拦住。改了一条原有测试（`V4App.test.tsx` 的「问答记录」）：正文改成点开才画，说明文字按新要求换了。
- 验证：
  - 本机：独立的库、真后端代码、合成数据，真浏览器（Chromium）跑 19 个场景全过，含权限切换、132 条分三页前插、请求乱序、断网、过期、撤回、两种表情逐一取消（精选 1、1、1、0，普通记录始终 1 条），1280、1440、1920 三种宽度没有整页横向滚动。
  - 线上（18:01，只读，线上那份代码 `258332f` 加只读数据库连接，只看条数，条数不写在这里）：现有的普通成员在列表、搜索、总数、返回内容里都拿不到负责人本人的问答，精选接口都回 403；负责人自己的都在。
  - 交付前自查（ui-preflight，1280 和 1440，7 个页面状态）没有不通过；留下的提示：表情当图标（说明里点名要的）、宽表在自己那块横向滚动（要求如此）、分段按钮选中字的对比度 4.28（全站原有样式，没动）。
- 审查：独立的 Claude 审（跨模型审核暂停中）。第 1 轮审 `6f6ebdc`，结论返修：3 条阻断都在 `Markdown.tsx`（中文算式里的乘号被当成斜体、编号套编号后面的号错位、写在一行里的代码块整行丢失），都已修并补测试；建议里和需求直接有关的也一起修了：换账号后别的页面收起精选入口、403 不留旧内容、搜索页刷新不拉回位置、返回时取数失败后重试仍恢复原来几页、网址截断、畸形表格卡住页面。第 2 轮审 `e4db943`，结论返修：3 条阻断已关闭，新查出 1 条阻断，是返修带出来的（代码里夹着反引号时，末尾被切掉一个字符），已修并补测试；打码和乘方里的双星号被当成加粗、登录过期收起入口没有测试，也一起补了。第 3 轮审 `d2bf04b`，结论通过，没有未决的阻断。之后只补了一处测试（没有再送这位审查方）：改过的那条原有测试写死了「12.21」，跨年后页面会多写年份，2027-01-01 起会失败；把日期拨到 2027-01-05 跑全套，只有这一条失败，改后今天和明年都通过。
- 发布（22:02 切换，22:03 回读）：线上提交 `fc7c7c7`，没有新迁移，健康检查正常，服务没有异常重启和警告；未登录时问答、精选、全部记录、搜索接口都回 401；线上脚本和样式里已有新页面。同一份只读核对在发布前（22:01，`258332f`）和发布后（`fc7c7c7`）各跑一遍，普通成员仍拿不到负责人本人的问答，精选接口回 403。发布前备份在服务器 `/var/backups/trainee-hub/release-20261225-220251.dump`；要退回就发布 `258332f`。
- 截图：`docs/design/v4/` 的「问答记录-实名和表格」（含改前）「精选问答」「精选问答-追问时间线」四张，都是合成数据；三种宽度的全套在 `evidence/188/`。
- 没验：Safari；线上现在没有第二个管理者，「其他管理者看不到」只在本机验过；线上还没有精选，精选页的真实数据要等常浩在飞书点第一个表情。
- 遗留（不挡合并，审查提的）：圆点和编号逐行交替的超长列表会变慢（4000 行约 0.5 秒，1000 行以内看不出）；负责人停在别的页面时换成别人、再换回来，精选入口要打开一次问答记录才恢复，只会少给，不会多给。
- 遗留：`/api/v4/coach/records` 对撤回的问答仍返回正文（只给负责人本人，不是越权），页面收到后立刻去掉、不显示；建议 Codex 在后端也去掉。
- 本轮新坑：L-22（改完代码没重新打包，浏览器验的是旧页面）；L-20 又犯一次：随机丢字检查没先拿坏代码试，随机数还有规律，跑了 16 万段也没查出吞字，换掉随机数、改成逐字符核对后，旧版约 1 万段查出 84 处，新版 11 万段 0 处

## 网站对外开放验收通过（2026-12-25，Claude，常浩回复「验收」；已提交，无需发布）

- 时间：开工 `2026-12-25 16:58`。来由：上一轮请常浩让同事试一次复制和上传，没问题就回「验收」，他回复「验收」。
- 改了哪些文件：只改本文件。
- 测试：`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；没改代码，前后端测试由推送前钩子跑。
- 验证（17:00 前后只读查线上库和服务器）：
  - 除常浩外有 3 位成员登录过，都是普通成员；其中 2 位复制过 Prompt，共 5 次。
  - 1 位同事 14:47 上传并发布过 1 条 Prompt，内容和常浩的第 1 条相同，14:50 由管理者下架。
  - 上一节说缺的第 1 条，14:43 已经补上，常浩的 16 条都在线上。
  - 线上提交是 `8a80528`，服务 16:10 重启，重启后没有警告；健康检查正常，迁移到 `0029`。
- 收尾：试用环境（端口 5340、5335、5336）已停，主目录 `.claude/launch.json` 里的 `v4-consistency` 一项已删。
- 截图：无（没有界面改动）。
- 没验：下载 Skill（线上还没有 Skill）；别的飞书企业的账号被拒。
- 与授权不一致之处、遗留问题、范围外发现：
  - 本机试用库 `trainee_hub_173` 和旧工作树 `158-v4-real`、`173-v4-consistency` 已删（常浩回复「删」）；两个分支还在，库里是虚构数据，不能恢复。
  - 网站定位和 `docs/DECIDED.md` 开放范围两处与现状不一致，见下面「飞书应用开放给企业全部成员」一节，还没改。
- 本轮新坑：无

## 机械邪龙兽问答和精选的接收端（2026-12-25，Codex，已确认后端范围；提交时未发布）

- 时间：开工 `2026-12-25 15:36`（独立工作树创建时间）。网站后端 #184，关联 #166。
- 改了哪些文件：0028、0029 迁移、coachQa.ts 和测试、safeQa.ts、qa.ts、wikiAuto.ts。问答与精选分开，原料只走原有飞书扫描，历史问答不补造表态。
- 测试：隔离库 `node scripts/db.mjs exec -- node --test server/src/v4/coachQa.test.ts` 原样结果 `ℹ pass 8` / `ℹ fail 0`。类型检查无报错。
- 验证：本机独立 PostgreSQL 16、合成数据、真实 HTTP、备份恢复回读。无页面操作。
- 截图：无。
- 发布与回读：未发布。上线须核对绑定及空闲窗口。新轮次在独立表，退回旧版时旧查询看不到新记录；旧版仍会处理历史原料，须核对任务状态。
- 遗留：真实事件由本机消费者接入后核验。未更改机器人和页面。
- 本轮新坑：无。

## Codex 和 Claude Code 同为机器人管理端（2026-12-25，Claude，常浩「我要求让codex也是管理者，有最高权限，和claude code一致」；已提交，无需发布）

- 时间：开工 `2026-12-25 14:24`。来由：Codex 维护机械邪龙兽时一直说受保护的 `config.toml` 要交给 Claude Code。查到的原因是它的维护项目 `AGENTS.md` 写着配置、模型、权限段、启动项和其他机器人「由管理端处理」，这句是当天上午搭受管发布时写进去的；文件属主是同一个系统用户，本机也没有查到针对 Codex 的上级管控。已登记 DECIDED.md。
- 改了哪些文件：本机 Codex 维护项目（不在仓库里）的 `AGENTS.md`、`Coach-Maintenance/维护说明.md`，写明两边同级，补上受管改动的步骤；仓库里只有 `docs/DECIDED.md`、`docs/机械邪龙兽接入.md` 和本节。
- 测试：推送前钩子跑前端测试和交接格式，最后一组 `ℹ pass 28` / `ℹ fail 0`；后端测试本机未跑，只改文档，由 CI 跑。
- 验证：Codex 按默认配置（`danger-full-access`）在维护项目里演练：`release.py status` 退出码 0、六个在线；隔离测试机器人的 `policy.json` 真实改过一次并逐字节还原；`config.toml` 能以写方式打开。改前改后三个受保护文件的 SHA-256 一致，由 Claude 复核。
- 截图：无。
- 发布与回读：未发布，机器人没有重启，线上配置没有变。撤回：把 `~/.cc-connect-managed/backups/20261225-143009-before-codex-admin/` 里的两个文件放回维护项目。
- 与授权不一致之处、遗留问题、范围外发现：没有让 Codex 实际切换一次正式配置（会让六个机器人断开几秒）。ChatGPT 应用的 Work 对话仍受系统沙箱限制，只能写维护项目目录（用系统的 `sandbox_check` 带对照组实测），受管改动要在 Codex 对话里做。
- 本轮新坑：无。

## 飞书应用开放给企业全部成员，同事登录成功（2026-12-25，Claude，常浩自己在飞书后台发布，回复「已经完成了」；已提交，无需发布）

- 时间：开工 `2026-12-25 14:13`。来由：常浩说「目前同事还没有登录权限」，要求对公司开放。
- 原因：12:29 发布的应用版本 1.0.7，可用范围只有常浩一人。上一节写的「可用范围他回复弄好了」当时没有核实，实际没有加人。
- 常浩做的：发布 1.0.8，可用范围改成「所有员工」，对外共享关闭，审核结果为通过，14:09 生效。撤回：再发一个版本，把可用范围改回「部分成员」。
- 改了哪些文件：只改本文件。
- 测试：`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；没改代码，前后端测试由推送前钩子跑。
- 验证：
  - 飞书后台 1.0.8 的详情页写着「所有员工」「通过」；应用能看到的通讯录从 1 个成员变成 5 个部门加 1 个成员。
  - 线上成员从 1 人变成 2 人，新的一位 14:11 首次登录，是普通成员，不是管理者。
  - 线上有 15 条已发布的 Prompt，14:01 批量上传，AI 归类任务一次完成。原文是 16 条，缺第 1 条「先在 GitHub 上找类似的开源项目」；AI 归类时收到的就是 15 条。用原文重放能拆出 16 条，去掉开头的「1.」会变成 15 条，所以推断是复制时漏了开头，没有直接证据。
- 截图：无（没有界面改动）。
- 没验：同事登录后的上传、复制、下载；别的飞书企业的账号被拒。
- 与授权不一致之处、遗留问题、范围外发现：
  - 企业全部成员登录后都能看到已发布的知识库页面（14:15 时 509 页）。
  - 2026-12-24 定的网站定位是「常浩和几个朋友用」，备案是个人名义，和现在的开放范围不一致；是否影响备案没有查过，定位那一条也没有改，等常浩定。
  - `docs/DECIDED.md` 的开放范围那一行还没补「企业全部成员」，和定位那一条一起改。
- 本轮新坑：无

## 网站对外开放：https://natsukashii.cn（2026-12-25，Claude，常浩「弄好了，打开网址。」；已提交，已开放并回读通过，等常浩登录验收）

- 时间：开工 `2026-12-25 12:28`。来由：常浩要求「指引我部署网址，确保其他人能使用，一样是飞书登录访问」。
- 改了哪些文件：只改文档（本文件、`docs/部署.md`、`docs/DECIDED.md`、`AGENTS.md`），代码没动。
- 常浩做的：阿里云加 `natsukashii.cn`、`www` 两条 A 记录，删掉 `tidings`；飞书应用加正式回调地址（已验证飞书认）。可用范围他回复「弄好了」，没有另外核实（后来查出只有他自己，见上一节）。
- 服务器上做的：`/etc/trainee-hub/env` 加 `PUBLIC_ORIGIN`、`FEISHU_REDIRECT_URI` 改成正式回调地址，其余各项没变，旧配置留在 `/etc/trainee-hub/env.before-public-20261225123002`；重启后跑 `bash scripts/go-live.sh open`，检查全过后打开。
- 测试：`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；没改代码，前后端测试未跑。
- 验证（从 Mac 直连公网，不走代理）：
  - 三个跳转都对：`http` 转 `https`、`www` 转主域名、根地址进首页；直接用 IP 打开是 404。
  - 证书由 Let's Encrypt 签发，到 2027-03-25，Caddy 自动续期。
  - 没登录时资源、知识库、问答、成员、标签等接口都是 401，演示登录是 404，别的网站冒充来源提交是 403；5325、5330、5432、2019 端口不通。
  - 真浏览器打开 5 个地址都落在首页，页面报错 0；点「登录」到飞书扫码页。飞书认这个回调地址，没登记的对照地址被拒（20029）。
- 没验：真人扫码登录后的整个流程；别的飞书企业的账号登录被拒（代码里有这项限制，线上没实测）；不在应用可用范围里的人看到的提示；可用范围里具体有谁（应用没有查这一项的权限）。
- 机械邪龙兽：`config.json` 里的网站地址从本机隧道换成 `https://natsukashii.cn`，密钥没换，旧配置留在同目录 `config.json.before-public-20261225123701`；网站上已有的 8 条问答里没有本机链接。
- 独立审查第 1 轮（`2adfd7c`）：通过，P0 0、P1 0；3 条 P2、3 条 P3 都按意见改了文档，补改未复审。
- 截图：`evidence/2026-12-25-开公网/公网首页-1440.png`。
- 发布与回读：线上 `758e428`。关掉公网：`bash scripts/go-live.sh close`。
- 与授权不一致之处、遗留问题、范围外发现：重启那一秒 AI 助手取任务收到一次 502，原因是后端正在重启。
- 本轮新坑：无

## 批量上传 Prompt：按序号拆开、分别归类、一次录入（2026-12-25，Claude，常浩要求「上传 prompt 的时候实现批量上传」；已合并并发布，见 #177）

- 时间：开工 `2026-12-25 08:05`。来由：常浩手里的 Prompt 是一段带 1、2、3 序号的文本，一条条传太慢。
- 改了哪些文件：新增 `web/src/v4/splitPrompts.ts`（按序号拆）、`BatchStudio.tsx`（批量界面）、`studio.tsx`（一条和批量共用的标签、预览），`Editor.tsx` 接进上传页；`server/src/v4/ai.ts`（新功能 `batch`：整批起标题、归类）、`resources.ts` 和 `resourceRoutes.ts`（`POST /api/v4/resources/batch`，一个事务录入并上架）、迁移 `0026_v4_batch.sql`；PRD 第 4.2、11 节、`docs/AI助手.md`、`docs/AI接入.md`、`docs/DECIDED.md`。
- 测试：`npx vitest run` 原样结果 `Tests 472 passed (472)`；`node --test "server/src/**/*.test.ts"` 原样结果 `ℹ pass 549` / `ℹ fail 0`；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；类型检查通过。
- 验证：单独的试用环境（`127.0.0.1:5340`，数据库 `trainee_hub_173`，虚构数据，真 Claude）。真实粘贴 8 条：拆成 8 条，约 8 秒归好，发布后分享页多出 8 条、顺序一致；第 2 条自带的三个步骤没有被拆开。30 条、每条 2000 字：14 秒，都有标签，第一行是不是名字 30 条都判断对。随机造 4000 份带步骤的文本：第一种拆法对的 3970 份，其余的正确拆法都在备选里，没有丢字。
- 第二批（常浩试用后要求）：上传时 AI 一起写一句介绍，把占位换成 `{{名字}}`（程序找占位，AI 只起名，`server/src/v4/blanks.ts`），一条和批量都有；分享页卡片标题改成荧光笔样式（常浩 2026-12-25 选定）。真 Claude 实测常浩自己录的 10 条：8 条没有占位的正文不变，2 条带「XX」的只换了「XX」；另 3 条带「[城市]」「____」「（在此粘贴原文）」和【角色】小标题的，占位都标对、小标题没动。
- 第三批（常浩试用后要求）：「一条 / 批量」改叫「单条上传 / 批量上传」；全站删掉没用的说明文字；批量上传的六种底色轮着用；AI 署名从正文里拿掉，收到资源详情和知识库页面最底下的「AI 参与记录」；顶栏「分享」去掉下拉、点了直接进，顺序改成首页、分享、发现、知识。打开网站（根地址 `/`）直接是首页，老版的演示登录页删除，老版页面没登录时也回首页（`web/src/main.tsx`、`Layout.tsx`、`pages/Misc.tsx`；老版首页 `pages/Home.tsx` 还在，但没有地址指向它了）。用途标签重新梳理成九类，每类带一句「放什么」给 AI 归类时看（迁移 `0027_v4_tag_about.sql`，旧标签自动对应过去；管理页「修改」能改名字和这句话）；分享页只显示有内容的用途。常浩给的 16 条真 Claude 三遍主类一致、都对上事先写好的答案，已按「第 8 条去掉多余的 1.、第 8、9 条结尾改成等确认再上线」录进试用环境。
- 截图：`docs/design/v4/上传-批量-粘贴-1440-2026-12-25.png`、`上传-批量-拆好-1440-2026-12-25.png`；全套在 `evidence/2026-12-25-批量上传/`。
- 发布与回读：合并提交 `758e428`，和审过的 `2980cb2` 文件一致；2026-12-25 12:22 发布，发布时依据的是 PR 上通过的检查，主干检查 12:23 也通过，执行了迁移 0026、0027，发布前的库有备份（`release-20261225-122222.dump`）。只读回读：健康检查正常，启动后报错 0 条，标签是新的九类；没登录时 6 个地址都落在首页。没验：登录后的页面、线上批量上传（要常浩登录）。
- 与授权不一致之处、遗留问题、范围外发现：拆开后回到原文重新拆，改过的标题和标签不保留；没有查重，同一段贴两次会录两遍（单条上传也这样）。
- 独立审查第 1 轮：不通过，2 个 P1 已修。① 加粗、【】后面直接跟着正文时被当成标题切走，发布的正文缺字，现在只认后面是冒号或独占一行的；② 整批超过约 8.7 万字时 AI 归类必然失败，现在每条只发开头。P2 写在 PR 的遗留栏。
- 第三批独立审查（`99cab78`）：通过，P0 0、P1 0；P2 2 条、P3 5 条写在 PR 的遗留栏。登录页删除在这之后，补审（`49e8d4b`）也通过，P0 0、P1 0。真浏览器打开 7 个地址，没登录和登录后各一遍，都不再出现登录页。 小毛病两处的补审（`64fe202`）：通过，P0 0、P1 0；新增 1 条 P3（面板收起的 120 毫秒里按 Tab，焦点会丢一次，再按能继续），写在 PR 遗留栏。
- 合并前（2026-12-25，常浩「改完合并上线」）：#174 先合并为 `2350571`，本分支再并入 main。并入后 GitHub 上的检查挂过一次：`resources.test.ts`「同时发两个新版本」实际同时发 3 个，而每人最多占 2 个上传名额（`limits.ts`），机器慢时第 3 个会回 503。这条在 main 上早就有，改成真的发 2 个；功能没有变。
- 常浩回复「先改小毛病」后改了两处：加回三句误删的提醒（发新版本后全员拿到新版、自查没做成会重查、草稿只有管理者看得到）；只用键盘时，Tab 能从「发现」走进它的下拉，走完到「知识」，Shift+Tab 退得回来（`web/src/v4/TopNav.tsx`）。真浏览器逐次按 Tab 核对过，鼠标悬停不变。
- 本轮新坑：无

## v4 各页统一骨架、打磨细节（2026-12-25，Claude，常浩要求「保证页面的一致性」「在现有视觉框架下打磨细节」；已合并并发布，见 #174）

- 时间：开工 `2026-12-25 00:53`。来由：常浩指出从分享页切到知识库时，左上角蓝色块、标题和区块都不在同一个位置。
- 改了哪些文件：新增 `web/src/v4/shell.tsx`（页头、返回、分段切换、搜索框、内容带，各页共用）；`v4.css`（颜色变量）、`pages.css`（滚动条位置固定、统一卡片、按钮、表单、表格、问答、空状态，删掉各页重复的写法）；`web/src/v4/` 下除首页外的各页换到共用骨架；`TopNav.tsx` 标出当前栏。功能、接口、数据库不变。
- 测试：先补 `pages.test.tsx` 7 条记录详情、知识页面、问答、搜索改前的行为，旧代码和新代码上都通过；`npx vitest run` 原样结果 `Tests 412 passed (412)`；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；类型检查、构建、通用规则检查通过。后端代码没改；后端测试在本机跑了三次，分别挂 8、2、5 条，每次位置不同，报错是死锁和表不存在，当时另一个会话的脚本正在用同一个测试库 `trainee_hub_test`，所以以 PR 上 CI 的结果为准
- 验证：单独的试用环境（`127.0.0.1:5340`，数据库 `trainee_hub_173`，虚构数据）。1280、1440、1920 三种宽度逐页量：顶栏全部 17 个页面、标题 15 个页面，左边线和高度偏差都是 0，没有横向滚动。改前 1440 宽时顶栏左右差 7.5px，标题高度有 102.5、103、116、156、182 五种，字号三种。真实点击走了 13 步，都对。
- 截图：`docs/design/v4/统一骨架-*-1440-2026-12-25.png`；改前改后全套和量出来的数在 `~/Library/Application Support/trainee-hub/evidence/2026-12-25-界面一致性/`。
- 发布与回读：合并提交 `2350571`，和 #176 一起在 2026-12-25 12:22 发布，见上一节。
- 与授权不一致之处、遗留问题、范围外发现：登录后每页有一次旧接口的 401，改前就有，没动。
- 本轮新坑：无

## 知识库：每页每周拿飞书原文核对一次，对不上就改（2026-12-25，Claude，常浩对「先合并 PR 169 上线、再做每周核对原文」回复「合并」；已提交，合并和发布结果见 #172 的 PR）

- 时间：开工 `2026-12-25 00:48`。来由：每晚扫描靠「改了哪几行」找要改的页面，PR 169 审查查出两种情况会漏，漏了的页面一直是旧说法、也不提示。
- 改了哪些文件：`server/src/v4/wikiAuto.ts`（自查从 30 天改成 7 天，从建页那天算；自查时把这一页依据的原文一起给 AI，最多 24000 字；原文给全了才能删原文里没有的、才能整页撤，撤之前程序再对照一遍；核对期间原文又变了的作废重来；有人改过的页面不给原文）；`server/src/v4/wikiDiff.ts` 加 `backedBy`；`server/src/v4/wikiScan.ts` 一行（整篇放回来的不认改名：加了新内容还没整理就整篇撤下、放回来时标题又改了名的，新内容原来不会给 AI 看，#170 第 3 轮审查登记，线上早就有）；`web/src/v4/KnowledgeEdit.tsx` 两行说明；PRD 第 5.3 节、[飞书知识库](docs/飞书知识库.md)、[AI助手](docs/AI助手.md)、`docs/DECIDED.md`。
- 测试：`node --test "server/src/**/*.test.ts"` 原样结果 `ℹ pass 541` / `ℹ fail 0`；`npx vitest run` 原样结果 `Tests 396 passed (396)`；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；类型检查和通用规则检查通过。
- 验证：
  - 真 Claude、虚构资料：小文档 8 种情况（改数字、换说法后改负责人、删一条规则、只换说法、原文没给全、整页都没了、只改表里一条的状态、两份原文说法不同）都对；满载 4 种（提示约 4.3 万字、原文约 2.3 万字）都对，用时 16 到 51 秒，线上超时是 170 秒。
  - 拿线上四张表的真数据在本机临时库空跑派活（不叫 AI，演练完已删库）：334 页都配得上原文，176 页给得全；派一次活中位 0.13 秒，最长 0.18 秒。只数数，线上 327 页里有 40 页的 51 句话出处在没登记过的文档里。
  - 真 Claude 重考审查复现的场景和两道新题（混进别的产品的相似条目、真删了但别处有相似规则）：都对。
  - 故意改坏：第 1 轮 16 处、四次返修后 55 处，都有测试拦住；另有 1 处改了结果不变（只为少算一遍）。
- 第 1 轮独立审查（受审 `d88a419`，审查方是 Claude）不通过，2 条 P1，都用真 Claude 复现过，已修：
  - 页面里有的话出处没登记过（自查把内容从别的页面挪过来、文档里的一节挪去别的文档），核对时被当成原文删掉的去掉。改成先到其余原文里找最像的那几节一起给（最多 8000 字，放不下的不算给全）；自查再挪内容时出处一起带过去。
  - 核对别的页面时，有人改过的页面也给了全文，AI 顺手按原文改掉。改成只给标题，AI 改不到、也并不掉。
  - 顺带改了三条建议：变化的日期取新写的话出自的那份原文；「几页等着自查」把满 7 天的算进去；用到问答时写明不写是谁问的。
- 第 2 轮（受审 `7112b36`）不通过，第 1 轮的 2 条关闭，返修带出 1 条 P1，已修：另外找来的小节没写明在哪一章，又适用「以最后修改晚的为准」，AI 把别的课程、别的部门的数字改到了这一页。改成单独标成「别处的原文」并写明所在章节；登记过的原文里讲到的一律以它为准；没讲到的，只有写明讲的是同一个对象才用。
  - 顺带改了三条建议：有人改过的页面恢复 30 天自查一次（它没有原文可对，查勤了会照它把别的页面改回旧说法）；只补了链接的不算挪了内容；三成的门槛补了测试。
  - 真 Claude 重考：审查的两个场景（用审查员自己的脚本，确认干扰的小节给到了 AI）、章节里也看不出是谁的、原文加长到提示约 1.8 万和 3 万字、混 12 门课的、同一个对象改了数字要跟着改的，加上原来几种，一共 23 次，都对。
- 第 3 轮（受审 `238c787`）不通过，改串那条关闭，返修带出 1 条 P1，已修：通用制度文档不写是哪门课，AI 就以「没写明讲的是谁」为由把页面里的规则删掉。三轮里有两轮都是「对的内容被删」，不再靠提示词分辨，改成程序把关：别处还有像的句子列成「要留着的句子」，AI 交回来的页面里少一句，整次不收。别处的小节放不下也不再算没给全。
  - 真 Claude 重跑审查员的三个场景共 8 次、原来的虚构题 18 道，都对。
  - 拿线上 28 页真页面在本机临时库里试核对（真 Claude，提示 1.5 万到 4.7 万字，用时 6 到 32 秒，演练完已删库）：故意改错一个数字的 6 页都改回来了；原样的 22 页没有整句误删，没有一次因为少了句子不收；其中 3 页改了事实，数字差得最多的一页对过线上原文，是页面还停在旧版本，另两页的改法和给出的原文一致或相近，没有逐条追到原文。
- 第 4 轮（受审 `5b10768`）不通过，误删那条关闭，返修带出 1 条 P1，已修：登记过的原文自己把规则改写了、别的文档还写着旧说法时，旧句子也被列成不许删，AI 改对了反而整次退回。改成 AI 写明被原文的哪一句取代，程序核对原文里真有、新页面也写上了才放行；没收下时把少了哪几句写进任务错误，下一次一起给 AI。
  - 顺带改了四条建议：旁边别的条目写得像、前面多了别的名字的，不算这句话还在；放不下的小节，整页撤之前也算有出处；没收下的原因写进「自查没做成」；并掉的页面不算还在补了测试。
  - 真 Claude 两类题一起重考：不能删的（审查员的 X1、X2 各 3 次）、必须换的（H1 到 H3 各 2 次）、原来的改串和误删题 11 次，都对；没有一次误拒。
  - 又拿线上 16 页真页面试核对：改错数字的 8 页都改回来了，原样的 8 页没有误删；加上第 3 轮那 28 页，一共 44 页次。有 1 页 AI 把全角标点换成了半角，不影响内容。
- 截图（虚构数据）：`docs/design/v4/知识库-更新记录-每周核对-改前-1440-2026-12-25.png`、`知识库-更新记录-每周核对-改后-1440-2026-12-25.png`。
- 与授权不一致之处、遗留问题、范围外发现：
  - 每页每周多用一次 Claude 额度，每次提示中位约 4.5 万字；页面越多用得越多。整理没做完时先整理，核对排在后面，两次核对至少隔 10 分钟。
  - 原文太长、给不全的页面只改对不上的，原文里删掉的内容不一定去得掉；AI 不保证每次都看得出来。
  - 整篇放回来、标题又改了名的文档会整篇重新整理，多用几次 AI。
  - 别处有写法很像的规则时，真删掉的内容可能多留着、撤不下来。平时的删除由每晚扫描处理，这里宁可多留。
  - 要留着的内容改成表格、压缩成一句，会被当成少了，整次不收，下一次带着原因再试。
  - 出处没登记、又换过说法到三成都对不上的话，找不到出处，仍可能被当成删掉的去掉；能从历史版本退回。
  - 核对只改已有的页面，不补页面里没讲的；没进过知识库的内容不靠它找回来。
  - 没有在线上等满一周看效果。
- 本轮新坑：无。

## 知识库：没改过的文档不再越切越碎；#168 已发布（2026-12-25，Claude，常浩对「先合并 PR 169 上线、再做每周核对原文」回复「合并」，核实线上时发现这个问题；已提交，合并和发布结果见 #170 的 PR）

- 时间：开工 `2026-12-25 00:17`。来由：发布前核对线上，2026-12-24 22:07 的例行扫描把 282 段原料变成 554 段，多出来的都在 5 篇没人改过的文档里，AI 要白跑约 272 次。
- 改了哪些文件：`server/src/v4/wikiScan.ts`（上次的每一段这次只认一个切口；比从头切多出四分之一以上的从头切；重切后散在几段里、一行没少的不标作废；每一行 AI 看过没有，先按自己那几段算；没看过的一节归到整理过的段以后，那一段重新排队；上级标题改了名的，按上次的叫法认每一行看过没有）；`server/migrations/0025_v4_wiki_rescan.sql`（发布后启动时先重扫一次）；`knowledge.test.ts` 加 16 条；[飞书知识库](docs/飞书知识库.md)「怎么判断变化」第 2 条；[部署](docs/部署.md)写明退回到 `0025` 之前会怎样。
- 测试：`node --test "server/src/**/*.test.ts"` 原样结果 `ℹ pass 526` / `ℹ fail 0`；`npx vitest run` 原样结果 `Tests 396 passed (396)`；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；类型检查和通用规则检查通过。
- 验证：
  - 线上原文只读重算：旧代码第一次切 315 段，原样再切 587 段；新代码两次都是 315 段，每一段都一样。
  - 拿线上四张表的真数据在本机临时库演练「迁移、重扫」（演练完已删库）：返修后重跑，待整理从 349 段降到 144 段，324 页已发布的页面一页没动，每页都还有来源，再扫一次库里一点不变。
  - 压力检查：8 组随机改动、每次扫两遍比对整库，都通过；分别撤掉两处修复，都能查出来。故意改坏切段代码 7 处、返修的代码 6 处，都有测试拦住。
  - 独立审查第 1 轮不通过，未决 P1 1 条（以前就有）：没给 AI 看过的一节，当晚归到已经整理过的段以后，不再给 AI 看。已修；审查员的真资料脚本重跑，98 次里漏 0 次（修之前 12 次）。
  - 第 2 轮不通过，未决 P1 1 条（以前就有，第 1 轮漏报）：没看过的小节换了上级标题，又归到整理过的段，仍不给 AI 看。已修；同类的「挪到别的文档」查过，新文档那边照样算新内容，不受影响。真资料四种改法各 60 次漏 0；多晚随机改动，普通文档 280 组、真资料 32 组，只有 1 节算漏，内容和文档里原有的一字不差。
- 截图：无（没有界面改动）。
- 发布与回读（#168）：合并提交 `62ccd13`，和审过的 `9bf18ba` 文件一致；2026-12-25 00:21 发布，没有新迁移，发布前的库有备份；健康检查正常，没登录看知识库返回 401，公网域名仍回 404。2026-12-24 22:07 的例行扫描是自动触发的。
- 发布与回读（#170）：合并提交 `8a2e01e`，和审过的 `e12cd12` 文件一致；2026-12-25 02:20 发布，执行了迁移 `0025`，发布前的库有备份；启动后自动重扫，02:23 扫完：原料从 554 段并回 286 段，等整理的从 349 段降到 144 段，324 页已发布的页面一页没动、都有来源，作废 0；公网域名仍回 404。
- 与授权不一致之处、遗留问题、范围外发现：
  - 切碎期间 AI 按碎片整理出来的页面照常保留，没有逐页核对有没有重复；例行自查会合并重复的页面。
  - 表格里几条记录标题一样、每一行别处也都有、只是组合不同的，按行比认不出是新记录，可能不给 AI 看：虚构的这种表 280 晚漏 61 条，`62ccd13` 是 12 条（那时每条各切一段）。现有资料 146 篇、3758 节里没有这样的，先不修。
  - 重扫时，表里有几条一模一样的记录，可能让 AI 多看一段；碎片最多的那张表当晚刚好改了一行，几段会先标作废再补回来。都只多用几次 AI，不丢内容。
  - 主目录 2026-12-25 00:30 已由另一个会话拉齐到 `62ccd13`；原来没提交的 20 个界面文件和已合并的提交逐个比过、完全一样，另存了一份补丁。
- 本轮新坑：L-19、L-20、L-21。

## 知识库：改完再放回来的文档不发布旧说法，改动涉及的页面一定给 AI 看；#161 已发布（2026-12-24，Claude，常浩对「先合并上线、再修这两条」回复「合并」；已提交，合并和发布结果见 #168 的 PR）

- 时间：开工 `2026-12-24 17:43`。来由：#161 第 10 轮审查留下的 2 条 P1，常浩同意先上线再单独修。
- 改了哪些文件：`server/src/v4/wikiScan.ts`（整篇撤下又放回来的，和撤下前的原文比）；`server/src/v4/wikiAuto.ts`（撤下的页面先对照再放，还写着旧说法的留着等 AI 改；提到改动标题的页面优先给 AI 看，没看过的接着排）；`knowledge.test.ts` 加 7 条；[飞书知识库](docs/飞书知识库.md)「怎么判断变化」、PRD 5.3。
- 测试：`node --test "server/src/**/*.test.ts"` 原样结果 `ℹ pass 510` / `ℹ fail 0`；`npx vitest run` 原样结果 `Tests 396 passed (396)`；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；类型检查和通用规则检查通过。
- 验证：
  - 审查方当初的两个复现脚本（`v10c`、`v10j`，改前重现过问题）改后都对：五页全部改成 15 天，中间没有发布过 30 天；改了状态的那一条，讲它的页面一次就给了 AI。
  - 故意改坏新代码 11 处，第一遍拦住 9 处，放过的 2 处补了一条测试，再跑都拦住。随机改 60 晚的压力检查照样通过。
  - 没验：这两种情况没有用真 Claude 和真飞书走过。
- 截图：无（没有界面改动）。
- 发布与回读（#161）：合并提交 `f9aa949`，和审过的 `b4d2030` 文件完全一致；主干检查通过。2026-12-24 17:45 发布，迁移 `0024`，发布前的库有备份；健康检查正常，公网域名仍回 404。服务器 `FEISHU_WIKI_SKIP` 已补上三个目录，旧配置留在 `/etc/trainee-hub/env.before-162-20261224174345`。
  - 第一次扫描 17:48 完成：收了 110 篇、282 段；跳过名单里的目录查过，一篇没收。7 张电子表格和 34 篇里嵌的表格因为没有权限没读到，页面上写明了。
  - AI 开始整理：17:52 时 282 段里完成 10 段，6 条机械邪龙兽的真实问答都已整理，线上 15 页；每段约 18 秒，一小时最多 30 个，推断要 9–10 小时。
- 与授权不一致之处、遗留问题、范围外发现：
  - 主目录没有拉齐：里面有 20 个 `web/src/v4/` 文件是 2026-12-23 起没提交的改动，和主干重叠，17 个和已合并的 #159 不一样，没有动。AI 助手直接跑主目录的代码，它用到的文件和主干一致，不受影响。
  - 第 10 轮审查的 3 条 P2、4 条 P3 没修，写在 [PR 162](https://github.com/Natsukashii1997/trainee-hub/pull/162) 正文。
- 本轮新坑：无。

## 改成个人分享网站：撤掉企业字样、首页放备案号、知识库改成 LLM Wiki（2026-12-24，Claude，常浩「撤掉路觅字样……我要做成LLMWIKI,入库到这里」「LLMWIKI的知识来源是飞书知识库……每天晚上扫描」；已提交，合并和发布结果见 #161 的 PR）

- 时间：开工 `2026-12-24 13:43`。来由：`natsukashii.cn` 的 ICP 备案 2026-12-24 审核通过，常浩说明这个站是他和几个朋友用的，和公司无关。
- 改了哪些文件：
  - 后端：迁移 `0024_v4_wiki.sql`（原料、页面、版本、来源、扫描记录五张表，AI 功能加 `wiki`）；新增 `wikiScan.ts`（每晚 22 点扫飞书知识库、按标题切段、逐段比对；读飞书直接用 `server/src/coach/kb.ts`，那边没改）；`knowledge.ts` 从飞书同步整个改写成 Wiki 接口（页面、来源、扫描、历史版本、恢复、暂停、重试）；新增 `wikiAuto.ts`（自动整理、自查、问答转原料）、`wikiDiff.ts`（页面和原文逐句对照，找出还写着旧说法的）和 `aiSpec.ts`（从 `ai.ts` 抽出来的共用部分）；`qa.ts`、`mcp.ts` 搜到的知识改成站内地址并带正文开头；`router.ts`、`app.ts`、`index.ts` 把旧的飞书同步换成每晚扫描。`wiki.ts`、`aiWorker.ts` 没动。
  - 前端：新增 `KnowledgePage.tsx`、`KnowledgeEdit.tsx`、`Markdown.tsx`、`site.ts`；改写 `Knowledge.tsx`；首页底部加备案号；管理页去掉飞书同步一节；导航、搜索、登录提示、网页标题里的公司和企业字样改掉。
  - 文档：PRD v4.0、AI 助手、AI 接入、Agent 接口、部署、飞书知识库、AGENTS.md；已登记 DECIDED.md（新加 7 行，3 个旧行备注写明被取代）。
- 中途改了两次做法：
  - 先做成「AI 建议、逐页确认才存」，常浩看过后说「不需要人工确认，自己跑自己优化自己更新」，改成全自动。
  - 把「不再是飞书管培知识库的文档映射」误解成不要飞书来源，做成了在网页上加原料。常浩纠正：来源就是飞书知识库，每晚扫描变化、更新页面，不在网页加语料。已改回：去掉加原料的表单和接口，页面只留最新说法，并写明「从什么改成什么」。
- 测试：`npx vitest run` 原样结果 `Tests 396 passed (396)`；`node --test "server/src/**/*.test.ts"` 原样结果 `ℹ pass 503` / `ℹ fail 0`（要单独跑：和前端测试同时跑时，各文件排队等测试库的锁会超过 60 秒上限）；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 28` / `ℹ fail 0`；类型检查和通用规则检查通过。
- 验证：
  - 真飞书：在服务器上用平台自己的飞书应用只读扫了一遍（临时目录，没碰线上代码和库），261 秒，读到 142 篇，7 张电子表格没有权限（飞书返回 99991672）。
  - 改价场景：本机演示库、真 Claude。资料取「产品SKU标准档案」里三条记录和两份产品使用指南的真原文，「当前售价」一行是测试加的（真表没有价格字段）。第一次扫描后建了 8 页，页面写 2000 元/份；把那一行改成 1000 元/份再扫，只有那一条记录重新整理，页面正文只剩 1000 元/份，「最近变化」写「从 2000 元/份改成 1000 元/份」。用虚构资料从空库又跑了两遍，结果一样。
  - 连着七晚（2026-12-24 16:31，虚构资料、真 Claude、本机演示库）：入库，2000 改成 1000，另一个产品改成和它一样的 1000，再改成 600，两个产品互换价格，从同一段里删掉一条记录，整篇删掉一篇文档。每晚只重新整理有变化的那一份；页面上的价格每次都对，「最近变化」写明是哪个产品从多少改成多少；删掉的产品在两个页面里都没有了；只靠删掉那篇的页面撤成草稿。
  - 对照（`wikiDiff.ts`）拿真资料试，页面照抄原文：删掉一节 679 处，630 处够撤稿的条件，漏掉的 49 处里 47 处在一张大量同名记录的表里；改掉一处 391 处，全部告诉了 AI 改的是哪一行，程序复查认出 266 处；没动过的 2942 处没有误认。换了说法的页面只试了 6 组手写的例子，都认得出，也没有误报。细目见 [飞书知识库](docs/飞书知识库.md)「对照得准不准」。
  - 故意改坏 28 处代码，第一遍拦住 23 处；放过的 5 处补了测试，再跑都拦住。
  - 压力检查：随机改 60 晚文档（加段、删段、改标题、挪位置），不报错、不丢行、没变就不算变；怪标题和怪字符 5 种，先查出会让整次扫描失败，修完都过。
  - 没验的：线上整套（发布后验）；夜里 22 点自动触发只有单元测试；第一次全库入库的实际耗时（约 350 段，按一小时 30 个算约 12 小时）；Codex 做知识库整理；机械邪龙兽真的写进来的问答进知识库。
- 截图（虚构资料）：`docs/design/v4/` 里 `知识库-更新记录`、`知识库-最近变化`、`知识库-列表` 三张和 `首页-备案号-1440x900-2026-12-24.png`；`知识库-AI建议`、`知识库-自动整理`、`知识库-页面` 是前两种做法的样子，留作改前对照。首页改前是 `首页-右上角登录-没登录-1440x900-2026-12-23.png`。
- 发布与回读：写这一节时未发布，结果写在 #161。
- 与授权不一致之处、遗留问题、范围外发现：
  - 独立审查第 3 轮（受审 `86401b6`）不通过：3 条 P1（一页被清空也能通过缩水检查、只靠没用回答的页面撤不下来、有处理结果时没告诉 AI 原答案是错的）、9 条 P2、3 条 P3，都已修；第 4 轮（受审 `43ed4d3`）不通过：1 条 P1（补处理结果时不查缩水）、4 条 P2、4 条 P3，都已修；第 5 轮（受审 `9273ae1`）不通过：1 条 P1（撤下的内容会借同名的新原料重新发布）、1 条 P2、3 条 P3，都已修；第 6 轮（受审 `0df9afd`）不通过：1 条 P1（按处理结果新建的页面当场又被撤下）、3 条 P3，都已修，真 Claude 走过「没用、有处理结果、新建页面」和「处理结果换措辞」两步，页面都留着；其中「收录和历史问答也会进知识库」按常浩「他的问答我是要接上去的」保留，写进了 PRD。第 8 轮（受审 `ec21401`，来源改回飞书以后）不通过：2 条 P1（同一段里删掉一条记录、靠同一篇两段写的页面，都撤不下来）、7 条 P2、6 条 P3，都已修，原因是只按「用过哪一段」判断，改成页面和原文逐句对照。第 9 轮（受审 `dc8cd47`）不通过：2 条 P1（改成和别的记录一样的价时被当成没变化；一次牵涉很多页时，没轮到改的先被撤掉）、5 条 P2、3 条 P3，都已修：每一行连着它的标题一起比，改动攒到整理完才清，程序撤稿收紧成四种情况。之后的结果写在 PR 里。
  - 以前同步来的 148 张飞书卡片还在 `knowledge_card` 表里，停用没删；删要常浩点头。
  - #160、#164 的 PR 已合进主干，本分支 2026-12-24 合了两次主干（第一次 6 个文件有冲突，第二次只有两份文档），都已解。
  - 7 张电子表格平台的飞书应用没权限读，要常浩在飞书开放平台开 `sheets:spreadsheet:readonly` 并发布版本；不开不影响其他文档。
  - 发布时要把三个目录加进服务器的 `FEISHU_WIKI_SKIP`（编号见 [飞书知识库](docs/飞书知识库.md)「配置」）。
  - v3.0 旧页面代码还打在前端包里，里面有「管培生」「带教」等字样，页面上走不到。
- 本轮新坑：无。

## 机械邪龙兽：每条问答都写进网站、认准正在答的是哪条消息（2026-12-24，Claude，常浩「合并。这两个坑也需要修复」「所有的答案都需要录入进去」；#164，合并结果见它的 PR）

- 时间：开工 `2026-12-24 15:10`（#164 建立的时间）。来由：#160 合并时留下的两处已知问题（PR #163 已合并，`fca3aa0`）。
- 改了哪些文件：`server/src/coach/turn.ts`（新）、`im.ts`（从 CC Connect 日志挑出可能的消息，和这一问的原文比对，对得上才认）、`platform.ts`（没发成就一直补，某一条没发成不挡后面的；拖过一天的每天在飞书里提醒常浩）、`mcp.ts`（取方法、直接答的也记，新工具 `record`）、`store.ts`、`record.ts`、`sync.ts`（先补发再更新知识库）、`integrations/coach/AGENTS.md`、`docs/机械邪龙兽接入.md`、`docs/DECIDED.md`。
- 测试：`npm run test:server` `ℹ pass 428` / `ℹ fail 0`；`npx vitest run` 373 条通过；`node --test tests/*.test.mjs` `ℹ pass 28` / `ℹ fail 0`；类型检查、通用规则检查通过。
- 验证：故意改坏 12 处代码，测试拦住 10 处；放过的一处是等价改写，另一处已补严；第 2 轮之后的新代码又改坏 13 处，拦住 10 处，放过的 3 处已补测试。本机会话记录里，这一问之前最近收到的一条，7 问对上 6 问，另一问和最近的消息隔了 8 分钟，按先后认会认错，改成按原文比对。
- 独立审查（Claude，没参与写代码）：第 1 轮受审 `233859f`，通过，2 个 P2、5 个 P3；照着改后第 2 轮受审 `73ff2a4`，通过，3 个 P2、5 个 P3。第 2 轮之后又改了 3 个 P2 和 4 个 P3（连着引用时认错、漏填 `record` 无声丢失、反馈对应的问答不在网站上、停机超过一天先清后收等），这部分没有再请人审，逐条写在 PR；没改的一条是整个网站快速报错时会把积压逐条试一遍，现在的用量影响很小。
- 截图：无（没有界面改动）。
- 发布与回读：写这一节时未装，结果写在 #164 的 PR。
- 遗留：话题、排队没有用真人飞书消息试过；升级 CC Connect 或改日志级别后要重新核对认消息。
- 本轮新坑：无。

## 机械邪龙兽-Coach 接手飞书答疑和收录，用 Claude Code 跑（2026-12-24，Claude，常浩「按照codex的既定框架，帮我搭建机械邪龙兽」「带教机器人的模型先接claudecode，opus5.6high」「继续」；已提交，本机已装并在飞书跑通，合并结果见 #160 的 PR）

- 时间：开工 `2026-12-24 13:15`（#160 建立的时间，之前的调研没有单独记）。来由：飞书答疑和收录从亚古兽改成机械邪龙兽；Codex 额度用完，执行端先接 Claude Code，常浩随后定为正式使用。
- 改了哪些文件：
  - `server/src/coach/`（新）：知识库同步和检索、问题登记、补答、按提问人身份给工具。
  - `integrations/coach/`（新）：角色、六份带教方法、两家执行端的隔离配置、安装和切换脚本、评测脚本。
  - 删掉没装过的 `integrations/hermes/`；`docs/亚古兽接入.md` 改写成 `docs/机械邪龙兽接入.md`；管理页「AI 接入」两行改成机械邪龙兽；`DECIDED`、`GLOSSARY`、`PRD-v4.0`、`Agent接口`、`AGENTS` 同步。
- 测试：`npx vitest run` 373 条通过；`npm run test:server` `ℹ pass 417` / `ℹ fail 0`；`node --test tests/*.test.mjs` `ℹ pass 28` / `ℹ fail 0`；类型检查、`vite build`、通用规则检查通过。
- 验证：
  - 飞书真实链路：用 CC Connect 定时任务在常浩私聊里触发两问，17 秒和 19 秒回完，第二问登记成 1 号问题。回复是卡片，接口读不到正文，显示效果没有核对。不是真人发消息触发的。
  - 评测：`claude-opus-5-6`、high 跑 23 题，22 题通过，没过的一题是判分关键词太窄。之后改的登录邮箱抹除、北京时间没有重跑整套，只有单元测试；邮箱抹除另用真 Claude 试过一次。
  - 知识库 146 篇扫过，没有手机号、邮箱、证件号、银行卡号、住址和工资数字。
- 截图：无（管理页只改了两行字和一句提示）。
- 发布与回读：机器人装在本机，六个机器人重启后都连上；平台网站未发布。本机装的是合并前的版本，合并后要重装一次。回滚见 [机械邪龙兽接入](docs/机械邪龙兽接入.md)「安装和更新」。
- 速度：原来每题把答案写两遍，改成程序从 CC Connect 的会话里抄；重测 8 题，查规则从 18–22 秒降到 10–12 秒；按审查修完后再测，查规则 15 秒、要登记的 30 秒，同一题每次会差几秒。飞书里实测两题，11 秒和 13 秒。
- 独立审查（Claude，没参与写代码）：第 1 轮受审 `9d7b37a`，1 个 P1（网站出错时待发的问答会永久停发）、7 个 P2；第 2 轮受审 `0328870` 加评测路径的修正（`ad3f008`），通过，剩 4 个 P3。之后顺手补了其中 3 个和几条测试，这部分没有再审。
- 接网站：常浩定了问答全接。写入、断线补发、反馈同步已做，用真后端测过。2026-12-24 14:29 密钥已由常浩生成并填好，在飞书会话里用定时任务触发一题，线上网站搜得到这条问答，来源齐全，没有待补发的。
- 遗留：收录和反馈没有在线上实测；接上之前记的一条问答只在本机，没有补传；收录群里别人的消息缺 `im:chat.members:read`；要登记的问题 17–30 秒，超过 15 秒的目标；Codex 没跑完整套评测；机器人和常浩本机共用一个 Claude 账号，额度用完一起停。
- 本轮新坑：L-18。

## 按确认的界面把功能做实：AI 自动归类、卡片底色、GitHub 来源、真实次数（2026-12-24，Claude，常浩「这都是我确认过的样式……我要这些都真实实现」；已提交，合并和发布结果见 #158 的 PR）

- 时间：开工 `2026-12-24 00:08`。来由：常浩和 Antigravity 做了四个页面的新样式（AI News、GitHub Tidings、分享、上传），放在主目录没提交；样式他已确认，要求把背后的功能做成真的。
- 改了哪些文件：
  - 主目录 20 个没提交的界面文件原样搬进分支（提交 `ef9a0a0`），主目录没动。
  - 后端：迁移 `0023_v4_share_real.sql`（底色、标签的 AI 留痕、GitHub 来源、取用方式 `github`、AI 功能 `classify`）；`ai.ts` 加归类；`resources.ts`、`resourceRoutes.ts` 返回真实次数、底色、正文开头、包名和大小，支持只看收藏；`github.ts` 认仓库地址；自己上传的 Prompt，样例、介绍改选填（从飞书收录的不变）。
  - 前端：新增 `useAutoTags.ts`（停笔后排任务、旧结果作废）；`Editor.tsx`、`ShareCard.tsx`、`Share.tsx`、`Detail.tsx`、`AiAccess.tsx` 接真数据；`cover.ts` 删掉按关键词冒充的归类；`pages.css` 补回 `.v4-hidden`，GitHub Tidings 页不再漏出「第 1 个，共 7 个」。AI News 的「今日 N 篇」改成「N 篇」（不全是当天的），榜单的「实时增速」改成「近期增速」（数据每天更新）。
  - 文档：PRD v4.0 第 3、4.2、4.4、4.5、5.1、5.2、6、7、11 节，`docs/AI接入.md`、`docs/AI助手.md`、AGENTS.md「AI 接入」；已登记 DECIDED.md（新加 8 行，4 个旧行备注写明哪部分被取代）。
- 常浩试用后的三处修改（同日）：AI News 标题里的关键信息加粗、只在词和词之间断行（规则在 `newsKind.tsx`，用一半历史标题定、另一半检验）；GitHub Tidings 标题旁写「12.23 更新」；长摘要会盖住「看原文」，改成先换小字、再收短摘要。去掉内容的清单他看过对照页，答复「其余都按照新版来」。
- 测试：`npx vitest run` 原样结果 `Test Files 31 passed (31)`、`Tests 373 passed (373)`；`node --test "server/src/**/*.test.ts"` 原样结果 `ℹ pass 383` / `ℹ fail 0`；`node --test tests/*.test.mjs` 原样结果 `ℹ pass 31` / `ℹ fail 0`；`npm run typecheck`、`vite build` 通过。改 `Editor.tsx`、`ShareCard.tsx` 前先单独提交了一组记录原有行为的测试，新旧代码都过。
- 验证：隔离环境（库 `trainee_hub_158`，端口 5335、5340，本机 AI 助手）里用真 Claude 和真 Codex 各归过类，每次 6–9 秒；Prompt、ZIP、GitHub 三种都发布过，选的底色存进库、分享页照着显示；复制、下载、去 GitHub 各让次数加一；收藏数量和筛选对得上；GitHub 来源发新版本、改信息、下载 ZIP 都走通；停掉 AI 助手后提示自己选标签，仍能发布。1440 和 1280 宽没有横向溢出。和已确认的版本同宽并排比过五个画面，布局、配色、间距一致。没验的：线上服务器上的真实归类（发布后验）。
- 截图：`docs/design/v4/` 里六张 `*-2026-12-24.png`；并排对照在 `evidence/2026-12-24-v4真实功能/`。
- 发布与回读：写这一节时未发布，结果写在 #158。
- 与授权不一致之处、遗留问题、范围外发现：
  - 归类在停笔后自动进行，上传的内容**还没点发布就会交给 AI**（PRD 第 11 节、`docs/AI助手.md` 已写明）。
  - 新样式去掉了一批原来有的内容，清单在 PRD 第 4.5 节，合并前单独列给常浩确认。`cover.ts` 里给截图封面用的 `readTone`、`clampRatio`、`coverSize` 因此没有页面在用，等他确认后另行清理。
  - GitHub 来源的 Skill 没有文件可读，没有 AI 起草。
  - 独立审查第 1 轮（受审 `d1a8663`）没有 P0/P1；按它修了：标题框按回车会直接发布、翻页后键盘焦点丢失、收录页误放开样例要求、几处被删薄的测试。
  - 结果里记的模型名是 `claude-opus-5-5`，直接跑本机命令行看到的是 `claude-opus-5-6`，原因没查。
  - 主目录那 20 个文件的旧改动还在，内容已全部进了这个分支；合并后主目录拉不动，要先处理它们。
- 本轮新坑：无。

## 全流程走查补漏、开公网前补两处（2026-12-23，Claude，常浩「验收，继续开发剩下的功能，还有什么待完成」；PR #153、#155、#157 已合并并发布，#152、#154、#156）

- 时间：开工 `2026-12-23 12:18`（13:58–16:01 额度用完停过）。来由：常浩要一份「还有什么待完成」，并把剩下的做掉。先对着 PRD v4.0 在真浏览器里从登录用到退出走一遍，再照查出来的改。
- 改了哪些文件：
  - #152：`server/src/v4/resources.ts`（「我的常用」最多 200 条，原来 20 条，收藏多了早的就找不到）；`server/src/app.ts`（地址不成形、文字带 NUL 字符回 400；出错日志加错误类型、接口、代码位置，不带错误说明）；`server/src/v4/input.ts`、`ai.ts`、`qa.ts`（表情被从中间截断时换成「�」再写进 JSON 列，原来整条存不进去）；PRD 第 4.1 节「最近上新」按定稿首页改写；`docs/部署.md` 加「出错了怎么看日志」。
  - #154：`server/src/v4/feishu.ts`、`router.ts`、`web/src/v4/Login.tsx`（应用没对这个人开放时，首页「登录」下面写「飞书应用没对你开放，请联系管理员。」）；`docs/部署.md`、`docs/飞书登录.md` 补核对可用范围；新建 `docs/DECIDED.md`，补登 v4.0 现在仍有效的 20 条决定，AGENTS.md 两行指向它。
  - #156：`server/src/db.ts`（数据库在事务做到一半时断开，后端不再整个退出）。审查 #153 时发现的老问题，真进程复现过：原来退出码 1，改完进程还在、能接着查。
- 测试：三个 PR 共加后端测试 9 条、前端用例 1 条，都先在老代码上确认失败。合并后的 main 上后端全套 `ℹ pass 377` / `ℹ fail 0`；前端 29 个文件、324 条全过（CI 运行 51292610888）；`node --test tests/*.test.mjs` `ℹ pass 31` / `ℹ fail 0`；前后端类型检查、通用规则检查通过。
- 审查：三个 PR 各由一位没参与写代码的独立 Claude 审（跨模型审核暂停期间按审查契约开头那条），出口都是「通过」，未决 P0 0、P1 0；提的 P2 能改的都改了，没改的和原因写在各 PR 正文。#157 第一版测试在 CI 上掐断了登录测试的连接（L-17），审查员独立复现，改掉后再审通过。
- 验证：
  - 全流程走查 48 项（临时库，三个演示身份，真 Chromium）：改之前 47 项过，改之后 48 项全过；上线的 `252405d` 上又重跑一遍，48 项全过，页面报错和 5xx 都是 0。「加载更多」双击会不会重复这条老账一起查了：120 条不重不漏。
  - 1497 个不正常的请求试 v4 全部接口：改之前 51 个 500，改之后 0 个；上线的 `252405d` 上重跑也是 0 个。
  - 两个 AI 功能接本机真的 Claude CLI 各跑一遍：变量建议 8 秒、起草使用说明 14 秒，能采用、能发布，详情页写明是谁做的。
  - 从另一个网站用五种写法冒充发写请求：四种到了服务端，没带登录状态、回 403；另一种浏览器在预检就拦下。
  - 没验：真的不在可用范围里的飞书账号（手上没有）；线上用真账号登录后的样子（要常浩扫码）。
- 截图：`~/Library/Application Support/trainee-hub/evidence/2026-12-23-全流程走查/`（走查脚本、每步截图、改前改后结果、搭临时环境的脚本在 `环境/`）、`…/2026-12-23-登录原因/`。
- 发布与回读：2026-12-23 17:00 发布 `252405d`（原来是 `74bc1f9`），没有新迁移。只读回读：三个服务都 active，启动后出错日志 0 条；没登录时各页都落在首页，页面报错和 5xx 都是 0；「飞书应用没对你开放，请联系管理员。」在线上页面看到；地址不成形直连后端回 400；AI 助手 claude、codex 都在线；知识库 14:00 同步成功。`go-live.sh check` 还差 4 项，都要等备案：两条域名解析、`PUBLIC_ORIGIN`、`FEISHU_REDIRECT_URI`。退回：`bash scripts/deploy.sh 74bc1f9f833a5afc6fb37ca5d3aa76fc8a403507`。
- 代常浩定（都能撤回）：
  - 登录满 30 天照旧要重新扫码，不做自动续期：`docs/部署.md`「有人离职」靠它兜底，自动续期会让离职的人一直在线。从「没了结的事」划掉。
  - 写接口的来源校验不加 `Sec-Fetch-Site` 和 `Content-Type` 限制：上面冒充的几种都进不来，限 `Content-Type` 还会误伤没带请求体的写请求（如收藏）。从「没了结的事」划掉。
  - 迁移和平台运行共用的数据库账号先不拆：线上只在本机走套接字、没有密码（`deploy/setup.sh`），拆开只保得住表结构，后端真被攻破时数据照样能删，靠的还是每日备份。从「没了结的事」划掉。
- 与授权不一致之处、遗留问题、范围外发现：
  - 飞书应用的可用范围包含谁，脚本查不到（应用没开这个权限），要常浩在飞书后台看；改范围要发布新版本、等企业管理员审过，要提前做。
  - 平台没有「删除」：传错的只能下架，或一直留着草稿。PRD 没写，等常浩定。
  - 主目录里有 13 个没提交的文件（AI News、GitHub Tidings 两页，2026-12-23 12:59–14:11 改的，不是本会话），没动、没提交、没上线；这两页是登记过的定稿，要上线先请常浩看过。
- 本轮新坑：L-16、L-17

## 去掉单独的登录页，首页右上角改成「登录」（2026-12-23，Claude，常浩点名要改；PR #151 已合并并发布，常浩同日回复「验收」，#150）

- 时间：开工 `2026-12-23 11:12`。来由：常浩看线上后说「不要单独的登录页面，进入就是首页，然后把首页右上角的上传改为登录按钮，点击登录。所有页面右上角的上传分享都删除，这个引导就很奇怪」。
- 常浩定的（登记在这里、PRD 第 2、4.1、6、10 节和 AGENTS.md）：没有单独的登录页，没登录都落在首页；首页右上角是「登录」，点了直接去飞书；所有页面右上角不放「上传分享」。基线图 `docs/design/v4/首页-右上角登录-没登录-1440x900-2026-12-23.png`、`…-已登录-….png`。
- 改了哪些文件：
  - `web/src/v4/V4App.tsx`（首页并进来，没登录都送回首页）、`Login.tsx`（登录页改成首页右上角的「登录」和下面那句话）、`session.tsx`、`HomeV4.tsx`、`SearchPrompt.tsx`、`TopNav.tsx`、`parts.tsx`、`pages.css`、`web/src/main.tsx`。
  - `/v4/login` 只留作飞书登录完跳回来的地址，不显示页面；后端跳转没变，飞书开放平台不用改，`server/src/v4/router.ts` 只改了三行注释。
  - 上传还能从这几处进：「分享」下拉菜单的「上传资源」、首页「上传一个」、「我的资源」、分享页没内容时的「上传第一个」。
- 代常浩定（他没点名，答复里列给他看过，回复「验收」）：登录后默认停在首页，不再是分享页；没登录打开内页，回首页并提示「登录后打开刚才那一页。」；没登录点首页上的入口或搜索，直接去飞书，登完就到那一页；登录后首页右上角是头像加名字；没登上、连不上服务的原因写在「登录」下面。撤回：`bash scripts/deploy.sh 34a0c1f867695cf32749a4a42b4c379a6bd8b168` 退回上一版，没有数据库迁移。
- 测试：前端 `Test Files  28 passed (28)`、`Tests  321 passed (321)`；`node --test tests/*.test.mjs` `ℹ pass 31` / `ℹ fail 0`；前后端类型检查、通用规则检查通过。后端 `ℹ pass 368` / `ℹ fail 0`，是补改前一版跑的，后端只改了三行注释。推送被拦 4 次：1 次是规则检查（缺改前的测试、AGENTS.md 变长没写明靠什么强制），3 次是电脑忙时测试等不够时间，没有断言失败；最后用 `VITEST_MAX_WORKERS=3` 推成，测试一条没少。
- 审查：Fable 5.2 medium 独立审查两轮（`a2b6cc6`、补改后 `8622b75`），都是「通过」；4 条 P2、2 条 P3，补了首页「重试」、两处测试和一句旧注释，没改的见下。
- 验证：真 Chromium 1440、1280，本机演示库 `trainee_hub_demo150`（已删）共 54 项全过：首页除右上角外位置没挪、登录回原页、七种失败说法、服务挂了和恢复、键盘。没验：用真飞书账号从点「登录」到扫码回来（要常浩自己来）。
- 截图：`~/Library/Application Support/trainee-hub/evidence/2026-12-23-首页登录/`（前后对比、各状态、检查脚本和输出）。
- 发布与回读：`74bc1f9` 已发布（2026-12-23 12:10，没有数据库迁移，发布前自动备份 `release-20261223-121010.dump`）。回读线上 11 项全过：打开网址就是首页、右上角「登录」、`/v4/login` 和四个内页没登录都落在首页、点「登录」跳到飞书授权地址。常浩的 Chrome 里（已登录）看了首页和分享页，右上角只有头像加名字。
- 与授权不一致之处、遗留问题、范围外发现：
  - 飞书登录完跳回来时会闪一下「正在加载…」（审查 P2-04，读代码看出来的），没改，答复里跟常浩说过。
  - 检查脚本第一次跑时真打开了飞书授权页约 5 次，只打开，没登录、没提交，当时已告诉常浩；坑记在 L-15。
- 本轮新坑：L-15

## 前端测试放宽时限，电脑负载高时不再误拦推送（2026-12-23，Claude，「管培生工作台｜功能开发进度与路线」会话派的单；只改测试和测试配置，无需发布，#148）

- 时间：开工 `2026-12-23 09:10`。来由：推送前钩子每次跑前端全套，电脑负载 30 以上时会有测试超时，当天因为日历测试拦下推送 4 次（派单会话按推送输出数的：07:43、07:45、08:08、09:00）。
- 改了哪些文件：
  - `web/src/test/setup.ts`（新）：前端测试的公共设置，`findBy`、`waitFor` 按轮数等，每轮半秒、最多 10 轮。
  - `vite.config.ts`：引入上面这份设置；整条测试和 `beforeEach`、`afterEach` 的时限放到 120 秒，只用来拦卡死的；同时最多开 4 个测试进程；失败满 10 个就停（一组 describe 失败也算一个，看全部加 `--bail=0`）。
  - `web/src/test/setup.test.tsx`（新）：进程走走停停，页面一步一步走完也等得到；真没有的照样报错。
  - `web/src/pages/Milestone.test.tsx`、`web/src/v4/V4App.test.tsx`：去掉单独放宽的时限，改用公共的。
- 为什么这么改：两种失败都是默认时限太短（整条 5 秒、等待 1 秒），`Growth`、`V4App` 也会倒（11:52、11:55 #150 推送被拦两次，倒的还有 `AIAccess`、`ProjectBoards`，派单会话报的），等待超时又和测试长短无关，所以没拆测试，改公共设置。中间改过两次，都是真跑出来的：
  - 第一版整条 30 秒、等待共 5 秒分两轮，连续 10 次全过、两位审查也都通过，10:59 推送时又被拦下，日历那条跑了 32.8 秒。电脑内存很紧（交换区 17.4 GB 用掉 15.7–16.5 GB），推断进程因此走走停停，按秒数等就会误报，所以改成按轮数等。第一版验收只加了 CPU 的压力，没碰内存。
  - 改完再验收，全套有一遍没有测试失败、退出码却是 1：最先开的 9 个文件都没跑起来。所以同时开的进程从 9 个减到 4 个，内存峰值从约 1.2 GB 降到约 0.6 GB（只加载、不跑测试时量的）。
- 测试：1 分钟负载写在括号里。
  - `WorkdayCalendar.test.tsx` 连续 10 次跑了两轮，20 次都是 9 条全过（开跑时 23–125），没有另开加压进程，第二轮全程有前端全套陪跑。原来会超时的那条用 0.5–47.3 秒，20 次里 9 次超过旧的 5 秒时限。
  - 前端全套：只开 4 个进程跑了 3 遍（33、67、50），每遍都是 `退出 0 过 311 败 0`。限进程数之前跑了 14 遍，13 遍 311 条全过，1 遍只跑了 105 条、退出码 1（见上）。
  - 定稿提交之后（`ec929a1`，之后只变基到 #151、补了文档）又跑一轮：日历连续 10 次，每次 9 条全过（开跑时 41–121），那条用 2.0–18.8 秒；前端全套从头陪跑，4 遍都是 `退出 0 过 311 败 0`。原始记录 `第二版/accept4-*`，推送钩子的结果写在 PR 正文。
  - `node --test tests/*.test.mjs` `ℹ pass 31` / `ℹ fail 0`；`tsc --noEmit`、通用规则检查通过。后端没改，本机没跑，由 CI 跑。
- 验证：
  - 故意改坏页面，测试照样失败：日历页四处（示例标签、新增、删除、换站日标记）和 v4 登录整个坏掉，新旧配置都有失败。要等满才报错的，每条比原来多等 3–4 秒；登录整个坏掉时 `V4App` 一个文件 51 秒停，原来 50 秒跑完。
  - 守门测试对五种写法各跑 3 次：定稿全过；第一版的两轮、只等一轮 5 秒、去掉公共设置、把报错吞掉，每次都失败。
  - 轮数够不够：不设上限量了 872 次等待（全套 2 遍，加上日历和 `V4App` 只给 1/4、1/8 的 CPU 各一次），除了要等页面 3 秒轮询的那条用 6 轮，其余最多用 2 轮。
- 审查：第一版两位独立 Claude 都给「通过」（正式审查 Fable 5.2 medium 审 `10295c5`，另一位 Opus 5.6 审 `1daf5a9`），提的 P2、P3 按意见补改过。之后换了等待方式、限了进程数，Fable 第 2 轮审 `0236207`，还是「通过」；之后只按它提的 P2、P3 补了文档，逐条写在 [PR #149](https://github.com/Natsukashii1997/trainee-hub/pull/149) 正文。
- 截图：无（没有界面改动）。原始记录、复现脚本和审查回信：`~/Library/Application Support/trainee-hub/evidence/2026-12-23-前端测试时限/`，后来两次改动的在其中 `第二版/`。
- 发布与回读：无需发布。
- 与授权不一致之处、遗留问题、范围外发现：
  - 两处推断：「电脑慢是因为内存不够」，交换区和解压量是第四次推送失败之后才查的，失败那几分钟没有记录；「9 个文件没跑起来是超过了 vitest 等进程启动的 60 秒」，报错原文没留下，依据是缺的正好是最先开的那 9 个。
  - 只开 4 个进程是减少一起启动的压力，60 秒这个时限 vitest 写死了改不了，电脑再卡到一定程度还可能起不来。
  - 放宽的代价：页面变慢更难被测试抓到。把 AI 结果的首次查看推迟 2 秒，旧配置有 2 条失败，现在都通过；同步状态的轮询从 3 秒改成 6 秒，新旧配置都抓得住。文档对这两个间隔没有要求，没改。
  - 真卡死的测试（等一个永远不返回的结果，不经过 `findBy`）要等满 120 秒才失败；同一个文件连着 10 条都卡死，要 20 分钟才停，CI 的 15 分钟上限会先把它结束。这是按配置算的，没实测。平常的失败走 `findBy`，约 5 秒就报错。
  - 只开 4 个进程的代价：全套每次多花 12–35 秒。9 个和 4 个交替各跑 3 遍，9 个用 48、35、16 秒，4 个用 83、50、28 秒。
  - 任务单写的 `web/vite.config.ts` 不存在，配置在根目录 `vite.config.ts`。
  - 后端测试不在推送钩子里，高负载下的表现没量；翻过里面写死等待的 11 处，没看出同样的毛病。
- 本轮新坑：L-14

## GitHub Tidings 改成卡片切换加两个榜（2026-12-23，Claude，常浩从三版里选了 A 版卡片、点名两个榜重做，2026-12-23 回复「合并」；PR #145 已合并并发布，#144）

- 时间：开工 `2026-12-22 22:16`。来由：常浩要这页「做成这种卡片切换的形式，可视化更美观清晰一些，能够快速抓到一些核心项目」，「保留上面是卡片切换，下面是两个排行榜，分别是涨星榜和历史榜，涨星榜可以切换近7天和近30天」。第一次做的（白卡片加点阵走势）被退回：「很普通的大白板」「没有任何的细节」「画面弄得更脏」，参考页那种角度和前后叠放也没做出来。
- 常浩定的（已登记 DECIDED.md）：2026-12-23 原话「选 A 这个上面的卡片滚动选 A， 但是下面的掌心榜和历史榜还要重新做，就是它原来排行榜的样式。下面做的太夸张了。重新做。把排行榜的形式细节做优化，简约但不简单。」卡片切换从此按 A 版，不再动；基线图 `docs/design/v4/GitHub-Tidings-卡片-1440-2026-12-23.png`，预览 https://claude.ai/artifact/5Q1kpLMXsNXbQZq5mTrn6w 。两个榜：请他「看着顺眼就回复合并」，他同日回复「合并」，按已定处理，要改先问他；基线图 `docs/design/v4/GitHub-Tidings-两个榜-1440-2026-12-23.png`。
- 改了哪些文件：
  - `web/src/v4/ProjectFlow.tsx`（卡片）、`ProjectBoards.tsx`（两个榜）、`projectParts.tsx`（头像、数字写法、简介出处、走势线）、`Projects.tsx`、`pages.css`。
  - `scripts/covers.mjs`（新）：给每个精选项目取封面、从图里算底色和铺法。`scripts/export-projects.mjs`：多导出历史榜、每日新增、能做什么、头像、封面；去掉近 1 天、热点。
  - `server/src/v4/projects.ts` 按新字段读，`router.ts` 加头像和封面两个接口 `/api/v4/discover/avatars/…`、`/covers/…`（都要登录）。
- 怎么看：精选按分类切；中间一张写作者、名字、一句话、近 30 天走势、总 Star，能做什么和简介出处写在卡下；约 6 秒自动换一张，鼠标停在卡片上或点暂停就停，系统设了减少动态效果时不自动换；点两侧、圆点、左右键、鼠标拖、触控板横划都能换。涨星榜每行一条近 30 天的线，蓝的是榜单算的那几天；历史榜的线是和第一名比有多少；切近 7 天、近 30 天时行滑到新名次。
- 和参考页（coverflow23）只学看得见的效果，没有取它的源码。
- 走查时查出并修好：触控板快划一下会跳两三张（松手后的惯性没算进同一下，L-12），预览稿里也有，一起改了。鼠标在卡片上时关掉浏览器「横划返回上一页」（`overscroll-behavior-x`），移开恢复。
- 代常浩定：封面自动找（人工挑的 README 图、作者自传的封面、作者头像），因为精选名单会自己变，写死的话新来的就没图；榜单里带成人内容字样的项目不导出（现在是涨星榜里的 1 个，日志里写明是谁），撤回办法是删掉导出脚本里的 `ADULT`；双击两侧的卡、「看全部」「收起」都只算第一下，因为第二下点到的已经是换过来的另一张、另一行；两个榜的榜头多写「简介由 AI 写」，因为 PRD 第 11 节要求 AI 产出都标明，原来只有鼠标停上去才看得到，撤回办法是删掉 `ProjectBoards.tsx` 榜头里那一截。
- 测试：前端 `Test Files  27 passed (27)`、`Tests  309 passed (309)`；后端 `ℹ pass 368` / `ℹ fail 0`；`node --test tests/*.test.mjs` `ℹ pass 31` / `ℹ fail 0`；前后端类型检查、通用规则检查通过。电脑负载 30 以上时，`WorkdayCalendar.test.tsx` 有一条会超过 5 秒时限（断言没失败，不是这次改的），推送时用 `VITEST_MAX_WORKERS=3` 少开几个进程。
- 审查：Fable 5.2 medium 独立审查 `de09602`，结论「可以合并」，没有必须改的；提的 1 条 P2、5 条 P3 都处理了：榜头写明简介由 AI 写；拖到卡片外面松手后第一次回车不再被吞；双击两侧不再多走；取图每跳一步都要是 https；头像取到的不是图片就用上一次的；上一次导出的文件坏了不再卡住；Skill 名也查成人内容；上线改成先传数据再发布。改的时候自己又查出一处同类的：双击「看全部」会误开第 11 行，一起修了。只有一处没改：简介缺时间时会写成原文，github-tidings 生成简介时一定带时间（`src/profiles/update.js`），不会发生。复审 `0ffd6fa` 结论「可以合并」，又提的 2 条（退回时主目录也要退、传服务器失败要删临时文件）也改了。
- 验证：本机演示库 `trainee_hub_demo144`，项目数据 2026-12-23 从 github-tidings 真实导出（用和定时任务一样的干净环境跑通）；35 张卡逐张和预览稿比，几乎看不出差别；1280、1440 界面自查全部通过；真 Chromium 里用真鼠标、键盘走了 25 项，另外专门试了双击两侧六张和这一页所有的按钮、拖到外面松手再按回车（平常和减少动态效果各一遍）；系统 WebKit（Safari 同一个引擎）里看了静止、切换中、两个榜；极端数据（超长名字、没封面、负数、只有一两张）没有撑出。没验：真 Safari、真 Chrome 窗口里用真触控板没划过，横划是按触控板的节奏发事件试的。
- 截图：`~/Library/Application Support/trainee-hub/evidence/2026-12-23-GitHub-Tidings-正式页面/`（和预览并排、整页、35 张卡、极端数据、WebKit）；三版预览的在 `…/three-versions-2026-12-23-GitHub-Tidings*/`。
- 发布与回读：`34a0c1f` 已发布（2026-12-23 08:54，没有数据库迁移，发布前自动备份 `release-20261223-085401.dump`）。顺序照 [docs/部署.md](docs/部署.md)「GitHub 项目数据」：先传新数据再发布；旧数据另存在服务器 `/srv/trainee-hub/shared/projects.before-144.json`（证据目录里也有一份），退回 #144 以前的版本时要用，确定不退了再删。回读：服务正常，没有报错；用服务账号跑线上那份代码读线上那份数据，精选 35、近 7 天 19、近 30 天 19、历史榜 50 个都在，头像和封面都配上了；没登录取接口和图片都是 401；取线上打包的页面文件配本机演示接口，在真 Chromium 里试了触控板快划、双击两侧、切分类、切近 30 天、看全部，1280、1440 整页和合并前本机的截图逐像素一样；定时任务手动触发一次，导出、上传都成功。没验：线上用真账号登录后的样子（要常浩扫码）。
- 与授权不一致之处、遗留问题、范围外发现：
  - 预览稿里 `NoModem`、`101-skills` 的头像是手工找的图；正式页面每天自动取，作者没设头像的就显示 GitHub 自动生成的方块图。
  - 历史榜有 6 个来源没有中文简介（多数不在 GitHub 上），只显示名字。
  - 涨星榜缺 2026-12-19 的数据已在 github-tidings 修好（它的 PR 130），榜单已到 12-21。
  - 近 7 天第 19 名 `skuza-oss/vodka` 2026-12-23 02:17 被 GitHub 按版权投诉下架，点进去是 GitHub 的下架说明。导出时不查项目还在不在，没改；它什么时候掉出榜单要看 github-tidings 后面的数据。
- 本轮新坑：L-12、L-13；L-11 补了定时任务里走系统代理的做法

## 分享页改成交错瀑布流（2026-12-22，Claude，常浩点名要照 Dotway「全部帖子」页的结构；PR #141 已合并并发布，等常浩传了真内容再验收，#140）

- 时间：开工 `2026-12-22 19:36`。来由：常浩要分享页「像交错的瀑布流」「有高有低」「基于它上传的内容自动去排版」「完全仿照它的这个形式」。
- 改了哪些文件：
  - `web/src/v4/Masonry.tsx`（四列、哪列短放哪列，图片加载或窗口变化后重排）、`ShareCard.tsx`（卡片）、`cover.ts`（没截图时按字数定字号和底色，有截图时按图底部颜色定标题深浅）、`Share.tsx`（工具栏、整片列表）、`pages.css`。
  - `parts.tsx` 的取用、收藏按钮多一种只放图标的样子，别处不变。
  - 服务端记截图宽高：迁移 `0022_v4_image_size.sql`（只加两列，可空）、`exampleImage.ts`、`resources.ts`，列表接口多给 `imageRatio`。
- 表头：常浩同日要求「更清爽」，去掉描边框，「全部 / Prompt / Skill」直接当大标题，用途改成一行文字，搜索框去描边。
- 右上角：分享页的搜索平时收成一个图标，点开往左展开，搜着时一直展开。顶栏账号中间改过一版只留头像，常浩同日看过后定：「继续保留吧，就这里就不改了，因为这样是一个完整的信息内容」，所以恢复成头像加名字、排在「上传分享」左边；只留一处修复：头像图加载失败时显示姓的第一个字。
- AI News 只留精选（跟着 #142）：常浩同日说「我这里只要精选，所以它不需要出现精选和日报两个切换框」。去掉切换和日报页，后端也不再取日报；旧的 `?tab=daily` 链接照常打开精选。
- 不按时间分段：常浩同日要求「不分本周或者哪个月，我不要看上传日期」「大家都排到一起」，时间分组连同代码拆掉，所有内容一整片，新上架的在前。
- 做法上的取舍：复制、下载、填表、收藏和作者标签改成鼠标经过或键盘聚焦时出现，收藏过的一直显示书签；搜索结果按相关度排。首页、我的资源、搜索页没动。
- 测试：`npm test`：vitest 284 过；后端 `ℹ pass 366` / `ℹ fail 0`；`tests/*.test.mjs` `ℹ pass 18` / `ℹ fail 0`。
- 验证：本机独立演示库 `trainee_hub_share140`（14 条虚构资源，长短横竖都有）；1280、1440 两种宽度；真 Chromium 里点了复制、下载、收藏、进详情、键盘聚焦；拖住图片不给，加载前后卡片位置一致。界面自查只剩标题超过两行省略（有意，悬停看全名）和截图上文字的对比度提示（脚本不认半透明层，人工看过）。Safari 没看。
- 审查：Fable 5.2 medium 独立审查，指出的问题都已修（多数是时间分组的，分组后来整个拆掉）。
- 截图：`~/Library/Application Support/trainee-hub/evidence/2026-12-22-分享页瀑布流/`（并排对照、1440 整屏、自查报告）。
- 发布与回读：`7b0042f` 已发布（2026-12-22 21:47，执行迁移 `0022_v4_image_size`，发布前自动备份 `release-20261222-214658.dump`），回读正常。线上还没有资源，没有用真账号登录看过。
- 与授权不一致之处、遗留问题、范围外发现：以前传的截图没记宽高，要等图片加载完才定高度（线上现在没有资源，不受影响）。
- 本轮新坑：无

## AI News 改成「速读」（2026-12-22，Claude，常浩在三版里选 C；常浩「把 C 版直接上线」；PR #143 已合并并发布，#142）

- 时间：开工 `2026-12-22 20:50`。来由：常浩说 AI News「太普通、太平淡、太乏味」，要三版挑；同日选「版本 C」。
- 原因：后端只留了标题、摘要、来源、链接，AIHOT 给的分数、类别、推荐理由都丢了，热点榜也没取，所以每条一个样，同一件事的几条也平铺着。
- 改了哪些文件：
  - `server/src/v4/news.ts`：多带 `category`、`score`、`reason`；半小时取一次热点榜和其中的事件，同一件事只留分数最高的一条，记下几个来源在报、并进来几条；取不到热点榜就不合并，精选照常；只有启动后头一次等它，最多两秒。
  - `web/src/v4/NewsDeck.tsx`（速读和其余列表）、`newsKind.tsx`（类别颜色、标题按词断行）、`Discover.tsx`、`pages.css`。日报内容区没动，只有「精选 / 日报」和「内容来自 AIHOT」挪到标题那一行。
- 常浩定的（已登记 DECIDED.md）：C 版「速读」，2026-12-22 选定，原话「还原到一开始的 C 版，下边的那个小标识你也不用做突出了，我觉得还不如原来。把 C 版直接上线」。中间试过彩色卡片和标签前加小色块，都退回了，类别标签就是灰色小字。基线图 `docs/design/v4/AI-News-速读-1440-2026-12-22.png`，三版对照 `docs/design/v4/AI-News-三版-2026-12-22.html`（https://claude.ai/artifact/UrWGmiZfYc9nHETaiEeRL9 ）。
- 进度条：预览里亮的是「看过几条」，常浩指出切换了不变；改成亮到当前这一条，看没看过由右边列表的深浅表示。
- 测试：前端 `Tests  266 passed (266)`；后端 `ℹ pass 364` / `ℹ fail 0`；`tests/*.test.mjs` `ℹ pass 18` / `ℹ fail 0`；`npm run typecheck` 通过。改旧测试 1 处：`V4App.test.tsx` 的假资讯补上新字段。
- 验证：本机演示服务取真实 AIHOT 数据（一次 13 个请求，30 条并成 24 件事）；真 Chromium 里翻完 10 条、来回点、按左右键、切日报；1280、1440 无横向溢出，正式页面和最初的 C 版在 1280、1440 各比了 4 屏，只有 1440 的收尾屏差 18 个像素（文字边缘），其余完全一致。Safari 没看。
- 截图：`~/Library/Application Support/trainee-hub/evidence/2026-12-22-AI-News/`。
- 发布与回读：`b0d5a3c` 已发布（2026-12-22 21:32，发布前自动备份 `release-20261222-213246.dump`，没有新迁移）。服务正常、没有重启过；在服务器上用新代码实取一次 728 毫秒，精选 23 条、日报 12-22；线上的页面文件配这份资讯能正常画出来，进度条跟着走。没有用真账号登录看过。
- 与授权不一致之处、遗留问题、范围外发现：其余列表只显示标题和类别，来源和时间悬停才看得到，原文要点进 AIHOT 再去（PRD 第 6 节要求来源和原文链接不藏，已向常浩说明）；并进来的报道从「N 个来源在报」点进 AIHOT 看。
- 审查：独立审查第一轮不通过（热点榜连不上时精选会跟着等），已修并补测试；翻到两头时键盘焦点丢失也一并修了。
- 本轮新坑：无

## v4 · 从飞书收录的 Agent 工具、截图共用一份（2026-12-22，Claude，常浩「验收，继续开发剩下的功能」；PR #137，常浩同日回复「合并，然后继续开发剩下的功能」，#136）

- 时间：开工 `2026-12-22 16:19`。来由：对照 PRD v4.0，阶段 0–3 平台自己能做的都做了，阶段 5 要先有四周数据，还缺的是阶段 4 的 Agent 那一半。
- 改了哪些文件：`server/src/v4/` 新增 `feishuApp.ts`（应用令牌，从 `wiki.ts` 抽出来共用）、`feishuIm.ts`（取引用的消息、群成员，只读），`mcp.ts` 加 `capture` 工具；三个写入工具动手前先向飞书确认提问的那条是最新的；放行插件把 `capture` 纳入可信字段、多带发送人名字；拆掉通知原作者：平台的待通知接口、详情页的「还没通知原作者」都去掉；迁移 `0021` 和 `resources.ts`：发新版本沿用截图时只记存在哪一版，不再复制；`hardening.test.ts` 一条测试失败时也能退出；接入文档。
- 测试：后端 `ℹ pass 359` / `ℹ fail 0`；前端 `Tests  260 passed (260)`；`node --test tests/*.test.mjs` `ℹ pass 18` / `ℹ fail 0`；`npm run typecheck` 通过。改旧测试 3 处：放行插件多了发送人名字；MCP 起进程的测试不再继承全部环境变量，只给测试用的飞书应用；MCP 的测试都带上飞书替身。不通知原作者以后，删掉 `captures.test.ts` 原有的待通知测试，`hardening.test.ts` 查密钥用途改用收录接口。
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
- 已登记 DECIDED.md：2026-12-21 常浩定首页定稿，锁定。基线图 `docs/design/v4/首页-晴空蓝-1440x900-2026-12-19.png`，代码是 #113 的 `6fde0f8`；以后改首页外观、布局、文案都要先单独问他。
- 改了哪些文件：只改本文件。
- 测试：未单独跑，代码没动；每个 PR 变基后都由推送前钩子和 CI 跑全量。
- 发布与回读：未发布。
- 与授权不一致之处、遗留问题、范围外发现：无。
- 本轮新坑：无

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

## 没了结的事（从归档的节里挑出）

2026-12-22 逐条核对过，12-23 又划掉做完的几条。已经做完的、随 PRD v4.0 冻结旧模块一起作废的没列；上面保留的节，各自的遗留也没在这里重复。「出处」是归档文件里的节标题，只写前半截，搜得到。

**已有 issue**

- #19 19 部署到公司服务器

**没有 issue，等常浩定**

- 主目录里没入库的 `docs/产品说明.md` 重写还是删，内容还是 PRD v1.1 的。出处：「第 1 步：骨架与最小业务契约定稿」
- 重置演示数据时，演示故事写到一半失败，重置前的数据就找不回了（`server/src/seed.ts`，只影响本机演示库）。要不要改成能恢复。出处同上
- 传错的草稿能不能删。现在没有「删除」，PRD 没写。出处：本文件「全流程走查补漏、开公网前补两处」

**没有 issue，还没做**

- `docs/PRD.md`、`docs/PRD-v3.0-总纲.md` 没搬进 `docs/history/`：`web/src/data/aiAccess.test.ts` 还在读 `docs/PRD.md`，要先改测试。出处：「PRD v4.0 转正：重新定位为团队 AI 资源分享平台」
- `migrate` 的 `transaction` 参数不检查调用方在不在事务里（`server/src/migrate.ts`）；`Health.test.tsx` 的假数据还是旧文案。出处同上
- 旧工作树 `serene-rubin-a28633`、`ai-access-design-eb6bcd` 还在，对应的 PR 11 月就合并了。出处：「#44 关键页挑版：常浩选定 B 版，写进页面清单」

**未核实**

- `materials/aibp/` 的课件和行业调研仍标着「未审」。11、12 月另做了新课件，这份还用不用，没找到记录。出处：「并入 AIBP Desk 资料与三个旧协同项目的提取」

下面是 11 月安全审计没做完的两项，另外 4 项已做完。原来等他定的还有 H01、M06：H01（清库目标过宽）已由 PR #87 改好，M06 说的顶栏待办已随 PR #93 去掉。出处：「安全审计 11-18：故障原子性、异常脱敏与权限回归」

### 主线：本轮安全审计｜完成 4/6

- ❓ M03、L01 的行为变化等待常浩决定：成果链接只查有没有填，不查来源和协议（M03，`server/src/commands/review.ts`）；不存在的日期不报错，`2026-02-30` 会记成 3 月 2 日（L01，`server/src/commands/kit.ts`）。都在已冻结的旧模块里，非演示模式一律 401。
- 📌 M05 初始化生命周期专项、L02 客户端响应校验、L03 原型嵌套成绩裁剪本轮未修，持续登记。此处不改变原 TraineeOS 项目阶段与待办。

## 更早的交接

2026-11-06 到 2026-12-21 的 63 节在 [docs/history/CURRENT-2026-11-06至2026-12-21.md](docs/history/CURRENT-2026-11-06至2026-12-21.md)，2026-12-22 原样搬过去。
