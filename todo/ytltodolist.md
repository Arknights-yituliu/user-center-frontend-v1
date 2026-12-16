# 酸橙云用户中心本地待办

> 核对日期：2026-12-12。以下内容按当前前端代码整理，重点标出后端需要调整或确认的具体页面、组件、函数和接口。
>
> 标记说明：`[推测]` 表示前端无法从现有代码确认的接口路径、字段名或业务规则，只作为待后端确认的方向，不应直接视为已确定契约。

## 待后端调整或确认

### 7A4、7B5：按签发渠道区分普通游戏 Token 和自定义 PAT（2026-12-16）

- 已确认：共用现有签发、查询、撤销接口，不另建签发体系。两类凭证各自管理，即使权限、档案、有效期完全相同，也不跨渠道展示、复制、重置或撤销。自定义 PAT 不占用普通 Token 的生成名额。
- [ ] 后端：在现有接口持久记录签发渠道，签发与列表响应均返回，重置时保留。由服务端校验渠道与签发上下文，不能仅凭调用方自报认定第三方身份。`payload.source` 表示游戏数据来源，不能复用。
- 已确认：第三方接入须事先协商，由平台统一分配、登记标识及适用范围，第三方不得自行定义或修改。后端仅接受与已核验应用匹配的已登记标识。
- 命名建议（待讨论）：渠道 `game` / `custom` / `partner` 与实际权限 `scope` 分开。普通游戏使用 `arkr`、`arkw`、`efr`、`efw`，自定义 PAT 使用 `custom`，`unknown` 仅用于历史清洗。第三方使用 `app:<约定名称或缩写>`，如 `app:planner`；名称或缩写由双方协商、平台登记，统一使用小写英文字母和数字。同一应用确有多个独立管理场景时才追加平台登记的用途码，如 `app:planner:sync`。标识全局唯一，改名不改码，停用不转配；标识不授予权限。
- [ ] 前端：游戏数据页和第 7 页的档案区只管理普通游戏 Token（重置有效期 180 天）；自定义 PAT 由独立入口和组件管理。验收时用同档案、同权限、同有效期的两枚不同渠道凭证验证互不影响。
- [ ] 3B3：渠道可识别后，在导入结果中按实际目标档案分别查询普通只读、只写 Token。已有则复制，没有则由用户主动生成；不自动签发，不匹配自定义 PAT，授权失败不改变导入结果。目前入口仅作开发中提示。
- [ ] 后端清洗存量 Token：先盘点并备份，依据可核实的签发记录或审计日志回填渠道，核对迁移前后总数、各渠道数量、冲突及未确认数量。不按权限、名称或期限猜测，不改变凭证值、权限、绑定或有效期，不在报告中输出明文 Token。
- [ ] 验收目标：所有有效 Token 均有唯一、可核实的来源。证据不足的记录暂标 `unknown`，单独保留查看和撤销入口，不纳入任何正式渠道；后端反馈数量和原因，协商补证或引导用户重新签发，未经确认不批量撤销。未确认的有效记录归零后方可结项。

### 终末地游戏档案（2026-12-16）

- [ ] A1：确认 `endfield-data.read`、`endfield-data.write` 单权限 PAT 的实际读写范围，特别是写入时是否严格校验 `game_uid` + `server_id`。前端快捷入口按两字段和单项权限精确匹配，空服务器不作通配。
- [ ] A2：`GET /user/ef-accounts` 请返回 `nickName`、`serverName`、`note`、`source`，保留现有身份及时间字段，避免逐个拉详情。
- [ ] A3、A4：提供按档案维护备注、删除档案的接口，明确删除对于绑定、共享数据及已有 PAT 的影响。前端待接二次确认。
- [ ] A5：提供干员等级、精英化、潜能、装备武器及武器等级的局部更新契约；不得覆盖无关数据，确认森空岛更新后的覆盖规则。理智、日常、地区建设不在本轮编辑范围。
- [ ] A6：提供独立的手动档案创建、身份编辑接口。建议后端分配不可变档案 ID，手动档案可修改昵称和展示 UID，改名不改变 PAT 目标；森空岛真实身份只读。请明确与同 UID 的不同来源、服务器并存及 PAT 定位规则。不得用整份 `/user/ef-accounts/player-data/save` 模拟创建或改 UID。
- [ ] A6：定义终末地 JSON 格式、目标校验和合并规则，不沿用 MAA。手动创建、JSON 导入/更新、备注、删除、手动修改目前只提示「功能开发中」，不发写请求。
- C5：本地图鉴取自 `data.akedata.wiki` 的 `CharacterTable` 和 `I18nTextTable_CN`（初始版本 1.7.2@12286495-6），更新运行 `node scripts/update-endfield-catalog.mjs`。管理员形态合并，未知干员保留。请确认森空岛 `chars` 是否完整，缺少列表时不推断未招募。

