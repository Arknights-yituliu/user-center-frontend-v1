<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { getTclToken, getTclUid, sessionExpired, syncRestoredSession } from './api/user-center/request'
import { accountIdentity, loadAccountProfile } from './composables/accountIdentity'
import { useLogout } from './composables/useLogout'
import arknightsIcon from './assets/ak.webp'
import endfieldIcon from './assets/ef.webp'
import ClassicShell from './components/ClassicShell.vue'

const route = useRoute()
const { loggingOut, handleLogout } = useLogout()
const loggedIn = ref(!!getTclToken())
const accountMenuOpen = ref(false)
onMounted(() => window.addEventListener('storage', syncRestoredSession))
onUnmounted(() => window.removeEventListener('storage', syncRestoredSession))
watch(sessionExpired, (expired) => {
  loggedIn.value = !expired && Boolean(getTclToken())
  if (expired) {
    accountMenuOpen.value = false
    accountIdentity.value = null
  }
})
const avatarFailed = ref(false)
const displayName = computed(() => accountIdentity.value?.nickname || '我的账号')
const nicknameBox = ref<HTMLElement | null>(null)
watch(nicknameBox, (box, _, onCleanup) => {
  const text = box?.firstElementChild
  if (!box || !(text instanceof HTMLElement)) return

  const observer = new ResizeObserver(() => {
    const ratio = Math.min(1, box.clientWidth / (text.offsetWidth || 1))
    text.style.transform = `scale(${ratio}, ${Math.max(0.85, ratio)})`
  })
  observer.observe(box)
  observer.observe(text)
  onCleanup(() => observer.disconnect())
})
watch(
  () => accountIdentity.value?.avatar,
  () => {
    avatarFailed.value = false
  },
)
let activeUid = getTclUid()
const mobileNavigationOpen = ref(false)

interface NavigationLink {
  to: string
  label: string
  icon: string
  image?: string
}

interface NavigationMenu {
  key: string
  label: string
  icon: string
  items: NavigationLink[]
}

type NavigationItem = NavigationLink | NavigationMenu

const siteNavigation: NavigationItem[] = [
  {
    key: 'game-data',
    label: '游戏数据',
    icon: 'mdi-gamepad-variant-outline',
    items: [
      {
        to: '/gamedata/arknights',
        label: '明日方舟',
        icon: 'mdi-gamepad-variant-outline',
        image: arknightsIcon,
      },
      {
        to: '/gamedata/endfield',
        label: '明日方舟：终末地',
        icon: 'mdi-cube-outline',
        image: endfieldIcon,
      },
    ],
  },
  { to: '/gamedata-import', label: '数据导入', icon: 'mdi-database-import-outline' },
  { to: '/projects', label: 'Token/授权管理', icon: 'mdi-key-outline' },
  { to: '/user-guide', label: '用户指南', icon: 'mdi-book-open-variant-outline' },
  { to: '/developer', label: '开发者中心', icon: 'mdi-console-line' },
  { to: '/console', label: '控制台', icon: 'mdi-view-dashboard-outline' },
  { to: '/about', label: '关于酸橙云', icon: 'mdi-information-outline' },
]

const classicMode = computed(() => !!route.meta.classicShell)
const isLanding = computed(() => route.name === 'LANDING')
const loginRoute = computed(() =>
  classicMode.value ? 'CLASSIC_LOGIN' : route.meta.console ? 'CONSOLE_LOGIN' : 'LOGIN',
)
const showSessionNotice = computed(() => sessionExpired.value && !route.meta.authFlow)

watch(
  () => route.fullPath,
  () => {
    accountMenuOpen.value = false
    loggedIn.value = !sessionExpired.value && !!getTclToken()
    if (!loggedIn.value || activeUid !== getTclUid()) accountIdentity.value = null
    activeUid = getTclUid()
    // 首页与个人中心自行加载资料，并同步到顶栏。
    if (
      route.name &&
      !classicMode.value &&
      !isLanding.value &&
      !route.meta.authFlow &&
      loggedIn.value &&
      !accountIdentity.value &&
      route.name !== 'ACCOUNT' &&
      route.name !== 'USER_PROFILE'
    ) {
      void loadAccountProfile().catch(() => {
        /* 资料不可用时仍可打开账号菜单。 */
      })
    }
    mobileNavigationOpen.value = false
  },
  { immediate: true },
)

