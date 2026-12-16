<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { getTclToken, getTclUid } from '../api/user-center/request'
import type { TclProfileVO } from '../api/user-center/user-api'
import { loadAccountProfile } from '../composables/accountIdentity'
import arknightsIcon from '../assets/ak.webp'
import endfieldIcon from '../assets/ef.webp'
import sklandIcon from '../assets/skland.webp'

const router = useRouter()
const pageLoading = ref(true)
const loggedIn = ref(!!getTclToken())
const buildTime = __FRONTEND_BUILD_TIME__
const buildTimeLabel = buildTime
  ? new Date(buildTime).toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
  : ''

const profile = ref<TclProfileVO>({
  uid: Number(getTclUid()) || 0,
  nickname: '--',
  email: null,
  avatar: null,
  status: 1,
  registerTime: '',
  lastLoginTime: '',
})

async function loadProfile(): Promise<void> {
  if (!getTclToken()) {
    loggedIn.value = false
    pageLoading.value = false
    return
  }

  loggedIn.value = true
  try {
    const response = await loadAccountProfile()
    if (response.data) {
      profile.value = { ...profile.value, ...response.data }
    }
  } catch (error) {
    const err = error as { code?: number } | null
    if (err && (err.code === 80001 || err.code === 80002)) {
      router.push({ name: 'LOGIN' })
      return
    }
  } finally {
    pageLoading.value = false
  }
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
      <header class="account-header">
        <div class="account-header-copy">
          <h1>酸橙云<br /><em>让这片大地数据互通</em></h1>
          <p class="account-intro">备份、同步、维护、管理各个工具和设备上的数据</p>
        </div>

        <RouterLink v-if="loggedIn" class="identity-card" to="/account">
          <div class="identity-avatar">
            <v-img v-if="profile.avatar" :src="profile.avatar" alt="头像" />
            <span v-else>{{ profile.nickname.charAt(0) }}</span>
          </div>
          <div class="identity-copy">
            <strong>{{ profile.nickname }}</strong>
            <div class="identity-details">
              <span>UID · {{ profile.uid || '--' }}</span>
              <span class="identity-destination"
                >个人中心 <v-icon icon="mdi-arrow-top-right" size="16"
              /></span>
            </div>
          </div>
        </RouterLink>
        <button
          v-else
          class="login-card-trigger"
          type="button"
          @click="router.push({ name: 'LOGIN', query: { returnTo: '/home' } })"
        >
          <span class="login-card-icon">
            <v-icon icon="mdi-login-variant" size="25"></v-icon>
          </span>
          <span class="login-card-copy">
            <strong>登录账号</strong>
            <small>登录后管理你的个人资料与云端数据</small>
          </span>
          <v-icon icon="mdi-arrow-top-right" size="20"></v-icon>
        </button>
      </header>

      <section class="content-module">
        <div class="module-intro">
          <h2 class="module-title">游戏数据</h2>
        </div>

        <div class="module-operation common-data-content">
          <RouterLink class="module-action-link" to="/gamedata/arknights">
            <span class="module-action-icon">
              <img
                class="module-action-icon-image"
                :src="arknightsIcon"
                alt=""
                aria-hidden="true"
              />
            </span>
            <span class="module-action-copy">
              <strong class="module-action-title">明日方舟</strong>
            </span>
            <v-icon icon="mdi-arrow-top-right" size="18"></v-icon>
          </RouterLink>
          <RouterLink class="module-action-link" to="/gamedata/endfield">
            <span class="module-action-icon">
              <img class="module-action-icon-image" :src="endfieldIcon" alt="" aria-hidden="true" />
            </span>
            <span class="module-action-copy">
              <strong class="module-action-title">明日方舟：终末地</strong>
            </span>
            <v-icon icon="mdi-arrow-top-right" size="18"></v-icon>
          </RouterLink>
        </div>
      </section>

      <section class="content-module">
        <div class="module-intro">
          <h2 class="module-title">数据导入</h2>
        </div>

        <div class="module-operation common-data-content import-actions">
          <RouterLink class="module-action-link" to="/gamedata-import?tab=skland">
            <span class="module-action-icon">
              <img class="module-action-icon-image" :src="sklandIcon" alt="" aria-hidden="true" />
            </span>
            <span class="module-action-copy">
              <strong class="module-action-title">森空岛导入</strong>
            </span>
            <v-icon icon="mdi-arrow-top-right" size="18"></v-icon>
          </RouterLink>
          <RouterLink class="module-action-link" to="/gamedata-import?tab=json">
            <span class="module-action-icon">
              <v-icon icon="mdi-code-braces" size="22"></v-icon>
            </span>
            <span class="module-action-copy">
              <strong class="module-action-title">MAA JSON 导入</strong>
            </span>
            <v-icon icon="mdi-arrow-top-right" size="18"></v-icon>
          </RouterLink>
        </div>
      </section>

      <section class="content-module">
        <div class="module-intro">
          <h2 class="module-title">授权管理</h2>
        </div>

        <div class="module-operation single-action-content">
          <RouterLink class="module-action-link" to="/projects">
            <span class="module-action-icon">
              <v-icon icon="mdi-view-dashboard-outline" size="22"></v-icon>
            </span>
            <span class="module-action-copy">
              <strong class="module-action-title">Token/授权管理</strong>
              <small class="module-action-description">管理游戏档案的访问权限</small>
            </span>
            <v-icon icon="mdi-arrow-top-right" size="18"></v-icon>
          </RouterLink>
        </div>
      </section>

      <section class="content-module">
        <h2 class="module-title">帮助与更多</h2>
        <nav class="more-links" aria-label="帮助与更多">
          <RouterLink to="/user-guide"
            ><v-icon icon="mdi-book-open-page-variant-outline" />用户指南</RouterLink
          >
          <RouterLink to="/developer"><v-icon icon="mdi-code-braces-box" />开发者中心</RouterLink>
          <RouterLink to="/about"><v-icon icon="mdi-information-outline" />关于酸橙云</RouterLink>
          <div class="external-links">
            <a
              href="https://github.com/Arknights-yituliu/user-center-frontend-v1"
              target="_blank"
              rel="noopener noreferrer"
            >
              <v-icon icon="mdi-github" />GitHub 前端仓库<v-icon icon="mdi-open-in-new" size="14" />
            </a>
            <a
              href="https://space.bilibili.com/688411531"
              target="_blank"
              rel="noopener noreferrer"
            >
              <v-icon icon="mdi-play-circle-outline" />逻辑元 LogicalByte · B站<v-icon
                icon="mdi-open-in-new"
                size="14"
              />
            </a>
          </div>
        </nav>
      </section>
    </template>

    <footer v-if="buildTimeLabel" class="debug-footer">前端构建时间 · {{ buildTimeLabel }}</footer>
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

.account-header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 32px;
  align-items: center;
  padding: 18px 0 38px;
  border-bottom: 1px solid var(--site-ink);
}
.account-header h1 {
  margin: 0;
  color: var(--site-ink);
  font-size: 56px;
  font-weight: 650;
  line-height: 1.1;
}
.account-header h1 em {
  color: var(--site-accent);
  font-style: normal;
  font-size: 40px;
}
.account-intro {
  max-width: 430px;
  margin: 24px 0 0;
  color: var(--site-muted);
  font-size: 15px;
  line-height: 1.8;
}