### A1. 明日方舟快捷复制仅匹配专属单项权限（2026-12-16）

- [ ] 请后端确认 PAT 列表的 `scope` 是否完整反映实际授权，单独签发 `arknights-data.read` 或 `arknights-data.write` 时是否严格限定为明日方舟只读或只写，不附带其他权限。若存在隐含权限或返回值与实际权限不一致，请说明并适配。
- 明日方舟数据页已按完整 `scope` 精确匹配。`all`、`gama-data.*` 和多权限令牌不进入两个快捷复制入口；已有令牌不吊销，授权管理页保持原有规则。

### 3. 手动游戏档案的 UID 分配不应由前端猜测

- 页面：`/gamedata/arknights`、`/gamedata-import?tab=json`。
- 前端定位：`src/pages/GameDataView.vue` 的 `nextManualProfileUid`、`createManualProfile`；`src/pages/GameDataImportView.vue` 的 `prepareSaveAsProfile`。
- 现有接口：`POST /user/ak-accounts/profiles`，当前请求体为 `{ subaccountUid, note? }`，返回 `subaccountUid` 和 `source`。
- 当前行为：前端先读取 `GET /user/ak-accounts`，再从 `${当前用户 UID}_0` 到 `${当前用户 UID}_9` 中寻找未占用后缀，之后把选中的 UID 提交给后端。MAA JSON 的“另存为新存档”使用同一套逻辑。
- 当前问题：存在 0-9 数量上限；两个页面同时创建时可能竞争同一个后缀；请求超时后无法确定档案是否已经创建；前端还假定新档案返回的 `source` 为 `custom`。
- 后端需要：支持服务端原子分配稳定的个人档案 UID，并在创建成功后返回最终 UID；同时明确重复请求的幂等或冲突行为。
- `[推测]` 推荐由后端允许省略 `subaccountUid` 后自动分配，或提供独立的“创建下一个可用档案”语义；具体请求字段、兼容旧客户端的方式和 UID 生成规则需后端确定。

### 6. “第三方授权”页签目前没有可用的授权链路

- 页面：`/gamedata-import` 的“第三方授权”页签，`src/pages/GameDataImportView.vue`。
- 当前组件状态：只有一段说明文字，没有授权对象选择、权限范围选择、确认操作或请求函数。
- 相关现有页面：`classic-pages/account/consent.vue` 是既有 OAuth 授权确认页，但当前数据导入页没有把它们连接起来。
- 后端需要：明确第三方应用身份、授权范围、授权记录、撤销规则和回调/跳转协议，并提供对应接口或复用现有 OAuth 接口。
- `[推测]` 当前前端无法判断这是要复用 OAuth 授权，还是要新增“允许其他应用管理全部酸橙云数据”的专用授权模型，因此不能直接写死接口路径或权限字段。

### 10. 终末地账号列表的基础身份字段需要稳定

- 页面：`/gamedata/endfield`、`/gamedata-import`。
- 前端定位：`src/pages/EndfieldGameDataView.vue` 的 `accountKey`；`src/pages/SklandImportView.vue` 的 `efDestinationKey`、`efDestinationFromAccount`。
- 现有接口：`GET /user/ef-accounts`、`GET /user/ef-accounts/player-data?roleId=...&serverId=...`。
- 后端需要保证：`roleId` 和 `serverId` 非空、稳定，并且同一用户下 `(serverId, roleId)` 唯一；列表、详情和保存接口对同一角色使用一致的身份组合。
- `[推测]` 如果未来同一角色允许多个来源或多份档案，现有 `(serverId, roleId)` 复合键将不够区分，届时需要增加档案 ID或来源字段，具体是否需要由后端数据模型决定。

### 11. OAuth 登录回跳地址与一次性票据需要由后端绑定校验

- 页面：`/oauth2/login`、`/oauth2/consent`；兼容入口还包括普通登录页携带 `?redirect=...` 以及注册页携带 OAuth 回跳参数的场景。
- 前端定位：`src/pages/account/oauth-login.vue`、`src/classic-pages/account/oauth-login.vue` 的 `oauthRedirect`、`redirectIfOAuth`、`handleLoginSuccess`；`src/api/user-center/user-api.ts` 的 `getOAuthTicket`；`src/composables/useOAuthConsent.ts` 的 `redirectToLogin` 和确认回跳逻辑。
- 现有链路：登录页从 URL 读取 `redirect`，登录成功后调用 `POST /oauth2/ticket`，再把返回的 `tcl_ticket` 附加到回跳地址并跳转。
- 当前前端无法独立证明 URL 中的 `redirect` 一定来自可信的授权请求；如果只依赖前端传入的地址，可能出现任意回跳地址或把一次性票据带到非预期地址的风险。
- 后端需要：
  - 根据 `client_id` 精确校验已登记的 `redirect_uri`，不要仅按前端传入的地址放行；如允许多个回调地址，应逐一登记并做精确匹配。
  - 将 `pending_id`、客户端、回调地址、`state`、PKCE 参数（如适用）和当前授权流程绑定，不能只凭一个 URL 参数换取票据。
  - 使 `tcl_ticket` 具备短有效期、一次性消费和授权流程绑定属性，不能被其他客户端或其他回调地址重复兑换。
  - 对回调地址不匹配、授权单过期、票据已消费、票据与客户端不匹配等情况返回稳定的业务错误码和可展示的错误原因。
