import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { computed, ref } from 'vue'

const source = readFileSync(
  new URL('../src/composables/useOAuthConsent.ts', import.meta.url),
  'utf8',
)
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

async function openConsent(confirmConsent, initialScopes = ['user.read'], grantedScopes = []) {
  const redirects = []
  let load
  const modules = {
    vue: {
      computed,
      ref,
      onMounted: (callback) => {
        load = callback
      },
    },
    'vue-router': { useRouter: () => ({ replace() {} }) },
    '../api/user-center/request': { clearTclTmpToken() {} },
    '../api/user-center/user-api': {
      getConsentInfo: async () => ({
        data: {
          grantedScopes: grantedScopes.map((code) => ({ code })),
          scopes: initialScopes.map((code) => ({ code })),
          selectableScopes: [{ code: 'user.read' }, { code: 'user.profile' }],
        },
      }),
      confirmConsent,
    },
    '../utils/message': { createMessage() {} },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    require: (name) => modules[name],
    URLSearchParams,
    window: {
      location: { search: '?pending_id=pending-1', replace: (url) => redirects.push(url) },
    },
  })
  const state = module.exports.useOAuthConsent()
  await load()
  return { state, redirects }
}

test('a scope validation error lets the user edit and retry the same confirmation', async () => {
  const submissions = []
  const callback = 'https://app.example.com/callback?code=auth-code'
  const { state, redirects } = await openConsent(async (pendingId, approve, scopes) => {
    submissions.push([pendingId, approve, scopes && Array.from(scopes)])
    if (submissions.length === 1) {
      throw { code: 90003, msg: '存在系统不支持的授权范围' }
    }
    return { data: callback }
  })

  state.toggleScope('user.profile')
  await state.submit(true)
  assert.equal(state.errorMsg.value, '')
  assert.equal(state.submitError.value, '存在系统不支持的授权范围')
  assert.equal(state.isSelected('user.profile'), true)

  state.toggleScope('user.profile')
  await state.submit(true)
  assert.deepEqual(submissions, [
    ['pending-1', true, ['user.read', 'user.profile']],
    ['pending-1', true, undefined],
  ])
  assert.deepEqual(redirects, [callback])
})

test('initial scopes come from the confirmation snapshot and unchanged approval omits scopes', async () => {
  const submissions = []
  const { state } = await openConsent(
    async (_pendingId, _approve, scopes) => {
      submissions.push(scopes)
      return { data: 'https://app.example.com/callback?code=auth-code' }
    },
    ['user.read'],
    ['user.profile'],
  )

  assert.equal(state.isSelected('user.read'), true)
  assert.equal(state.isSelected('user.profile'), false)
  await state.submit(true)
  assert.deepEqual(submissions, [undefined])
})

test('an all default is shown as full selection and narrowing submits the chosen concrete scopes', async () => {
  const submissions = []
  const { state } = await openConsent(
    async (_pendingId, _approve, scopes) => {
      submissions.push(scopes && Array.from(scopes))
      return { data: 'https://app.example.com/callback?code=auth-code' }
    },
    ['all'],
  )

  assert.equal(state.defaultGrantsAll.value, true)
  assert.equal(state.isSelected('user.read'), true)
  assert.equal(state.isSelected('user.profile'), true)
  await state.submit(true)
  state.toggleScope('user.profile')
  await state.submit(true)
  assert.deepEqual(submissions, [undefined, ['user.read']])
})

test('an expired confirmation instructs the user to restart and prevents another submit', async () => {
  let submissions = 0
  const { state } = await openConsent(async () => {
    submissions += 1
    throw { code: 90011 }
  })

  await state.submit(true)
  assert.match(state.errorMsg.value, /返回发起登录的网站重新授权/)
  assert.equal(state.submitError.value, '')
  await state.submit(true)
  assert.equal(submissions, 1)
})
