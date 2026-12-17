import assert from 'node:assert/strict'
import { createHash, createHmac, webcrypto } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { parse } from '@vue/compiler-sfc'
import { computed, ref } from 'vue'

// Execute the real API modules with deterministic transports; no credentials or live requests.
function loadModule(path, imports) {
  const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText
  const module = { exports: {} }
  vm.runInNewContext(
    source,
    {
      module,
      exports: module.exports,
      URLSearchParams,
      TextEncoder,
      crypto: webcrypto,
      require(name) {
        assert.ok(name in imports, `Unexpected import: ${name}`)
        return imports[name]
      },
    },
    { filename: path },
  )
  return module.exports
}

function setup() {
  const requests = []
  const responses = []
  const transport = async (...args) => {
    requests.push(args)
    assert.ok(responses.length, 'Unexpected request')
    const response = responses.shift()
    if (response instanceof Error) throw response
    return response
  }
  const axios = { get: transport, isAxiosError: () => false }
  const session = { tclRequest: transport, getTclToken: () => 'formal-session' }
  const core = loadModule('../src/api/skland-core.ts', { axios, './user-center/request': session })
  const endfield = loadModule('../src/api/skland-endfield-api.ts', { './skland-core': core })
  const cloud = loadModule('../src/api/user-center/ef-account-api.ts', { './request': session })
  return { requests, responses, core, endfield, cloud }
}

const credential = { cred: 'test-cred', token: 'test-token' }
const ok = (data) => ({ status: 200, data: { code: 0, data } })
const bridgeOk = (data) => ({ code: 200, data })
const role = { roleId: '42', serverId: '1', userId: 'account', nickname: '管理员' }

test('Endfield note and deletion use only the selected role and server under a formal session', async () => {
  const { cloud, requests, responses } = setup()
  const identity = { roleId: '42+a', serverId: '1&b' }
  const account = { ...identity, source: 'skland', note: 'old' }
  const note = '🍊'.repeat(255)
  responses.push(
    bridgeOk({ ...identity, note }),
    bridgeOk({ ...identity, note: null }),
    bridgeOk({ ...identity, serverId: '2', note }),
    bridgeOk(null),
  )
  await assert.rejects(cloud.updateEfNote(account, note + 'a'), /255/)
  assert.equal(await cloud.updateEfNote(account, note), note)
  assert.equal(await cloud.updateEfNote(account, ''), null)
  await assert.rejects(cloud.updateEfNote(account, note), /不一致/)
  await cloud.deleteEfProfile(account)
  assert.equal(requests[0][0].method, 'POST')
  assert.equal(requests[0][0].url, '/user/ef-accounts/note/update')
  assert.deepEqual({ ...requests[0][0].data }, { ...identity, note })
  assert.equal(requests[1][0].data.note, '')
  assert.equal(requests[3][0].method, 'DELETE')
  assert.equal(requests[3][0].url, '/user/ef-accounts/profiles?roleId=42%2Ba&serverId=1%26b')
  assert.ok(requests.every(([config]) => config.token === 'formal-session'))
})

test('credential input must be a cred,token pair and never touches the network', async () => {
  const { core, requests } = setup()
  const pair = core.resolveCredential(' test-cred , test-token ')
  assert.equal(pair.cred, credential.cred)
  assert.equal(pair.token, credential.token)
  assert.throws(() => core.resolveCredential('cred-only'), /cred,token/)
  assert.throws(() => core.resolveCredential(' '), /cred,token/)
  // 砍掉单 cred 入口后，凭证解析是纯函数，不再发起 /auth/refresh 之类的请求
  assert.equal(requests.length, 0)
})

test('bridge and official endpoints judge success by different codes', async () => {
  const { core, endfield, responses } = setup()

  // 桥接（TCL 体系）要求 code === 200：返回森空岛体系的 0 必须判为失败
  responses.push({ code: 0, data: credential })
  await assert.rejects(
    core.getSklandCredentialByOfficialToken('official'),
    (error) => error instanceof core.SklandRequestError && error.code === 0,
  )

  // 官方签名接口要求 code === 0：返回 TCL 体系的 200 必须判为失败
  responses.push(ok({ teenager: { userId: 'account' } }))
  responses.push({ status: 200, data: { code: 200, data: { detail: { base: { roleId: '42' } } } } })
  await assert.rejects(
    endfield.getEndfieldCardDetail(credential, role),
    (error) => error instanceof core.SklandRequestError && error.code === 200,
  )
})

