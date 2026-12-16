import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { ref } from 'vue'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'

// Execute real request/page code with in-memory storage and transports only.
function setupRequest(respond = () => null, status = () => 200, msg = 'ok') {
  const storage = new Map([
    ['UC_TOKEN', 'existing-session'],
    ['UC_UID', '42'],
    ['UC_TMP_TOKEN', 'existing-oauth-session'],
    ['uc-theme-mode', 'dark'],
  ])
  const messages = []
  const calls = []
  const axios = async (config) => {
    calls.push(config)
    return { data: { code: status(config), msg, data: respond(config) } }
  }
  const imports = {
    vue: { ref },
    axios,
    '../../utils/message': { createMessage: (msg) => messages.push(msg) },
    '../BASE_URL': { TCL_BASE_URL: 'https://auth.example.test' },
    './client-id': { TCL_CLIENT_ID: 'this_land_cloud' },
  }
  const module = { exports: {} }
  const source = readFileSync(new URL('../src/api/user-center/request.ts', import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    require(name) {
      assert.ok(name in imports, `Unexpected import: ${name}`)
      return imports[name]
    },
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
    },
  })
  return { api: module.exports, storage, calls, messages }
}

test('TCL helpers read and update existing browser sessions without changing storage keys', () => {
  const { api, storage } = setupRequest()
  assert.equal(api.getTclToken(), 'existing-session')
  assert.equal(api.getTclUid(), '42')
  assert.equal(api.getTclTmpToken(), 'existing-oauth-session')
  api.setTclSession('new-session', 99)
  api.setTclTmpToken('new-oauth-session')
  assert.equal(storage.get('UC_TOKEN'), 'new-session')
  assert.equal(storage.get('UC_UID'), '99')
  assert.equal(storage.get('UC_TMP_TOKEN'), 'new-oauth-session')
  assert.equal(storage.size, 4)
  api.clearTclTmpToken()
  assert.equal(api.getTclToken(), 'new-session')
  assert.equal(api.getTclTmpToken(), '')
  api.clearTclSession()
  assert.equal(api.getTclToken(), '')
  assert.equal(api.getTclUid(), '')
  assert.equal(storage.size, 1)
  assert.equal(storage.get('uc-theme-mode'), 'dark')
})

test('ordinary requests ignore temporary sessions and omit cross-origin cookies', async () => {
  const { api, calls } = setupRequest()
  await api.tclRequest({ url: '/oauth2/ticket', token: 'explicit-session' })
  await api.tclRequest({ url: '/user/profile' })
  await api.tclRequest({ url: '/user/email/change' })
  await api.tclRequest({ url: '/auth/login', auth: false })
  await api.tclRequest({ url: '/oauth2/consent', token: '' })
  api.clearTclSession()
  await api.tclRequest({ url: '/user/profile' })
  assert.deepEqual(
    calls.map((call) => call.headers.Authorization),
    [
      'Bearer explicit-session',
      'Bearer existing-session',
      'Bearer existing-session',
      undefined,
      undefined,
      undefined,
    ],
  )
  for (const call of calls) {
    assert.equal(call.headers['TCL-Client-Id'], 'this_land_cloud')
    assert.equal(call.headers['UC-Client-Id'], undefined)
    assert.equal(call.baseURL, 'https://auth.example.test')
    assert.equal(call.withCredentials, false)
  }
})

for (const code of [80001, 80002]) {
  test('formal session ' + code + ' preserves OAuth, blocks writes and never retries', async () => {
    let status = code
    const { api, calls, storage } = setupRequest(undefined, () => status)
    const submit = () => api.tclRequest({ method: 'POST', url: '/user/profile/update' })
    await assert.rejects(submit(), { code })
    assert.equal(api.sessionExpired.value, true)
    assert.equal(api.getTclToken(), '')
    assert.equal(api.getTclUid(), '')
    assert.equal(api.getTclTmpToken(), 'existing-oauth-session')
    storage.set('UC_TOKEN', 'another-session')
    storage.set('UC_UID', '73')
    await assert.rejects(submit(), { code: 80001 })
    assert.equal(calls.length, 1)
    storage.set('UC_TOKEN', 'restored-session')
    storage.set('UC_UID', '42')
    api.syncRestoredSession()
    assert.equal(api.sessionExpired.value, false)
    assert.equal(calls.length, 1)
    status = 200
    await submit()
    assert.equal(calls[1].headers.Authorization, 'Bearer restored-session')
  })
}

test('late failures, public endpoints and OAuth ownership errors cannot expire a formal login', async () => {
  const { api } = setupRequest(undefined, () => 80001)
  const late = api.tclRequest({ url: '/user/profile' })
  api.setTclSession('replacement', 99)
  await assert.rejects(late)
  await assert.rejects(api.tclRequest({ url: '/oauth2/consent', silent: true }))
  await assert.rejects(api.tclRequest({ url: '/auth/login', auth: false, silent: true }))
  assert.equal(api.getTclToken(), 'replacement')
  assert.equal(api.sessionExpired.value, false)
})
