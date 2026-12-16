<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AccountDeletionDialog from '../components/AccountDeletionDialog.vue'
import AccountDevicesDialog from '../components/AccountDevicesDialog.vue'
import AccountPasswordDialog from '../components/AccountPasswordDialog.vue'
import AccountEmailDialog from '../components/AccountEmailDialog.vue'
import { updateProfile, type TclProfileVO } from '../api/user-center/user-api'
import { loadAccountProfile, syncNickname } from '../composables/accountIdentity'
import { createMessage } from '../utils/message'
import { copyText } from '../utils/copy-text'
import { accountTime } from '../utils/account-display'
import { useLogout } from '../composables/useLogout'

defineOptions({ name: 'AccountPage' })

const router = useRouter()
const route = useRoute()
const emailOpen = ref(false)
const passwordOpen = ref(false)
const devicesOpen = ref(false)
const deletionOpen = ref(false)
watch(
  () => route.query.dialog,
  (dialog) => {
    if (dialog === 'email') emailOpen.value = true
  },
  { immediate: true },
)
watch(emailOpen, (open) => {
  if (!open && route.query.dialog === 'email') {
    void router.replace({ query: { ...route.query, dialog: undefined }, hash: route.hash })
  }
})
const pageLoading = ref(true)
const nicknameEditing = ref(false)
const nicknameInput = ref<HTMLInputElement | null>(null)
const newNickname = ref('')
const editNicknameLoading = ref(false)

const profile = ref<TclProfileVO | null>(null)
const { loggingOut, handleLogout } = useLogout()
function developing() {
  createMessage({ text: '功能开发中', type: 'info', duration: 2000 })
}
const avatarFailed = ref(false)
const editButton = ref<HTMLButtonElement | null>(null)

async function copyUid() {
  if (!profile.value) return
  try {
    await copyText(String(profile.value.uid))
    createMessage({ text: 'UID 已复制', type: 'success' })
  } catch {
    createMessage({ text: '复制失败，请手动选择 UID 复制', type: 'warning' })
  }
}

async function loadProfile(): Promise<void> {
  pageLoading.value = true
  try {
    const response = await loadAccountProfile()
    const data = response.data
    if (data?.uid && typeof data.nickname === 'string') {
      profile.value = { ...data, email: data.email ?? null }
    }
  } catch {
    // 登录失效时保留当前资料和未提交的编辑。
  } finally {
    pageLoading.value = false
  }
}

function openEditNickname(): void {
  if (!profile.value) return
  newNickname.value = profile.value.nickname
  nicknameEditing.value = true
}

function focusNickname(): void {
  nicknameInput.value?.focus()
  nicknameInput.value?.select()
}

function cancelEditNickname(): void {
  if (editNicknameLoading.value) return
  nicknameEditing.value = false
  newNickname.value = ''
  void nextTick(() => editButton.value?.focus())
}

async function handleSubmitNickname(): Promise<void> {
  if (!profile.value || editNicknameLoading.value) return
  const nickname = newNickname.value.trim()
  if (nickname === profile.value.nickname) return cancelEditNickname()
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
    syncNickname(profile.value.uid, nickname)
    nicknameEditing.value = false
    void nextTick(() => editButton.value?.focus())
    createMessage({ text: '昵称修改成功', type: 'success' })
  } catch {
    // tclRequest 已统一显示请求错误。
  } finally {
    editNicknameLoading.value = false
  }
}

onMounted(() => {
  void loadProfile()
})
</script>

