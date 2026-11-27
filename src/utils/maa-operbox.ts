import type { AkOperatorVO } from '../api/user-center/ak-account-api'
import { defaultOperatorRecord } from './operator-roster'
import type { OperatorStaticData } from './operator-table'

interface MaaUpgrade {
  id: string
  type?: string
  level: number
}

export interface MaaOperator {
  id: string
  elite?: number
  level?: number
  potential?: number
  rarity?: number
  mainSkillLevel?: number
  skills: MaaUpgrade[]
  equips: MaaUpgrade[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function optionalLevel(value: unknown, max: number, field: string): number | undefined {
  if (value == null) return undefined
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max) {
    throw new Error(`${field} 应为 0 至 ${max} 的整数。`)
  }
  return value
}

function upgrades(value: unknown, field: string): MaaUpgrade[] {
  if (value == null) return []
  if (!Array.isArray(value)) throw new Error(`${field} 应为数组。`)
  return value.map((item, index) => {
    const path = `${field}[${index}]`
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id.trim() || item.level == null) {
      throw new Error(`${path} 缺少有效的 id 或 level。`)
    }
    return {
      id: item.id.trim(),
      type: typeof item.type === 'string' ? item.type.trim() : undefined,
      level: optionalLevel(item.level, 3, `${path}.level`)!,
    }
  })
}

/** 文件和剪贴板均导出顶层数组，只导入已拥有的干员。 */
export function parseMaaOperBox(content: string): MaaOperator[] {
  const data: unknown = JSON.parse(content.trim())
  if (!Array.isArray(data)) throw new Error('请选择 MAA 干员识别导出的 JSON 数组。')
  const owned: MaaOperator[] = []
  for (const [index, item] of data.entries()) {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      !item.id.trim() ||
      typeof item.own !== 'boolean'
    ) {
      throw new Error(`第 ${index + 1} 项需要干员 id 和布尔值 own。`)
    }
    if (!item.own) continue
    const id = item.id.trim()
    owned.push({
      id,
      elite: optionalLevel(item.elite, 2, `${id}.elite`),
      level: optionalLevel(item.level, 90, `${id}.level`),
      potential: optionalLevel(item.potential, 6, `${id}.potential`),
      rarity: optionalLevel(item.rarity, 6, `${id}.rarity`),
      mainSkillLevel: optionalLevel(item.mainSkillLevel, 7, `${id}.mainSkillLevel`),
      skills: upgrades(item.skills, `${id}.skills`),
      equips: upgrades(item.equips, `${id}.equips`),
    })
  }
  return owned
}

const skillFields = ['skill1', 'skill2', 'skill3'] as const
const moduleSlots = ['X', 'Y', 'D', 'A', 'B'] as const

const progressFields = [
  'rarity',
  'level',
  'evolvePhase',
  'potentialRank',
  'mainSkillLevel',
  ...skillFields,
  'equipX',
  'equipY',
  'equipD',
  'equipA',
  'equipB',
] as const

/** 以默认账号为底稿，逐字段合并所选子账号的练度。 */
export function mergeAccountOperators(baseline: AkOperatorVO[], additional: AkOperatorVO[]) {
  const records = new Map(baseline.map((row) => [row.id, row]))
  for (const source of additional) {
    const before = records.get(source.id)
    if (!before) {
      records.set(source.id, { ...source, recordId: 0 })
      continue
    }
    const row = { ...before, owned: Math.max(before.owned ?? 1, source.owned ?? 1) }
    for (const field of progressFields) {
      row[field] = Math.max(before[field], source[field])
    }
    records.set(row.id, row)
  }
  return [...records.values()]
}

/** 缺失的字段不参与比较。云端独有的记录保留，MAA 独有的记录从项目默认值开始。 */
export function mergeMaaOperators(
  cloud: AkOperatorVO[],
  imported: MaaOperator[],
  data: OperatorStaticData,
) {
  const records = new Map(cloud.map((row) => [row.id, row]))
  const unmatched = new Set<string>()
  for (const item of imported) {
    const entry = data.operators[item.id]
    const row = {
      ...(records.get(item.id) ?? defaultOperatorRecord(item.id, item.rarity ?? entry?.rarity)),
      owned: 1,
    }
    if (item.elite !== undefined) row.evolvePhase = Math.max(row.evolvePhase, item.elite)
    if (item.level !== undefined) row.level = Math.max(row.level, item.level)
    if (item.rarity !== undefined) row.rarity = Math.max(row.rarity, item.rarity)
    if (item.mainSkillLevel !== undefined)
      row.mainSkillLevel = Math.max(row.mainSkillLevel, item.mainSkillLevel)
    // MAA 的潜能从 1 起算，用户中心的 potentialRank 与森空岛均从 0 起算。
    if (item.potential !== undefined)
      row.potentialRank = Math.max(row.potentialRank, item.potential - 1)
    for (const skill of item.skills) {
      const index = entry?.skills?.findIndex((known) => known.skillId === skill.id) ?? -1
      const field = skillFields[index]
      if (field) row[field] = Math.max(row[field], skill.level)
      else if (skill.level > 0) unmatched.add(`${item.id} / ${skill.id}`)
    }
    for (const equip of item.equips) {
      const branch =
        entry?.equip?.find((known) => known.uniEquipId === equip.id)?.typeName2 ?? equip.type
      const slot = moduleSlots.find((slot) => slot === branch?.toUpperCase())
      if (slot) {
        const field = `equip${slot}` as const
        row[field] = Math.max(row[field], equip.level)
      } else if (equip.level > 0) unmatched.add(`${item.id} / ${equip.id}`)
    }
    records.set(item.id, row)
  }
  return { operators: [...records.values()], unmatched: [...unmatched] }
}
