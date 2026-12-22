# Agent 接口（v4.0）

亚古兽用现成的 MCP 工具接，见 [亚古兽接入](亚古兽接入.md)；这里是底下的 HTTP 接口。

飞书里的 Agent 用它做两件事：把答过的问题写进问答记录（PRD v4.0 第 5.3 节，`server/src/v4/qa.ts`），把飞书消息收录进平台（第 5.6 节，`server/src/v4/captures.ts`）。

## 密钥

- 管理者登录后，在右上角账号菜单的「管理」里生成。明文只显示一次，库里只存哈希；停用后立即失效。
- 每次请求带 `Authorization: Bearer <密钥>`。密钥无效或已停用返回 401。
- 演示模式下由测试身份生成的密钥，只在演示模式有效。
- 现在后端只接受本机地址访问，Agent 要和平台在同一台机器上；部署时再定对外地址。

## 答之前先搜：`GET /api/v4/agent/search?q=关键词`

所有词都要命中，空格分开。只返回全员可见的：`knowledge` 企业知识（最多 8 条，带飞书链接）、`tools` 已上架的 Prompt 和 Skill（最多 5 条，`path` 是平台内的地址）、`qa` 历史问答（最多 5 条，不带提问人），以及各组总数。空搜索词返回 400。

## 写一条问答：`POST /api/v4/agent/qa`

| 字段 | 必填 | 说明 |
|---|---|---|
| `externalId` | 是 | Agent 那边的编号，如飞书消息 ID。同名 Agent 用同一个编号再写一次，就是更新那一条 |
| `question` | 是 | 提问，最多 5000 字 |
| `askedAt` | 是 | 提问时间，要带时区，如 `2026-12-21T10:30:00+08:00` |
| `answer` | 否 | 答案，最多 20000 字；空着表示没答上来 |
| `model` | 否 | 用的模型，页面上会显示 |
| `sources` | 否 | 来源列表 `[{ "title": "…", "url": "https://…" }]`，最多 20 条 |
| `askerOpenId` | 否 | 提问人的飞书编号，`open_id`、`union_id` 都行。只存着，页面和接口都不显示 |
| `feedback` | 否 | `useful` 或 `useless`；更新时不带就保留原来的 |

新建返回 201，更新返回 200，内容是 `{ "id": "…" }`。格式不对返回 400 和中文原因。

## 补反馈：`POST /api/v4/agent/qa/feedback`

`{ "externalId": "…", "feedback": "useful" }`；传 `null` 是撤回反馈。没有这条返回 404。

## 写一条收录候选：`POST /api/v4/agent/captures`

用户在飞书里回复一条消息并 @Agent（或点卡片按钮）后，Agent 提取内容写进来。写进来只是候选：收录人在网站「我的资源 → 待确认」里改好、确认，才会存成资源、收藏或问答。

| 字段 | 必填 | 说明 |
|---|---|---|
| `externalId` | 是 | Agent 那边的编号，如飞书消息 ID。没处理前用同一个编号再写是更新；处理过的返回 409 |
| `collectorId` | 是 | 收录人的飞书编号。没登录过平台的返回 404，让他先登录一次 |
| `messageUrl` | 是 | 原消息链接 |
| `authorId`、`authorName` | 是 | 原消息是谁发的：飞书编号和名字。上架后署他的名字，他能撤下 |
| `destination` | 是 | `favorite` 收藏到我的工具箱、`share` 提交为团队分享、`faq` 收为常见问题、`experience` 标记为有价值的经验。用户在网站上还能改 |
| `title` | 否 | 标题，存成资源时最多 100 字；去向是 `faq` 时填问题 |
| `summary` | 否 | 一句话介绍，最多 300 字 |
| `content` | 是 | 正文，最多 50000 字；去向是 `faq` 时填答案（最多 20000 字）。收录 GitHub 链接时只写链接和摘要 |
| `resourceId` | 否 | 消息说的就是平台上某个资源时，填它的编号（网址 `/v4/share/` 后面那段），确认收藏时直接收藏它；这时 `content` 可空 |
| `model` | 否 | 提取用的模型，页面上会显示 |

返回 `{ "id": "…", "path": "/v4/me?tab=captures" }`，Agent 可以把这个地址拼成链接发给收录人。只能存成 Prompt；Skill 要文件包，得在网站上传。

**飞书编号**：`open_id`（`ou_` 开头）和 `union_id`（`on_` 开头）都认。同一个人在不同应用里的 `open_id` 不同，Agent 和平台用的不是同一个飞书应用时，要给 `union_id`。

## 通知原作者：`/api/v4/agent/notices`

平台自己不发飞书消息。收录的内容上架后，Agent 来取要通知谁，发完再回报。

- `GET`：返回 `{ "notices": [{ "resourceId", "title", "authorId", "authorName", "collectorName", "publishedAt", "path" }] }`，最早上架的在前，最多 50 条。`authorId` 就是写候选时给的那个。
- `POST`，内容 `{ "resourceId": "…" }`：这条已经通知了，不再出现。没有这条返回 404。

隔几分钟取一次就行。没通知前，收录人在详情页能看到「还没通知原作者」。
