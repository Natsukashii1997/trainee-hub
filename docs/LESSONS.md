# 开发实录与坑

踩过的坑记在这里，Claude 和 Codex 都读。排障、发布、改脚本之前，先搜一遍：`grep -n 关键词 docs/LESSONS.md`；换个项目也成立的坑在全局 `/Users/nat/Documents/ChatGPT/个人/work/agent-kit/LESSONS.md`（G-xx），也搜一遍。

## 怎么写

- 每轮交接时自问「本轮踩到新坑了吗」：有就在下面追加一条，并在 CURRENT.md 的交接里写「本轮新坑：L-xx」；没有就写「无」。
- 一条一个坑，编号只增不改。写现象、根因、正确做法、证据。证据写到能查的程度（提交号、文件与章节、证据目录）；查不到就写「未核实」，不编。
- 结论被推翻时改条目并注明日期，不删。

## 怎么升级

- 同类坑第 2 次出现：把正确做法写进 AGENTS.md 或 docs/OPERATIONS.md（一句话硬约束进 AGENTS.md，操作细节进 OPERATIONS.md），条目的「升级」改成写到了哪里。
- 能用机器判定的：写成测试或脚本（如通用规则检查 `check-rules`，实现在 agent-kit `git-hooks/`，本仓库设置在 `scripts/hooks.json`），条目注明。
- 换个项目也成立的（不依赖本项目的业务、页面、发布脚本）：提议提升到全局坑 `/Users/nat/Documents/ChatGPT/个人/work/agent-kit/LESSONS.md`，写成 G-xx；原条目保留，末尾加一行「提升：已提升为全局 G-xx（日期）」。只出提案，用户批准才写。
- 条目超过约 30 条时整理一次：已升级、且之后没再犯的，归档到 `docs/history/`。
- 「升级」一行每条都要有，开头写层级词〔结构〕〔机检〕〔体检〕〔文字〕〔提醒〕之一，再写状态（未升级 / 不升级 / 部分升级 / 已升级 / 关闭）、日期、编号和去处；还没升级的写「〔提醒〕未升级。」。坑本身已被代码消除、不再需要升级的写「〔层级〕关闭（日期，依据）：证据」，层级写现在靠什么守住（回归测试没接进必经检查的写〔提醒〕），原来的记录保留。层级的含义和怎么选，以全局 LESSONS「怎么升级」为准。通用规则检查 `check-rules` 会查。

---

还没有条目，第一条从 L-01 起，格式：

```markdown
## L-01 <一句话现象>（<YYYY-MM-DD>）

- 现象：
- 根因：
- 正确做法：
- 证据：
- 升级：〔提醒〕未升级。
```

## L-01 自托管 Geist 后，中文全角标点变成半角宽（2026-11-06）

- 现象：首页标题「常浩，本周…」里的「，」只有 6px 宽，视觉稿里是 29px；`tsc`、测试、溢出扫描都看不出来，只有对照视觉稿才发现。
- 根因：`@fontsource/geist-sans` 的 `@font-face` 不带 `unicode-range`，Geist 自带一套窄版全角标点（，。：等），在 `--sans` 里排在苹方前面，就把苹方的标点挡住了。视觉稿用的 Google Fonts 只下发 latin 子集，带了 `unicode-range`，所以没这个问题。
- 正确做法：不直接 import `@fontsource/*/400.css`，改在 `web/src/styles/fonts.css` 自写 `@font-face`，`unicode-range` 照 Google Fonts 的 latin 子集限定，让中文和全角标点回落到系统中文字体。以后换西文字体也照这个做。
- 证据：浏览器里量「，」的宽度，修前 6.06px、修后 29.25px，与视觉稿一致；`npm run build` 后 `dist/assets` 里有 5 个 woff2。
- 补充（2026-11-19）：latin 子集的范围本身含 `U+2000-206F`（常用标点区），中文里的 “ ” … — 仍归 Geist：20px 下「…」Geist 11.46px、苹方 20px，「“」7.48px 对 10.74px；，。：？！（ 等全角标点已回落苹方（Chromium 用 `CSS.getPlatformFontsForNode` 查实际字体）。页面里有「正在连接后端…」这类文案；要不要把这几个字符也让给中文字体，未定。证据：`~/Library/Application Support/trainee-hub/evidence/2026-11-19-b2-lessons/trainee-font-probe/`。
- 升级：〔提醒〕未升级。已批：积压清单组 14，已提升为全局 G-44。
- 提升：已提升为全局 G-44（2026-11-19，agent-kit#83）。

