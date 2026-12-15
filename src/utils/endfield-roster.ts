import type { EndfieldCharacter } from '../api/skland-endfield-api'
import catalog from '../assets/endfield-catalog.json' with { type: 'json' }

// 管理员的男女形态及通用 ID 共享同一个招募位。
const byName = new Map(catalog.map((entry) => [entry.name, entry]))
const byId = new Map(catalog.map((entry) => [entry.id, entry]))
export function endfieldRoster(chars: EndfieldCharacter[], complete: boolean) {
  const seen = new Set<string>()
  function row(character: EndfieldCharacter | undefined, entry?: (typeof catalog)[number]) {
    const data = character?.charData
    return {
      id: data?.id || entry?.id,
      name: data?.name || data?.charName || entry?.name || data?.id || '未知干员',
      rarity: entry ? `${entry.rarity} 星` : '未知',
      profession: entry?.profession ?? '未知',
      element: entry?.element ?? '未知',
      weaponType: entry?.weaponType ?? '未知',
      status: character ? '已招募' : '未招募',
      character,
    }
  }
  const rows = chars.map((character) => {
    const data = character.charData
    const entry = byId.get(data?.id || '') ?? byName.get(data?.name || data?.charName || '')
    if (entry) seen.add(entry.name)
    return row(character, entry)
  })
  if (complete)
    for (const entry of byName.values()) if (!seen.has(entry.name)) rows.push(row(undefined, entry))
  return rows
}
