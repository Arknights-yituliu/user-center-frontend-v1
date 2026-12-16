<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { getTclToken, sessionExpired } from '../api/user-center/request'
import { logoutTclSession } from '../api/user-center/user-api'
import './console.css'

const groups = [
  {
    title: '工作台',
    icon: 'mdi-view-dashboard-outline',
    links: [{ title: '总览', to: '/console' }],
  },
  {
    title: '游戏数据',
    icon: 'mdi-database-outline',
    links: [
      { title: '明日方舟', to: '/console/gamedata/arknights' },
      { title: '明日方舟：终末地', to: '/console/gamedata/endfield' },
      { title: '数据导入', to: '/console/gamedata-import' },
    ],
  },
  {
    title: '账号与开发',
    icon: 'mdi-shield-account-outline',
    links: [
      { title: '账号管理', to: '/console/home', related: '/console/user/email' },
      { title: '授权应用', to: '/console/user/oauth-grants' },
      { title: '开发者中心', to: '/console/developer' },
    ],
  },
  {
    title: '工具与文档',
    icon: 'mdi-tools',
    links: [
      { title: '工具列表', to: '/console/projects' },
      { title: '读取令牌测试', to: '/console/read-token-test' },
      { title: '用户指南', to: '/console/user-guide' },
    ],
  },
]

const route = useRoute()
const router = useRouter()
const { width } = useDisplay()
const mobile = computed(() => width.value <= 800)
const navOpen = ref(false)
const showNav = computed(() => (mobile.value ? navOpen.value : !navOpen.value))
const session = ref(Boolean(getTclToken()))
const signingOut = ref(false)
const toggle = ref<HTMLButtonElement>()
const closeButton = ref<HTMLButtonElement>()
const groupName = computed(
  () =>
    groups.find((group) =>
      group.links.some((link) => link.to === route.path || link.related === route.path),
    )?.title,
)
const loginTo = computed(() => ({ name: 'CONSOLE_LOGIN', query: { returnTo: route.fullPath } }))

watch(mobile, () => {
  navOpen.value = false
})
watch(sessionExpired, (expired) => {
  session.value = !expired && Boolean(getTclToken())
})
watch(
  () => route.fullPath,
  () => {
    session.value = Boolean(getTclToken())
    if (mobile.value && navOpen.value) void closeMobileNav()
  },
)

async function toggleNav(): Promise<void> {
  navOpen.value = !navOpen.value
  if (mobile.value && navOpen.value) {
    await nextTick()
    closeButton.value?.focus()
  }
}

async function closeMobileNav(): Promise<void> {
  if (!mobile.value || !navOpen.value) return
  navOpen.value = false
  await nextTick()
  toggle.value?.focus()
}

async function signOut(): Promise<void> {
  signingOut.value = true
  try {
    await logoutTclSession()
    session.value = false
    await router.replace('/console')
  } finally {
    signingOut.value = false
  }
}
</script>

<template>
  <div class="cc" :class="{ 'cc-nav-hidden': !showNav }" @keydown.esc="closeMobileNav">
    <header class="cc-top" :inert="mobile && navOpen">
      <div class="cc-top-brand">
        <button
          ref="toggle"
          class="cc-top-toggle"
          aria-label="切换侧栏"
          aria-controls="cc-sidebar"
          :aria-expanded="showNav"
          @click="toggleNav"
        >
          <v-icon icon="mdi-menu" size="22" aria-hidden="true" />
        </button>
        <RouterLink to="/console" class="cc-brand"
          ><img src="/logo.svg" alt="" width="25" height="25" /> 酸橙云</RouterLink
        >
        <span class="cc-top-product">控制台</span>
      </div>
      <div class="cc-top-actions">
        <RouterLink class="cc-help-link" to="/console/user-guide">
          <v-icon icon="mdi-book-open-outline" size="16" aria-hidden="true" />文档
        </RouterLink>
        <RouterLink to="/home">返回主站</RouterLink>
        <button
          v-if="session"
          type="button"
          class="cc-session-action"
          :disabled="signingOut"
          @click="signOut"
        >
          <v-icon icon="mdi-logout-variant" size="16" aria-hidden="true" />
          退出登录
        </button>
        <RouterLink
          v-else-if="route.name !== 'CONSOLE_LOGIN'"
          class="cc-session-action"
          :to="loginTo"
        >
          <v-icon icon="mdi-login-variant" size="16" aria-hidden="true" />登录
        </RouterLink>
      </div>
    </header>

    <button
      v-if="mobile && navOpen"
      class="cc-mask"
      aria-label="关闭侧栏"
      tabindex="-1"
      @click="closeMobileNav"
    ></button>
    <aside v-show="showNav" id="cc-sidebar" class="cc-sidebar">
      <div class="cc-sidebar-title">
        酸橙云控制台<button
          ref="closeButton"
          class="cc-close-nav"
          aria-label="关闭侧栏"
          @click="closeMobileNav"
        >
          <v-icon icon="mdi-close" size="20" />
        </button>
      </div>
      <nav aria-label="控制台导航">
        <section v-for="group in groups" :key="group.title" class="cc-nav-group">
          <h2><v-icon :icon="group.icon" size="17" aria-hidden="true" />{{ group.title }}</h2>
          <RouterLink
            v-for="link in group.links"
            :key="link.to"
            :to="link.to"
            :class="{ 'cc-related': link.related === route.path }"
            @click="closeMobileNav"
            >{{ link.title }}</RouterLink
          >
        </section>
      </nav>
    </aside>

    <main class="cc-work" :inert="mobile && navOpen">
      <nav class="cc-crumb" aria-label="当前位置">
        <RouterLink to="/console">控制台</RouterLink
        ><span v-if="groupName && route.path !== '/console'">{{ groupName }}</span
        ><span aria-current="page">{{ route.meta.title }}</span>
      </nav>
      <h1 class="cc-title">{{ route.meta.title }}</h1>
      <RouterView v-slot="{ Component }"
        ><component :is="Component" :key="`${route.path}:${session}`"
      /></RouterView>
    </main>
  </div>
</template>