test('credential and QR bridges use public TCL endpoints without session auth', async () => {
  const { core, responses, requests } = setup()
  responses.push(
    bridgeOk(credential),
    bridgeOk({ scanId: 'scan', qrContent: 'qr-content' }),
    bridgeOk({ status: 101 }),
  )
  await core.getSklandCredentialByOfficialToken('official')
  await core.createSklandQrCode()
  await core.checkSklandQrStatus('a+b')
  assert.equal(requests[0][0].url, '/skland/hg/cred-token')
  assert.equal(requests[0][0].data.token, 'official')
  assert.equal(requests[1][0].url, '/skland/qr/create')
  assert.equal(requests[2][0].url, '/skland/qr/check?scanId=a%2Bb')
  // auth: false 表示桥接不携带会话；silent: true 表示失败不弹全局气泡，由页面自行展示
  assert.ok(requests.every(([config]) => config.auth === false))
  assert.ok(requests.every(([config]) => config.silent === true))
})

test('card query and HMAC signature use exactly the same encoded parameter order', async () => {
  const { endfield, responses, requests } = setup()
  const detail = { base: { roleId: '42' }, extraFutureField: { keep: true } }
  responses.push(ok({ teenager: { userId: 'a+b&c' } }), ok({ detail }))
  assert.equal(
    (await endfield.getEndfieldCardDetail(credential, role)).extraFutureField.keep,
    true,
  )
  const [userUrl, { headers: userHeaders }] = requests[0]
  assert.equal(new URL(userUrl).pathname, '/api/v1/user/teenager')
  assert.equal(userHeaders.cred, credential.cred)
  const [url, { headers }] = requests[1]
  const path = '/web/v1/game/endfield/card/detail'
  const query = 'roleId=42&serverId=1&userId=a%2Bb%26c'
  assert.equal(new URL(url).search.slice(1), query)
  const { platform, timestamp, dId, vName } = headers
  const message = `${path}${query}${timestamp}${JSON.stringify({ platform, timestamp, dId, vName })}`
  const hmac = createHmac('sha256', credential.token).update(message).digest('hex')
  assert.equal(headers.sign, createHash('md5').update(hmac).digest('hex'))
  assert.equal(headers.cred, credential.cred)
})

test('card detail prefers the account userId over the binding uid, including numeric IDs', async () => {
  const { endfield, responses, requests } = setup()
  for (const userId of ['account-user', 123456, 0]) {
    responses.push(ok({ teenager: { userId } }), ok({ detail: { base: { roleId: '42' } } }))
    await endfield.getEndfieldCardDetail(credential, { ...role, userId: 'binding-uid' })
    const [url] = requests.at(-1)
    assert.equal(new URL(url).searchParams.get('userId'), String(userId))
  }
})

test('unavailable account userId falls back to the selected binding uid without retrying', async () => {
  const { endfield, responses, requests } = setup()
  const unavailable = [
    new Error('Network error'),
    { status: 200, data: { code: 500, message: 'unavailable' } },
    ...[null, {}, { teenager: {} }, { teenager: { userId: ' ' } }, { teenager: { userId: {} } }].map(ok),
  ]
  for (const response of unavailable) {
    responses.push(response, ok({ detail: { base: { roleId: '42' } } }))
    await endfield.getEndfieldCardDetail(credential, { ...role, userId: 'selected-binding' })
    assert.equal(new URL(requests.at(-1)[0]).searchParams.get('userId'), 'selected-binding')
  }
  assert.equal(requests.length, unavailable.length * 2)
})

test('card detail omits userId only when neither the account nor binding provides one', async () => {
  const { endfield, responses, requests } = setup()
  responses.push(ok({}), ok({ detail: { base: { roleId: '42' } } }))
  await endfield.getEndfieldCardDetail(credential, {
    roleId: '42',
    serverId: '1',
    nickname: '管理员',
  })
  assert.equal(new URL(requests[1][0]).search.slice(1), 'roleId=42&serverId=1')

  responses.push(ok({ teenager: { userId: 'account' } }), ok({ detail: { base: { roleId: '42' } } }))
  await endfield.getEndfieldCardDetail(credential, {
    roleId: '42',
    serverId: '1',
    nickname: '管理员',
  })
  assert.equal(new URL(requests[3][0]).search.slice(1), 'roleId=42&serverId=1&userId=account')
})