.identity-card,
.login-card-trigger {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 14px;
  align-items: center;
  min-height: 124px;
  width: 100%;
  padding: 18px;
  border: 1px solid var(--site-ink);
  background: var(--site-surface);
  box-shadow: 8px 8px 0 var(--site-cyan);
  color: var(--site-ink);
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}
.login-card-trigger {
  grid-template-columns: 58px minmax(0, 1fr) 20px;
}
.account-page :is(a, button):focus-visible {
  outline: 3px solid var(--site-warm);
  outline-offset: 3px;
}
.login-card-icon {
  display: grid;
  width: 58px;
  height: 58px;
  place-items: center;
  border-radius: 50%;
  background: var(--site-accent-soft);
  color: var(--site-accent);
}

.login-card-copy {
  display: grid;
  gap: 7px;
  min-width: 0;
}

.login-card-copy strong {
  font-size: 18px;
  font-weight: 750;
}

.login-card-copy small {
  color: var(--site-muted);
  font-size: 11px;
  line-height: 1.6;
}

.identity-avatar {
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

.identity-avatar .v-img {
  width: 100%;
  height: 100%;
}

.identity-copy {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.identity-copy strong {
  font-size: 17px;
  overflow-wrap: anywhere;
}
.identity-details {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12px;
  color: var(--site-muted);
}
.identity-destination {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--site-accent);
  font-weight: 750;
}
.content-module {
  display: grid;
  grid-template-columns: 28% minmax(0, 1fr);
  align-items: center;
  gap: 32px;
  padding: 30px 0;
  border-bottom: 1px solid var(--site-line);
}
.module-title {
  margin: 0;
  color: var(--site-ink);
  font-size: 30px;
  font-weight: 600;
  letter-spacing: 0;
  line-height: 1.1;
}

.module-operation {
  min-width: 0;
}

.module-action-link {
  position: relative;
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) 20px;
  align-items: center;
  gap: 11px;
  width: 100%;
  min-width: 0;
  min-height: 84px;
  margin-left: 0;
  padding: 14px 16px;
  border: 1px solid var(--site-ink);
  border-radius: 16px;
  background: var(--site-warm);
  box-shadow: 6px 6px 0 var(--site-pink);
  color: var(--site-ink);
  text-decoration: none;
}

