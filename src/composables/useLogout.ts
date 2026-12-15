import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { logoutTclSession } from '../api/user-center/user-api'

// 导航栏和个人中心可同时触发退出，共用一次提交状态。
const loggingOut = ref(false)

export function useLogout() {
  const router = useRouter()
  async function handleLogout() {
    if (loggingOut.value) return
    loggingOut.value = true
    try {
      await logoutTclSession()
      await router.replace({ name: 'LOGIN' })
    } finally {
      loggingOut.value = false
    }
  }
  return { loggingOut, handleLogout }
}