test('empty or mismatched card data cannot be imported', async () => {
  const { endfield, responses, requests } = setup()
  for (const detail of [undefined, {}, { base: { roleId: 'someone-else' } }]) {
    responses.push(ok({ teenager: { userId: 'account' } }), ok({ detail }))
    await assert.rejects(endfield.getEndfieldCardDetail(credential, role), /角色|数据/)
  }
  assert.equal(requests.length, 6)
})

test('cloud archives require both identity fields and keep same-role servers separate', async () => {
  const { cloud, responses, requests } = setup()
  for (const serverId of [undefined, null, '', ' ']) {
    await assert.rejects(cloud.saveEfPlayerData({ roleId: '42', serverId, playerData: {} }), /服务器/)
  }
  assert.equal(requests.length, 0)
  responses.push({ data: [role, { ...role, serverId: '2' }, { ...role, serverId: '' }, { ...role, roleId: ' ' }] })
  const accounts = await cloud.listEfAccounts()
  assert.deepEqual(accounts.map((item) => item.serverId), ['1', '2'])
})

test('cloud upload preserves complete player data and uses the formal TCL session', async () => {
  const { cloud, responses, requests } = setup()
  const playerData = { base: { roleId: '42' }, chars: [], extraFutureField: { keep: true } }
  responses.push(
    { data: [] },
    { data: null },
    { data: { roleId: '42', serverId: '1', updateTime: 'now' } },
  )
  await cloud.listEfAccounts()
  assert.equal(await cloud.getEfPlayerData('42+a', '1&b'), null)
  await cloud.saveEfPlayerData({
    roleId: '42', serverId: '1', serverType: 'official', serverName: '官服', nickName: '管理员', playerData,
  })
  assert.equal(requests[0][0].url, '/user/ef-accounts')
  assert.equal(requests[1][0].url, '/user/ef-accounts/player-data?roleId=42%2Ba&serverId=1%26b')
  assert.equal(requests[2][0].url, '/user/ef-accounts/player-data/save')
  assert.equal(requests[2][0].data.serverId, '1')
  assert.equal(requests[2][0].data.serverType, 'official')
  assert.equal(requests[2][0].data.serverName, '官服')
  assert.equal(requests[2][0].data.nickName, '管理员')
  assert.equal(requests[2][0].data.playerData, playerData)
  assert.ok(requests.every(([config]) => config.token === 'formal-session'))
})

test('cloud list keeps complete bindings and skips player data for pool-only profiles', async () => {
  const { cloud, requests, responses } = setup()
  const pool = { roleId: '42', serverId: '1', playerDataImported: false }
  const player = { roleId: '42', serverId: '2', playerDataImported: true }
  responses.push({ data: [pool, player, { roleId: '42', serverId: ' ' }, { serverId: '1' }, null] })
  const accounts = await cloud.listEfAccounts()
  assert.deepEqual(accounts, [pool, player])
  assert.equal(await cloud.loadEfProfileData(pool), null)
  assert.equal(requests.length, 1)
  responses.push({ data: player }, { data: pool })
  assert.equal(await cloud.loadEfProfileData(player), player)
  await assert.rejects(cloud.getEfPlayerData('42', '2'), /角色或服务器/)
  assert.equal(requests[1][0].url, '/user/ef-accounts/player-data?roleId=42&serverId=2')
})

test('cloud write rejects missing server, conflicting snapshots and mismatched responses', async () => {
  const { cloud, requests, responses } = setup()
  const target = { roleId: '42', serverId: '1', playerData: {} }
  await assert.rejects(cloud.saveEfPlayerData({ ...target, serverId: ' ' }), /不完整/)
  for (const playerData of [{ roleId: '43' }, { base: { serverId: 2 } }]) {
    await assert.rejects(cloud.saveEfPlayerData({ ...target, playerData }), /不一致/)
  }
  assert.equal(requests.length, 0)
  responses.push({ data: { roleId: '42', serverId: '3' } })
  await assert.rejects(cloud.saveEfPlayerData(target), /不一致/)
})