- `[推测]` 现有 `POST /oauth2/ticket` 可能可以继续复用，但必须明确它是否已经校验授权单和回调地址；如果没有，需要由后端补充校验或新增明确的授权票据接口。

### 12. 正式会话与 OAuth 临时会话的令牌语义需要明确

- 2026-12-16 个人中心复查（仅记录，未在线复现，暂不改动凭证逻辑）：若账号 A 已登录，中途退出账号 B 的 OAuth 授权流程，`/account` 仍可能通过正式登录检查，但请求带上残留的 B 临时凭证。请后端确认 `GET /user/profile`、`POST /user/profile/update`、邮箱绑定/换绑和 `POST /auth/logout` 是否接受临时凭证、实际作用于哪个会话，以及拒绝时的响应。确认前不判定存在跨账号操作。
- 页面：普通登录、OAuth 登录、OAuth 授权确认、所有需要登录的用户中心页面。
- 前端定位：`src/api/user-center/request.ts` 的 `UC_TOKEN`、`UC_TMP_TOKEN`、`getTclToken`、`getTclTmpToken`、`tclRequest`；`src/api/user-center/user-api.ts` 的 `logoutTclSession`、`getOAuthTicket`。
- 当前行为：普通登录写入 `UC_TOKEN`；OAuth 登录写入 `UC_TMP_TOKEN`；统一请求封装在没有显式 Token 时优先使用临时 Token，再使用正式 Token。
- 当前风险：用户中断 OAuth 流程或临时 Token 清理失败后，后续普通请求可能误用临时会话；普通退出登录也需要确认服务端注销的是正式会话，而不是残留的 OAuth 临时会话。
- 后端需要明确：
  - 正式会话 Token 与 OAuth 临时 Token 是否属于不同会话类型，是否有不同权限和有效期。
  - `POST /auth/logout` 是否只注销请求中携带的那个 Token，是否支持幂等调用。
  - OAuth 临时 Token 是否只能调用换票、授权确认等指定接口，能否访问用户资料、游戏数据和写入接口。
  - 临时 Token 的有效期、主动失效条件、授权取消后的失效规则，以及授权流程异常中断后的服务端清理规则。
  - Token 过期、撤销、被踢下线时，所有受保护接口是否返回统一的会话失效错误。
- `[推测]` 前端可以通过所有 OAuth 请求显式传入临时 Token 来降低混用风险，但正式/临时会话的权限边界仍必须由后端强制执行，不能依赖前端选择请求 Token。

### 13. 登录失效、退出登录和重置密码后的会话处理需要统一

- 页面：`/login`、`/user/profile`、`/user/email`、`/gamedata-import`、`/projects`、OAuth 授权确认页，以及旧版 `/classic/*` 对应页面。
- 前端当前依赖的错误码：多个页面把 `80001`、`80002` 当作未登录或会话失效处理，但 `tclRequest` 本身只弹出错误并拒绝请求。
- 后端需要保证：
  - 所有需要正式登录的接口，对缺少 Token、Token 过期、Token 被撤销、Token 被踢下线返回一致的会话失效语义；不能不同接口使用互相冲突的错误码。
  - `GET /user/profile`、账号列表、游戏数据读取、数据写入、OAuth 授权确认等接口的会话失效响应结构保持一致，至少包含稳定的 `code` 和用户可理解的 `msg`。
  - `POST /auth/logout` 在 Token 已过期或已被注销时仍保持幂等，前端可以安全清理本地会话。
  - `POST /auth/reset-password` 成功后的“踢出全部会话”范围明确，包括正式会话、OAuth 临时会话以及其他设备会话。
  - 如后端支持刷新会话或多设备登录，需要明确刷新、撤销、单设备退出和全部退出之间的关系。
- `[推测]` 目前前端没有统一的刷新 Token 接口和会话续期逻辑；如果后端不提供续期能力，需明确前端只能在失效后重新登录，避免前端自行猜测续期方式。

### 14. Token 存储方式、Cookie 和跨域安全策略需要确认

