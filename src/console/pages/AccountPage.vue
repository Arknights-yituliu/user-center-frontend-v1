<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { getTclToken } from '../../api/user-center/request'
import {
  bindEmail,
  changeEmail,
  getUserProfile,
  sendChangeEmailCode,
  sendEmailCode,
  updateProfile,
  type TclProfileVO,
} from '../../api/user-center/user-api'
import ConsoleState from '../components/ConsoleState.vue'
import { useAction, useLoad } from '../state'

defineProps<{ section: 'profile' | 'email' }>()
const route = useRoute()
const signedIn = Boolean(getTclToken())
const {
  data: profile,
  loading,
  error,
  load,
} = useLoad<TclProfileVO | null>(null, async () => (await getUserProfile()).data)
const { busy, error: saveError, notice, run } = useAction()
const codeAction = useAction()
const nickname = ref('')
const email = ref('')
const oldCode = ref('')
const newCode = ref('')
const remaining = ref({ old: 0, new: 0 })
const timer = setInterval(() => {
  if (remaining.value.old > 0) remaining.value.old--
  if (remaining.value.new > 0) remaining.value.new--
}, 1000)
onUnmounted(() => clearInterval(timer))
onMounted(() => {
  if (signedIn) void load()
})
watch(profile, (value) => {
  nickname.value = value?.nickname ?? ''
})

function saveNickname(): void {
  void run(async () => {
    const nextName = nickname.value.trim()
    if (!nextName) throw new Error('请输入昵称。')
    await updateProfile({ nickname: nextName })
    if (profile.value) profile.value = { ...profile.value, nickname: nextName }
    notice.value = '昵称已更新。'
  })
}

function requestCode(target: 'old' | 'new'): void {
  void codeAction.run(async () => {
    if (target === 'old') await sendChangeEmailCode()
    else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()))
        throw new Error('请输入有效的新邮箱。')
      await sendEmailCode(email.value.trim(), 'register')
    }
    remaining.value[target] = 60
    codeAction.notice.value = '验证码已发送。'
  })
}

function saveEmail(): void {
  void run(async () => {
    if (profile.value?.email)
      await changeEmail(oldCode.value.trim(), email.value.trim(), newCode.value.trim())
    else await bindEmail(email.value.trim(), newCode.value.trim())
    oldCode.value = ''
    newCode.value = ''
    email.value = ''
    codeAction.error.value = ''
    codeAction.notice.value = ''
    await load()
    notice.value = '邮箱设置已更新。'
  })
}
</script>

<template>
  <section class="cc-card">
    <div class="cc-tabs" aria-label="账号设置">
      <RouterLink to="/console/home">基本资料</RouterLink>
      <RouterLink to="/console/user/email">邮箱设置</RouterLink>
    </div>
    <ConsoleState
      :loading="loading"
      :error="error"
      :empty="!signedIn ? '登录后可查看个人资料和管理账号设置。' : undefined"
    >
      <template #empty
        ><RouterLink
          class="cc-btn cc-primary"
          :to="{ name: 'CONSOLE_LOGIN', query: { returnTo: route.fullPath } }"
          >登录</RouterLink
        ></template
      >
      <template #retry
        ><button class="cc-btn" type="button" @click="load">重新加载</button></template
      >
      <div v-if="profile" class="cc-card-body">
        <dl class="cc-dl">
          <dt>账号 UID</dt>
          <dd>{{ profile.uid }}</dd>
          <dt>绑定邮箱</dt>
          <dd>{{ profile.email || '未绑定' }}</dd>
          <template v-if="section === 'profile'"
            ><dt>注册时间</dt>
            <dd>{{ profile.registerTime || '—' }}</dd>
            <dt>最近登录</dt>
            <dd>{{ profile.lastLoginTime || '—' }}</dd></template
          >
        </dl>
        <hr class="account-divider" />
        <form v-if="section === 'profile'" class="cc-form" @submit.prevent="saveNickname">
          <label class="cc-field"
            ><span>昵称</span
            ><input v-model="nickname" required maxlength="20" autocomplete="nickname"
          /></label>
          <div class="cc-toolbar">
            <button
              class="cc-btn cc-primary"
              type="submit"
              :disabled="busy || nickname.trim() === profile.nickname"
            >
              保存昵称
            </button>
            <RouterLink class="cc-link" to="/console/user/retrieve">重置登录密码</RouterLink>
          </div>
        </form>
        <form v-else class="cc-form" @submit.prevent="saveEmail">
          <label v-if="profile.email" class="cc-field"
            ><span>原邮箱验证码</span
            ><span class="cc-inline"
              ><input
                v-model="oldCode"
                required
                autocomplete="one-time-code"
                maxlength="6"
                inputmode="numeric"
              /><button
                class="cc-btn"
                type="button"
                :disabled="codeAction.busy.value || remaining.old > 0"
                @click="requestCode('old')"
              >
                {{ remaining.old ? remaining.old + ' 秒后重发' : '发到原邮箱' }}
              </button></span
            ></label
          >
          <label class="cc-field"
            ><span>新邮箱</span><input v-model="email" type="email" required autocomplete="email"
          /></label>
          <label class="cc-field"
            ><span>新邮箱验证码</span
            ><span class="cc-inline"
              ><input v-model="newCode" required maxlength="6" inputmode="numeric" /><button
                class="cc-btn"
                type="button"
                :disabled="codeAction.busy.value || remaining.new > 0"
                @click="requestCode('new')"
              >
                {{ remaining.new ? remaining.new + ' 秒后重发' : '发到新邮箱' }}
              </button></span
            ></label
          >
          <div>
            <button class="cc-btn cc-primary" type="submit" :disabled="busy">
              {{ profile.email ? '换绑邮箱' : '绑定邮箱' }}
            </button>
          </div>
        </form>
        <p v-if="saveError || codeAction.error.value" role="alert">
          {{ saveError || codeAction.error.value }}
        </p>
        <p v-else-if="notice || codeAction.notice.value" role="status">
          {{ notice || codeAction.notice.value }}
        </p>
      </div>
    </ConsoleState>
  </section>
</template>

<style scoped>
.account-divider {
  margin: 18px 0;
  border: 0;
  border-top: 1px solid var(--cc-line);
}
.cc-card-body > p {
  margin-top: 12px;
}
</style>