test('profile note supports clearing, counts Unicode code points and verifies server identity', async () => {
  const { cloud, requests, responses } = setup()
  const target = { roleId: '42', serverId: '1' }
  const note = '🌱'.repeat(255)
  responses.push({data: {...target, note}}, {data: {...target, note: null}},
    {data: {...target, serverId: '2', note: 'other'}})
  assert.equal(await cloud.updateEfNote(target, note), note)
  assert.equal(await cloud.updateEfNote(target, ''), null)
  assert.equal(requests[0][0].url, '/user/ef-accounts/note/update')
  assert.deepEqual({...requests[1][0].data}, {...target, note: ''})
  await assert.rejects(cloud.updateEfNote(target, note + 'a'), /255/)
  await assert.rejects(cloud.updateEfNote(target, 'test'), /不一致/)
  assert.equal(requests.length, 3)
})

test('profile deletion targets one role/server and only lists matching single-scope PATs', async () => {
  const { cloud, requests, responses } = setup()
  const target = { roleId: '42+a', serverId: '1&b' }
  const payload = { game_uid: target.roleId, server_id: target.serverId }
  for (const scope of ['endfield-data.read', 'endfield-data.write']) {
    assert.equal(cloud.isEfProfilePat({ scope, payload }, target), true)
    assert.equal(cloud.isEfProfilePat({ scope, payload: {...payload, server_id: '2'} }, target), false)
    assert.equal(cloud.isEfProfilePat({ scope, payload: {...payload, game_uid: 'other'} }, target), false)
  }
  for (const scope of ['all', 'gama-data.read', 'endfield-data.read,user.read']) {
    assert.equal(cloud.isEfProfilePat({ scope, payload }, target), false)
  }
  await assert.rejects(cloud.deleteEfProfile({ ...target, serverId: '' }), /不完整/)
  responses.push({ data: null })
  await cloud.deleteEfProfile(target)
  assert.equal(requests.length, 1)
  assert.equal(requests[0][0].method, 'DELETE')
  assert.equal(requests[0][0].url, '/user/ef-accounts/profiles?roleId=42%2Ba&serverId=1%26b')
})

function profileDialog() {
  const source = readFileSync(new URL('../src/components/EndfieldProfileDialog.vue', import.meta.url), 'utf8')
  const script = parse(source).descriptor.scriptSetup.content
  const exports = {}
  const events = []
  let owner = '42'
  const { cloud, requests, responses } = setup()
  const imports = {
    vue: { computed, ref },
    '../api/user-center/ef-account-api': cloud,
    '../api/user-center/request': { getTclUid: () => owner },
    '../api/user-center/pat-api': { listPats: async () => ({ data: [] }) },
    '../utils/message': { createMessage() {} },
  }
  const code = ts.transpileModule(script + '\nexport {open, close, submit, draft, error}', {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, {
    exports,
    require: (name) => imports[name],
    defineEmits: () => (...args) => events.push(args),
    defineExpose() {},
  })
  return { ...exports, events, requests, responses, switchUser: () => { owner = '43' } }
}

test('opening or cancelling the deletion dialog does not delete, confirmation submits once', async () => {
  const dialog = profileDialog()
  dialog.open('delete', role)
  await new Promise(setImmediate)
  dialog.close()
  await dialog.submit()
  assert.equal(dialog.requests.length, 0)
  dialog.open('delete', role)
  await new Promise(setImmediate)
  dialog.responses.push({data: null})
  await Promise.all([dialog.submit(), dialog.submit()])
  assert.equal(dialog.requests.length, 1)
  assert.equal(dialog.requests[0][0].method, 'DELETE')
  assert.equal(dialog.events[0][0], 'deleted')
})

test('changing account during confirmation prevents deletion and note edits use the visible role', async () => {
  const dialog = profileDialog()
  dialog.open('note', { ...role, note: 'original' })
  assert.equal(dialog.draft.value, 'original')
  dialog.draft.value = ''
  dialog.responses.push({data: {...role, note: null}})
  await dialog.submit()
  assert.equal(dialog.events[0][0], 'saved')
  assert.equal(dialog.events[0][2], null)
  dialog.open('delete', role)
  await new Promise(setImmediate)
  dialog.switchUser()
  await dialog.submit()
  assert.match(dialog.error.value, /登录账号已变化/)
  assert.equal(dialog.requests.length, 1)
})
