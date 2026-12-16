<script setup lang="ts">
import { ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { changePassword } from '../api/user-center/user-api'
import { getTclUid } from '../api/user-center/request'
import { accountIdentity } from '../composables/accountIdentity'
import { createMessage } from '../utils/message'

const open = defineModel<boolean>({ required: true })
const props = defineProps<{ uid: number; email: string | null }>()
const emit = defineEmits<{ bind: [] }>()
const router = useRouter()

function bindEmail() {
  open.value = false
  emit('bind')
}

const current = ref('')
const password = ref('')
const confirmation = ref('')
const saving = ref(false)
const error = ref('')
watch(open, () => {
  current.value = password.value = confirmation.value = error.value = ''
})
async function submit() {
  if (saving.value) return
  if (String(props.uid) !== getTclUid()) {
    error.value = '登录账号已变更，请刷新页面。'
    return
  }
  if (
    !current.value.trim() ||
    !password.value.trim() ||
    password.value.length < 6 ||
    password.value.length > 32
  ) {
    error.value = '请填写旧密码和 6～32 位新密码。'
    return
  }
  if (password.value !== confirmation.value) {
    error.value = '两次输入的新密码不一致。'
    return
  }
  saving.value = true
  error.value = ''
  try {
    const signedOut = await changePassword(current.value, password.value)
    open.value = false
    createMessage({ text: '密码已修改，请重新登录。', type: 'success' })
    if (signedOut) {
      accountIdentity.value = null
      await router.replace({ name: 'LOGIN' })
    }
  } catch {
    // 请求层显示业务错误，允许更正后重新提交。
  } finally {
    saving.value = false
  }
}
</script>
<template>
  <v-dialog v-model="open" max-width="432" :persistent="saving" aria-labelledby="password-title">
    <form class="account-dialog" @submit.prevent="submit">
      <h2 id="password-title">修改登录密码</h2>
      <label
        >旧密码<input
          v-model="current"
          required
          type="password"
          autocomplete="current-password"
          :disabled="saving"
      /></label>
      <label
        >新密码（6～32 位）<input
          v-model="password"
          required
          minlength="6"
          maxlength="32"
          type="password"
          autocomplete="new-password"
          :disabled="saving"
      /></label>
      <label
        >确认新密码<input
          v-model="confirmation"
          required
          maxlength="32"
          type="password"
          autocomplete="new-password"
          :disabled="saving"
      /></label>
      <p>修改后所有设备将退出登录。</p>
      <p v-if="!saving">
        未设置或忘记密码时，请
        <RouterLink v-if="email" to="/user/retrieve">使用邮箱验证码重置密码</RouterLink>
        <button
          v-else
          type="button"
          :disabled="saving"
          @click="bindEmail"
        >
          先绑定邮箱</button
        >。
      </p>
      <p v-if="error" role="alert">{{ error }}</p>
      <footer>
        <button type="button" :disabled="saving" @click="open = false">取消</button>
        <button class="confirm" :disabled="saving" type="submit">
          {{ saving ? '提交中…' : '确认修改' }}
        </button>
      </footer>
    </form>
  </v-dialog>
</template>
<style scoped src="../assets/css/account-dialog.css"></style>
<style scoped>
input {
  margin-top: 6px;
}
a {
  color: var(--site-accent);
}
</style>
