# 酸橙云用户中心本地待办

> 路径按 2026-11-27 当前代码核对。已实现但后端契约或产品规则未确认的事项仍保留；无法确定归属的文件不强行填写。

## 待办

- [ ] `src/pages/GameDataView.vue` / `src/api/user-center/ak-account-api.ts`：子账号备注点击“确认”后仅在当前页面临时显示；持久化 API 尚未接入。
- [ ] `src/pages/GameDataImportView.vue`：确认并接入“通过上传 JSON 更新”所需的后端 API。
- [ ] `src/pages/GameDataImportView.vue`：实现“导入 JSON”按钮：校验并提交文本编辑框中的 JSON 数据，接入对应后端 API。目前按钮仍为 disabled。
- [ ] `src/pages/GameDataImportView.vue`：确认 JSON 正式结构、游戏类型字段，以及明日方舟 `akUid` / 终末地 `roleId`、`serverId` 字段。当前代码只做临时字段识别。
- [ ] `src/pages/GameDataImportView.vue`：确认第一版 JSON 是否限制为单游戏、单子账号，并定义多账号 JSON 的后续规则。当前前端暂时拒绝数组格式。
- [ ] `src/pages/GameDataImportView.vue`：确认 URL 指定目标与 JSON 身份冲突时的最终后端处理。当前前端已按 JSON 身份优先并展示警告。
- [ ] `src/pages/GameDataImportView.vue`：实现“第三方授权”功能：补齐授权对象、权限范围、数据读写流程及对应后端 API。当前页只有说明文字。
- [ ] `src/pages/SklandImportView.vue` / `src/api/skland-ak-adapter.ts`：确认明日方舟手动数据来源是否允许通过森空岛更新。当前页面允许尝试并显示警告，业务规则仍未确认。
- [ ] `src/pages/SklandImportView.vue` / `src/api/skland-ak-adapter.ts` / `tests/skland-import.test.mjs`：确认现有保存接口是否有意允许把森空岛来源数据写入同游戏的不同酸橙云目标身份。当前前端已支持选择不同写入目标，后端意图仍未确认。
- [ ] `src/pages/SklandImportView.vue` / `src/api/skland-ak-adapter.ts` / `src/api/user-center/ak-account-api.ts`：确认明日方舟保存时 `manual` 与 `skland` 目标记录的选择规则，以及 `source` 是否需要进入保存契约。当前保存参数未包含 `source`，手动数据使用独立读写路径。
- [ ] `src/api/skland-ef-adapter.ts` / `src/api/skland-endfield-api.ts` / `src/api/user-center/ef-account-api.ts`：确认终末地来源 `roleId` 与目标 `roleId` / `serverId` 不同时，保存接口如何处理 `playerData` 内的身份字段。当前读取按来源角色校验，保存按目标身份写入，`playerData` 未见重写。
- [ ] `src/pages/GameDataView.vue` / `src/api/user-center/ak-account-api.ts`：确认并接入子账号备注持久化 API。
- [ ] `src/pages/GameDataView.vue` / `src/api/user-center/ak-account-api.ts`：确认并接入删除子账号 API。当前已有确认弹窗，但确认按钮没有提交处理；当前代码中未发现对应 API。
- [ ] `src/pages/GameDataView.vue` / `public/data/operator/`：使用实际明日方舟职业图标替换职业信息中的圆角矩形占位方块。当前只找到职业文字静态表，图标资源归属待确认。

## 已核对

- [x] `src/pages/GameDataView.vue` / `src/pages/EndfieldGameDataView.vue` -> `src/pages/GameDataImportView.vue` -> `src/pages/SklandImportView.vue` -> `src/api/skland-ak-adapter.ts` / `src/api/skland-ef-adapter.ts`：已接入“通过森空岛更新”的读取与保存链路，明日方舟和终末地均有对应保存 API 调用。