- 前端现状：正式 Token 和 UID 存在浏览器 `localStorage`；请求同时使用 `Authorization: Bearer ...` 和 `withCredentials: true`；线上 TCL 地址为 `https://auth.yituliu.cn`，本地开发地址为 `http://127.0.0.1:8080`。
- 后端需要明确最终会话方案：
  - 如果以 Bearer Token 为主，需明确 Token 有效期、轮换、撤销、泄露后的失效策略，以及是否真的需要同时发送 Cookie。
  - 如果 Cookie 参与认证，应使用合适的 `HttpOnly`、`Secure`、`SameSite` 属性，并提供 CSRF 防护；不能只依赖前端不发起跨站请求。
  - 明确允许的前端来源、`Access-Control-Allow-Credentials`、预检请求和 `TCL-Client-Id` 校验规则，确保开发环境和正式环境行为一致。
  - 明确重置密码、退出登录、修改邮箱等高风险操作是否需要服务端再次校验会话或执行二次验证。
- `[推测]` 如果后端完全不依赖 Cookie，前端的 `withCredentials: true` 可能可以移除；是否移除必须以后端实际认证链路和跨域配置为准。

### 15. 登录与邮箱验证码接口需要服务端限流和防枚举契约

- 换绑邮箱：请确认当前邮箱和新邮箱发送验证码是否共享冷却期、更换收件地址能否重发。前端暂保留各按钮 60 秒冷却，换地址不重置冷却。
- 接口：`POST /auth/login`、`POST /auth/send-code`、`POST /auth/reset-code`、`POST /auth/reset-password`。
- 前端现状：登录页只有必填和邮箱格式校验；验证码按钮有 60 秒倒计时，但该倒计时只存在于当前页面，不能替代服务端限流。
- 后端需要：
  - 按 IP、账号、邮箱、设备或其他合理维度限制登录失败、验证码发送、验证码校验和密码重置尝试次数。
  - 服务端强制校验验证码用途，区分 `login`、`register`、`reset-password` 等场景，验证码应短期有效、一次性使用，并与目标邮箱和流程绑定。
  - 对不存在的账号、错误密码、未绑定邮箱等情况设计不泄露账号存在性的响应策略；前端可展示的文案应与后端错误码稳定对应。
  - 明确触发限流、暂时冻结、验证码失效、验证码错误次数超限时的错误码、重试时间和用户提示字段。
  - 如需要图形验证码、人机校验或二次验证，应提供触发条件、挑战信息和提交接口，避免前端自行猜测触发规则。
- `[推测]` 前端当前的 60 秒倒计时只是交互提示，不能视为后端已完成限流；是否需要增加验证码挑战组件需要以后端风控策略为准。

### 16. 个人中心后续账号管理能力确认（2026-12-16）

- 页面：`/account`，`src/pages/account.vue`。修改头像、修改密码、登录设备、注销账号均保留正常入口，点击仅由 `developing()` 显示 2 秒“功能开发中”提示，不发送请求。请逐项确认接口路径、请求和响应字段及错误码，确认后分别替换提示。
- 头像：`src/api/user-center/user-api.ts` 的 `updateProfile` 已支持通过 `POST /user/profile/update` 提交头像地址。请确认是否已有图片上传服务、格式和大小限制、允许的地址来源及清除头像的方式。
- 登录密码：个人中心仅提供“修改密码”。请确认已登录用户修改密码的接口、旧密码或验证码要求、密码规则以及修改后哪些会话失效（关联第 13 项）。登录页找回密码保留，不复用 `POST /auth/reset-password`。
- 登录设备与账号注销：请确认是否已支持列出及撤销会话、申请注销账号。如支持，请提供当前设备标识、二次验证要求、注销生效时间及数据保留规则。未确认前不提供可执行入口。

## 前端待办（不依赖后端）

