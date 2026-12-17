import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'

function load(name, imports = {}) {
  const source = readFileSync(new URL(`../src/utils/${name}.ts`, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  vm.runInNewContext(outputText, { exports, require: (id) => imports[id] })
  return exports
}

const roster = load('operator-roster')
const { parseMaaOperBox, mergeMaaOperators } = load('maa-operbox', {
  './operator-roster': roster,
})
const operators = JSON.parse(
  readFileSync(new URL('../public/data/operator/character_table_simple.v2.json', import.meta.url)),
)
const data = { operators }
const angel = 'char_103_angel'

test('manual edits track individual fields and exclude fully restored operators from upload', () => {
  const [base] = roster.buildRosterRows([{ id: angel, level: 60 }], { operators: {} })
  let row = roster.editRosterField(base, base, 'level', 70)
  row = roster.editRosterField(base, row, 'owned', 0)
  assert.deepEqual([...row.changedFields], ['level', 'owned'])
  row = roster.editRosterField(base, row, 'level', 60)
  assert.deepEqual([...row.changedFields], ['owned'])
  assert.equal(roster.buildManualUploadPayload([row])[0].owned, 0)
  row = roster.editRosterField(base, row, 'owned', 1)
  assert.equal(row.dirty, false)
  assert.equal(roster.buildManualUploadPayload([row]).length, 0)
})

const amiya = 'char_002_amiya'
const merge = (input, cloud = []) =>
  mergeMaaOperators(cloud, parseMaaOperBox('\uFEFF' + JSON.stringify(input)), data)

test('standalone MAA preview uses roster defaults, ignores unowned entries and accepts BOM', () => {
  const { operators: rows } = merge([
    { id: angel, own: true, potential: 6 },
    { id: amiya, own: false },
  ])
  assert.equal(rows.length, 1)
  assert.deepEqual(
    { ...rows[0] },
    { ...roster.defaultOperatorRecord(angel, 6), owned: 1, potentialRank: 5 },
  )
})

test('merge preserves both sides, uses per-field maxima and leaves the cloud snapshot unchanged', () => {
  const saved = Object.freeze({
    ...roster.defaultOperatorRecord(angel, 6),
    recordId: 123,
    owned: 1,
    level: 90,
    evolvePhase: 1,
    potentialRank: 3,
    mainSkillLevel: 7,
    skill1: 2,
    skill2: 3,
    equipY: 3,
  })
  const cloudOnly = { ...roster.defaultOperatorRecord('cloudOnly'), owned: 1 }
  const result = merge(
    [
      {
        id: angel,
        own: true,
        level: 80,
        elite: 2,
        potential: 2,
        mainSkillLevel: 6,
        skills: [
          { id: 'skchr_angel_3', level: 2 },
          { id: 'skchr_angel_2', level: 1 },
        ],
        equips: [{ id: 'uniequip_002_angel', type: 'X', level: 2 }],
      },
      { id: angel, own: true, potential: 6, equips: [{ id: 'uniequip_002_angel', level: 1 }] },
      { id: amiya, own: true, level: 60 },
      { id: 'cloudOnly', own: false },
    ],
    [saved, cloudOnly],
  )
  assert.equal(result.operators.length, 3)
  assert.deepEqual(
    { ...result.operators[0] },
    { ...saved, skill3: 2, equipX: 2, evolvePhase: 2, potentialRank: 5 },
  )
  assert.equal(result.operators[1], cloudOnly)
  assert.equal(result.operators[2].level, 60)
  assert.equal(result.unmatched.length, 0)
})

test('missing MAA attributes preserve cloud zeroes; unmatched upgrades are reported', () => {
  const cloud = { ...roster.defaultOperatorRecord(angel), owned: 0, mainSkillLevel: 0 }
  const result = merge(
    [
      {
        id: angel,
        own: true,
        skills: [{ id: 'unknown', level: 3 }],
        equips: [{ id: 'unlisted', type: 'Y', level: 1 }],
      },
    ],
    [cloud],
  )
  assert.equal(result.operators[0].owned, 1)
  assert.equal(result.operators[0].mainSkillLevel, 0)
  assert.equal(result.operators[0].equipY, 1)
  assert.equal(result.unmatched.length, 1)
})

test('invalid JSON and malformed records do not produce partial previews', () => {
  for (const input of [
    '{',
    '{}',
    '[null]',
    '[{"id":"a","own":1}]',
    '[{"id":"a","own":true,"elite":5}]',
    '[{"id":"a","own":true,"skills":[{}]}]',
  ]) {
    assert.throws(() => parseMaaOperBox(input))
  }
  assert.equal(merge([]).operators.length, 0)
})

test('the preview roster starts unowned and reflects only the selected records and MAA input', () => {
  const catalog = { operators: { [angel]: operators[angel], [amiya]: operators[amiya] } }
  const blank = roster.buildRosterRows([], catalog)
  assert.equal(blank.length, 2)
  assert.ok(blank.every(({ owned, level }) => owned === 0 && level === 0))

  const selected = [
    { ...roster.defaultOperatorRecord(angel, 6), owned: 1, level: 70, mainSkillLevel: 4 },
    { ...roster.defaultOperatorRecord('selected-only'), owned: 1, level: 40 },
  ]
  const imported = [
    { id: angel, own: true, level: 60, elite: 2 },
    { id: 'maa-only', own: true, level: 50 },
  ]
  const { operators: merged } = merge(imported, selected)
  const display = new Map(roster.buildRosterRows(merged, catalog).map((row) => [row.id, row]))
  assert.equal(display.get(angel).level, 70)
  assert.equal(display.get(angel).evolvePhase, 2)
  assert.equal(display.get(amiya).owned, 0)
  assert.equal(display.get('selected-only').level, 40)
  assert.equal(display.get('maa-only').level, 50)
  assert.deepEqual(Array.from(merged, (row) => row.id), [angel, 'selected-only', 'maa-only'])

  const { operators: importedOnly } = merge(imported)
  assert.equal(roster.buildRosterRows(importedOnly, catalog).find((row) => row.id === angel).level, 60)
  assert.ok(!importedOnly.some((row) => row.id === 'selected-only'))
})

const importPage = readFileSync(new URL('../src/pages/GameDataImportView.vue', import.meta.url), 'utf8')
const importScript = ts.createSourceFile(
  'GameDataImportView.ts',
  parse(importPage).descriptor.scriptSetup.content,
  ts.ScriptTarget.Latest,
)
const uploadFunctions = importScript.statements
  .filter((node) =>
    ts.isFunctionDeclaration(node) &&
    ['prepareSaveAsProfile', 'uploadOperators'].includes(node.name?.text),
  )
  .map((node) => node.getText(importScript))
assert.equal(uploadFunctions.length, 2)
const uploadCode = ts.transpileModule(uploadFunctions.join('\n'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText

function uploadFixture(accounts, { failFirstUpload = false, createError, allocated = "12345_7" } = {}) {
  const ref = (value) => ({ value })
  const calls = []
  const jsonResult = ref(undefined)
  const uploadMode = ref(null)
  const akAccounts = ref([])
  const selectedJsonKey = ref('third_party:12345_2')
  const pendingSaveAs = ref()
  const { allocateAkProfile } = load('../api/user-center/ak-account-api', {
    './request': {
      getTclToken: () => 'session',
      tclRequest: async (config) => {
        calls.push(['create', { ...config.data }])
        assert.equal(config.url, '/user/ak-accounts/profiles')
        assert.equal(config.method, 'POST')
        if (createError) throw createError
        accounts.push({ akUid: allocated, source: 'custom' })
        return { data: { subaccountUid: allocated, source: 'custom' } }
      },
    },
  })
  const context = {
    getTclToken: () => 'session',
    allocateAkProfile,
    loadCloudAccounts: async () => { calls.push(['refresh']) },
    akAccounts,
    pendingSaveAs,
    selectedJsonKey,
    selectedAccount: ref({ target: { akUid: '12345_2', source: 'third_party' } }),
    cloudAccountsLoading: ref(false),
    uploadMode,
    isUploading: { get value() { return uploadMode.value !== null } },
    previewRevision: ref(0),
    jsonResult,
    toOperatorSaveItem: roster.toOperatorSaveItem,
    listAkAccounts: async () => {
      calls.push(['list'])
      return { data: [...accounts] }
    },
    saveAkOperators: async (payload) => {
      calls.push(['save', JSON.parse(JSON.stringify(payload)), akAccounts.value.map((account) => account.akUid)])
      if (failFirstUpload) {
        failFirstUpload = false
        throw new Error('save failed')
      }
      return { data: { createdCount: 1, updatedCount: 0, unchangedCount: 0 } }
    },
  }
  const upload = vm.runInNewContext(uploadCode + '\nuploadOperators', context)
  return { upload, calls, jsonResult, selectedJsonKey, pendingSaveAs, uploadMode }
}

const uploadRows = [{ ...roster.defaultOperatorRecord(amiya, 5), owned: 1, level: 80 }]

test('manual and MAA profile allocation make no requests without a formal session', async () => {
  const { allocateAkProfile } = load('../api/user-center/ak-account-api', {
    './request': { getTclToken: () => '', tclRequest: assert.fail },
  })
  await assert.rejects(allocateAkProfile(assert.fail), /请先登录/)
})

test('MAA save-as uses the server-assigned UID and adds the created profile before upload', async () => {
  const { upload, calls, selectedJsonKey } = uploadFixture([
    { akUid: '12345_1', source: 'custom' },
    { akUid: '12345_2', source: 'third_party' },
  ])
  await upload('save-as', uploadRows)
  assert.deepEqual(calls.slice(0, 2), [['create', {}], ['list']])
  assert.deepEqual(calls[2], [
    'save',
    {
      source: 'custom',
      subaccountInfo: { subaccountUid: '12345_7' },
      operators: uploadRows.map(roster.toOperatorSaveItem).map((row) => ({ ...row })),
    },
    ['12345_1', '12345_2', '12345_7'],
  ])
  assert.equal(selectedJsonKey.value, 'custom:12345_7')
})

test('MAA save-as skips upload when the server reports all slots occupied', async () => {
  const accounts = Array.from({ length: 10 }, (_, suffix) => ({
    akUid: `12345_${suffix}`,
    source: 'third_party',
  }))
  const { upload, calls, jsonResult } = uploadFixture(accounts, {createError: {code: 10003}})
  await upload('save-as', uploadRows)
  assert.deepEqual(calls, [['create', {}]])
  assert.match(jsonResult.value.error.message, /均已占用/)
})

test('MAA save-as reuses the new profile after a failed upload', async () => {
  const { upload, calls, pendingSaveAs, selectedJsonKey, uploadMode, jsonResult } =
    uploadFixture([{ akUid: '12345_0', source: 'custom' }], { failFirstUpload: true, allocated: '12345_1' })
  await upload('save-as', uploadRows)
  assert.equal(pendingSaveAs.value.subaccountUid, '12345_1')
  assert.match(jsonResult.value.error.message, /12345_1 已创建/)
  assert.equal(uploadMode.value, null)
  await upload('save-as', uploadRows)
  assert.deepEqual(calls.filter(([method]) => method === 'create'), [['create', {}]])
  const saves = calls.filter(([method]) => method === 'save')
  assert.equal(saves.length, 2)
  assert.deepEqual(saves[0], saves[1])
  assert.equal(pendingSaveAs.value, undefined)
  assert.equal(selectedJsonKey.value, 'custom:12345_1')
  assert.equal(jsonResult.value.ok, true)
  assert.equal(jsonResult.value.destination.akUid, '12345_1')
})

test('MAA overwrite writes directly to the selected profile', async () => {
  const { upload, calls } = uploadFixture([])
  await upload('overwrite', uploadRows)
  assert.equal(calls.length, 1)
  assert.equal(calls[0][0], 'save')
  assert.equal(calls[0][1].source, 'third_party')
  assert.deepEqual(calls[0][1].subaccountInfo, { subaccountUid: '12345_2' })
})

test('uncertain creation refreshes once without retrying or uploading to a guessed UID', async () => {
  const { upload, calls, jsonResult } = uploadFixture([], { createError: { code: 'ECONNABORTED' } })
  await upload('save-as', uploadRows)
  assert.deepEqual(calls, [['create', {}], ['refresh']])
  assert.match(jsonResult.value.error.message, /核对档案列表/)
})
