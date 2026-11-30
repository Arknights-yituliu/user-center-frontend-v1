# 酸橙云用户中心本地待办

> 路径按 2026-11-29 当前代码核对。已完成事项移到“已完成”；后端契约或产品规则未确认的事项仍保留。无法确定归属的文件不强行填写。

## 待办

- [ ] `src/pages/GameDataView.vue` / `src/api/user-center/ak-account-api.ts`：为已有子账号的“备注”编辑接入持久化 API。当前点击“确认”只更新页面内的临时状态，刷新后会丢失；创建手动子账号时保存备注已完成。页面显示的游戏昵称 `nickName` 是后端返回字段，目前没有编辑控件，是否也需要支持修改需另行确认。
- [ ] `src/api/user-center/ak-account-api.ts` / `src/pages/GameDataView.vue`：确认账号列表接口必须保证 `akUid` 非空；如果缺失，后端需要返回可区分的稳定身份或明确错误，前端需避免用空 UID 生成重复 `accountKey`，并定义仅展示或禁用操作的兜底行为。
- [ ] `src/api/user-center/ak-account-api.ts` / `src/pages/GameDataView.vue`：后端仍需确认并支持手动游戏档案的稳定 UID 分配。当前前端已移除创建弹窗，创建前刷新档案列表并从当前用户 UID 加 `0` 到 `9` 中选择首个未占用且不超长的 `profileUid`；仍存在后缀数量上限、并发创建冲突和请求超时后结果不确定等问题，建议后端允许省略 `profileUid` 后原子生成并返回新档案 UID。
- [ ] `src/api/user-center/ak-account-api.ts` / `src/pages/GameDataView.vue`：确认 `/user/ak-accounts/manual-operators/save` 是否允许直接使用当前游戏档案 UID 作为 `profileUid`，以支持在当前档案内直接保存干员手动修改。前端已移除“上传目标档案”选择并改为提交当前档案 UID；如果接口仍只接受独立手动档案 UID，后端需调整保存接口契约或提供等价的当前档案保存能力。
- [ ] `src/utils/maa-operbox.ts` / `tests/maa-operbox.test.mjs`：确认并固化 MAA JSON 的正式兼容范围与异常规则。当前仅支持顶层数组、`id`、布尔值 `own` 及已实现的练度字段。
- [ ] `src/pages/GameDataImportView.vue`：确认当前 MAA JSON 导入是否只保持“明日方舟、单个文件、一次上传到一个所选存档”的范围；若需要支持终末地或通用 JSON，再定义新的数据结构和后端契约。
- [ ] `src/pages/GameDataImportView.vue`：实现“第三方授权”功能：补齐授权对象、权限范围、数据读写流程及对应后端 API。当前页只有说明文字。
- [ ] `src/pages/SklandImportView.vue` / `src/api/skland-ak-adapter.ts`：确认明日方舟手动数据来源是否允许通过森空岛更新。当前页面允许尝试并显示警告，业务规则仍未确认。
- [ ] `src/pages/SklandImportView.vue` / `src/api/skland-ak-adapter.ts` / `tests/skland-import.test.mjs`：确认现有保存接口是否有意允许把森空岛来源数据写入同游戏的不同酸橙云目标身份。当前前端已支持选择不同写入目标，后端意图仍未确认。
- [ ] `src/pages/SklandImportView.vue` / `src/api/skland-ak-adapter.ts` / `src/api/user-center/ak-account-api.ts`：确认明日方舟保存时 `manual` 与 `skland` 目标记录的选择规则，以及 `source` 是否需要进入保存契约。当前保存参数未包含 `source`，手动数据使用独立读写路径。
- [ ] `src/api/skland-ef-adapter.ts` / `src/api/skland-endfield-api.ts` / `src/api/user-center/ef-account-api.ts`：确认终末地来源 `roleId` 与目标 `roleId` / `serverId` 不同时，保存接口如何处理 `playerData` 内的身份字段。当前读取按来源角色校验，保存按目标身份写入，`playerData` 未见重写。
- [ ] `src/api/user-center/ef-account-api.ts` / `src/pages/EndfieldGameDataView.vue` / `src/api/skland-ef-adapter.ts`：终末地云端账号当前缺少用于标识或认证森空岛来源的字段；需要后端补充来源字段及接口契约，前端再增加来源展示与区分。
- [ ] `src/pages/GameDataView.vue` / `src/api/user-center/ak-account-api.ts`：修复并接入删除子账号链路。当前点击“确认删除”无反应，按钮没有提交处理，删除 API 也未接入。
- [ ] `src/components/OperatorRosterTable.vue` / `public/data/operator/`：补充实际明日方舟职业图标素材并替换职业信息中的圆角矩形占位方块。当前只找到职业文字静态表，实际图标素材缺失，资源归属待确认。

## 已完成

- [x] `src/pages/GameDataView.vue` / `src/pages/EndfieldGameDataView.vue` -> `src/pages/GameDataImportView.vue` -> `src/pages/SklandImportView.vue` -> `src/api/skland-ak-adapter.ts` / `src/api/skland-ef-adapter.ts`：已接入“通过森空岛更新”的读取与保存链路，明日方舟和终末地均有对应保存 API 调用。
- [x] `src/pages/GameDataImportView.vue` / `src/components/AkOperatorPreview.vue` / `src/utils/maa-operbox.ts` / `src/api/user-center/ak-account-api.ts`：已实现明日方舟 MAA JSON 的读取、解析、练度合并预览，以及上传到所选存档；当前不包含终末地或通用 JSON 导入。
- [x] `src/pages/GameDataView.vue` / `src/api/user-center/ak-account-api.ts`：已支持创建手动子账号时填写并保存备注。

## 已替代

- `src/pages/GameDataImportView.vue`：原先按 JSON 内 `game`、`akUid`、`roleId`、`serverId` 自动识别游戏身份，并处理 URL 目标冲突的方案，已被当前 MAA 专用导入流程替代。现在 JSON 是 MAA 干员数组，目标存档由页面选择；若重新支持通用或终末地 JSON，应新建对应待办。
