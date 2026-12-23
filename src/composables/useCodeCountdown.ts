import { onScopeDispose, ref, watch } from 'vue'

export function useCodeCountdown(target: () => string, clearCode: () => void) {
  const deadlines = new Map<string, number>()
  const codeCountdown = ref(0)
  let timer: ReturnType<typeof setTimeout> | undefined

  function update() {
    clearTimeout(timer)
    const deadline = deadlines.get(target().trim()) ?? 0
    codeCountdown.value = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
    if (codeCountdown.value) timer = setTimeout(update, 1000)
  }
  function sent(address: string) {
    deadlines.set(address.trim(), Date.now() + 60000)
    update()
  }
  watch(target, () => {
    clearCode()
    update()
  }, { flush: 'sync' })
  onScopeDispose(() => clearTimeout(timer))
  return { codeCountdown, sent }
}
