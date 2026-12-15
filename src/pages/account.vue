<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { getTclToken, getTclUid } from '../api/user-center/request'
import {
  getUserProfile,
  logoutTclSession,
  updateProfile,
  type TclProfileVO,
} from '../api/user-center/user-api'
import { createMessage } from '../utils/message'

const router = useRouter()
const pageLoading = ref(true)
const nicknameEditing = ref(false)
const nicknameInput = ref<HTMLInputElement | null>(null)
const newNickname = ref('')
const editNicknameLoading = ref(false)

const profile = ref<TclProfileVO>({
  uid: Number(getTclUid()) || 0,
  nickname: '--',
  email: null,
  avatar: null,
  status: 1,
  registerTime: '',
  lastLoginTime: '',
})

const statusText: Record<number, string> = {
  0: '已禁用',
  1: '正常',
}

async function loadProfile(): Promise<void> {
  if (!getTclToken()) {
    router.replace({ name: 'LOGIN', query: { returnTo: '/account' } })
    return
  }

  try {
    const response = await getUserProfile()
    if (response.data) {
      profile.value = { ...profile.value, ...response.data }
    }
  } catch (error) {
    const err = error as { code?: number } | null
    if (err && (err.code === 80001 || err.code === 80002)) {
      router.push({ name: 'LOGIN', query: { returnTo: '/account' } })
    }
  } finally {
    pageLoading.value = false
  }
}

async function openEditNickname(): Promise<void> {
  newNickname.value = profile.value.nickname || ''
  nicknameEditing.value = true
  await nextTick()
  nicknameInput.value?.focus()
  nicknameInput.value?.select()
}

function cancelEditNickname(): void {
  if (editNicknameLoading.value) return
  nicknameEditing.value = false
  newNickname.value = ''
}

async function handleSubmitNickname(): Promise<void> {
  const nickname = newNickname.value.trim()
  if (!nickname) {
    createMessage({ text: '昵称不能为空', type: 'warning' })
    return
  }
  if (nickname.length > 20) {
    createMessage({ text: '昵称长度不能超过 20', type: 'warning' })
    return
  }

  editNicknameLoading.value = true
  try {
    await updateProfile({ nickname })
    profile.value.nickname = nickname
    nicknameEditing.value = false
    createMessage({ text: '昵称修改成功', type: 'success' })
  } catch {
    // tclRequest 已统一显示请求错误。
  } finally {
    editNicknameLoading.value = false
  }
}

async function handleLogout(): Promise<void> {
  await logoutTclSession()
  router.push({ name: 'LOGIN' })
}

onMounted(() => {
  void loadProfile()
})
</script>