## L-02 macOS 上自起 PostgreSQL，pg_ctl 启动即退出「postmaster became multithreaded during startup」（2026-11-06）

- 现象：`initdb` 成功，`pg_ctl start` 报「无法启动服务器进程」；日志只有 `FATAL: postmaster became multithreaded during startup`，提示设 `LC_ALL`。
- 根因：从 AI 会话、脚本里起的进程 `LANG`、`LC_ALL` 都是空的；postmaster 按空区域设置初始化时会调用系统框架、拉起额外线程，PostgreSQL 检测到多线程就自杀。终端里 `LANG` 通常有值，手动起不出问题。
- 正确做法：脚本启动 `pg_ctl` / `postgres` 时显式传 `LC_ALL`（`scripts/db.mjs` 的 `PG_ENV`，环境里没有就用 `en_US.UTF-8`）。以后装成 launchd 常驻时，plist 的 `EnvironmentVariables` 里也要写 `LC_ALL`。
- 证据：`~/Library/Application Support/trainee-hub/evidence/issue1-工程骨架-20261106/postgres-启动失败.log`；修后 `npm run db:up` 正常启动。
- 升级：〔结构〕部分升级（2026-11-19 补层级词）：`scripts/db.mjs` 建库、起库（`initdb`、`pg_ctl start` 等）统一经 `run` 带 `PG_ENV`（含 `LC_ALL`），项目里起库的入口（`db:up`、`dev:all`、`test:server`、CI）都走它；不覆盖：手动直接跑 `pg_ctl`、以后装成 launchd 常驻（plist 要另写 `LC_ALL`）。原记录：未升级（换个项目也成立，可提议提升为全局坑）。

## L-03 做反例测试时临时改了未入库的文件，用 `git checkout` 恢复失败，坏改动差点留下（2026-11-08）

- 现象：为了确认测试能抓到错误，临时把 `server/src/seed.ts` 的演示模式判断改成 `if (false)`，跑完用 `git checkout -- server/src/seed.ts || true` 恢复。命令没报错，但文件仍是坏版本；接着看 `git status` 才发现。
- 根因：新文件还没入库，`git checkout` 找不到可恢复的版本，直接失败；`|| true` 又把失败吞掉了。迁移文件那次先 `cp` 了备份，所以恢复成功。
- 正确做法：改任何文件做反例前，先 `cp` 到 scratchpad 备份，用备份恢复，不靠 `git checkout`，不对恢复命令加 `|| true`；恢复后 `grep` 一次关键行，确认已经改回。
- 证据：本会话命令输出：恢复后 `grep -n "if (false)" server/src/seed.ts` 仍命中第 13 行，手动改回后再跑全量测试通过。
- 升级：〔提醒〕未升级（换个项目也成立，可提议提升为全局坑）。

## L-04 5320 被别的会话占着，换端口预览后登录被拒「不接受其他网站发来的请求」（2026-11-09）