<template>
  <main class="account-page">
    <header>
      <h1>个人中心</h1>
    </header>
    <div v-if="pageLoading" class="account-feedback" role="status">
      <v-progress-circular indeterminate color="primary"></v-progress-circular>
      正在加载账号资料…
    </div>
    <div v-else-if="!profile" class="account-feedback">
      <p role="alert">暂时无法加载账号资料</p>
      <button type="button" :disabled="loggingOut" @click="loadProfile">
        <v-icon icon="mdi-refresh" size="18" />重新加载
      </button>
    </div>
    <template v-else>
      <section class="account-summary" aria-label="账号概览">
        <button
          type="button"
          class="account-avatar"
          title="修改头像"
          aria-label="修改头像"
          @click="developing"
        >
          <span class="avatar-image">
            <v-img
              v-if="profile.avatar && !avatarFailed"
              :src="profile.avatar"
              alt="头像"
              cover
              @error="avatarFailed = true"
            />
            <span v-else>{{ Array.from(profile.nickname)[0] || '?' }}</span> </span
          ><v-icon class="avatar-camera" icon="mdi-camera-outline" size="16" />
        </button>
        <div class="account-summary-copy">
          <div class="account-nickname-row">
            <strong>{{ profile.nickname }}</strong>
            <button
              ref="editButton"
              class="account-edit-button"
              type="button"
              aria-label="修改昵称"
              title="修改昵称"
              @click="openEditNickname"
            >
              <v-icon icon="mdi-pencil-outline" size="15"></v-icon>
            </button>
          </div>
          <div class="account-uid">
            <span>UID · {{ profile.uid }}</span>
            <button
              type="button"
              class="account-edit-button"
              title="复制 UID"
              aria-label="复制 UID"
              @click="copyUid"
            >
              <v-icon icon="mdi-content-copy" size="16" />
            </button>
          </div>
        </div>
        <dl class="account-dates">
          <div>
            <dt>注册时间</dt>
            <dd>{{ accountTime(profile.registerTime) }}</dd>
          </div>
          <div>
            <dt>最近登录</dt>
            <dd>{{ accountTime(profile.lastLoginTime) }}</dd>
          </div>
        </dl>
      </section>
      <section class="account-settings">
        <h2>账号与安全</h2>
        <div class="account-row email-row">
          <div class="account-row-label">
            <span class="account-row-icon"
              ><v-icon icon="mdi-email-outline" size="18"></v-icon
            ></span>
            <span>邮箱</span>
          </div>
          <span class="account-row-value">{{ profile.email || '未绑定' }}</span>
          <button type="button" class="account-row-action" @click="emailOpen = true">
            {{ profile.email ? '换绑邮箱' : '绑定邮箱' }}
            <v-icon icon="mdi-chevron-right" size="18" />
          </button>
        </div>
        <AccountEmailDialog
          v-model="emailOpen"
          :email="profile.email"
          @saved="profile.email = $event"
        />
        <AccountPasswordDialog
          v-model="passwordOpen"
          :email="profile.email"
          :uid="profile.uid"
          @bind="emailOpen = true"
        />
        <button class="account-row" type="button" @click="passwordOpen = true">
          <span class="account-row-label"
            ><v-icon icon="mdi-lock-outline" size="18" />登录密码</span
          >
          <span class="account-row-action"
            >修改密码<v-icon icon="mdi-chevron-right" size="18"
          /></span>
        </button>
        <AccountDevicesDialog v-model="devicesOpen" />
        <button class="account-row" type="button" @click="devicesOpen = true">
          <span class="account-row-label"><v-icon icon="mdi-devices" size="18" />登录设备</span>
          <span class="account-row-action"><v-icon icon="mdi-chevron-right" size="18" /></span>
        </button>
      </section>
      <section class="account-settings">
        <h2>授权管理</h2>
        <RouterLink class="account-row" to="/user/oauth-grants"
          ><span class="account-row-label"
            ><v-icon icon="mdi-shield-check-outline" size="18" />已授权应用</span
          ><span class="account-row-action"><v-icon icon="mdi-chevron-right" size="18" /></span
        ></RouterLink>
        <RouterLink class="account-row" to="/projects"
          ><span class="account-row-label"
            ><v-icon icon="mdi-key-outline" size="18" />Token/授权管理</span
          ><span class="account-row-action"><v-icon icon="mdi-chevron-right" size="18" /></span
        ></RouterLink>
      </section>
      <v-dialog
        v-model="nicknameEditing"
        max-width="432"
        :persistent="editNicknameLoading"
        aria-labelledby="nickname-title"
        @after-enter="focusNickname"
      >
        <form class="account-dialog" @submit.prevent="handleSubmitNickname">
          <h2 id="nickname-title">修改昵称</h2>
          <div>
            <input
              ref="nicknameInput"
              v-model="newNickname"
              class="account-nickname-input"
              aria-label="昵称"
              maxlength="20"
              :disabled="editNicknameLoading"
            />
            <small>{{ newNickname.length }}/20</small>
          </div>
          <footer>
            <button type="button" :disabled="editNicknameLoading" @click="cancelEditNickname">
              取消</button
            ><button
              class="confirm"
              type="submit"
              :disabled="
                editNicknameLoading ||
                !newNickname.trim() ||
                newNickname.trim() === profile.nickname
              "
            >
              {{ editNicknameLoading ? '保存中…' : '保存' }}
            </button>
          </footer>
        </form></v-dialog
      >
    </template>
    <footer v-if="!pageLoading" class="account-actions">
      <AccountDeletionDialog
        v-if="profile"
        v-model="deletionOpen"
        :email="profile.email"
        :uid="profile.uid"
        @bind="emailOpen = true"
      />
      <button v-if="profile" class="account-delete" type="button" @click="deletionOpen = true">
        <v-icon icon="mdi-account-remove-outline" size="17" />注销账号
      </button>
      <button
        class="account-logout-button"
        type="button"
        :disabled="loggingOut"
        @click="handleLogout"
      >
        <v-icon icon="mdi-logout-variant" size="17" />
        {{ loggingOut ? '正在退出…' : '退出登录' }}
      </button>
    </footer>
  </main>
