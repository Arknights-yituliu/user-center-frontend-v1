import { test } from 'node:test'
import assert from 'node:assert/strict'
import { endfieldRoster } from '../src/utils/endfield-roster.ts'

test('Endfield merges administrator variants and preserves unknown recruits', () => {
  const rows = endfieldRoster(
    [
      { charData: { id: 'chr_0003_endminf' } },
      { charData: { name: '佩丽卡' } },
      { charData: { id: 'new' }, level: 20 },
    ],
    true,
  )
  assert.equal(rows.filter((row) => row.name === '管理员').length, 1)
  assert.equal(rows.filter((row) => row.name === '佩丽卡').length, 1)
  assert.equal(rows[1].element, '电磁')
  assert.equal(rows[2].character.level, 20)
  assert.ok(rows.some((row) => row.status === '未招募'))
})
test('incomplete Endfield imports never infer unowned characters', () => {
  assert.equal(endfieldRoster([], false).length, 0)
  assert.equal(endfieldRoster([{ charData: { id: 'chr_0004_pelica' } }], false).length, 1)
})
