import { ref, shallowRef } from 'vue'
import type { Router } from 'vue-router'

export function errorText(reason: unknown, fallback = '操作失败，请重试。'): string {
  if (reason && typeof reason === 'object') {
    if ('msg' in reason && typeof reason.msg === 'string' && reason.msg) return reason.msg
    if (reason instanceof Error && reason.message) return reason.message
  }
  return fallback
}

export function useLoad<T>(initial: T, request: () => Promise<T>) {
  const data = shallowRef(initial)
  const loading = ref(false)
  const error = ref('')
  let revision = 0

  async function load(): Promise<void> {
    const current = ++revision
    loading.value = true
    error.value = ''
    try {
      const result = await request()
      if (revision === current) data.value = result
    } catch (reason) {
      if (revision === current) error.value = errorText(reason, '加载失败，请重试。')
    } finally {
      if (revision === current) loading.value = false
    }
  }

  function clear(): void {
    revision++
    loading.value = false
    error.value = ''
    data.value = initial
  }

  return { data, loading, error, load, clear }
}

export function useAction() {
  const busy = ref(false)
  const error = ref('')
  const notice = ref('')

  async function run(task: () => Promise<void>): Promise<void> {
    if (busy.value) return
    busy.value = true
    error.value = ''
    notice.value = ''
    try {
      await task()
    } catch (reason) {
      error.value = errorText(reason)
    } finally {
      busy.value = false
    }
  }

  return { busy, error, notice, run }
}

export function consoleReturnTo(router: Router, candidate: unknown): string | undefined {
  if (typeof candidate !== 'string' || !/^\/console(?:[/?#]|$)/.test(candidate)) return
  const target = router.resolve(candidate)
  if (target.meta.console && !target.params.unmatched && target.name !== 'CONSOLE_LOGIN')
    return candidate
}

export function queryValue(value: unknown): string {
  return typeof value === 'string' ? value : ''
}
