import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { clearTclTmpToken, getTclTmpToken, getTclToken } from '../api/user-center/request'
import { confirmConsent, getConsentInfo, type ConsentInfoVO } from '../api/user-center/user-api'
import { createMessage } from '../utils/message'

const CONSENT_EXPIRED = '授权确认单已失效，请返回发起登录的网站重新授权。'

function readConsentError(error: unknown) {
  if (typeof error !== 'object' || error === null) return {}
  return {
    code: 'code' in error ? error.code : undefined,
    msg: 'msg' in error && typeof error.msg === 'string' ? error.msg : undefined,
  }
}

export function useOAuthConsent() {
  const router = useRouter()
  const pendingId = new URLSearchParams(window.location.search).get('pending_id') || ''
  // 预览和提交使用同一会话，防止其他标签页切换账号后改变确认身份。
  const temporary = getTclTmpToken()
  const token = temporary || getTclToken()
  function clearTemporary() {
    if (temporary && temporary === getTclTmpToken()) clearTclTmpToken()
  }
  const consentInfo = ref<ConsentInfoVO | null>(null)
  const loading = ref(true)
  const submitting = ref(false)
  const errorMsg = ref('')
  const submitError = ref('')
  let initialSelection = new Set<string>()
  const selectedScopes = ref(new Set<string>())

  const selectableScopes = computed(() => consentInfo.value?.selectableScopes ?? [])
  const defaultGrantsAll = computed(
    () => consentInfo.value?.scopes.some((item) => item.code === 'all') ?? false,
  )
  const grantedCodes = computed(
    () => new Set((consentInfo.value?.grantedScopes ?? []).map((item) => item.code)),
  )
  const onlyOneSelected = computed(() => selectedScopes.value.size <= 1)

  function isSelected(code: string): boolean {
    return selectedScopes.value.has(code)
  }

  function toggleScope(code: string): void {
    if (submitting.value) return
    if (isSelected(code)) {
      if (onlyOneSelected.value) {
        createMessage({
          text: '至少保留一项权限。若要全部取消，请撤销对该应用的授权。',
          type: 'warning',
        })
        return
      }
      selectedScopes.value.delete(code)
    } else {
      selectedScopes.value.add(code)
    }
    submitError.value = ''
  }

  function redirectToLogin(): void {
    createMessage({ text: '请先登录后再确认授权', type: 'warning' })
    clearTemporary()
    void router.replace({ name: 'OAUTH_LOGIN', query: { pending_id: pendingId } })
  }

  async function loadConsentInfo(): Promise<void> {
    try {
      if (!pendingId) {
        errorMsg.value = '缺少授权确认单参数，请从第三方网站重新发起登录'
        return
      }
      const { data } = await getConsentInfo(pendingId, token)
      consentInfo.value = data
      const base = new Set(data.scopes.map((item) => item.code))
      initialSelection = new Set(
        selectableScopes.value
          .filter((item) => defaultGrantsAll.value || base.has(item.code))
          .map((item) => item.code),
      )
      selectedScopes.value = new Set(initialSelection)
    } catch (error) {
      const { code, msg } = readConsentError(error)
      if (code === 80001 || code === 80002) {
        redirectToLogin()
        return
      }
      if (code === 90011) clearTemporary()
      errorMsg.value = code === 90011 ? CONSENT_EXPIRED : msg || '无法加载授权信息，请稍后重试。'
    } finally {
      loading.value = false
    }
  }

  async function submit(approve: boolean): Promise<void> {
    if (submitting.value || errorMsg.value) return
    if (approve && selectedScopes.value.size === 0) {
      submitError.value = '请至少勾选一项权限。'
      return
    }
    const changed =
      selectedScopes.value.size !== initialSelection.size ||
      [...selectedScopes.value].some((code) => !initialSelection.has(code))
    const scopes =
      approve && changed
        ? selectableScopes.value.filter((item) => isSelected(item.code)).map((item) => item.code)
        : undefined
    submitting.value = true
    submitError.value = ''
    try {
      const { data: redirectUrl } = await confirmConsent(pendingId, approve, token, scopes)
      if (redirectUrl) {
        clearTemporary()
        window.location.replace(redirectUrl)
        return
      }
      submitError.value = '未获取到回跳地址。'
    } catch (error) {
      const { code, msg } = readConsentError(error)
      if (code === 90011) {
        clearTemporary()
        errorMsg.value = CONSENT_EXPIRED
      } else if (code === 80001 || code === 80002) {
        redirectToLogin()
      } else {
        submitError.value = msg || '授权提交失败，请稍后重试。'
      }
    } finally {
      submitting.value = false
    }
  }

  function cancel(): void {
    clearTemporary()
    if (window.history.length > 1) {
      window.history.back()
    } else {
      void router.replace({ name: 'LOGIN' })
    }
  }

  onMounted(loadConsentInfo)

  return {
    consentInfo,
    loading,
    submitting,
    errorMsg,
    submitError,
    selectedScopes,
    selectableScopes,
    defaultGrantsAll,
    grantedCodes,
    onlyOneSelected,
    isSelected,
    toggleScope,
    submit,
    cancel,
  }
}