</template>

<style scoped>
.account-page {
  width: min(840px, calc(100% - 64px));
  margin: 0 auto;
  padding: 32px 0 48px;
  color: var(--site-ink);
}
h1 {
  margin: 0 0 20px;
  font-size: 36px;
  line-height: 1.25;
}
h2 {
  margin: 0 0 10px;
  font-size: 20px;
}
.account-feedback {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 16px;
  min-height: 200px;
  border-block: 1px solid var(--site-line);
}
.account-summary {
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr) auto;
  align-items: center;
  gap: 20px;
  padding: 22px 24px;
  border: 1px solid var(--site-ink);
  background: var(--site-surface);
  box-shadow: 6px 6px 0 var(--site-cyan);
}
button.account-avatar {
  position: relative;
  width: 80px;
  height: 80px;
  padding: 0;
  border-radius: 50%;
}
.avatar-image {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: 50%;
  background: var(--site-accent-soft);
  font-size: 28px;
  font-weight: 750;
}
.avatar-camera {
  position: absolute;
  bottom: 0;
  right: 0;
  background: var(--site-accent);
  color: white;
  border: 2px solid var(--site-surface);
  border-radius: 50%;
  width: 26px;
  height: 26px;
}
.account-avatar .v-img {
  width: 100%;
  height: 100%;
}
.account-summary-copy {
  min-width: 0;
}
.account-uid {
  gap: 6px;
  display: flex;
  align-items: center;
  overflow-wrap: anywhere;
  color: var(--site-muted);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.account-uid span {
  user-select: text;
}
.account-dates {
  margin: 0;
  display: grid;
  gap: 10px;
  border-left: 1px solid var(--site-line);
  padding-left: 24px;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.account-dates div {
  display: flex;
  justify-content: space-between;
  gap: 20px;
}
.account-dates dt {
  color: var(--site-muted);
}
.account-dates dd {
  margin: 0;
}
.account-nickname-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
}
.account-nickname-row strong {
  font-size: 24px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
button:where(:not(.account-dialog *)) {
  appearance: none;
  border: 0;
  background: transparent;
  font: inherit;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding: 0 12px;
  color: var(--site-accent);
  font-size: 14px;
  cursor: pointer;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
button:where(:not(.account-dialog *)):hover:not(:disabled),
a.account-row:hover,
.email-row:hover {
  background: var(--site-accent-soft);
}
:is(button, a, input):focus-visible {
  outline: 2px solid var(--site-accent);
  outline-offset: 2px;
}
.account-edit-button {
  flex: 0 0 40px;
  padding: 0;
  border-radius: 6px;
}

.account-feedback button {
  background: var(--site-accent-soft);
}
.account-settings {
  margin-top: 32px;
}
.account-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  width: 100%;
  justify-content: initial;
  align-items: center;
  gap: 24px;
  padding: 10px 8px;
  min-height: 60px;
  border-bottom: 1px solid var(--site-line);
  color: inherit;
  text-decoration: none;
}
h2 + .account-row {
  border-top: 1px solid var(--site-line);
}
.email-row {
  grid-template-columns: auto minmax(0, 1fr) auto;
}
.email-row button {
  padding: 0;
  min-height: 40px;
}
.account-dialog small {
  display: block;
  text-align: right;
  color: var(--site-muted);
  margin-top: 6px;
}
.account-row-label,
.account-row-icon,
.account-row-action {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.account-row-label {
  font-size: 15px;
  font-weight: 600;
}
.account-row-label .v-icon,
.account-row-action {
  color: var(--site-accent);
  text-decoration: none;
}
.account-row-action {
  font-size: 14px;
  font-weight: 600;
  gap: 2px;
}
.account-row-value {
  user-select: text;
  text-align: right;
  font-size: 14px;
  color: var(--site-muted);
  overflow-wrap: anywhere;
}
.account-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 20px;
}
.account-logout-button {
  margin-left: auto;
}
button.account-delete {
  color: #b93838;
}
button.account-delete:hover:not(:disabled) {
  background: rgb(217 83 79 / 8%);
}
@media (max-width: 740px) {
  .account-summary {
    grid-template-columns: 80px minmax(0, 1fr);
  }
  .account-dates {
    grid-column: 1/-1;
    grid-template-columns: 1fr 1fr;
    border-left: 0;
    border-top: 1px solid var(--site-line);
    padding: 14px 0 0;
    gap: 16px;
  }
  .account-dates div {
    gap: 6px;
  }
}
@media (max-width: 600px) {
  .account-page {
    width: calc(100% - 40px);
    padding: 24px 0 40px;
  }
  h1 {
    font-size: 28px;
    margin-bottom: 18px;
  }
  .account-summary {
    grid-template-columns: 64px minmax(0, 1fr);
    gap: 14px;
    padding: 16px;
    box-shadow: 4px 4px 0 var(--site-cyan);
  }
  button.account-avatar {
    width: 64px;
    height: 64px;
    font-size: 26px;
  }
  .account-nickname-row strong {
    font-size: 21px;
  }
  .account-dates {
    grid-template-columns: 1fr;
    gap: 6px;
    padding-top: 12px;
    font-size: 13px;
  }
  .account-dates div {
    justify-content: space-between;
  }
  .account-settings {
    margin-top: 24px;
  }
  .account-row {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 6px 10px;
    padding: 14px 0;
  }
  .account-row-value {
    grid-column: 1;
    text-align: left;
  }
  .email-row .account-row-action {
    grid-column: 2;
    grid-row: 1/3;
  }
  .account-actions button {
    padding: 0 4px;
    min-height: 44px;
  }
}
@media (max-width: 360px) {
  .account-summary {
    column-gap: 10px;
    row-gap: 8px;
  }
  .account-summary-copy {
    display: contents;
  }
  .account-nickname-row strong {
    font-size: 18px;
  }
  .account-uid {
    grid-column: 1 / -1;
  }
}
</style>
<style scoped src="../assets/css/account-dialog.css"></style>
