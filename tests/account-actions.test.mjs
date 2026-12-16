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