function isNavigationActive(path: string): boolean {
  return route.path === path || route.path.startsWith(`${path}/`)
}

function isNavigationMenu(item: NavigationItem): item is NavigationMenu {
  return 'items' in item
}

function isNavigationItemActive(item: NavigationItem): boolean {
  return isNavigationMenu(item)
    ? item.items.some((child) => isNavigationActive(child.to))
    : isNavigationActive(item.to)
}

function toggleMobileNavigation(): void {
  accountMenuOpen.value = false
  mobileNavigationOpen.value = !mobileNavigationOpen.value
}

function closeMobileNavigation(): void {
  mobileNavigationOpen.value = false
}
</script>

<template>
  <v-app>
    <v-snackbar :model-value="showSessionNotice" :timeout="-1" location="top" multi-line>
      登录已失效。请在新标签页登录原账号，再回到此页继续操作。未保存的内容仅保留在当前页面。
      <template #actions>
        <v-btn :to="{ name: loginRoute }" target="_blank" rel="noopener" color="amber-lighten-3">
          重新登录
        </v-btn>
      </template>
    </v-snackbar>
    <ClassicShell v-if="classicMode" />
    <RouterView v-else-if="route.meta.console" />
    <div v-else class="site-shell" :class="{ 'site-shell-landing': isLanding }">
      <header v-if="!isLanding && !route.meta.authFlow" class="site-header" @keydown.esc="closeMobileNavigation">
        <div class="header-inner">
          <nav class="header-primary" aria-label="主导航">
            <button
              class="site-nav-toggle"
              type="button"
              :aria-label="mobileNavigationOpen ? '关闭页面导航' : '打开页面导航'"
              aria-controls="site-mobile-nav"
              :aria-expanded="mobileNavigationOpen"
              @click="toggleMobileNavigation"
            >
              <v-icon :icon="mobileNavigationOpen ? 'mdi-close' : 'mdi-menu'"></v-icon>
            </button>
            <RouterLink to="/home" class="brand" aria-label="酸橙云首页" @click="closeMobileNavigation">
              <span class="brand-mark">
                <img src="/logo.svg" alt="" width="30" height="30" />
              </span>
              <span class="brand-copy">
                <strong>酸橙云</strong>
                <small>THIS LAND CLOUD</small>
              </span>
            </RouterLink>

            <template
              v-for="item in siteNavigation"
              :key="isNavigationMenu(item) ? item.key : item.to"
            >
              <v-menu v-if="isNavigationMenu(item)" location="bottom start" :offset="4">
                <template #activator="{ props }">
                  <button
                    v-bind="props"
                    class="site-nav-link site-nav-menu-trigger"
                    :class="{ 'site-nav-link-active': isNavigationItemActive(item) }"
                    type="button"
                    :aria-current="isNavigationItemActive(item) ? 'page' : undefined"
                  >
                    <v-icon :icon="item.icon" size="17" aria-hidden="true"></v-icon>
                    <span>{{ item.label }}</span>
                    <v-icon icon="mdi-chevron-down" size="16" aria-hidden="true"></v-icon>
                  </button>
                </template>

                <div class="site-nav-dropdown" role="menu">
                  <RouterLink
                    v-for="child in item.items"
                    :key="child.to"
                    class="site-nav-dropdown-link"
                    :class="{ 'site-nav-dropdown-link-active': isNavigationActive(child.to) }"
                    :to="child.to"
                    role="menuitem"
                    @click="closeMobileNavigation"
                  >
                    <img
                      v-if="child.image"
                      class="site-nav-item-image"
                      :src="child.image"
                      alt=""
                      width="18"
                      height="18"
                      aria-hidden="true"
                    />
                    <v-icon v-else :icon="child.icon" size="18" aria-hidden="true"></v-icon>
                    <span>{{ child.label }}</span>
                  </RouterLink>
                </div>
              </v-menu>

              <RouterLink
                v-else
                class="site-nav-link"
                :class="{ 'site-nav-link-active': isNavigationItemActive(item) }"
                :to="item.to"
                :aria-current="isNavigationItemActive(item) ? 'page' : undefined"
              >
                <v-icon :icon="item.icon" size="17" aria-hidden="true"></v-icon>
                <span>{{ item.label }}</span>
              </RouterLink>
            </template>
          </nav>

          <div class="header-actions">
            <v-menu
              v-if="loggedIn"
              v-model="accountMenuOpen"
              location="bottom end"
              :offset="6"
              :min-width="144"
            >
              <template #activator="{ props }">
                <button
                  v-bind="props"
                  class="account-link"
                  type="button"
                  :title="displayName"
                  :disabled="loggingOut"
                  @click="closeMobileNavigation"
                >
                  <span ref="nicknameBox" class="header-nickname">
                    <span>{{ displayName }}</span>
                  </span>
                  <span class="header-avatar" aria-hidden="true">
                    <img
                      v-if="accountIdentity?.avatar && !avatarFailed"
                      :src="accountIdentity.avatar"
                      alt=""
                      @error="avatarFailed = true"
                    />
                    <template v-else-if="accountIdentity?.nickname">{{
                      Array.from(displayName)[0]
                    }}</template>
                    <v-icon v-else icon="mdi-account-outline" size="18" />
                  </span>
                </button>
              </template>
              <div class="site-nav-dropdown account-menu" role="menu" aria-label="账号菜单">
                <RouterLink class="site-nav-dropdown-link" to="/account" role="menuitem"
                  ><v-icon icon="mdi-account-outline" size="18" />个人中心</RouterLink
                >
                <button
                  class="site-nav-dropdown-link"
                  type="button"
                  role="menuitem"
                  :disabled="loggingOut"
                  @click="handleLogout"
                >
                  <v-icon icon="mdi-logout-variant" size="18" />退出
                </button>
              </div>
            </v-menu>
            <RouterLink v-else to="/login" class="login-link" @click="closeMobileNavigation"
              >登录</RouterLink
            >
          </div>
        </div>

        <nav
          v-if="mobileNavigationOpen"
          id="site-mobile-nav"
          class="site-mobile-nav"
          aria-label="页面导航"
        >
          <template
            v-for="item in siteNavigation"
            :key="isNavigationMenu(item) ? item.key : item.to"
          >
            <div v-if="isNavigationMenu(item)" class="site-mobile-nav-group">
              <div
                class="site-mobile-nav-heading"
                :class="{ 'site-mobile-nav-link-active': isNavigationItemActive(item) }"
              >
                <v-icon :icon="item.icon" size="19" aria-hidden="true"></v-icon>
                <span>{{ item.label }}</span>
              </div>
              <RouterLink
                v-for="child in item.items"
                :key="child.to"
                class="site-mobile-nav-link site-mobile-nav-link-child"
                :class="{ 'site-mobile-nav-link-active': isNavigationActive(child.to) }"
                :to="child.to"
                :aria-current="isNavigationActive(child.to) ? 'page' : undefined"
                @click="closeMobileNavigation"
              >
                <img
                  v-if="child.image"
                  class="site-nav-item-image"
                  :src="child.image"
                  alt=""
                  width="18"
                  height="18"
                  aria-hidden="true"
                />
                <v-icon v-else :icon="child.icon" size="18" aria-hidden="true"></v-icon>
                <span>{{ child.label }}</span>
                <v-icon icon="mdi-arrow-top-right" size="16" aria-hidden="true"></v-icon>
              </RouterLink>
            </div>

            <RouterLink
              v-else
              class="site-mobile-nav-link"
              :class="{ 'site-mobile-nav-link-active': isNavigationItemActive(item) }"
              :to="item.to"
              :aria-current="isNavigationItemActive(item) ? 'page' : undefined"
              @click="closeMobileNavigation"
            >
              <v-icon :icon="item.icon" size="19" aria-hidden="true"></v-icon>
              <span>{{ item.label }}</span>
              <v-icon icon="mdi-arrow-top-right" size="16" aria-hidden="true"></v-icon>
            </RouterLink>
          </template>
        </nav>
      </header>

      <main class="site-main" :class="{ 'site-main-landing': isLanding }">
        <RouterView :key="route.meta.authFlow ? route.fullPath : undefined" />
      </main>
    </div>
  </v-app>
