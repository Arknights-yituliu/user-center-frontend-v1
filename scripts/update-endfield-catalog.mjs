// Run manually with Node 24+: node scripts/update-endfield-catalog.mjs [local TableCfg directory]
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const local = process.argv[2]
const origin = 'https://data.akedata.wiki/'
async function download(path) {
  const response = await fetch(new URL(path, origin))
  if (!response.ok) throw new Error(`${path}: ${response.status}`)
  return response.text()
}
async function latestPath() {
  const manifest = JSON.parse(await download('manifest.json'))
  return manifest.versions.find((v) => v.id === manifest.latest).tableCfgPath
}
const root = local || (await latestPath())
async function table(file) {
  const text = local
    ? await readFile(resolve(root, file), 'utf8')
    : await download(`${root}/${file}`)
  // 本地化键为 64 位整数，不能经过 JS Number 转换。
  return JSON.parse(text, (key, value, context) =>
    key === 'id' && typeof value === 'number' ? context.source : value,
  )
}
const [characters, cn] = await Promise.all([
  table('CharacterTable.json'),
  table('I18nTextTable_CN.json'),
])
const professions = { 0: '近卫', 2: '重装', 4: '辅助', 5: '术师', 7: '先锋', 8: '突击' }
const elements = { Physical: '物理', Cryst: '寒冷', Natural: '自然', Pulse: '电磁', Fire: '灼热' }
const weapons = { 1: '单手剑', 2: '施术单元', 3: '双手剑', 5: '长柄武器', 6: '手铳' }
const rows = Object.values(characters).map((c) => ({
  id: c.charId,
  name: cn[c.name.id],
  rarity: c.rarity,
  profession: professions[c.profession],
  element: elements[c.charTypeId],
  weaponType: weapons[c.weaponType],
}))
if (
  !rows.length ||
  rows.some(
    (row) =>
      !/^chr_\w+$/.test(row.id) ||
      !Number.isInteger(row.rarity) ||
      Object.values(row).some((v) => !v),
  )
)
  throw Error('图鉴字段缺失，请检查映射')
rows.sort((a, b) => b.rarity - a.rarity || a.id.localeCompare(b.id))
await writeFile(
  new URL('../src/assets/endfield-catalog.json', import.meta.url),
  `[\n${rows.map((row) => '  ' + JSON.stringify(row)).join(',\n')}\n]\n`,
)