<template>
  <main class="account-page">
    <div v-if="pageLoading" class="account-loading">
      <v-progress-circular indeterminate color="primary"></v-progress-circular>
    </div>

    <template v-else>
      <header class="account-hero">
        <div class="account-hero-copy">
          <p class="account-eyebrow">ACCOUNT</p>
          <h1>个人中心<br /><em>管理你的账号资料</em></h1>
          <p class="account-intro">查看酸橙云账号的基本资料、绑定邮箱与账号状态。</p>
        </div>
      </header>

      <section class="account-section">
        <div class="account-section-intro">
          <p class="account-section-kicker">PROFILE</p>
          <h2>账号资料</h2>
          <p>这些信息用于识别当前酸橙云账号。</p>
        </div>

        <div class="account-profile-content">
          <section class="account-summary account-profile-summary" aria-label="账号概览">
            <div class="account-summary-top">
              <div class="account-avatar">
                <v-img v-if="profile.avatar" :src="profile.avatar" alt="头像" />
                <span v-else>{{ profile.nickname.charAt(0) || '?' }}</span>
              </div>

              <div class="account-summary-copy">
                <div v-if="nicknameEditing" class="account-nickname-editing">
                  <input
                    ref="nicknameInput"
                    v-model="newNickname"
                    class="account-nickname-input"
                    type="text"
                    aria-label="昵称"
                    maxlength="20"
                    :disabled="editNicknameLoading"
                    @keyup.enter="handleSubmitNickname"
                    @keyup.esc="cancelEditNickname"
                  />
                  <button
                    class="account-edit-button account-edit-confirm"
                    type="button"
                    aria-label="保存昵称"
                    title="保存昵称"
                    :disabled="editNicknameLoading"
                    @click="handleSubmitNickname"
                  >
                    <v-icon icon="mdi-check" size="15"></v-icon>
                  </button>
                  <button
                    class="account-edit-button account-edit-cancel"
                    type="button"
                    aria-label="取消编辑昵称"
                    title="取消编辑昵称"
                    :disabled="editNicknameLoading"
                    @click="cancelEditNickname"
                  >
                    <v-icon icon="mdi-close" size="15"></v-icon>
                  </button>
                </div>
                <div v-else class="account-nickname-row">
                  <strong>{{ profile.nickname }}</strong>
                  <button
                    class="account-edit-button"
                    type="button"
                    aria-label="修改昵称"
                    title="修改昵称"
                    @click="openEditNickname"
                  >
                    <v-icon icon="mdi-pencil-outline" size="15"></v-icon>
                  </button>
                </div>
                <span>UID · {{ profile.uid || '--' }}</span>
              </div>
            </div>

            <div class="account-summary-status">
              <span>当前状态</span>
              <span
                class="account-status"
                :class="{ 'account-status-disabled': profile.status === 0 }"
              >
                {{ statusText[profile.status] || '未知' }}
              </span>
            </div>
          </section>

          <div class="account-panel">
            <div class="account-row">
              <div class="account-row-label">
                <span class="account-row-icon"
                  ><v-icon icon="mdi-email-outline" size="18"></v-icon
                ></span>
                <span>绑定邮箱</span>
              </div>
              <span class="account-row-value">{{ profile.email || '尚未绑定邮箱' }}</span>
              <RouterLink class="account-row-action" to="/user/email">
                {{ profile.email ? '绑定/换绑' : '立即绑定' }}
                <v-icon icon="mdi-arrow-top-right" size="14"></v-icon>
              </RouterLink>
            </div>
          </div>
        </div>
      </section>

      <section class="account-section account-actions-section">
        <div class="account-section-intro">
          <p class="account-section-kicker">ACCOUNT</p>
          <h2>账号操作</h2>
          <p>退出后需要重新登录才能继续使用账号功能。</p>
        </div>

        <div class="account-panel account-danger-panel">
          <div class="account-danger-row">
            <strong>退出当前账号</strong>
            <button class="account-logout-button" type="button" @click="handleLogout">
              <v-icon icon="mdi-logout-variant" size="17"></v-icon>
              <span>退出登录</span>
            </button>
          </div>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.account-page {
  width: min(1100px, calc(100% - 64px));
  margin: 0 auto;
  padding: 38px 0 64px;
}

.account-loading {
  display: grid;
  min-height: 60vh;
  place-items: center;
}

.account-hero {
  min-height: 0;
  padding: 30px 0 54px;
  border-bottom: 1px solid var(--site-ink);
}

.account-hero-copy {
  max-width: 700px;
}

.account-eyebrow,
.account-section-kicker {
  margin: 0;
  color: var(--site-accent);
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.16em;
  line-height: 1.4;
  text-transform: uppercase;
}

.account-hero h1 {
  margin: 18px 0 0;
  color: var(--site-ink);
  font-size: clamp(46px, 5vw, 66px);
  font-weight: 650;
  letter-spacing: -0.06em;
  line-height: 0.98;
}

.account-hero h1 em {
  color: var(--site-accent);
  font-style: normal;
}

.account-intro {
  max-width: 430px;
  margin: 24px 0 0;
  color: var(--site-muted);
  font-size: 15px;
  line-height: 1.8;
}

.account-summary {
  display: grid;
  gap: 18px;
  padding: 20px;
  border: 1px solid var(--site-ink);
  background: var(--site-surface);
  box-shadow: 10px 10px 0 var(--site-cyan);
}

.account-profile-content {
  display: grid;
  gap: 18px;
  min-width: 0;
}

.account-profile-summary {
  max-width: 360px;
}

.account-summary-top {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
}

.account-avatar {
  display: grid;
  width: 64px;
  height: 64px;
  place-items: center;
  overflow: hidden;
  border-radius: 50%;
  background: var(--site-accent-soft);
  color: var(--site-accent);
  font-size: 27px;
  font-weight: 750;
}

.account-avatar .v-img {
  width: 100%;
  height: 100%;
}