</template>

<style>
:root {
  --site-ink: #173a63;
  --site-muted: #55758a;
  --site-paper: #eaf7f7;
  --site-surface: #fffdf6;
  --site-line: #a9dde2;
  --site-accent: #1976c5;
  --site-accent-soft: #d5f2f3;
  --site-green: #36bfc8;
  --site-cyan: #5bc7d4;
  --site-warm: #ffd23f;
  --site-pink: #ef78a8;
  --site-shadow: 0 18px 50px rgb(25 118 197 / 0.12);
  --v-theme-font-family:
    'Inter', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', -apple-system,
    BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html,
body,
#app {
  min-height: 100%;
  margin: 0;
}

body {
  background: var(--site-paper);
  color: var(--site-ink);
  font-family: var(--v-theme-font-family);
  -webkit-font-smoothing: antialiased;
}

button,
a {
  font: inherit;
}

a {
  color: inherit;
  text-decoration: none;
}

.site-shell {
  min-height: 100vh;
  background: var(--site-paper);
}

.site-shell-landing {
  min-width: 0;
}

.site-header {
  position: sticky;
  top: 0;
  z-index: 30;
  background: var(--site-accent);
  box-shadow: 0 4px 14px rgb(23 58 99 / 0.04);
}

.header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  max-width: 1440px;
  min-height: 60px;
  margin: 0 auto;
  padding: 0 32px;
}

