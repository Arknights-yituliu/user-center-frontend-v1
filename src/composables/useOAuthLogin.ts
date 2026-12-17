import { onMounted, ref } from 'vue'
import { useRoute, useRouter, type LocationQuery, type Router } from 'vue-router'
import { TCL_BASE_URL } from '../api/BASE_URL'
import { clearTclTmpToken, getTclToken, setTclTmpToken } from '../api/user-center/request'
import {
  getOAuthTicket,
  getUserProfile,
  type OAuthAuthorizationParams,
  type TclProfileVO,
} from '../api/user-center/user-api'
import { createMessage } from '../utils/message'

const authorizeUrl = new URL('/oauth2/authorize', TCL_BASE_URL)
type OAuthFlow = { params: OAuthAuthorizationParams } | { pendingId: string }

export function hasOAuthQuery(query: LocationQuery) {
  return 'redirect' in query || 'pending_id' in query
}

export function localReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return ''
  if (/[\\\r\n\t]/.test(value)) return ''
  return value
}

/** 只认本环境的授权入口。应用回调是授权参数，交给服务端核验。 */
export function parseOAuthFlow(query: LocationQuery): OAuthFlow | null {
  if ('pending_id' in query) {
    const id = query.pending_id
    if ('redirect' in query || typeof id !== 'string' || !id.trim()) return null
    return { pendingId: id }
  }
  if (typeof query.redirect !== 'string') return null
  let target: URL
  try {
    target = new URL(query.redirect)
  } catch {
    return null
  }
  if (
    target.origin !== authorizeUrl.origin ||
    target.pathname !== authorizeUrl.pathname ||
    target.username ||
    target.password ||
    target.hash
  )
    return null

  const search = target.searchParams
  const clientId = search.get('client_id')
  const redirectUri = search.get('redirect_uri')
  if (search.get('response_type') !== 'code' || !clientId?.trim() || !redirectUri?.trim())
    return null
  const params: OAuthAuthorizationParams = {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
  }
  for (const key of ['scope', 'state', 'code_challenge', 'code_challenge_method'] as const) {
    const value = search.get(key)
    if (value !== null) params[key] = value
  }
  if (Object.keys(params).some((key) => search.getAll(key).length !== 1)) return null
  return { params }
}

/** 旧登录链接转到账号选择页。无效的授权链接不进入普通注册流程。 */
export function oauthLoginRoute(name: unknown, query: LocationQuery) {
  if (typeof name !== 'string' || !hasOAuthQuery(query)) return
  const classic = name.startsWith('CLASSIC_')
  const page = classic ? name.slice('CLASSIC_'.length) : name
  if (page !== 'LOGIN' && page !== 'REGISTER') return
  if (page === 'REGISTER' && !('pending_id' in query) && parseOAuthFlow(query)) return
  return { name: classic ? 'CLASSIC_OAUTH_LOGIN' : 'OAUTH_LOGIN', query, replace: true }
}

export async function continueOAuth(
  flow: OAuthFlow,
  token: string,
  temporary: boolean,
  router: Router,
) {
  if (!token) {
    createMessage({ type: 'error', text: '未获取到登录凭证，请重新登录。' })
    return
  }
  if ('pendingId' in flow) {
    if (temporary) setTclTmpToken(token)
    else clearTclTmpToken()
    await router.replace({ name: 'OAUTH_CONSENT', query: { pending_id: flow.pendingId } })
    return
  }

  const { data } = await getOAuthTicket(token, flow.params)
  if (!data?.ticket) {
    createMessage({ type: 'error', text: '未获取到登录票据，请重新发起授权。' })
    return
  }
  if (temporary && data.requires_consent !== false) setTclTmpToken(token)
  else clearTclTmpToken()
  // 由换票请求的同一组参数重建地址，去掉旧票据和其他无关参数。
  const target = new URL(authorizeUrl.href)
  for (const [key, value] of Object.entries(flow.params)) target.searchParams.set(key, value)
  target.searchParams.set('tcl_ticket', data.ticket)
  window.location.replace(target.href)
}

export function useOAuthLogin() {
  const route = useRoute()
  const router = useRouter()
  const flow = parseOAuthFlow(route.query)
  const token = getTclToken()
  // 确认单补登录必须使用原账号，避免再次选择刚被拒绝的正式会话。
  const pendingId = flow && 'pendingId' in flow ? flow.pendingId : ''
  const checking = ref(Boolean(flow && !pendingId && token))
  const currentAccount = ref<TclProfileVO | null>(null)
  const loginLoading = ref(false)

  onMounted(async () => {
    if (!checking.value) return
    try {
      const { data } = await getUserProfile(true)
      if (data?.uid && token === getTclToken()) currentAccount.value = data
    } catch {
      // 正式会话失效或无法核实时，允许单独登录授权账号。
    } finally {
      checking.value = false
    }
  })

  async function useCurrentAccount() {
    if (!flow || !currentAccount.value || loginLoading.value) return
    if (token !== getTclToken()) {
      currentAccount.value = null
      createMessage({ type: 'warning', text: '当前登录账号已变化，请重新登录授权账号。' })
      return
    }
    loginLoading.value = true
    try {
      await continueOAuth(flow, token, false, router)
    } catch (error) {
      const code = (error as { code?: number })?.code
      if (code === 80001 || code === 80002 || token !== getTclToken()) currentAccount.value = null
    } finally {
      loginLoading.value = false
    }
  }

  return { flow, pendingId, checking, currentAccount, loginLoading, useCurrentAccount }
}
