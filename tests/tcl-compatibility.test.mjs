import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { ref, watch, effectScope, onScopeDispose } from 'vue'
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
  axios.isAxiosError = (error) => error?.isAxiosError === true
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

const base = 'https://auth.example.test'
const params = {
  response_type: 'code',
  client_id: 'existing-app',
  redirect_uri: 'https://app.example.test/callback?a=1&b=2',
  scope: 'user.read user.profile',
  state: 'a+&=中 文',
  code_challenge: 'keep-pkce',
  code_challenge_method: 'S256',
}
const redirect =
  base +
  '/oauth2/authorize?' +
  new URLSearchParams(params) +
  '&uc_ticket=old&uc_ticket=older&tcl_ticket=stale&unknown=unused'

function setupOAuth(query = { redirect }, requiresConsent = true, status, devices = []) {
  const { api, storage, calls, messages: requestMessages } = setupRequest(({ url }) => {
    if (url === '/user/sessions') return devices
    if (url === '/user/profile') return { nickname: 'Current', uid: 42 }
    if (url === '/oauth2/ticket')
      return { ticket: 'fresh-ticket', requires_consent: requiresConsent }
    return { token: 'new-session', uid: 100 }
  }, status)
  const destinations = []
  const messages = []
  const router = { replace: (to) => destinations.push(to) }
  let mounted
  const imports = {
    vue: {
      ref,
      watch,
      onScopeDispose: fn => onScopeDispose(fn, true),
      onMounted: (fn) => {
        mounted = fn
      },
    },
    'vue-router': { useRoute: () => ({ query }), useRouter: () => router },
    '../api/BASE_URL': { TCL_BASE_URL: base },
    './request': api,
    '../api/user-center/request': api,
    '../../api/user-center/request': api,
    '../utils/message': { createMessage: (msg) => messages.push(msg) },
    '../../utils/message': { createMessage: (msg) => messages.push(msg) },
  }
  function load(file, expose = '') {
    const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
    const script = file.endsWith('.vue') ? parse(source).descriptor.scriptSetup.content : source
    const compiled = ts.transpileModule(script + expose, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText
    const exports = {}
    vm.runInNewContext(compiled, {
      exports,
      URL,
      setTimeout,
      clearTimeout,
      defineOptions() {},
      require: (name) => {
        if (name.endsWith('.scss')) return {}
        assert.ok(name in imports, name)
        return imports[name]
      },
      window: { location: { replace: router.replace } },
    })
    return exports
  }
  const user = load('api/user-center/user-api.ts')
  imports['../api/user-center/user-api'] = user
  imports['../../api/user-center/user-api'] = user
  const oauth = load('composables/useOAuthLogin.ts')
  imports['../../composables/useOAuthLogin'] = oauth
  imports['../../composables/useCodeCountdown'] = load('composables/useCodeCountdown.ts')
  return {
    api,
    storage,
    calls,
    destinations,
    messages,
    requestMessages,
    user,
    oauth,
    load,
    router,
    mount: () => mounted(),
  }
}

test('logout only ends the original formal session, including when another tab signs in', async () => {
  const { user, api, calls } = setupOAuth()
  const logout = user.logoutTclSession()
  api.setTclSession('replacement', 53)
  await logout
  assert.equal(api.getTclToken(), 'replacement')
  assert.equal(calls[0].headers.Authorization, 'Bearer existing-session')
  assert.equal(calls[0].url, '/auth/logout')
  await user.logoutTclSession()
  await user.logoutTclSession()
  assert.equal(calls.length, 2)
  assert.equal(api.getTclTmpToken(), 'existing-oauth-session')
})

test('invalid, ambiguous and wrong-environment authorization links do not initiate requests', async () => {
  const { oauth, calls } = setupOAuth()
  for (const value of [
    '',
    'invalid',
    redirect.replace('https:', 'http:'),
    redirect.replace(base, base + '.other.test'),
    redirect.replace('https://', 'https://user@'),
    redirect.replace('authorize', 'authorize/extra'),
    redirect.replace('response_type=code', 'response_type=token'),
    redirect + '#fragment',
    redirect + '&state=second',
    redirect.replace('client_id=', 'other='),
    [redirect, redirect],
  ]) {
    assert.equal(oauth.parseOAuthFlow({ redirect: value }), null)
    assert.equal(oauth.oauthLoginRoute('REGISTER', { redirect: value }).name, 'OAUTH_LOGIN')
  }
  assert.equal(oauth.parseOAuthFlow({ redirect, pending_id: 'id' }), null)
  assert.equal(oauth.localReturnTo('/account?tab=me'), '/account?tab=me')
  for (const path of ['//other.test', '/\\other.test', '/\t/other.test', 'https://other.test']) {
    assert.equal(oauth.localReturnTo(path), '')
  }
  assert.equal(calls.length, 0)
})

test('existing account is displayed before explicit selection and cannot change silently', async () => {
  const { oauth, api, calls, mount, destinations } = setupOAuth()
  const state = oauth.useOAuthLogin()
  await mount()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/user/profile')
  assert.equal(state.currentAccount.value.uid, 42)
  api.setTclSession('different', 99)
  await state.useCurrentAccount()
  assert.equal(destinations.length, 0)
  assert.equal(calls.length, 1)
})

test('explicitly continuing with the formal account clears stale OAuth state', async () => {
  const { oauth, api, calls, mount } = setupOAuth()
  const state = oauth.useOAuthLogin()
  await mount()
  await state.useCurrentAccount()
  assert.equal(calls[1].headers.Authorization, 'Bearer existing-session')
  assert.equal(api.getTclTmpToken(), '')
  assert.equal(api.getTclToken(), 'existing-session')
})

test('temporary session is not retained when consent is unnecessary', async () => {
  const { oauth, api, router } = setupOAuth({ redirect }, false)
  await oauth.continueOAuth(oauth.parseOAuthFlow({ redirect }), 'new', true, router)
  assert.equal(api.getTclTmpToken(), '')
  assert.equal(api.getTclToken(), 'existing-session')
})

test('pending consent resumes internally without a ticket', async () => {
  const query = { pending_id: 'pending-1' }
  const { oauth, router, calls, destinations, api, mount } = setupOAuth(query)
  const { flow, currentAccount, useCurrentAccount } = oauth.useOAuthLogin()
  await mount()
  assert.equal(currentAccount.value, null)
  await useCurrentAccount()
  assert.equal(oauth.oauthLoginRoute('REGISTER', query).name, 'OAUTH_LOGIN')
  assert.equal(oauth.oauthLoginRoute('CLASSIC_REGISTER', query).name, 'CLASSIC_OAUTH_LOGIN')
  await oauth.continueOAuth(flow, 'temporary', true, router)
  assert.equal(calls.length, 0)
  assert.equal(api.getTclTmpToken(), 'temporary')
  assert.deepEqual(JSON.parse(JSON.stringify(destinations)), [
    { name: 'OAUTH_CONSENT', query: { pending_id: 'pending-1' } },
  ])
})

test('recovery validates the account and six digits, and associates cooldown with the recipient', () => {
  const { load } = setupOAuth()
  const scope = effectScope()
  try {
    const page = scope.run(() => load('pages/account/retrieve.vue',
      '\nexport {inputContent,currentStepper,nextStep,sent,codeCountdown}'))
    const form = page.inputContent.value
    page.nextStep()
    assert.equal(page.currentStepper.value, 'sendCode')
    form.account = 'first'
    page.sent('first')
    form.code = '12345'
    page.nextStep()
    assert.equal(page.currentStepper.value, 'sendCode')
    form.account = 'second'
    assert.equal(form.code, '')
    assert.equal(page.codeCountdown.value, 0)
    form.account = 'first'
    assert.ok(page.codeCountdown.value > 0)
    form.code = '012345'
    page.nextStep()
    assert.equal(page.currentStepper.value, 'resetPassword')
  } finally { scope.stop() }
})

for (const folder of ['pages', 'classic-pages']) {
  test(folder + ' legacy login links require explicit OAuth account selection', () => {
    const { oauth } = setupOAuth()
    const prefix = folder === 'pages' ? '' : 'CLASSIC_'
    assert.equal(oauth.oauthLoginRoute(prefix + 'LOGIN', { redirect }).name, prefix + 'OAUTH_LOGIN')
    assert.equal(oauth.oauthLoginRoute(prefix + 'LOGIN', { returnTo: '/account' }), undefined)
  })

  for (const page of ['oauth-login', 'register']) {
    test(
      folder + '/' + page + ' uses a temporary login and binds the ticket to the same parameters',
      async () => {
        const { api, calls, destinations, load, mount } = setupOAuth()
        const register = page === 'register'
        const script = load(
          folder + '/account/' + page + '.vue',
          register
            ? '\nexport {inputContent,toRegister}'
            : '\nexport {inputContent,toLogin,currentAccount}',
        )
        Object.assign(script.inputContent.value, {
          account: 'example',
          email: 'example@example.test',
          verificationCode: '123456',
          userName: 'example',
          password: 'example1',
          confirmPassword: 'example1',
        })
        if (register) await script.toRegister()
        else {
          await mount()
          script.currentAccount.value = null
          await script.toLogin()
        }
        const auth = calls.at(-2)
        assert.equal(auth.url, register ? '/auth/register' : '/auth/login')
        assert.equal(auth.data.oauthTemporary, true)
        assert.equal(auth.headers.Authorization, undefined)
        const ticket = calls.at(-1)
        assert.equal(ticket.url, '/oauth2/ticket')
        assert.equal(ticket.headers.Authorization, 'Bearer new-session')
        assert.deepEqual({ ...ticket.data }, params)
        assert.equal(api.getTclToken(), 'existing-session')
        assert.equal(api.getTclTmpToken(), 'new-session')
        assert.equal(destinations.length, 1)
        const url = new URL(destinations[0])
        assert.equal(url.origin + url.pathname, base + '/oauth2/authorize')
        assert.deepEqual(Object.fromEntries(url.searchParams), {
          ...params,
          tcl_ticket: 'fresh-ticket',
        })
        assert.deepEqual(url.searchParams.getAll('tcl_ticket'), ['fresh-ticket'])
      },
    )
  }
}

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

test('HTTP 401 expires only the matching formal session and never repeats a write', async () => {
  const { api, calls } = setupRequest(() => {
    throw { isAxiosError: true, response: { status: 401 } }
  })
  await assert.rejects(api.tclRequest({ url: '/oauth2/consent', token: 'temporary' }))
  await assert.rejects(api.tclRequest({ url: '/user/profile', baseUrl: 'https://other.example.test' }))
  assert.equal(api.getTclToken(), 'existing-session')
  await assert.rejects(api.tclRequest({ method: 'POST', url: '/user/profile/update' }))
  assert.equal(api.sessionExpired.value, true)
  assert.equal(api.getTclToken(), '')
  assert.equal(api.getTclTmpToken(), 'existing-oauth-session')
  assert.equal(calls.length, 3)
})

test('an expired ticket request only signs out the session used for the ticket', async () => {
  const { api } = setupRequest(undefined, () => 80002)
  await assert.rejects(api.tclRequest({ url: '/oauth2/ticket', token: 'temporary' }))
  assert.equal(api.getTclToken(), 'existing-session')
  await assert.rejects(api.tclRequest({ url: '/oauth2/ticket', token: api.getTclToken() }))
  assert.equal(api.sessionExpired.value, true)
  assert.equal(api.getTclToken(), '')
})

test('expired logout is silent and preserves the temporary session', async () => {
  const { user, api, requestMessages, calls } = setupOAuth({}, false, () => 80001)
  await user.logoutTclSession()
  assert.equal(api.getTclToken(), '')
  assert.equal(api.sessionExpired.value, false)
  assert.equal(calls.length, 1)
  assert.equal(api.getTclTmpToken(), 'existing-oauth-session')
  assert.equal(requestMessages.length, 0)
})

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

test('reset checks the formal session without assuming it belongs to the reset account', async () => {
  for (const valid of [true, false]) {
    const { user, api, calls } = setupOAuth({}, false, ({ url }) =>
      url === '/user/profile' && !valid ? 80002 : 200,
    )
    await user.resetPassword('example', '123456', 'example1')
    assert.deepEqual(
      calls.map((call) => call.url),
      ['/auth/reset-password', '/user/profile'],
    )
    assert.equal(calls[0].headers.Authorization, undefined)
    assert.equal(calls[1].headers.Authorization, 'Bearer existing-session')
    assert.equal(api.sessionExpired.value, !valid)
  }
})

test('email management uses email verification and the old address has a separate endpoint', async () => {
  const { user, calls } = setupOAuth()
  await user.sendEmailCode('new@example.test', 'email')
  await user.sendChangeEmailCode()
  assert.equal(calls[0].data.usage, 'email')
  assert.equal(calls[1].url, '/user/email/send-change-code')
  assert.equal(calls[1].headers.Authorization, 'Bearer existing-session')
  for (const name of [
    'components/AccountEmailDialog',
    'classic-pages/account/bind-email',
    'console/pages/AccountPage',
  ]) {
    const source = readFileSync(new URL('../src/' + name + '.vue', import.meta.url), 'utf8')
    assert.match(source, /await sendEmailCode\([^,]+, ['"]email['"]\)/)
    assert.match(source, /await sendChangeEmailCode\(\)/)
  }
})

test('only password recovery maps missing and unbound accounts to the same error', async () => {
  for (const code of [20001, 20006]) {
    const { api, messages } = setupRequest(undefined, () => code)
    for (const url of ['/auth/reset-code', '/auth/reset-password']) {
      await assert.rejects(api.tclRequest({ url, auth: false }), { code: 20001, msg: '账号不存在' })
      assert.equal(messages.at(-1).text, '账号不存在')
    }
    await assert.rejects(api.tclRequest({ url: '/user/account/send-delete-code' }), { code })
    assert.equal(messages.at(-1).text, 'ok')
  }
})

test('password errors are identical across formal and temporary logins without masking lockouts', async () => {
  for (const code of [20001, 20002, 30004, 30005]) {
    const { api, messages } = setupRequest(undefined, () => code)
    for (const oauthTemporary of [true, false]) {
      const expected =
        code === 20001 || code === 20002
          ? { code: 20002, msg: '账号或密码错误' }
          : { code, msg: 'ok' }
      await assert.rejects(
        api.tclRequest({
          url: '/auth/login',
          data: { accountType: 'password', oauthTemporary },
          auth: false,
        }),
        expected,
      )
      assert.equal(messages.at(-1).text, expected.msg)
    }
    await assert.rejects(
      api.tclRequest({
        url: '/auth/login',
        data: { accountType: 'email' },
        auth: false,
      }),
      { code, msg: 'ok' },
    )
    await assert.rejects(api.tclRequest({ url: '/user/password' }), { code, msg: 'ok' })
  }
})

test('registration code requests preserve the registered email message', async () => {
  const msg = '该邮箱已被注册'
  const { api, messages } = setupRequest(undefined, () => 20003, msg)
  await assert.rejects(
    api.tclRequest({ url: '/auth/send-code', auth: false, data: { usage: 'register' } }),
    { code: 20003, msg },
  )
  assert.equal(messages.at(-1).text, msg)
})

test('rate limits show server wait times without retrying or invalidating the session', async () => {
  for (const [url, code, seconds] of [
    ['/auth/send-code', 30003, 11],
    ['/auth/reset-code', 30003, 59],
    ['/user/email/send-change-code', 30003, 1],
    ['/auth/login', 30004, 143],
    ['/auth/login', 30005, 8],
    ['/auth/register', 30005, 1935],
  ]) {
    const { api, messages, calls } = setupRequest(
      () => ({ retryAfterSeconds: seconds }),
      () => code,
    )
    await assert.rejects(api.tclRequest({ url, method: 'POST' }), (error) => {
      assert.equal(error.code, code)
      assert.equal(error.data.retryAfterSeconds, seconds)
      assert.equal(error.msg, messages[0].text)
      assert.ok(error.msg.endsWith('请在 ' + seconds + ' 秒后重试。'))
      return true
    })
    assert.equal(messages.length, 1)
    assert.equal(calls.length, 1)
    assert.equal(api.getTclToken(), 'existing-session')
  }
})

test('old responses or unavailable TTL keep the original hint', async () => {
  for (const seconds of [undefined, null, -1, 0, '30', 1.5]) {
    const { api, messages } = setupRequest(
      () => ({ retryAfterSeconds: seconds }),
      () => 30003,
      '请稍后再试',
    )
    await assert.rejects(api.tclRequest({ url: '/auth/send-code' }), {
      code: 30003,
      msg: '请稍后再试',
    })
    assert.equal(messages.at(-1).text, '请稍后再试')
  }
})

test('password change and permanent deletion clear only the matching formal session after success', async () => {
  for (const action of ['password', 'delete']) {
    const invoke = user => action === 'password' ? user.changePassword('old','newpass') : user.deleteAccount('123456')
    const { user, api, calls } = setupOAuth()
    if (action === 'delete') {
      await user.sendDeleteAccountCode()
      assert.equal(calls[0].url, '/user/account/send-delete-code')
      assert.equal(calls[0].data, null)
      assert.equal(calls[0].headers.Authorization, 'Bearer existing-session')
    }
    assert.equal(await invoke(user), true)
    const last = calls.at(-1)
    assert.equal(last.method, 'POST')
    assert.equal(last.url, action === 'password' ? '/user/password' : '/user/account/delete')
    assert.deepEqual({...last.data}, action === 'password' ? { oldPassword:'old', newPassword:'newpass' } : { code:'123456' })
    assert.equal(api.getTclToken(), '')
    assert.equal(api.getTclTmpToken(), 'existing-oauth-session')
    const other = setupOAuth()
    const pending = invoke(other.user)
    other.api.setTclSession('changed', 43)
    assert.equal(await pending, false)
    assert.equal(other.api.getTclToken(), 'changed')
    const rejected = setupOAuth(undefined, true, () => 10001)
    await assert.rejects(invoke(rejected.user))
    assert.equal(rejected.api.getTclToken(), 'existing-session')
  }
})

test('login device management accepts only the new public identifiers and protects the current device', async () => {
  const current = { sessionId:'sid_' + 'a'.repeat(64), current:true,clientId:'web' }
  const other = { sessionId:'sid_' + 'b'.repeat(64), current:false,clientId:'other' }
  const { user, calls } = setupOAuth(undefined, true, undefined, [other,current])
  const devices = await user.listLoginDevices()
  assert.equal(devices[0].sessionId, current.sessionId)
  await assert.rejects(user.kickLoginDevice(devices[0]))
  await assert.rejects(user.kickLoginDevice({ sessionId:'old-session',current:false }))
  await user.kickLoginDevice(devices[1])
  assert.deepEqual(calls.map(call => call.url), ['/user/sessions','/user/sessions/' + other.sessionId + '/kick'])
  assert.equal(calls[1].method, 'POST')
  const old = setupOAuth(undefined,true,undefined,[{token:'legacy'}])
  await assert.rejects(old.user.listLoginDevices())
})