.header-primary {
  display: flex;
  align-self: stretch;
  min-width: 0;
  flex: 1 1 auto;
  align-items: stretch;
  overflow-x: auto;
  scrollbar-width: none;
}

.header-primary::-webkit-scrollbar {
  display: none;
}

.brand,
.site-nav-link {
  position: relative;
  display: inline-flex;
  min-height: 60px;
  align-items: center;
  gap: 7px;
  padding: 0 14px;
  color: rgb(255 253 246 / 0.72);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  transition:
    background-color 160ms ease,
    color 160ms ease;
}

.site-nav-link:hover,
.site-nav-link-active {
  background: rgb(255 253 246 / 0.12);
  color: var(--site-surface);
}

.site-nav-link::after {
  position: absolute;
  right: 14px;
  bottom: 0;
  left: 14px;
  height: 3px;
  background: transparent;
  content: '';
}

.site-nav-link-active::after {
  background: var(--site-warm);
}

.brand {
  flex-shrink: 0;
}

.brand:hover {
  background: rgb(255 253 246 / 0.12);
}

.brand-mark {
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border-radius: 10px;
  background: transparent;
}

.brand-mark img {
  display: block;
  width: 34px;
  height: 34px;
  filter: none;
}

.brand-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  line-height: 1;
}

.brand-copy strong {
  color: var(--site-surface);
  font-size: 16px;
  font-weight: 750;
  letter-spacing: 0.02em;
}

.brand-copy small {
  color: rgb(255 253 246 / 0.72);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.18em;
}

.login-link,
.account-link {
  border: 0;
  background: transparent;
  color: var(--site-surface);
  cursor: pointer;
}

.console-entry {
  display: inline-flex;
  min-height: 32px;
  align-items: center;
  gap: 6px;
  padding-inline: 9px;
  border: 1px solid rgb(255 255 255 / 0.5);
  border-radius: 6px;
  color: var(--site-surface);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.console-entry:hover {
  background: rgb(255 255 255 / 0.15);
}

.login-link:hover {
  color: var(--site-ink);
}

.account-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  padding: 4px;
  min-height: 44px;
  min-width: 0;
}

.account-link:hover,
.account-link[aria-expanded='true'] {
  background: rgb(255 253 246 / 0.12);
  border-radius: 6px;
}
.header-avatar {
  display: grid;
  place-items: center;
  flex: 0 0 30px;
  height: 30px;
  overflow: hidden;
  border-radius: 50%;
  background: var(--site-accent-soft);
  color: var(--site-ink);
}
.header-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.header-nickname {
  display: flex;
  justify-content: flex-end;
  min-width: 0;
  white-space: nowrap;
  line-height: 1.4;
}
.header-nickname > span {
  flex: none;
  transform-origin: right center;
}
.site-nav-dropdown.account-menu {
  min-width: 144px;
  border-radius: 6px;
}
.account-menu button {
  border: 0;
  background: transparent;
  cursor: pointer;
}
.account-menu .site-nav-dropdown-link {
  border-radius: 4px;
}
.account-menu .site-nav-dropdown-link:focus-visible {
  outline: 2px solid var(--site-accent);
}

