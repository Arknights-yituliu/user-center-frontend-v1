import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { targetKey } from '../src/types/skland-import.ts'

// Exercise real page logic with deterministic PAT records, without network or Vue setup effects.
function loadPageLogic(page, names, globals = {}) {
  const filename = `../src/pages/${page}.vue`
  const { descriptor, errors } = parse(readFileSync(new URL(filename, import.meta.url), 'utf8'))
  assert.equal(errors.length, 0)
  const script = ts.createSourceFile(
    filename,
    descriptor.scriptSetup.content,
    ts.ScriptTarget.Latest,
  )
  const selected = script.statements.filter((node) => {
    if (ts.isFunctionDeclaration(node)) return names.includes(node.name?.text)
    return (
      ts.isVariableStatement(node) &&
      node.declarationList.declarations.some((declaration) =>
        names.includes(declaration.name.getText(script)),
      )
    )
  })
  assert.equal(selected.length, names.length)
  const source =
    selected.map((node) => node.getText(script)).join('\n') + `\nexport { ${names.join(', ')} }`
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  vm.runInNewContext(compiled, { module, exports: module.exports, ...globals })
  return module.exports
}

const patApiSource = readFileSync(new URL('../src/api/user-center/pat-api.ts', import.meta.url), 'utf8')
const patModule = { exports: {} }
vm.runInNewContext(
  ts.transpileModule(patApiSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { module: patModule, exports: patModule.exports, require: () => ({}) },
)
const { matchesAkReadPatSource } = patModule.exports
const prefixedToken = `tlc_pat_${'a'.repeat(64)}`

const projects = loadPageLogic('ProjectsView', [
  'commonDataProjects',
  'commonTokenScopes',
  'splitScopes',
  'coversScope',
  'inferProject',
  'matchesPatAccount',
  'buildPayload',
  'toConnections',
  'scopeLabels',
  'scopeLabel',
], { matchesAkReadPatSource })

for (const scenario of ['success', 'expired', 'lost response', 'revoke', 'wrong server', 'multi-scope', 'list failure']) {
  test(`project reset targets only the confirmed record: ${scenario}`, async () => {
    const scope = 'endfield-data.read'
    const account = { project: projects.inferProject({ scope }), gameUid: '42', serverId: '2' }
    const records = [1, 2].map(id => ({
      id, clientId, name: `tool${id}`, token: `mock${id}`, expiresInSeconds: 60,
      scope: scenario === 'multi-scope' ? `${scope},endfield-data.write` : scope,
      payload: { game_uid: '42', server_id: '2' },
    }))
    const calls = [], messages = []
    const pending = { value: null }, notice = { value: '' }, tokenStatus = { value: 'ready' }
    const visibleTokenId = { value: null }
    const page = loadPageLogic('ProjectsView', ['requestAction', 'confirmAction', 'loadPats'], {
      pending, notice, tokenStatus, busy: { value: false }, isLoggedIn: { value: true },
      canManage: { get value() { return tokenStatus.value === 'ready' } },
      visibleTokenId, pats: { value: [...records] }, matchesPatAccount: projects.matchesPatAccount,
      createMessage: msg => messages.push(msg.type),
      listPats: async () => {
        calls.push('list')
        return { data: scenario === 'list failure' ? null : records }
      },
      issuePat: () => calls.push('issue'),
      resetPat: async id => {
        calls.push(['reset', id])
        if (scenario === 'expired') throw { code: 90019 }
        const data = { ...records[1], id: 3, token: 'new' }
        if (scenario === 'wrong server') data.payload = { game_uid: '42', server_id: '3' }
        records.splice(1, 1, data)
        if (scenario === 'lost response') throw new Error('timeout')
        return { data }
      },
      revokePat: async id => {
        calls.push(['revoke', id])
        records.splice(records.findIndex(r => r.id === id), 1)
      },
    })
    if (scenario === 'list failure') await page.loadPats()
    const revoke = scenario === 'revoke'
    const connection = projects.toConnections(account, records)[1]
    page.requestAction(revoke ? '撤销' : '重置', account, connection)
    await page.confirmAction()
    if (scenario === 'multi-scope') assert.deepEqual(calls, [])
    else if (scenario === 'list failure') assert.deepEqual(calls, ['list'])
    else assert.deepEqual(calls, [[revoke ? 'revoke' : 'reset', 2], 'list'])
    if (scenario === 'expired') assert.match(notice.value, /失效/)
    if (scenario === 'lost response') assert.match(notice.value, /核对/)
    assert.equal(visibleTokenId.value, scenario === 'success' ? 3 : null)
    assert.equal(messages.includes('success'), scenario === 'success' || revoke)
  })
}

test('renamed scopes preserve parent coverage and isolate games and read/write access', () => {
  for (const game of ['arknights', 'endfield']) {
    for (const action of ['read', 'write']) {
      const scope = `${game}-data.${action}`
      assert.equal(projects.coversScope(scope, scope), true)
      assert.equal(projects.coversScope(` user.read, gama-data.${action} `, scope), true)
      assert.equal(projects.coversScope('all', scope), true)
      const otherGame = game === 'arknights' ? 'endfield' : 'arknights'
      assert.equal(projects.coversScope(`${otherGame}-data.${action}`, scope), false)
      const otherAction = action === 'read' ? 'write' : 'read'
      assert.equal(projects.coversScope(`${game}-data.${otherAction}`, scope), false)
      assert.equal(projects.coversScope(`gama-data.${otherAction}`, scope), false)
    }
  }
})

test('PATs with renamed scopes map to the correct game, connection and readable label', () => {
  for (const game of ['arknights', 'endfield']) {
    const project = projects.inferProject({ scope: `${game}-data.write` })
    assert.equal(project.id, game)
    const account = { project, gameUid: '42', source: 'skland' }
    const makeRecord = (id, scope) => ({
      id, scope, expiresInSeconds: 60, token: prefixedToken,
      payload: { game_uid: '42', game_name: project.name, source: 'skland' },
    })
    const records = [
      makeRecord(1, `${game}-data.read`),
      makeRecord(2, `${game}-data.write`),
    ]
    const connections = projects.toConnections(account, records)
    assert.equal(connections.length, 2)
    assert.equal(connections[0].scope, 'read')
    assert.equal(connections[0].scopeCode, `${game}-data.read`)
    assert.equal(connections[1].scope, 'write')
    assert.equal(connections[1].scopeCode, `${game}-data.write`)
    assert.match(projects.scopeLabel(records[0].scope), /数据（读）/)
    assert.match(projects.scopeLabel(records[1].scope), /数据（写）/)
    const inherited = projects.toConnections(account, [
      makeRecord(3, 'gama-data.read'),
    ])
    assert.equal(inherited.length, 1)
    assert.equal(inherited[0].scopeCode, `${game}-data.read`)
  }
})

test('game data shortcuts require an exact single-game scope for the active account', () => {
  const pats = {
    value: [
      { id: 0, scope: 'all', expiresInSeconds: 60, token: prefixedToken,
        payload: { game_uid: '42', source: 'skland' } },
      { id: 1, scope: 'endfield-data.read', expiresInSeconds: 60, payload: { game_uid: '42' } },
      { id: 2, scope: 'arknights-data.read', expiresInSeconds: 0, payload: { game_uid: '42' } },
      { id: 3, scope: 'arknights-data.read', expiresInSeconds: 60, payload: { game_uid: 'other' } },
      { id: 4, scope: 'arknights-data.read', expiresInSeconds: 60, token: prefixedToken,
        payload: { game_uid: '42', source: 'skland' } },
      { id: 5, scope: 'arknights-data.write', expiresInSeconds: 60, payload: { game_uid: '42' } },
    ],
  }
  const activeSource = { value: 'skland' }
  const activeAkUid = { value: '42' }
  const gameData = loadPageLogic(
    'GameDataView',
    ['gameDataTokenScopes', 'findActiveGameDataToken'],
    {
      pats,
      activeSource,
      activeAkUid,
      matchesAkReadPatSource,
      getTclUid: () => 'user-uid',
    },
  )
  assert.equal(gameData.findActiveGameDataToken(gameData.gameDataTokenScopes.read).id, 4)
  assert.equal(gameData.findActiveGameDataToken(gameData.gameDataTokenScopes.write).id, 5)
  pats.value = ['all', 'gama-data.read', 'gama-data.write', 'arknights-data.read,arknights-data.write']
    .map((scope) => ({ scope, expiresInSeconds: 60, token: prefixedToken,
      payload: { game_uid: '42', source: 'skland' } }))
  assert.equal(gameData.findActiveGameDataToken(gameData.gameDataTokenScopes.read), undefined)
  assert.equal(gameData.findActiveGameDataToken(gameData.gameDataTokenScopes.write), undefined)

  activeSource.value = 'third_party'
  activeAkUid.value = '12345_1'
  pats.value = [
    { id: 7, scope: 'arknights-data.read', expiresInSeconds: 60, token: prefixedToken,
      payload: { game_uid: '12345_1', source: 'skland' } },
    { id: 8, scope: 'arknights-data.read', expiresInSeconds: 60, token: prefixedToken,
      payload: { game_uid: '12345_1', source: 'manual' } },
  ]
  assert.equal(gameData.findActiveGameDataToken(gameData.gameDataTokenScopes.read).id, 8)
})

test('PAT loading and failed reads block issuance until a successful retry', async () => {
  const patStatus = { value: 'ready' }
  let attempt = 0
  const page = loadPageLogic('GameDataView', ['loadPats', 'generateGameDataToken'], {
    patStatus, pats: { value: [] }, getTclToken: () => 'mock',
    listPats: async () => {
      if (++attempt === 1) throw new Error('offline')
      return { data: attempt === 2 ? null : [] }
    },
  })
  const request = page.loadPats()
  assert.equal(patStatus.value, 'loading')
  await page.generateGameDataToken('read')
  await request
  assert.equal(patStatus.value, 'error')
  await page.generateGameDataToken('write')
  await page.loadPats()
  assert.equal(patStatus.value, 'error')
  await page.loadPats()
  assert.equal(patStatus.value, 'ready')
})

test('PAT account matching separates games and exact Endfield servers', () => {
  const efProject = projects.inferProject({ scope: 'endfield-data.read' })
  const akProject = projects.inferProject({ scope: 'arknights-data.read' })
  const account = { gameUid: '42', serverId: '1', project: efProject, source: 'skland' }
  const pat = {
    scope: 'endfield-data.read',
    payload: { game_uid: ' 42 ', server_id: ' 1 ' },
  }
  assert.equal(projects.matchesPatAccount(pat, account, 'read'), true)
  assert.equal(projects.matchesPatAccount(pat, { ...account, serverId: '2' }, 'read'), false)
  assert.equal(projects.matchesPatAccount(pat, { ...account, gameUid: '43' }, 'read'), false)
  assert.equal(projects.matchesPatAccount(pat, { ...account, project: akProject }, 'read'), false)
  assert.equal(projects.matchesPatAccount({ ...pat, payload: { game_uid: '42' } }, account, 'read'), false)
  assert.equal(
    projects.matchesPatAccount(
      { ...pat, payload: { game_uid: '42', server_id: ' ' } },
      { ...account, serverId: '' },
      'read',
    ),
    true,
  )
  assert.equal(projects.matchesPatAccount({ scope: 'endfield-data.read' }, account, 'read'), false)
  assert.equal(
    projects.matchesPatAccount(
      {
        scope: 'gama-data.read',
        payload: { game_uid: '42', server_id: '1', game_name: efProject.name },
      },
      account,
      'read',
    ),
    true,
  )
})

test('Arknights read PATs use the exact skland branch and require a prefixed token', () => {
  const project = projects.inferProject({ scope: 'arknights-data.read' })
  const makeAccount = (gameUid, source) => ({ project, gameUid, source })
  const makeRecord = (game_uid, source) => ({
    id: 1, scope: 'arknights-data.read', expiresInSeconds: 60, token: prefixedToken,
    payload: { game_uid, source },
  })

  for (const source of [undefined, 'web', 'script', 'SKLAND']) {
    const record = makeRecord('42', source)
    assert.equal(projects.toConnections(makeAccount('42', 'skland'), [record]).length, 0)
  }
  const skland = makeRecord('42', 'skland')
  assert.equal(projects.toConnections(makeAccount('42', 'skland'), [skland])[0].scope, 'read')
  assert.equal(projects.toConnections(makeAccount('42', 'skland'), [{...skland, token: 'a'.repeat(64)}]).length, 0)

  const profile = makeAccount('12345_1', 'third_party')
  for (const source of [undefined, 'custom', 'third_party', 'manual']) {
    const record = makeRecord('12345_1', source)
    assert.equal(projects.toConnections(profile, [record])[0].scope, 'read')
  }
  const mixed = { ...makeRecord('42', 'web'), scope: 'arknights-data.read,arknights-data.write' }
  assert.equal(projects.toConnections(makeAccount('42', 'skland'), [mixed])[0].scope, 'write')
  assert.equal(projects.buildPayload(profile).source, 'third_party')
})

test('PAT issuance preserves Endfield server identity and source', () => {
  for (const serverId of ['1', '2', '']) {
    const payload = projects.buildPayload({
      gameUid: '42',
      serverId,
      source: 'skland',
      project: projects.inferProject({ scope: 'endfield-data.read' }),
    })
    assert.equal(payload.game_uid, '42')
    assert.equal(payload.server_id, serverId)
    assert.equal(payload.source, 'skland')
  }
  const akPayload = projects.buildPayload({
    gameUid: '42',
    source: 'skland',
    project: projects.inferProject({ scope: 'arknights-data.read' }),
  })
  assert.equal('server_id' in akPayload, false)
})

test('Endfield account cards retain the server returned by the account API', () => {
  const page = loadPageLogic('ProjectsView', ['commonDataProjects', 'buildAccounts'], {
    getTclUid: () => 'user-uid',
    arknightsIcon: 'ak-icon',
    endfieldIcon: 'ef-icon',
    targetKey,
  })
  const accounts = page.buildAccounts(
    [],
    [
      { roleId: '42', serverId: '1' },
      { roleId: '42', serverId: '2' },
      { roleId: '42', serverId: '' },
    ],
  )
  assert.notEqual(accounts[0].id, accounts[1].id)
  assert.equal(accounts[0].serverId, '1')
  assert.equal(accounts[1].serverId, '2')
  assert.equal(accounts[2].serverId, '')
  assert.equal(accounts[2].subtitle, '服务器 未指定')
  assert.equal(new Set(accounts.map((account) => account.id)).size, 3)
})
