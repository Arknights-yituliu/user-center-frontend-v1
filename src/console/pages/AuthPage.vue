<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { setTclSession } from '../../api/user-center/request'
import {
  login,
  register,
  resetPassword,
  sendEmailCode,
  sendResetCode,
} from '../../api/user-center/user-api'
import { consoleReturnTo, useAction } from '../state'

const props = defineProps<{ mode: 'login' | 'register' | 'reset' }>()
const route = useRoute()
const router = useRouter()
const returnTo = computed(() => consoleReturnTo(router, route.query.returnTo))
const linkQuery = computed(() => ({ returnTo: returnTo.value }))
const loginMethod = ref<'password' | 'email'>('password')
const account = ref('')
const email = ref('')
const nickname = ref('')
const password = ref('')
const confirmation = ref('')
const code = ref('')
const remaining = ref(0)
const form = useAction()
const sendCode = useAction()
const { busy, error } = form
const codeRequired = computed(() => props.mode !== 'login' || loginMethod.value === 'email')
let timer: ReturnType<typeof setInterval> | undefined
onUnmounted(() => clearInterval(timer))

async function requestCode(): Promise<void> {
  await sendCode.run(async () => {
    if (props.mode === 'reset') {
      if (!account.value.trim()) throw new Error('请输入用户名或绑定邮箱。')
      await sendResetCode(account.value.trim())
    } else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()))
        throw new Error('请输入有效的邮箱。')
      await sendEmailCode(email.value.trim(), props.mode === 'login' ? 'login' : 'register')
    }
    sendCode.notice.value = '验证码已发送。'
    remaining.value = 60
    timer = setInterval(() => {
      if (--remaining.value <= 0) clearInterval(timer)
    }, 1000)
  })
}

async function submit(): Promise<void> {
  await form.run(async () => {
    const user = account.value.trim()
    const address = email.value.trim()
    if (props.mode === 'register' && !/^[A-Za-z0-9_]{3,20}$/.test(user))
      throw new Error('用户名需为 3–20 位字母、数字或下划线。')
    if (props.mode !== 'login') {
      if (!/^[A-Za-z0-9@_]{6,32}$/.test(password.value))
        throw new Error('密码需为 6–32 位，仅允许字母、数字、@ 和下划线。')
      if (password.value !== confirmation.value) throw new Error('两次密码输入不一致。')
    }
    if (props.mode === 'reset') {
      await resetPassword(user, code.value.trim(), password.value)
      await router.replace({ name: 'CONSOLE_LOGIN', query: linkQuery.value })
      return
    }
    const response =
      props.mode === 'register'
        ? await register({
            registerType: 'password',
            userName: user,
            email: address,
            verificationCode: code.value.trim(),
            password: password.value,
            nickname: nickname.value.trim() || undefined,
          })
        : loginMethod.value === 'email'
          ? await login({
              accountType: 'email',
              email: address,
              verificationCode: code.value.trim(),
            })
          : await login({
              accountType: 'password',
              ...(user.includes('@') ? { email: user } : { userName: user }),
              password: password.value,
            })
    if (!response.data?.token) throw new Error('服务端未返回登录会话。')
    setTclSession(response.data.token, response.data.uid)
    await router.replace(returnTo.value ?? '/console')
  })
}
</script>

<template>
  <section class="cc-card auth-panel">
    <div v-if="mode === 'login'" class="cc-tabs" aria-label="登录方式">
      <button
        type="button"
        :aria-pressed="loginMethod === 'password'"
        :disabled="busy"
        @click="loginMethod = 'password'"
      >
        密码登录
      </button>
      <button
        type="button"
        :aria-pressed="loginMethod === 'email'"
        :disabled="busy"
        @click="loginMethod = 'email'"
      >
        邮箱验证码登录
      </button>
    </div>
    <form class="cc-card-body cc-form" @submit.prevent="submit">
      <label v-if="mode !== 'login' || loginMethod === 'password'" class="cc-field"
        ><span>{{ mode === 'register' ? '用户名' : '用户名或邮箱' }}</span
        ><input v-model="account" required autocomplete="username"
      /></label>
      <label
        v-if="mode === 'register' || (mode === 'login' && loginMethod === 'email')"
        class="cc-field"
        ><span>邮箱</span><input v-model="email" type="email" required autocomplete="email"
      /></label>
      <label v-if="mode === 'register'" class="cc-field"
        ><span>昵称（选填）</span><input v-model="nickname" maxlength="20" autocomplete="nickname"
      /></label>
      <label v-if="mode !== 'login' || loginMethod === 'password'" class="cc-field"
        ><span>{{ mode === 'reset' ? '新密码' : '密码' }}</span
        ><input
          v-model="password"
          type="password"
          required
          :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
      /></label>
      <label v-if="mode !== 'login'" class="cc-field"
        ><span>确认密码</span
        ><input v-model="confirmation" type="password" required autocomplete="new-password"
      /></label>
      <label v-if="codeRequired" class="cc-field"
        ><span>验证码</span
        ><span class="cc-inline"
          ><input
            v-model="code"
            required
            autocomplete="one-time-code"
            inputmode="numeric"
            maxlength="6"
          /><button
            type="button"
            class="cc-btn"
            :disabled="sendCode.busy.value || remaining > 0"
            @click="requestCode"
          >
            {{ remaining ? remaining + ' 秒后重发' : '发送验证码' }}
          </button></span
        ></label
      >
      <p v-if="error || sendCode.error.value" role="alert">{{ error || sendCode.error.value }}</p>
      <p v-else-if="sendCode.notice.value" role="status">{{ sendCode.notice.value }}</p>
      <div class="cc-toolbar">
        <button class="cc-btn cc-primary" :disabled="busy" type="submit">
          {{ mode === 'login' ? '登录' : mode === 'register' ? '注册' : '重置密码' }}
        </button>
        <template v-if="mode === 'login'">
          <RouterLink :to="{ path: '/console/user/retrieve', query: linkQuery }" class="cc-link"
            >忘记密码</RouterLink
          >
          <RouterLink :to="{ path: '/console/account/register', query: linkQuery }" class="cc-link"
            >注册账号</RouterLink
          >
        </template>
        <RouterLink v-else :to="{ name: 'CONSOLE_LOGIN', query: linkQuery }" class="cc-link"
          >返回登录</RouterLink
        >
      </div>
    </form>
  </section>
</template>

<style scoped>
.auth-panel {
  max-width: 480px;
}
</style>