- 现象：#43 联调时，主目录有别的会话的 vite 占着 5320。改在别的端口起前端后：① `preview_start` 给进程注入的 `PORT` 被后端读走（`server/src/index.ts` 读 `PORT`），后端和前端抢同一个端口，起不来；② 前端起来后点示例身份登录，后端返回 403「不接受其他网站发来的请求」。
- 根因：后端来源校验只认 5320 / 5321 两个前端来源（`server/src/app.ts` 的 `FRONTEND_ORIGINS`），这是有意的安全约束（全局坑 G-07）；`changeOrigin` 只改 Host，不改 Origin。
- 正确做法：不改项目配置、不放宽来源校验。先 `lsof -nP -iTCP:5320 -sTCP:LISTEN` 看端口是谁的，别人的进程不要停；需要并行预览时，后端启动命令显式写 `PORT=5325`，前端用 scratchpad 里的临时 vite 配置（继承 `vite.config.ts`，换端口，代理里加 `headers: { origin: 'http://127.0.0.1:5320' }`），用完删掉 launch.json 里的临时配置。
- 证据：本会话预览日志「后端启动失败：listen EADDRINUSE: address already in use 127.0.0.1:5333」；登录页截图上的「不接受其他网站发来的请求」；改用临时配置后登录与切换正常（`~/Library/Application Support/trainee-hub/evidence/2026-11-09-43/`）。
- 升级：〔提醒〕未升级。

## L-05 「这条反馈能不能在这一版上验证」前端按毫秒比时间，和后端判断不一致（2026-11-18）

- 现象：#45 演示故事里口头反馈和第 2 版相隔不到 1 毫秒写入。页面上第 2 版排在口头反馈前面，带教评审时「上次说的」只列出 2 条；后端却认为 3 条都能验证。
- 根因：PostgreSQL 的 `timestamptz` 精确到微秒，JSON 里转成 JS `Date` 只剩毫秒，同一毫秒里的先后丢了。页面拿截短后的时间重算后端的前置条件。
- 正确做法：凡是和命令前置条件一致的判断（能不能验证、能不能评审），由后端查询直接返回结果（如 `verifiableFeedbackIds`），页面不自己按时间重算；同一事务里写的多条记录要排序时，加显式序号列（如 `feedback_item.no`），不靠 `created_at`。
- 证据：示例库查询 `verbal 06:00:47.196126`、`第 2 版 06:00:47.19677`；改后 `feedback.test.ts` 断言待验证 3 条与可验证 3 条一致。
- 升级：〔提醒〕未升级。

## L-06 CI 的 `ubuntu-latest` 换成 26.04，后端测试找不到 PostgreSQL 16（2026-11-18）

- 现象：PR #77、#78 的 CI 同一天全部失败，`数据库脚本出错：找不到 /usr/lib/postgresql/16/bin/initdb`；前一天 `codex/audit-fix-1118` 还是绿的，代码没动过数据库脚本。
- 根因：`ci.yml` 用 `runs-on: ubuntu-latest`，并写死 `PG_BIN: /usr/lib/postgresql/16/bin`，靠的是 24.04 镜像自带 PostgreSQL 16。2026-11-18 起 `ubuntu-latest` 指向 `ubuntu-26.04`（日志 `Image: ubuntu-26.04`），镜像里没有这个路径。
- 正确做法：依赖镜像自带软件和固定路径的 job，`runs-on` 写死具体版本（这里是 `ubuntu-24.04`），不用 `-latest`；CI 突然全红、代码没动时，先看「Set up job」里的 `Image:` 和上一次绿的比。
- 证据：失败 run 44314564343 的 `Image: ubuntu-26.04`；11-17 绿的 run 是 `Image: ubuntu-24.04`。
- 升级：〔提醒〕未升级（换别的项目也成立，可提议升为全局 G 条目）。

## L-07 测试按「本周」断言，种子里写死的截止日一进这一周就多出一条（2026-11-30）

- 现象：2026-11-30（周一）起，`views.test.ts`「管培生首页 v3.0」在 main 和所有 PR 上都失败：本周期望只有 ms-1-1，实际多了 ms-1-2。代码没动过。
- 根因：测试只把 ms-1-1 和一条任务的截止日按 `now()` 推到本周三、下周三，其余里程碑和任务仍用种子 `server/src/seed.ts` 里写死的日期（ms-1-2 是 `2026-12-04`）。日历走到那一周，写死的日期就落进「本周」。种子日期是演示故事的一部分，本身没错，错在测试只挪了一部分。
- 正确做法：断言「本周 / 今天 / 逾期」这类按今天算的结果时，测试先把这次涉及的所有对象都按 `now()` 摆好位置（要算进来的放进窗口，其余一律挪出窗口），不能只挪要算进来的那几条、指望其余的碰巧在窗口外。
- 证据：issue #85；CI run 46339628067 失败在同一处。
- 升级：〔提醒〕未升级（换别的项目也成立，可提议升为全局 G 条目）。

