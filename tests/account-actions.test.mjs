import assert from 'node:assert/strict'
import test from 'node:test'
import { loadPageLogic } from './load-page-logic.mjs'

const ref = value => ({ value })
function dialog(name, names, state) {
  const calls = []
  const config = {
    props: { uid: 42, email: 'masked' }, getTclUid: () => '42',
    open: ref(true), accountIdentity: ref({}), createMessage: () => {},
    router: { replace: async route => calls.push(route.name) },
    ...state,
  }
  const page = loadPageLogic('../components/Account' + name + 'Dialog', names, config)
  return { ...config, ...page, calls }
}

test('deletion requires email, matching account, specific code and explicit consent, never retries', async () => {
  let attempts = 0
  const p = dialog('Deletion', ['canSubmit','submit'], {
    code: ref('123456'), acknowledged: ref(false), sending: ref(false), deleting: ref(false),
    deleteAccount: async code => { attempts++; assert.equal(code,'123456'); if (attempts === 1) throw Error('expired'); return true },
  })
  await p.submit()
  p.acknowledged.value = true
  p.code.value = '123'
  await p.submit()
  p.code.value = '123456'
  p.props.uid = 43
  await p.submit()
  p.props.uid = 42
  p.props.email = null
  await p.submit()
  assert.equal(attempts, 0)
  p.props.email = 'masked'
  await p.submit()
  assert.equal(attempts, 1)
  assert.equal(p.acknowledged.value, false)
  assert.equal(p.open.value, true)
  p.acknowledged.value = true
  await Promise.all([p.submit(),p.submit()])
  assert.equal(attempts, 2)
  assert.equal(p.accountIdentity.value, null)
  assert.deepEqual(p.calls,['LOGIN'])
})

test('password mismatch blocks requests, successful change returns to login', async () => {
  const sent = []
  const p = dialog('Password',['submit'],{
    saving:ref(false), error:ref(''), current:ref('old'),password:ref('newpass'),confirmation:ref('wrong'),
    changePassword:async (...args) => { sent.push(args); return true },
  })
  await p.submit()
  assert.equal(sent.length,0)
  p.confirmation.value = 'newpass'
  await Promise.all([p.submit(),p.submit()])
  assert.deepEqual(sent,[['old','newpass']])
  assert.deepEqual(p.calls,['LOGIN'])
})

test('kicking another device refreshes the list once and cannot target the current device', async () => {
  const sent = []
  const p = dialog('Devices',['kick'],{
    kicking:ref(false),pending:ref({current:true}),
    kickLoginDevice:async target => sent.push(target.sessionId),
    refresh:async () => sent.push('refresh'),
  })
  await p.kick()
  assert.equal(sent.length,0)
  p.pending.value = {current:false,sessionId:'other'}
  await Promise.all([p.kick(),p.kick()])
  assert.deepEqual(sent,['other','refresh'])
})
