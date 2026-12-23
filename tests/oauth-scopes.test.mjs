import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { loadPageLogic } from './load-page-logic.mjs'
import ts from 'typescript'
import { targetKey } from '../src/types/skland-import.ts'

const patApiSource = readFileSync(new URL('../src/api/user-center/pat-api.ts', import.meta.url), 'utf8')
const clientId = 'this_land_cloud'
const patModule = { exports: {} }
vm.runInNewContext(
  ts.transpileModule(patApiSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { module: patModule, exports: patModule.exports, require: () => ({ TCL_CLIENT_ID: clientId }) },
)
const { matchesGamePat } = patModule.exports
const prefixedToken = `tlc_pat_${'a'.repeat(64)}`

test('其他 PAT 按记录 ID 排除档案已展示项，并响应过期筛选', () => {
  const onlyUnexpired = { value: true }
  const { otherPats } = loadPageLogic('ProjectsView', ['otherPats'], {
    computed: get => ({ get value() { return get() } }),
    onlyUnexpired,
    accountCards: { value: [{ tokenConnections: [{ id: 1 }] }] },
    pats: { value: [1, 2, 3].map(id => ({ id, expiresInSeconds: id === 3 ? 0 : 10 })) },
  })
  assert.deepEqual(otherPats.value.map(p => p.id), [2])
  onlyUnexpired.value = false
  assert.deepEqual(otherPats.value.map(p => p.id), [2, 3])
})

test('签发面板保留同权限的有效记录，核对失败清除旧值并暂停签发', async () => {
  const issuedPats = { value: [] }
  const recordsStatus = { value: 'loading' }
  let data = [1, 2, 3, 4].map(id => ({ id, scope: 'gama-data.read',
    clientId: id === 4 ? 'other' : clientId, expiresInSeconds: id === 3 ? 0 : 10 }))
  const panel = loadPageLogic('../components/GamePatIssuePanel',
    ['loadRecords', 'signGamePat', 'gamePatModes', 'readPats'], {
      computed: get => ({ get value() { return get() } }),
      issuedPats, recordsStatus, signing: { value: null }, revokeTarget: { value: null },
      TCL_CLIENT_ID: clientId, listPats: async () => ({ data }),
    })
  await panel.loadRecords()
  assert.deepEqual(panel.readPats.value.map(p => p.id), [1, 2])
  data = null
  await panel.loadRecords()
  assert.equal(recordsStatus.value, 'failed')
  assert.equal(issuedPats.value.length, 0)
  await panel.signGamePat('read')
  data = []
  await panel.loadRecords()
  assert.equal(recordsStatus.value, 'ready')
})

const projects = loadPageLogic('ProjectsView', [
  'commonDataProjects',
  'commonTokenScopes',
  'splitScopes',
  'matchesPatAccount',
  'buildPayload',
  'toConnections',
  'scopeLabels',
  'scopeLabel',
], { matchesGamePat })

const projectFor = scope => projects.commonDataProjects.find(p => Object.values(p.scopeCodes).includes(scope))

for (const scenario of ['success', 'expired', 'lost response', 'revoke', 'lost revoke', 'wrong server', 'multi-scope', 'list failure']) {
  test(`project reset targets only the confirmed record: ${scenario}`, async () => {
    const scope = 'endfield-data.read'
    const account = { project: projectFor(scope), gameUid: '42', serverId: '2' }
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
        if (scenario === 'lost revoke') throw new Error('timeout')
      },
    })
    if (scenario === 'list failure') await page.loadPats()
    const revoke = scenario === 'revoke' || scenario === 'lost revoke'
    const connection = projects.toConnections(account, records)[1]
    if (scenario === 'multi-scope') assert.equal(connection, undefined)
    else page.requestAction(revoke ? '撤销' : '重置', account, connection)
    await page.confirmAction()
    if (scenario === 'multi-scope') assert.deepEqual(calls, [])
    else if (scenario === 'list failure') assert.deepEqual(calls, ['list'])
    else assert.deepEqual(calls, [[revoke ? 'revoke' : 'reset', 2], 'list'])
    if (scenario === 'expired') assert.match(notice.value, /失效/)
    if (scenario === 'lost response') assert.match(notice.value, /核对/)
    if (scenario === 'lost revoke') assert.match(notice.value, /撤销.*核对/)
    assert.equal(visibleTokenId.value, scenario === 'success' ? 3 : null)
    assert.equal(messages.includes('success'), scenario === 'success' || scenario === 'revoke')
  })
}

test('Endfield deletion removes only the linked server and refreshes profiles and PATs', async () => {
  const first = { roleId: '42', serverId: '1' }
  const second = { roleId: '42', serverId: '2' }
  const accounts = { value: [first, second] }
  const selected = { value: first }
  const pats = { value: [first, second] }
  const route = { query: { ...first, tab: 'data' }, hash: '#detail' }
  const calls = []
  let replaced
  const page = loadPageLogic('EndfieldGameDataView', ['key', 'afterDelete'], {
    accounts, selected, pats, route, archiveQuery: { value: route.query },
    names: { value: new Map() },
    router: { replace: (to) => { replaced = to } },
    isEfProfilePat: (pat, target) => pat.serverId === target.serverId,
    loadAccounts: () => calls.push('accounts'),
    loadPats: () => calls.push('pats'),
  })
  await page.afterDelete(first)
  assert.deepEqual(accounts.value, [second])
  assert.deepEqual(pats.value, [second])
  assert.equal(selected.value, second)
  assert.equal(replaced.hash, '#detail')
  assert.equal(replaced.query.tab, 'data')
  assert.equal(replaced.query.roleId, undefined)
  assert.equal(replaced.query.serverId, undefined)
  assert.deepEqual(calls, ['accounts', 'pats'])
})

