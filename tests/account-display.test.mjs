import assert from 'node:assert/strict'
import test from 'node:test'
import { accountTime } from '../src/utils/account-display.ts'

test('account timestamps preserve local wall time and handle missing values', () => {
  assert.equal(accountTime('2026-12-16 09:04:06'), '2026-12-16 09:04')
  assert.equal(accountTime(new Date(2026, 11, 16, 9, 4).toISOString()), '2026-12-16 09:04')
  for (const value of [undefined, null, 0, '', 'bad-date']) {
    assert.equal(accountTime(value), '暂无记录')
  }
})