.account-summary-copy {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.account-nickname-row,
.account-nickname-editing {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 6px;
}

.account-nickname-editing {
  gap: 4px;
}

.account-summary-copy strong {
  overflow: hidden;
  color: var(--site-ink);
  font-size: 17px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-summary-copy > span {
  color: var(--site-muted);
  font-size: 11px;
}

.account-nickname-input {
  min-width: 0;
  flex: 1;
  height: 30px;
  padding: 4px 8px;
  border: 1px solid var(--site-ink);
  background: var(--site-surface);
  color: var(--site-ink);
  font: inherit;
  font-size: 15px;
  line-height: 1.2;
}

.account-nickname-input:focus {
  outline: 2px solid var(--site-accent);
  outline-offset: 1px;
}

.account-edit-button {
  display: grid;
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: var(--site-accent-soft);
  color: var(--site-accent);
  cursor: pointer;
}

.account-edit-button:hover {
  background: var(--site-accent);
  color: var(--site-surface);
}

.account-edit-button:disabled {
  cursor: wait;
  opacity: 0.5;
}

.account-summary-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 14px;
  border-top: 1px solid var(--site-line);
  color: var(--site-muted);
  font-size: 12px;
}

.account-status {
  padding: 4px 9px;
  border-radius: 999px;
  background: var(--site-accent-soft);
  color: var(--site-accent);
  font-size: 11px;
  font-weight: 750;
}

.account-status-disabled {
  background: rgb(217 83 79 / 0.12);
  color: #c33d39;
}

.account-section {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 60px;
  align-items: start;
  padding: 54px 0;
  border-bottom: 1px solid var(--site-line);
}

.account-section-intro {
  padding: 0 20px;
}

.account-section-intro h2 {
  margin: 12px 0 0;
  color: var(--site-ink);
  font-size: 32px;
  font-weight: 600;
  letter-spacing: -0.03em;
  line-height: 1.1;
}

.account-section-intro p:last-child {
  max-width: 240px;
  margin: 14px 0 0;
  color: var(--site-muted);
  font-size: 14px;
  line-height: 1.65;
}

.account-panel {
  min-width: 0;
  border: 1px solid var(--site-ink);
  background: var(--site-surface);
}

.account-row {
  display: grid;
  grid-template-columns: minmax(150px, 0.8fr) minmax(0, 1fr) auto;
  gap: 18px;
  min-height: 68px;
  align-items: center;
  padding: 12px 18px;
}

.account-row + .account-row {
  border-top: 1px solid var(--site-line);
}

.account-row-label {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  color: var(--site-muted);
  font-size: 13px;
  font-weight: 700;
}

.account-row-icon {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border-radius: 9px;
  background: var(--site-accent-soft);
  color: var(--site-accent);
}

.account-row-value {
  min-width: 0;
  overflow: hidden;
  color: var(--site-ink);
  font-size: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-row-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--site-accent);
  font-size: 12px;
  font-weight: 750;
  white-space: nowrap;
}

.account-actions-section {
  border-bottom: 0;
}

.account-danger-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 18px;
}

.account-danger-row strong {
  color: var(--site-ink);
  font-size: 14px;
}

.account-logout-button {
  display: inline-flex;
  min-height: 36px;
  align-items: center;
  gap: 7px;
  padding: 0 13px;
  border: 1px solid rgb(195 61 57 / 0.35);
  border-radius: 4px;
  background: rgb(217 83 79 / 0.08);
  color: #c33d39;
  cursor: pointer;
  font-size: 12px;
  font-weight: 750;
}

.account-logout-button:hover {
  background: rgb(217 83 79 / 0.15);
}

@media (max-width: 900px) {
  .account-page {
    width: min(100% - 48px, 700px);
  }

  .account-section {
    grid-template-columns: 1fr;
    gap: 32px;
  }

  .account-summary {
    max-width: 360px;
  }

  .account-section-intro {
    padding: 0;
  }

  .account-section-intro p:last-child {
    max-width: 420px;
  }
}

@media (max-width: 600px) {
  .account-page {
    width: calc(100% - 32px);
    padding-top: 20px;
    padding-bottom: 40px;
  }

  .account-hero {
    gap: 24px;
    padding: 16px 0 32px;
  }

  .account-hero h1 {
    font-size: 50px;
  }

  .account-intro {
    margin-top: 16px;
    font-size: 14px;
    line-height: 1.65;
  }

  .account-section {
    gap: 22px;
    padding: 34px 0;
  }

  .account-section-intro h2 {
    font-size: 30px;
  }

  .account-row {
    grid-template-columns: 1fr auto;
    gap: 8px 12px;
    min-height: 64px;
    padding: 12px 14px;
  }

  .account-row-label {
    grid-column: 1 / -1;
  }

  .account-row-value {
    grid-column: 1;
  }

  .account-row-action {
    grid-column: 2;
    grid-row: 2;
  }

  .account-danger-row {
    align-items: flex-start;
    flex-direction: column;
  }

  .account-logout-button {
    width: 100%;
    justify-content: center;
  }
}
</style>