test('Endfield access notices reflect explicit, general and combined permissions', () => {
  const { endfieldAccessHint: hint } = patModule.exports
  assert.equal(hint('arknights-data.read'), '')
  assert.match(hint('endfield-data.read', true), /默认使用所选角色.*其他角色/)
  assert.match(hint('gama-data.read'), /最近保存/)
  assert.doesNotMatch(hint('gama-data.read'), /上传/)
  assert.match(hint('endfield-data.write'), /由上传内容决定/)
  assert.doesNotMatch(hint('endfield-data.write'), /读取/)
  for (const scope of ['all', 'gama-data.read, endfield-data.write']) {
    assert.match(hint(scope), /读取.*上传/)
  }
})

test('PATs with renamed scopes map to the correct game, connection and readable label', () => {
  for (const game of ['arknights', 'endfield']) {
    const project = projectFor(`${game}-data.write`)
    assert.equal(project.id, game)
    const account = { project, gameUid: '42', source: 'skland' }
    const makeRecord = (id, scope) => ({
      id, clientId, scope, expiresInSeconds: 60, token: prefixedToken,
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
    const others = [
      makeRecord(3, 'gama-data.read'), makeRecord(4, 'all'),
      { ...records[0], clientId: 'other' },
      makeRecord(5, records[0].scope + ',user.read'),
    ]
    assert.equal(projects.toConnections(account, others).length, 0)
    records[0].payload.game_name = game === 'arknights' ? '明日方舟：终末地' : '明日方舟'
    assert.equal(projects.toConnections(account, records).length, 2)
  }
})

test('game data shortcuts require an exact single-game scope for the active account', () => {
  const pats = {
    value: [
      { clientId, id: 0, scope: 'all', expiresInSeconds: 60, token: prefixedToken,
        payload: { game_uid: '42', source: 'skland' } },
      { clientId, id: 1, scope: 'endfield-data.read', expiresInSeconds: 60, payload: { game_uid: '42' } },
      { clientId, id: 2, scope: 'arknights-data.read', expiresInSeconds: 0, payload: { game_uid: '42' } },
      { clientId, id: 3, scope: 'arknights-data.read', expiresInSeconds: 60, payload: { game_uid: 'other' } },
      { clientId, id: 4, scope: 'arknights-data.read', expiresInSeconds: 60, token: prefixedToken,
        payload: { game_uid: '42', source: 'skland' } },
      { clientId, id: 5, scope: 'arknights-data.write', expiresInSeconds: 60, payload: { game_uid: '42', source: 'skland' } },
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
      matchesGamePat,
      getTclUid: () => 'user-uid',
    },
  )
  assert.equal(gameData.findActiveGameDataToken(gameData.gameDataTokenScopes.read).id, 4)
  assert.equal(gameData.findActiveGameDataToken(gameData.gameDataTokenScopes.write).id, 5)
  pats.value = ['all', 'gama-data.read', 'gama-data.write', 'arknights-data.read,arknights-data.write']
    .map((scope) => ({ clientId, scope, expiresInSeconds: 60, token: prefixedToken,
      payload: { game_uid: '42', source: 'skland' } }))
  assert.equal(gameData.findActiveGameDataToken(gameData.gameDataTokenScopes.read), undefined)
  assert.equal(gameData.findActiveGameDataToken(gameData.gameDataTokenScopes.write), undefined)

  activeSource.value = 'third_party'
  activeAkUid.value = '12345_1'
  pats.value = [
    { clientId, id: 7, scope: 'arknights-data.read', expiresInSeconds: 60, token: prefixedToken,
      payload: { game_uid: '12345_1', source: 'skland' } },
    { clientId, id: 8, scope: 'arknights-data.read', expiresInSeconds: 60, token: prefixedToken,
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
  const efProject = projectFor('endfield-data.read')
  const akProject = projectFor('arknights-data.read')
  const account = { gameUid: '42', serverId: '1', project: efProject, source: 'skland' }
  const pat = {
    clientId, scope: 'endfield-data.read',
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
        clientId, scope: 'gama-data.read',
        payload: { game_uid: '42', server_id: '1', game_name: efProject.name },
      },
      account,
      'read',
    ),
    false,
  )
})

test('Arknights read PATs use the exact skland branch and require a prefixed token', () => {
  const project = projectFor('arknights-data.read')
  const makeAccount = (gameUid, source) => ({ project, gameUid, source })
  const makeRecord = (game_uid, source) => ({
    clientId, id: 1, scope: 'arknights-data.read', expiresInSeconds: 60, token: prefixedToken,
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
  assert.equal(projects.toConnections(makeAccount('42', 'skland'), [mixed]).length, 0)
  const write = { ...makeRecord('42', 'web'), scope: 'arknights-data.write' }
  assert.equal(projects.toConnections(makeAccount('42', 'skland'), [write]).length, 0)
  assert.equal(projects.toConnections(makeAccount('42', 'manual'), [write]).length, 1)
  assert.equal(projects.buildPayload(profile).source, 'third_party')
})

test('PAT issuance preserves Endfield server identity and source', () => {
  for (const serverId of ['1', '2', '']) {
    const payload = projects.buildPayload({
      gameUid: '42',
      serverId,
      source: 'skland',
      project: projectFor('endfield-data.read'),
    })
    assert.equal(payload.game_uid, '42')
    assert.equal(payload.server_id, serverId)
    assert.equal(payload.source, 'skland')
  }
  const akPayload = projects.buildPayload({
    gameUid: '42',
    source: 'skland',
    project: projectFor('arknights-data.read'),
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
