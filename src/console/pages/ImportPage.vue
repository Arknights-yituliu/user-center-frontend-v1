<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import SklandImport from '../components/SklandImport.vue'
import MaaImport from '../components/MaaImport.vue'
import PatManager from '../components/PatManager.vue'

const route = useRoute()
const tabs = [
  { key: 'skland', text: '森空岛导入' },
  { key: 'json', text: 'MAA JSON 导入' },
  { key: 'third-party', text: '个人访问令牌 (PAT)' },
]
const tab = computed(() => tabs.find((item) => item.key === route.query.tab)?.key ?? 'skland')
</script>

<template>
  <section class="cc-card">
    <nav class="cc-tabs" aria-label="数据导入方式">
      <RouterLink
        v-for="item in tabs"
        :key="item.key"
        :to="{
          path: route.path,
          query: { ...route.query, tab: item.key === 'skland' ? undefined : item.key },
        }"
        :aria-current-value="item.key === tab ? 'page' : 'false'"
        >{{ item.text }}</RouterLink
      >
    </nav>
    <MaaImport v-if="tab === 'json'" />
    <PatManager v-else-if="tab === 'third-party'" />
    <SklandImport v-else />
  </section>
</template>
