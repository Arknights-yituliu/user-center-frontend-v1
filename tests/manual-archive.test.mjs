import assert from 'node:assert/strict'
import test from 'node:test'
import { loadPageLogic } from './load-page-logic.mjs'

for (const modes of [[], ['read'], ['write'], ['read', 'write']]) {
  test(`manual archive: ${modes.join('+') || 'no tokens'}; no duplicate submission`, async () => {
    let allocations = 0
    const calls = []
    const creationResult = {}
    const page = loadPageLogic('GameDataView', [
      'createManualProfile', 'issueArchiveToken', 'gameDataTokenScopes', 'gameDataTokenExpiry',
    ], {
      getTclToken: () => 'mock', isCreatingProfile: { value: false }, creationOpen: {}, creationResult,
      accountsLoaded: { value: true }, accounts: { value: [{ akUid: '42_0', source: 'custom' }] },
      allocateAkProfile: async (_, note) => {
        allocations++
        assert.equal(note, 'test')
        return { subaccountUid: '42_0', source: 'custom' }
      },
      loadAccounts: async () => {}, loadPats: async () => {},
      createMessage: ({ type }) => assert.equal(type, 'success'),
      issuePat: async ({ scope, payload }) => {
        calls.push([scope, payload.game_uid, payload.source])
        if (scope.endsWith('.write')) throw Error('simulated failure')
      },
      findActiveGameDataToken: scope => scope.endsWith('.read') ? { token: 'mock-read' } : undefined,
    })
    const submit = () => page.createManualProfile(' test ', modes)
    await Promise.all([submit(), submit()])
    assert.equal(allocations, 1)
    assert.deepEqual(calls, modes.map(mode => [`arknights-data.${mode}`, '42_0', 'custom']))
    if (!modes.length) return assert.equal(creationResult.value, undefined)
    assert.equal(creationResult.value.uid, '42_0')
    assert.deepEqual(Array.from(creationResult.value.tokens, item => item.token),
      modes.map(mode => mode === 'read' ? 'mock-read' : undefined))
  })
}
