# MAA 干员识别 JSON 导出格式

核对版本为 MaaAssistantArknights **v6.23.2**，截至 2026-11-27 为最新稳定版。[官方发布记录](https://github.com/MaaAssistantArknights/MaaAssistantArknights/releases/tag/v6.23.2)

## 客户端导出

Windows 客户端「工具箱 → 干员识别」导出的默认文件名为 `Arknights_OperBox_Export.json`。文件和剪贴板内容都使用顶层 JSON 数组，每项代表一个干员，包含 `own: true` 的已拥有条目和 `own: false` 的未拥有条目。文件使用带 BOM 的 UTF-8 编码。[官方导出实现](https://github.com/MaaAssistantArknights/MaaAssistantArknights/blob/v6.23.2/src/MaaWpfGui/ViewModels/UI/ToolboxViewModel.cs#L2174-L2279)

以下示例展示本地识别导出，练度数值为演示数据。

```json
[
  {
    "id": "char_2024_chyue",
    "name": "重岳",
    "elite": 2,
    "level": 90,
    "own": true,
    "potential": 1,
    "rarity": 6
  },
  {
    "id": "char_103_angel",
    "name": "能天使",
    "elite": 0,
    "level": 0,
    "own": false,
    "potential": 0,
    "rarity": 6
  }
]
```

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `id` | 字符串 | 游戏干员 ID，适合用于匹配干员资料 |
| `name` | 字符串 | 干员显示名，随客户端的干员名语言设置变化 |
| `elite` | 整数 | 精英化阶段，`0` 为未精英化，`1` 为精一，`2` 为精二 |
| `level` | 整数 | 当前等级，未拥有时为 `0` |
| `own` | 布尔值 | 是否拥有 |
| `potential` | 整数 | 已拥有时为 `1–6`，未拥有时为 `0` |
| `rarity` | 整数 | 实际星数，例如六星为 `6` |

## 一图流同步的可选字段

通过一图流 OpenAPI 同步的数据可能包含以下字段。MAA 序列化时会省略值为 `null` 的可选字段。导入时，字段缺失应保留为未知。[官方数据模型](https://github.com/MaaAssistantArknights/MaaAssistantArknights/blob/v6.23.2/src/MaaWpfGui/Models/OperBoxData.cs)

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `mainSkillLevel` | 整数 | 通用技能等级，`1–7` |
| `skills` | 对象数组 | 每项有字符串 `id` 和整数 `level`，表示技能 ID 和专精等级 `0–3` |
| `equips` | 对象数组 | 每项有字符串 `id`、字符串 `type` 和整数 `level`，表示模组 ID、分支和等级 |

## MaaCore 回调

直接对接 MaaCore 时，监听 `SubTaskExtraInfo` 中 `what` 为 `OperBoxInfo` 的消息。`details.own_opers` 是扫描到当前为止的干员及练度数据，`details.all_opers` 是附带拥有状态和多语言名称的干员全表，`details.done` 表示本次扫描是否结束。[Core 回调实现](https://github.com/MaaAssistantArknights/MaaAssistantArknights/blob/v6.23.2/src/MaaCore/Task/Miscellaneous/OperBoxRecognitionTask.cpp#L59-L104)

## 用户中心导入

当前 `GameDataImportView.vue` 会拒绝顶层数组。接入 MAA 文件时，需要识别该数组格式，并从页面已指定或用户选择的明日方舟子账号取得 `akUid`，因为 MAA 导出没有账号身份字段。构建已拥有干员阵容时，筛选 `own === true` 并以 `id` 匹配干员资料。
