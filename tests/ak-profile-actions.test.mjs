import assert from 'node:assert/strict'
import test from 'node:test'
import { loadPageLogic } from './load-page-logic.mjs'

const ref = value => ({ value })
function setup() {
  let saved = ['skland', 'manual'].map(source => ({ source, akUid: 'same', note: null }))
  const accounts = ref([]), activeAkUid = ref(''), activeSource = ref('skland')
  const sourceKey = { get value() { return activeSource.value + ':' + activeAkUid.value } }
  const activeAccount = { get value() { return accounts.value.find(a => a.source === activeSource.value) } }
  const accountNoteDraft = ref(''), deleteTarget = ref(null)
  const state = { accounts, activeSource, activeAkUid, sourceKey, activeAccount, deleteTarget, accountNoteDraft }
  const page = loadPageLogic('GameDataView', ['accountKey','accountDisplayName','openAccountDetails',
    'confirmAccountNoteEdit','submitDeleteProfile','loadAccounts'], {
    ...state, isSavingAccountNote: ref(false), isDeletingProfile: ref(false), detailsOpen: ref(false),
    deleteAccountDialog: ref(false), editingDrafts: ref({}), operators: ref([]), isManualEditing: ref(false),
    sourceLoadError: ref(false), isLoadingAccounts: ref(false), accountsLoaded: ref(false),
    archiveQuery: {}, accountGrid: ref(null), nextTick: async () => {}, createMessage: () => {},
    viewAccount: async (uid, source) => { activeAkUid.value = uid; activeSource.value = source },
    listAkAccounts: async () => ({ data: structuredClone(saved) }),
    updateAkAccountNote: async (uid, source, note) => {
      const row = saved.find(a => a.akUid === uid && a.source === source)
      row.note = note || null
      return { data: structuredClone(row) }
    },
    deleteAkProfile: async (uid, source) => {
      saved = saved.filter(a => a.akUid !== uid || a.source !== source)
    },
  })
  return { ...page, ...state }
}

test('archive title uses the first nonblank nickname, UID, note or fallback', () => {
  const { accountDisplayName: title } = setup()
  const row = { nickName: ' A ', akUid: ' B ', note: ' C ' }
  assert.equal(title(row), 'A')
  row.nickName = ' '
  assert.equal(title(row), 'B')
  row.akUid = ''
  assert.equal(title(row), 'C')
  row.note = ' '
  assert.equal(title(row), '未命名干员档案')
})
for (const source of ['skland','manual']) {
  test(source + ' notes survive reload and source switching, clearing stays local', async () => {
    const p = setup()
    await p.loadAccounts()
    for (const note of ['新备注','']) {
      p.activeSource.value = source
      p.openAccountDetails(p.activeAccount.value)
      p.accountNoteDraft.value = note
      await p.confirmAccountNoteEdit()
      p.activeSource.value = source === 'skland' ? 'manual' : 'skland'
      await p.loadAccounts()
      assert.equal(p.activeAccount.value.note, null)
      p.activeSource.value = source
      p.openAccountDetails(p.activeAccount.value)
      assert.equal(p.accountNoteDraft.value, note)
    }
  })
  test(source + ' deletion preserves the same UID under the other source after refresh', async () => {
    const p = setup()
    await p.loadAccounts()
    p.activeSource.value = source
    p.deleteTarget.value = p.activeAccount.value
    await p.submitDeleteProfile()
    await p.loadAccounts()
    assert.equal(p.accounts.value.length, 1)
    assert.notEqual(p.activeSource.value, source)
    assert.equal(p.activeAccount.value.akUid, 'same')
  })
}