## L-08 飞书授权页带 PKCE 时，用 v3 接口换令牌报 20049（2026-12-21）

- 现象：第一次用真实飞书应用登录，授权后跳回登录页提示失败，后端日志是错误码 20049（PKCE 校验失败）。替身测试一直是绿的。
- 根因：授权地址带了 `code_challenge`，换令牌用的是 v3 接口。飞书授权页文档写明，带 PKCE 时换令牌暂时要搭配 v2 接口。
- 正确做法：带 PKCE 就用 `https://open.feishu.cn/open-apis/authen/v2/oauth/token`；接外部登录时，替身测试过了不算通，要用真实应用走一遍。
- 证据：`server/src/v4/feishu.ts` 的 `TOKEN_URL`；改后常浩账号登录成功（2026-12-21）。
- 升级：〔提醒〕未升级。

## L-09 systemd 定时器只 `enable` 不 `--now`，要等下次开机才开始计时（2026-12-21）

- 现象：服务器上装好每日备份后，`systemctl list-timers` 里没有它；`systemctl is-enabled` 却显示已启用。
- 根因：`enable` 只登记开机启动，不会启动当前这一次。
- 正确做法：定时器用 `systemctl enable --now`；装完看 `list-timers` 有没有下次时间，再手动跑一次对应的服务，确认真的产出了备份文件。
- 证据：`deploy/setup.sh`；修后下次时间是 2026-12-22 03:30，手动跑一次退出码 0，备份目录多出一份。
- 升级：〔提醒〕未升级。

## L-10 Mac 上的定时任务刚睡醒就跑，网络还没好，一次连不上就算失败（2026-12-22）

- 现象：每天传 GitHub 项目数据的任务 09:22 那次没传上，日志是 `Network is unreachable`；没有任何提示，隔天看状态才发现退出码是 1。
- 根因：launchd 在 Mac 睡醒时补跑错过的任务，那时网络还没连上；脚本只试一次。
- 正确做法：定时任务里连外面的那一步，连不上就等一会儿再试几次；命令本身失败的不重试。
- 证据：`scripts/server.mjs` 的 `ssh()`；`~/Library/Application Support/trainee-hub/logs/projects.log` 2026-12-22 01:22（UTC）那次。
- 升级：〔提醒〕未升级。

## L-11 GitHub 头像站按用户名取，查不到也返回 200 和一张默认图（2026-12-22）

- 现象：用 `https://avatars.githubusercontent.com/<用户名>` 取头像，microsoft、vercel-labs、stablyai 和一个不存在的用户拿到的是同一张 5065 字节的默认图，状态码都是 200，看不出错。
- 根因：头像站只认数字编号，按名字取只对一部分用户有效；`https://github.com/<用户名>.png` 会跳到对的地址，但 `github.com` 在没有代理的环境里连不上（定时任务里没有代理，Node 的 fetch 也不走代理变量）。
- 正确做法：按编号取 `https://avatars.githubusercontent.com/u/<编号>`；没有编号先问 `https://api.github.com/users/<用户名>`（不登录每小时 60 次）。取完比一下有没有几张一模一样的。非要连 `github.com` 时（2026-12-23 取封面图，直连 31 个全失败，走代理全成功）：Mac 上从 `scutil --proxy` 读出系统代理，交给 Node 的 `http.setGlobalProxyFromEnv`，定时任务里也能用。
- 证据：`scripts/export-projects.mjs` 的 `avatars()`、`followSystemProxy()`；2026-12-22 直连实测，79 个头像没有重复的。
- 升级：〔提醒〕未升级。

## L-12 触控板横划一次会滚一秒多，换过以后固定锁半秒，一下会跳两三张（2026-12-23）

