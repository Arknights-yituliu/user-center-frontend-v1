<template>
  <div class="operator-editor-empty operator-editor-shell">
    <h2>登录后查看游戏档案</h2>
    <RouterLink
      class="operator-import-button"
      :to="{ path: '/login', query: { returnTo: $route.fullPath } }"
    >
      <v-icon icon="mdi-login-variant" size="18" />登录
    </RouterLink>
  </div>
</template>
