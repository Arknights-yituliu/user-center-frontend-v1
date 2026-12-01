# 酸橙云用户中心本地待办

> 核对日期：2026-11-30。以下内容按当前前端代码整理，重点标出后端需要调整或确认的具体页面、组件、函数和接口。
>
> 标记说明：`[推测]` 表示前端无法从现有代码确认的接口路径、字段名或业务规则，只作为待后端确认的方向，不应直接视为已确定契约。

## 待后端调整或确认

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

### 4. 干员手动编辑的保存目标与来源契约需要统一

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

  手动编辑入口已限定为个人存档，沿用统一干员保存接口。要手动调整森空岛数据，可以先导入个人存档。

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