- 现象：GitHub Tidings 的卡片用触控板快划一下，跳了两三张。自查时没发现：测的是等间隔 12 个小滚动，不是触控板真实的节奏。
- 根因：手指离开后，系统还会接着发一秒多的惯性滚动，越来越慢。锁 520 毫秒，锁一过剩下的又攒够 40 像素，再换一张。按常见的快慢随机造 2 万次划动，只换一张的才 12.6%。
- 正确做法：一次横划连同它的惯性只算一下。惯性只会越来越慢，所以停过 0.2 秒、反向攒够距离、或者又明显快起来，才算又划了一下。页面一卡，几下会并成一下，或者攒在一起才到，不能只看两下之间的间隔。写法见 `web/src/v4/ProjectFlow.tsx` 的 `swipes()`。
- 怎么测：滚动要按「先加速、再按 0.96 倍一路衰减」来发，隔 16 毫秒一个；单元测试里每下的时间戳自己给，用真的时间，电脑一忙两下隔过 0.2 秒，测试就随机失败；另外测惯性没停又划一下、往回划、抬手时回抖、卡顿后积压。
- 证据：`web/src/v4/ProjectFlow.test.tsx`「触控板快划」；真 Chromium 和系统 WebKit（带惯性阶段的滚动事件）各试过。
- 升级：〔提醒〕未升级。

## L-13 zsh 里变量后面直接跟冒号，会被当成改写语法（2026-12-23）

- 现象：`git push origin "$H:refs/heads/分支"` 报 `src refspec …efs/heads/… does not match any`，目标地址少了 `:r`。
- 根因：zsh 的 `$变量:r` 是「去掉扩展名」，加了双引号也照样改写；bash 没有这回事，所以脚本里好好的，拿到终端里就坏。`:h`、`:t`、`:e` 同理。
- 正确做法：变量后面跟冒号时写花括号，`"${H}:refs/heads/分支"`。推送完回读远端的提交号，不只看命令跑完了。
- 证据：2026-12-23 #144 推送时报的错；`zsh -c 'H=abc; echo "$H:refs"'` 输出 `abcefs`。
- 升级：〔提醒〕未升级。

## L-14 前端测试全靠默认时限，电脑一忙就随机超时，误拦推送（2026-12-23）

- 现象：推送前钩子跑前端全套，负载 30 以上时随机有几条超时，每次不完全一样，不改代码重试又过；CI 最近 200 次没有因为时限失败过。2026-12-23 一天拦下推送 4 次。
- 根因：`vite.config.ts` 没设过时限，整条测试 5 秒、`findBy` / `waitFor` 1 秒都是默认值；电脑忙时页面第一次渲染就不止 1 秒。另外负载冲到 351 那次，有几条测试比平时多出 6–9 秒，连平时不到 0.1 秒的也花了 7.4 秒，推断是整个进程被卡住过：醒来时限先到期，页面更新还排着队，所以只把 1 秒改大也会误报。
- 正确做法：时限只在公共设置里定（`web/src/test/setup.ts` 分两轮等，`vite.config.ts` 定整条的），不在单个测试文件里各自放宽：11-20 `Milestone.test.tsx` 自己放宽过，别的文件照样中招。等的是页面自己的定时器时才单独写。放宽时要一起限住最坏情况：公共部分一坏，几十条都等满时限，光 `V4App` 一个文件就要跑 4 分钟，所以失败满 10 个就停。
- 怎么复现：不用把电脑跑满。用 `SIGSTOP`、`SIGCONT` 按比例停住 vitest 整个进程组，等于只分到 1/4、1/8 的 CPU，日历文件在旧时限下都有失败；要整个卡住几秒，在测试里用 `Atomics.wait` 停住进程。
- 证据：issue #148；`web/src/test/setup.test.tsx` 第一条在旧配置下必失败。
- 升级：〔机检〕已升级（2026-12-23，#148）：`web/src/test/setup.test.tsx` 守住「停得比全部时限加起来还久也等得到」「真没有的照样报错」，去掉公共设置、改回只等一轮、把报错吞掉都会失败，推送前钩子和 CI 都跑。整条 30 秒、失败满 10 个就停没有测试守着，靠改 `vite.config.ts` 必须送审。
