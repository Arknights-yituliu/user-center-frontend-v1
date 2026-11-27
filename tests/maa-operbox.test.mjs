import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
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
const { parseMaaOperBox, mergeMaaOperators, mergeAccountOperators } = load('maa-operbox', {
  './operator-roster': roster,
})
const operators = JSON.parse(
  readFileSync(new URL('../public/data/operator/character_table_simple.v2.json', import.meta.url)),
)
const data = { operators }
const angel = 'char_103_angel'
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

test('additional account and MAA layer onto the default account and retain all operators', () => {
  const row = (id, values) =>
    Object.freeze({ ...roster.defaultOperatorRecord(id), owned: 1, ...values })
  const baseline = [
    row(angel, { rarity: 6, recordId: 1, level: 60, mainSkillLevel: 7 }),
    row(amiya, { rarity: 5, level: 55 }),
    row('baseline-only', { level: 2 }),
  ]
  const additional = [
    row(angel, { recordId: 99, level: 80, mainSkillLevel: 4, skill3: 2, equipY: 3 }),
    row(amiya, { rarity: 5, level: 40 }),
    row('additional-only', { recordId: 45, level: 40 }),
  ]
  const accountRows = mergeAccountOperators(baseline, additional)
  const result = merge(
    [
      { id: angel, own: true, level: 70, elite: 2 },
      { id: amiya, own: true, level: 20 },
      { id: 'maa-only', own: true, level: 50 },
    ],
    accountRows,
  )
  const byId = new Map(result.operators.map((operator) => [operator.id, operator]))
  assert.deepEqual(Array.from(byId.keys()), [
    angel,
    amiya,
    'baseline-only',
    'additional-only',
    'maa-only',
  ])
  assert.deepEqual(
    { ...byId.get(angel) },
    {
      ...baseline[0],
      level: 80,
      skill3: 2,
      equipY: 3,
      evolvePhase: 2,
    },
  )
  assert.equal(byId.get(amiya).level, 55)
  assert.equal(byId.get('baseline-only'), baseline[2])
  assert.equal(byId.get('additional-only').recordId, 0)
  assert.equal(byId.get('maa-only').level, 50)
})