.module-action-icon {
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  border-radius: 50%;
  background: var(--site-surface);
  color: var(--site-accent);
}

.module-action-icon-image {
  display: block;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  object-fit: cover;
}

.module-action-copy {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.module-action-title {
  font-size: 15px;
  font-weight: 750;
  line-height: 1.35;
}

.module-action-description {
  color: var(--site-muted);
  font-size: 11px;
  line-height: 1.5;
}

.common-data-content {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}
.more-links,
.external-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0 26px;
}
.more-links a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  color: var(--site-ink);
  font-size: 14px;
  font-weight: 650;
  text-decoration: none;
}
.external-links {
  width: 100%;
  border-top: 1px solid var(--site-line);
}
.external-links a {
  color: var(--site-muted);
  font-size: 13px;
  font-weight: 500;
}
@media (max-width: 900px) {
  .account-page {
    width: min(100% - 48px, 700px);
  }
  .account-header,
  .content-module {
    grid-template-columns: 1fr;
    gap: 18px;
  }
  .account-header h1 {
    font-size: 44px;
  }
  .account-header h1 em {
    font-size: 30px;
  }
  .account-intro {
    margin-top: 12px;
    font-size: 14px;
  }
  .content-module {
    padding: 22px 0;
  }
  .module-title {
    font-size: 24px;
  }
}
@media (max-width: 600px) {
  .account-page {
    width: calc(100% - 32px);
    padding: 16px 0 36px;
  }
  .account-header {
    padding: 8px 0 26px;
  }
  .account-header h1 em {
    font-size: 26px;
  }
  .identity-card,
  .login-card-trigger {
    min-height: 100px;
    padding: 14px;
  }
  .common-data-content {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .import-actions {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 173px), 1fr));
  }
  .module-action-link {
    min-height: 68px;
    padding: 10px;
    gap: 6px;
    grid-template-columns: 32px minmax(0, 1fr) 18px;
  }
  .module-action-icon,
  .module-action-icon-image {
    width: 32px;
    height: 32px;
  }
  .module-action-title {
    font-size: 14px;
  }
  .import-actions .module-action-link {
    grid-template-columns: 32px minmax(0, 1fr) 18px;
    column-gap: 3px;
    padding-inline: 6px;
  }
  .import-actions .module-action-title {
    font-size: 13px;
  }
  .more-links,
  .external-links {
    column-gap: 14px;
  }
}
.debug-footer {
  margin-top: 18px;
  color: var(--site-muted);
  font-size: 10px;
  line-height: 1.4;
  text-align: center;
}
</style>