- [ ] 接入档案备注更新接口。点击「确认」后调用 `POST /user/ak-accounts/note/update`，成功后用返回的 `note` 更新当前档案，刷新时从账号列表读取备注。详见 [问题 1](#1-游戏档案备注需要持久化)。
- `src/components/OperatorRosterTable.vue`：补充实际明日方舟职业图标，并替换职业信息中的圆角矩形占位元素；相关资源目录为 `public/data/operator/`。这是前端资源问题，不应归入后端待办。
- `src/pages/GameDataView.vue`：`accountDisplayName` 当前只按“昵称 -> UID”回退；如果继续采用此前确定的“昵称 -> akUid -> note -> 未命名干员档案”显示规则，需要把档案备注纳入显示函数，并处理 UID 和昵称均为空的情况。

## 已完成或已从未完成项中移除

- [x] 终末地账号卡片接入列表返回的 `source`，值为 `skland` 时显示「森空岛」来源标记。详见 [问题 8](#8-终末地档案缺少森空岛来源认证字段)。
- [x] `src/pages/GameDataView.vue:submitDeleteProfile` 已调用 `src/api/user-center/ak-account-api.ts:deleteAkProfile`，对应接口为 `DELETE /user/ak-accounts/profiles?subaccountUid=...`；删除弹窗的确认按钮已有提交处理。后续只需在测试环境验证后端实际返回，不再作为“前端未接入删除 API”的待办。
- [x] `src/pages/GameDataView.vue:createManualProfile` 已取消创建弹窗，点击菜单后直接创建手动游戏档案；UID 后缀分配的后端改进仍见第 3 项。
- [x] `src/pages/GameDataView.vue` 的手动编辑草稿只保留在当前编辑状态，点击“保存并上传”才提交，点击“取消修改”或切换档案会丢弃未保存内容；筛选和分页不会缩小上传范围。保存目标契约仍见第 4 项。
- [x] `src/pages/GameDataImportView.vue`、`src/components/AkOperatorPreview.vue`、`src/utils/maa-operbox.ts` 已实现明日方舟 MAA JSON 的读取、解析、合并预览和上传；当前范围不包含终末地或通用 JSON。接口边界仍见第 5 项。
- [x] `src/pages/GameDataImportView.vue`、`src/pages/SklandImportView.vue`、`src/api/skland-ak-adapter.ts`、`src/api/skland-ef-adapter.ts` 已接入森空岛读取和酸橙云保存链路；来源与目标的后端规则仍见第 7-9 项。

## 已替代

- `src/pages/GameDataImportView.vue`：原先按 JSON 内 `game`、`akUid`、`roleId`、`serverId` 自动识别游戏身份，并处理 URL 目标冲突的方案，已被当前 MAA 专用导入流程替代。现在 JSON 是 MAA 干员数组，目标档案由页面选择；若重新支持通用或终末地 JSON，应新建对应待办。

## 已解决问题

以下保留问题原文，并记录已完成的后端调整或已确认的接口契约。

### 1. 游戏档案备注需要持久化

- 页面：`/gamedata/arknights`，`src/pages/GameDataView.vue`
- 组件位置：档案操作区的“档案备注”行，模板中的 `.operator-account-note-editor`；当前没有独立 Vue 子组件。
- 前端函数：`startAccountNoteEdit`、`confirmAccountNoteEdit`、`cancelAccountNoteEdit`、`accountRemark`。
- 当前行为：`confirmAccountNoteEdit` 只更新 `accountNotes` 内存对象，刷新页面、重新读取档案列表或重新进入页面后会丢失。
- 现有接口：`src/api/user-center/ak-account-api.ts` 当前只有 `GET /user/ak-accounts`、`GET /user/ak-accounts/operators`、`POST /user/ak-accounts/profiles`、`DELETE /user/ak-accounts/profiles` 和 `POST /user/ak-accounts/operators/save`，没有档案备注更新函数。
- 后端需要：提供已有游戏档案备注的更新能力，并保证 `GET /user/ak-accounts` 返回的 `AkAccountVO.note` 是保存后的值。
- `[推测]` 更新接口的 HTTP 方法、路径、请求字段，以及是否允许修改 `skland` 来源档案的备注，现有前端无法确认，需要后端明确。
- 说明：`createAkProfile` 的前端类型虽然保留了可选 `note` 参数，但当前“手动创建游戏档案”流程不再弹窗填写备注；这不能视为“备注编辑已完成”。

**解决方案**

- 已有游戏档案通过什么接口更新备注，需要传哪些字段？

  调用 `POST /user/ak-accounts/note/update`，传账号列表返回的 `akUid`、`source` 和新 `note`。备注最多 255 字符，传空字符串清空。

  <br>

- 是否允许修改 `skland` 来源档案的备注？

  允许。森空岛和个人存档都校验当前登录用户的归属，再更新对应的备注。

  <br>

- 重新读取档案列表时，能否显示保存后的备注？

  `GET /user/ak-accounts` 会返回保存后的 `note`。前端还需在点击「确认」时调用更新接口，已列在「前端待办」。

### 2. 明日方舟档案身份字段必须稳定且可区分

- 页面：`/gamedata/arknights`、`/gamedata-import`。
- 前端定位：`src/api/user-center/ak-account-api.ts` 的 `AkAccountVO`；`src/pages/GameDataView.vue` 的 `accountKey`、`activeAccount`、账号卡片；`src/pages/GameDataImportView.vue` 的 `jsonAccountOptions`、`routeAccountKey`；`src/pages/SklandImportView.vue` 的 `akDestinationFromAccount`、`akDestinationKey`。
- 现有接口：`GET /user/ak-accounts`、`GET /user/ak-accounts/operators?akUid=...&source=...`。
- 当前前端依赖：档案唯一键使用 `${source}:${akUid}`；路由、选择框、干员读取和导入目标都会同时携带 `source` 与 `akUid`。
- 后端需要确认或保证：
  - `akUid` 非空、稳定，并且能够区分游戏账号和个人档案。
  - `source` 非空、稳定；同一个用户下 `(source, akUid)` 不重复。
  - 账号列表、干员读取接口和保存接口对同一档案使用一致的 `source`。
  - 缺少身份字段时返回明确业务错误，而不是返回会让前端生成重复卡片的空值。
- `[推测]` 前端兼容代码和测试数据中出现过 `skland`、`custom`、`third_party` 等来源值，但完整来源枚举、是否允许其他第三方值以及个人档案的正式来源名，必须以后端实际契约为准。

**解决方案**

- `akUid` 是否非空、稳定，并且能够区分游戏账号和个人档案？

  森空岛条目的 `akUid` 是游戏账号 UID，个人存档条目是完整的 `subaccountUid`。前端使用 `(source, akUid)` 区分两类档案。

  <br>

- `source` 是否非空、稳定，同一用户下 `(source, akUid)` 是否唯一？

  森空岛固定返回 `skland`，个人存档返回其建档来源。绑定表的唯一键保证同一用户下森空岛游戏 UID 唯一，个人存档 UID 也有唯一约束。

  <br>

- 账号列表、干员读取接口和保存接口对同一档案是否使用一致的 `source`？

  干员读取使用账号列表返回的来源。手动编辑、MAA 导入和森空岛导入写入个人存档时，也传目标档案的实际来源。

  <br>

- 缺少身份字段时怎么处理？

  建档和上传缺少必填的目标字段时返回 `10002`。显式读取个人存档使用完整 UID 和列表返回的来源，来源不匹配时返回 `10002`。用户侧读取同时省略 UID 和来源时，沿用默认档案规则。

  <br>

- 个人存档支持哪些来源值？

  建档来源可自定义，支持 1 至 32 位字母、数字、下划线或连字符，省略时为 `custom`。`skland` 保留给森空岛，已有 `manual`、`third_party` 等值可按列表返回值使用。

### 4. 干员手动编辑的保存目标与来源契约（A3 已解决）

- [x] 2026-12-16 用户实测森空岛档案可正常编辑并保存。森空岛使用 `playerInfo.akUid`，个人存档使用 `subaccountInfo.subaccountUid`，两者均按当前档案的实际来源提交修改过的干员。

以下为历史问题与答复：

- 页面：`/gamedata/arknights`。
- 组件：`src/components/OperatorRosterTable.vue` 负责发出字段修改事件；`src/pages/GameDataView.vue` 的手动编辑工具栏和 `uploadManualOperators` 负责汇总并提交。
- 现有接口：`POST /user/ak-accounts/operators/save`，个人档案当前使用 `{ source: 'custom', subaccountInfo: { subaccountUid }, operators }`。
- 当前行为：编辑只保存在当前页面的临时草稿中，点击“保存并上传”时把当前档案 UID 作为 `subaccountInfo.subaccountUid` 提交；当前请求固定使用 `source: 'custom'`，并且不再让用户选择“上传目标档案”。
- 需要后端确认：
  - 当前查看的是 `source === 'skland'` 的档案时，是否允许用同一个 UID 走 `source: 'custom'` 保存。
  - 如果不允许，是否应由接口支持“向当前档案保存手动字段”，或返回明确的来源冲突错误。
  - 保存后用 `GET /user/ak-accounts/operators?akUid=...&source=...` 读取时，能否读取到本次保存的数据。
- `[推测]` 如果森空岛档案与个人手动档案必须严格分离，后端可能需要新增显式的目标来源字段或单独的保存接口；字段名和接口形状目前不能从前端确定。

**解决方案**

- 当前查看的是 `source === 'skland'` 的档案时，是否允许用同一个 UID 走 `source: 'custom'` 保存？

  森空岛游戏 UID 走 `playerInfo.akUid`。传 `source: 'custom'` 会按 `subaccountInfo.subaccountUid` 查找个人存档，无法保存到当前森空岛档案。

  <br>

- 如果不允许，是否应由接口支持“向当前档案保存手动字段”，或返回明确的来源冲突错误。

  旧方案仅允许编辑个人存档，已于 2026-12-16 取消此前端限制，森空岛档案直接保存到原游戏 UID。

  <br>

- 保存后用 `GET /user/ak-accounts/operators?akUid=...&source=...` 读取时，能否读取到本次保存的数据。

  可以。保存和回读使用同一份个人存档的 UID 和实际来源。`owned=0` 会正常落库，读取接口只返回已持有记录。

### 5. MAA JSON 导入的保存契约和边界需要固化

- 页面：`/gamedata-import?tab=json`，`src/pages/GameDataImportView.vue`。
- 组件：`src/components/AkOperatorPreview.vue` 负责读取目标档案、合并预览和触发“覆盖所选存档/另存为新存档”；`src/utils/maa-operbox.ts` 负责本地解析和练度合并。
- 当前前端范围：只接受 MAA“干员识别”导出的顶层 JSON 数组；每项要求 `id` 和布尔值 `own`，只导入 `own === true` 的干员；`elite`、`level`、`potential`、`rarity`、`mainSkillLevel`、`skills`、`equips` 为可选字段；与云端记录按字段取较高值。
- 现有接口：覆盖已有档案和另存为新档案最终都调用 `POST /user/ak-accounts/operators/save`；读取预览调用 `GET /user/ak-accounts/operators`。
- 需要后端确认：
  - `source: 'skland'` 请求只带 `playerInfo.akUid` 和干员字段时，是否保留已有昵称、渠道等字段，不因缺省字段而清空。
  - `source: 'custom'` 请求的 `subaccountInfo.subaccountUid` 是否可以写入所有由账号列表返回的非森空岛档案。
  - 未知干员 ID、重复 ID、空干员数组、字段越界和重复上传时的错误码与幂等规则。
  - `createdCount`、`updatedCount`、`unchangedCount` 三个返回值的定义是否长期稳定。
- `[推测]` 当前解析和合并本身是前端逻辑，不需要新增后端解析接口；后端主要需要确认保存接口对这些已合并字段的正式兼容范围。如果后端准备支持终末地或通用 JSON，应另定义数据结构和接口，不要复用当前 MAA 契约。

**解决方案**

- `source: 'skland'` 请求只带 `playerInfo.akUid` 和干员字段时，是否保留已有昵称、渠道等字段，不因缺省字段而清空。

  会保留。昵称、渠道名称和渠道主账号标识省略时沿用已有值。

  <br>

- `source: 'custom'` 请求的 `subaccountInfo.subaccountUid` 是否可以写入所有由账号列表返回的非森空岛档案。

  可以写入当前用户名下已有的个人存档。前端按账号列表返回的实际 `source` 提交，并把档案 UID 放入 `subaccountInfo.subaccountUid`。

  <br>

- 未知干员 ID、重复 ID、空干员数组、字段越界和重复上传时的错误码与幂等规则。

  未知干员 ID 只要格式合法就可保存。同一上传请求中的重复 ID、空干员数组、越界字段返回 `10002`。原样重传且干员数据未被其他请求修改时，提交的干员均计为未变化。森空岛同一账号在 2 秒内重传会先返回 `30006`。

  <br>

- `createdCount`、`updatedCount`、`unchangedCount` 三个返回值的定义是否长期稳定。

  沿用统一保存接口的定义，依次是新增、属性实际变化、与已存数据相同的干员数，三项之和等于本次提交的干员数。

  <br>

- 「另存为新存档」保存哪些数据？

  保存当前合并预览的完整结果，包括原选中档案中独有的干员。MAA JSON 解析和合并均在前端完成，覆盖和另存为都复用统一干员保存接口。

### 7. 森空岛明日方舟来源与酸橙云写入目标的跨档案规则需要确认

- 页面：`/gamedata-import` 内嵌的 `src/pages/SklandImportView.vue`。
- 前端定位：`akDestinations`、`destinationMatchesSource`、`recommendedDestinationKey`、`onSelectDestination`；导入执行由 `src/api/skland-ak-adapter.ts` 的 `importAkData` 完成。
- 现有接口：森空岛读取使用森空岛接口；酸橙云写入统一调用 `POST /user/ak-accounts/operators/save`。
- 当前行为：默认优先匹配同 UID 的 `skland` 档案；页面也允许把森空岛来源数据写入已有的个人档案或其他非 `skland` 档案。写入个人档案时只提交干员记录，写入 `skland` 档案时还会提交 `playerInfo`、皮肤和角色快照（若读取成功）。
- 需要后端确认：
  - 当前登录用户是否可以把自己森空岛账号的数据写入另一个酸橙云档案 UID。
  - 跨来源写入是否需要保留“数据来自森空岛”的审计/来源字段。
  - `playerInfo.akUid` 是目标 UID 还是来源 UID，接口是否允许前端只提交目标 UID。
  - 目标档案来源不匹配时应拒绝、创建新档案，还是更新现有档案。
- `[推测]` 如果后端不允许跨档案写入，应提供明确错误码和可展示的原因；不能只依赖前端隐藏目标选项来保证数据安全。

**解决方案**

- 当前登录用户是否可以把自己森空岛账号的数据写入另一个酸橙云档案 UID？

  账号列表有同 UID 的 `skland` 档案时，自动选中并锁定。找不到同 UID 的 `skland` 档案时，可选择列表中任意明日方舟档案，包括不同 UID 的森空岛档案和任意来源的个人存档，也可以新建同 UID 的森空岛档案。

  <br>

- 跨来源写入是否需要保留“数据来自森空岛”的审计/来源字段？

  沿用现有导入契约。个人存档的 `source` 继续表示建档来源，上传时原样透传。当前导入流程未额外记录来源账号或导入审计。

  <br>

- `playerInfo.akUid` 是目标 UID 还是来源 UID，接口是否允许前端只提交目标 UID？

  `playerInfo.akUid` 是酸橙云写入目标 UID。前端请求森空岛的仓库和角色详情时用选中的森空岛 UID，上传时才使用选中的酸橙云档案 UID 和 `source`。上传个人存档时，目标 UID 放在 `subaccountInfo.subaccountUid`。

  <br>

- 目标档案来源不匹配时应拒绝、创建新档案，还是更新现有档案？

  有同 UID 的森空岛档案时，页面锁定该档案。没有匹配档案时，按用户选择写入已有目标；选择新建时，仅新建与来源同 UID 的森空岛档案。个人存档必须是当前用户名下的已有档案，该分支只保存干员。

### 8. 终末地档案缺少森空岛来源认证字段

- 页面：`/gamedata/endfield`、`/gamedata-import` 的森空岛导入流程。
- 前端定位：`src/api/user-center/ef-account-api.ts` 的 `EfAccount`；`src/pages/EndfieldGameDataView.vue` 的账号卡片和详情；`src/pages/SklandImportView.vue` 的终末地目标列表；`src/api/skland-ef-adapter.ts` 的 `importEfData`。
- 现有接口：`GET /user/ef-accounts` 当前返回 `roleId`、`serverId`、`createTime`、`updateTime`；`POST /user/ef-accounts/player-data/save` 当前只提交 `roleId`、`serverId`、`serverType`、`serverName`、`nickName`、`playerData`。
- 当前问题：前端没有字段可以区分该终末地档案是否经过森空岛来源认证，也无法在终末地档案卡片上显示来源标记。
- 后端需要：在终末地档案查询和保存契约中提供稳定的来源/认证状态，并明确该状态的生成、更新和失效规则。
- `[推测]` 字段可能被命名为 `source`、`authSource` 或其他名称，前端不能自行决定；后端还需确认来源是档案级字段还是每次导入记录级字段。

**解决方案**

- 来源是档案级字段还是每次导入记录级字段？

  在 `ef_account_binding` 增加档案绑定级的 `source`，数据库设为非空，当前默认值固定为 `skland`。

  <br>

- 来源如何生成、更新和失效？

  新建绑定时使用数据库默认值，普通上传沿用已有值。当前 `source` 是固定的来源展示字段，角色凭证核验和认证失效属于独立逻辑。

  <br>

- 前端从哪里取来源字段？

  `GET /user/ef-accounts` 返回每个档案的 `source`。终末地账号卡片读取该字段，值为 `skland` 时显示「森空岛」来源标记。

### 9. 终末地来源角色与写入目标角色的身份一致性需要确认

- 页面：`/gamedata-import` 的终末地森空岛导入流程。
- 前端定位：`src/api/skland-ef-adapter.ts` 的 `importEfData`；`src/api/skland-endfield-api.ts` 的 `getEndfieldCardDetail`。
- 当前行为：森空岛读取使用来源角色的 `roleId`、`serverId`，并校验返回数据中的 `base.roleId`；随后保存时使用用户选择的目标 `roleId`、`serverId`。如果来源角色和目标角色不同，`playerData` 内部仍可能保留来源角色的身份字段。
- 现有接口：`POST /user/ef-accounts/player-data/save`。
- 后端需要确认：跨角色写入是否允许；若允许，后端是否重写或拆分 `playerData` 内的身份字段；若不允许，应返回明确的身份不匹配错误。
- `[推测]` 更稳妥的契约可能是由后端保存“来源角色身份”和“目标档案身份”两个字段，或在写入前校验二者一致，但具体方案需后端决定。

**解决方案**

- 终末地森空岛导入是否允许跨角色或跨服务器写入？

  页面仅允许更新与来源 `roleId + serverId` 完全一致的档案。找不到时仅提供按同一组身份新建的选项。前端会在发请求前拦截跨角色或跨服目标。

  <br>

- 后端如何处理快照身份与目标不一致？

  保存接口在限流和写入前核对 `playerData` 顶层及 `base` 中提供的 `roleId`、`serverId`。冲突时返回 `10002`，并指出冲突字段。

  <br>

- 是否拆分或重写快照身份字段？快照缺少服务器 ID 时如何处理？

  校验通过后仍整份保存原快照。后端跳过缺省或为 JSON `null` 的身份字段，森空岛导入页始终按所选来源和目标核对完整的 `roleId + serverId`。