.header-actions {
  display: flex;
  align-items: center;
  flex: 0 0 auto;
  gap: 18px;
  margin-left: 24px;
}

.site-nav-toggle {
  display: none;
  width: 32px;
  height: 32px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--site-surface);
  cursor: pointer;
}

.site-nav-toggle:hover {
  background: rgb(255 253 246 / 0.12);
}

.site-mobile-nav {
  display: none;
}

.login-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 8px;
  font-size: 13px;
  font-weight: 700;
}

.site-nav-menu-trigger {
  border: 0;
  background: transparent;
  cursor: pointer;
}

.site-nav-menu-trigger .v-icon:last-child {
  margin-left: -2px;
}

.site-nav-dropdown {
  display: grid;
  min-width: 210px;
  gap: 4px;
  padding: 6px;
  border: 1px solid var(--site-line);
  background: var(--site-surface);
  box-shadow: var(--site-shadow);
}

.site-nav-dropdown-link {
  display: flex;
  min-height: 40px;
  align-items: center;
  gap: 9px;
  padding: 0 10px;
  color: var(--site-ink);
  font-size: 13px;
  font-weight: 700;
}

.site-nav-item-image {
  display: block;
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  border-radius: 4px;
  object-fit: cover;
}

.site-nav-dropdown-link:hover,
.site-nav-dropdown-link-active {
  background: var(--site-accent-soft);
  color: var(--site-accent);
}

.site-main {
  min-height: calc(100vh - 60px);
}

.site-main-landing {
  min-height: 100vh;
}

@media (max-width: 700px) {
  .header-inner {
    min-height: 54px;
    padding: 0 16px;
  }

  .header-actions {
    gap: 6px;
  }

  .site-main {
    min-height: calc(100vh - 55px);
  }

  .site-main-landing {
    min-height: 100vh;
  }
}

@media (max-width: 1140px) {
  .header-primary {
    flex: none;
    align-items: center;
    overflow: hidden;
  }

  .header-actions {
    flex-shrink: 1;
    min-width: 0;
  }

  .header-primary .site-nav-link {
    display: none;
  }

  .site-nav-toggle {
    display: grid;
  }

  .site-mobile-nav {
    display: grid;
    max-height: calc(100dvh - 76px);
    overflow-y: auto;
    overscroll-behavior: contain;
    gap: 4px;
    padding: 8px 16px 14px;
    border-top: 1px solid rgb(255 253 246 / 0.14);
    background: var(--site-accent);
  }

  .site-mobile-nav-link {
    display: grid;
    grid-template-columns: 24px minmax(0, 1fr) 18px;
    gap: 10px;
    align-items: center;
    min-height: 44px;
    padding: 0 12px;
    color: rgb(255 253 246 / 0.78);
    font-size: 13px;
    font-weight: 700;
  }

  .site-mobile-nav-group {
    display: grid;
    gap: 4px;
  }

  .site-mobile-nav-heading {
    display: grid;
    grid-template-columns: 24px minmax(0, 1fr) 18px;
    gap: 10px;
    align-items: center;
    min-height: 44px;
    padding: 0 12px;
    color: rgb(255 253 246 / 0.78);
    font-size: 13px;
    font-weight: 700;
  }

  .site-mobile-nav-link-child {
    padding-left: 46px;
  }

  .site-mobile-nav-link:hover,
  .site-mobile-nav-link-active {
    background: rgb(255 253 246 / 0.14);
    color: var(--site-surface);
  }

  .site-mobile-nav-link-active {
    box-shadow: inset 3px 0 0 var(--site-warm);
  }
}

@media (max-width: 520px) {
  .header-inner:has(.account-link) {
    padding-inline: 8px;
  }

  .header-inner:has(.account-link) .brand {
    padding-inline: 4px;
    gap: 2px;
  }

  .brand-copy small {
    display: none;
  }

  .header-actions {
    margin-left: 6px;
  }
}
</style>
