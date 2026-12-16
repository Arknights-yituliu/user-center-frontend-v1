<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getTclUid } from '../api/user-center/request'
import { deleteAccount, sendDeleteAccountCode } from '../api/user-center/user-api'
import { accountIdentity } from '../composables/accountIdentity'
import { createMessage } from '../utils/message'

const props = defineProps<{ uid: number; email: string | null }>()
const emit = defineEmits<{ bind: [] }>()
const open = defineModel<boolean>({ required: true })
const router = useRouter()

function bindEmail() {
  open.value = false
  emit('bind')
}

const code = ref('')
const acknowledged = ref(false)
const sending = ref(false)
const deleting = ref(false)
const remaining = ref(0)
let timer: number | undefined

watch([open, () => props.email], () => {
  code.value = ''
  acknowledged.value = false
})
onUnmounted(() => window.clearInterval(timer))

function canSubmit() {
  if (!props.email || sending.value || deleting.value) return false
  if (String(props.uid) !== getTclUid()) {
    createMessage({ text: '登录账号已变更，请刷新页面。', type: 'warning' })
    return false
  }
  return true
}

async function sendCode() {
  if (!canSubmit() || remaining.value) return
  sending.value = true
  try {
    await sendDeleteAccountCode()
    code.value = ''
    const until = Date.now() + 60000
    remaining.value = 60
    timer = window.setInterval(() => {
      remaining.value = Math.max(0, Math.ceil((until - Date.now()) / 1000))
      if (!remaining.value) window.clearInterval(timer)
    }, 1000)
    createMessage({ text: '注销验证码已发送，5 分钟内有效。', type: 'success' })
  } catch {
    // 请求层展示错误，用户手动重试。
  } finally {
    sending.value = false
  }
}

async function submit() {
  if (!canSubmit() || !acknowledged.value || !/^\d{6}$/.test(code.value)) return
  deleting.value = true
  try {
    const signedOut = await deleteAccount(code.value)
    open.value = false
    createMessage({ text: '账号已注销。', type: 'success' })
    if (signedOut) {
      accountIdentity.value = null
      await router.replace({ name: 'LOGIN' })
    }
  } catch {
    // 操作不可逆，失败后不自动重试。
    acknowledged.value = false
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <v-dialog
    v-model="open"
    max-width="460"
    :persistent="sending || deleting"
    aria-labelledby="delete-title"
  >
    <form class="account-dialog" @submit.prevent="submit">
      <h2 id="delete-title">永久注销账号</h2>
      <p>注销会永久删除当前账号，解除游戏绑定，并退出所有设备。重新注册无法恢复原账号或绑定。</p>
      <p>
        游戏数据正文、寻访记录、用户配置、授权记录和审计记录等仍会保留。原账号的令牌将无法再访问这些数据。
      </p>
      <template v-if="email">
        <label for="delete-code">注销专用验证码将发送至 {{ email }}</label>
        <div class="code-row">
          <input
            id="delete-code"
            v-model.trim="code"
            required
            inputmode="numeric"
            autocomplete="one-time-code"
            pattern="[0-9]{6}"
            maxlength="6"
            placeholder="6 位验证码"
            :disabled="sending || deleting"
          />
          <button type="button" :disabled="!!remaining || deleting || sending" @click="sendCode">
            {{ sending ? '发送中…' : remaining ? remaining + ' 秒' : '发送验证码' }}
          </button>
        </div>
        <label class="consent"
          ><input
            v-model="acknowledged"
            type="checkbox"
            required
            :disabled="deleting"
          />我已了解数据保留范围，确认永久注销此账号。</label
        >
      </template>
      <p v-else>请先绑定邮箱，以便接收注销专用验证码。</p>
      <footer>
        <button type="button" :disabled="sending || deleting" @click="open = false">取消</button>
        <button
          v-if="!email"
          class="confirm"
          type="button"
          @click="bindEmail"
        >
          绑定邮箱
        </button>
        <button
          v-else
          type="submit"
          class="confirm danger"
          :disabled="!acknowledged || !/^\d{6}$/.test(code) || sending || deleting"
        >
          {{ deleting ? '注销中…' : '永久注销' }}
        </button>
      </footer>
    </form>
  </v-dialog>
</template>
<style scoped src="../assets/css/account-dialog.css"></style>
<style scoped>
.code-row,
.consent {
  display: flex;
  gap: 12px;
  align-items: center;
}
.code-row button {
  flex-shrink: 0;
}
.consent input {
  min-height: 0;
  width: 18px;
  height: 18px;
  flex-shrink: 0;
}
.account-dialog .danger {
  background: #b42318;
}
p,
label {
  overflow-wrap: anywhere;
}
</style>
