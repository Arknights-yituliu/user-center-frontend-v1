<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import {
  bindEmail,
  changeEmail,
  sendChangeEmailCode,
  sendEmailCode,
} from '../api/user-center/user-api'
import { createMessage } from '../utils/message'

const open = defineModel<boolean>({ required: true })
const props = defineProps<{ email: string | null }>()
const emit = defineEmits<{ saved: [email: string] }>()
const address = ref('')
const form = ref<HTMLFormElement | null>(null)
const lastRecipient = ref('')
const changedRecipient = computed(
  () => !!address.value && !!lastRecipient.value && address.value !== lastRecipient.value,
)
function focusField(id: string) {
  form.value?.querySelector<HTMLInputElement>(`#${id}`)?.focus()
}
function focusFirst() {
  focusField(props.email ? 'email-code-old' : 'email-address')
}
const codes = reactive({ old: '', next: '' })
const saving = ref(false)
const sending = reactive({ old: false, next: false })
const busy = computed(() => saving.value || sending.old || sending.next)
const action = computed(() => (props.email ? '换绑' : '绑定'))
const fields = computed(() => (props.email ? (['old', 'next'] as const) : (['next'] as const)))
const until = reactive({ old: 0, next: 0 })
const now = ref(Date.now())
let timer: number | undefined

function remaining(key: keyof typeof codes) {
  return Math.max(0, Math.ceil((until[key] - now.value) / 1000))
}

function tick() {
  now.value = Date.now()
  if (!remaining('old') && !remaining('next')) {
    window.clearInterval(timer)
    timer = undefined
  }
}
onUnmounted(() => window.clearInterval(timer))
watch(open, (visible) => {
  if (visible) tick()
  else {
    address.value = ''
    codes.old = codes.next = ''
  }
})

function validAddress() {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.value)) {
    createMessage({ text: '邮箱格式不正确', type: 'warning' })
    return false
  }
  if (address.value === props.email) {
    createMessage({ text: '新邮箱与当前邮箱相同', type: 'warning' })
    return false
  }
  return true
}

async function send(key: keyof typeof codes) {
  if (busy.value || remaining(key) || (key === 'next' && !validAddress())) return
  sending[key] = true
  const recipient = address.value
  try {
    if (key === 'old') await sendChangeEmailCode()
    else {
      await sendEmailCode(recipient, 'register')
      lastRecipient.value = recipient
    }
    if (!form.value && !open.value) return
    now.value = Date.now()
    until[key] = now.value + 60000
    timer ??= window.setInterval(tick, 1000)
    const target = key === 'old' ? '当前邮箱' : props.email ? '新邮箱' : '邮箱'
    createMessage({ text: `验证码已发送至${target}`, type: 'success' })
    if (open.value) focusField(`email-code-${key}`)
  } catch {
    // 请求层已提示错误。
  } finally {
    sending[key] = false
  }
}

async function submit() {
  if (busy.value || !validAddress() || fields.value.some((key) => !codes[key])) return
  saving.value = true
  try {
    if (props.email) await changeEmail(codes.old, address.value, codes.next)
    else await bindEmail(address.value, codes.next)
    createMessage({ text: `邮箱${action.value}成功`, type: 'success' })
    emit('saved', address.value)
    open.value = false
  } catch {
    // 保留输入，方便更正验证码。
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-dialog
    v-model="open"
    max-width="432"
    :persistent="busy"
    aria-labelledby="email-title"
    @after-enter="focusFirst"
  >
    <form ref="form" class="account-dialog" @submit.prevent="submit" novalidate>
      <h2 id="email-title">{{ action }}邮箱</h2>
      <div v-if="email" class="current">
        当前邮箱<strong>{{ email }}</strong>
      </div>
      <template v-for="key in fields" :key="key">
        <label v-if="key === 'next'"
          >{{ email ? '新邮箱' : '邮箱地址' }}
          <input
            id="email-address"
            v-model.trim="address"
            type="email"
            autocomplete="email"
            :disabled="busy"
            @input="codes.next = ''"
          />
        </label>
        <div>
          <label :for="`email-code-${key}`">{{
            key === 'old' ? '当前邮箱验证码' : email ? '新邮箱验证码' : '验证码'
          }}</label>
          <div class="code-row">
            <input
              :id="`email-code-${key}`"
              v-model.trim="codes[key]"
              autocomplete="one-time-code"
              :disabled="saving"
            />
            <button
              type="button"
              :disabled="busy || !!remaining(key) || (key === 'next' && !address)"
              @click="send(key)"
            >
              {{
                sending[key] ? '发送中…' : remaining(key) ? `${remaining(key)} 秒` : '发送验证码'
              }}
            </button>
          </div>
          <small v-if="key === 'next' && changedRecipient && remaining(key)" role="status"
            >尚未向此地址发送验证码</small
          >
        </div>
      </template>
      <footer>
        <button type="button" :disabled="busy" @click="open = false">取消</button>
        <button
          class="confirm"
          type="submit"
          :disabled="busy || !address || !codes.next || (!!email && !codes.old)"
        >
          {{ saving ? '提交中…' : `确认${action}` }}
        </button>
      </footer>
    </form>
  </v-dialog>
</template>

<style scoped src="../assets/css/account-dialog.css"></style>
<style scoped>
.current {
  color: var(--site-muted);
  overflow-wrap: anywhere;
}
small {
  display: block;
  margin-top: 6px;
  color: var(--site-muted);
}
.current strong {
  display: block;
  color: var(--site-ink);
  margin-top: 4px;
}
label {
  display: block;
  font-weight: 600;
}
label input,
.code-row {
  margin-top: 6px;
}
.code-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 100px;
  gap: 8px;
}
.code-row button {
  background: var(--site-accent-soft);
}
</style>
