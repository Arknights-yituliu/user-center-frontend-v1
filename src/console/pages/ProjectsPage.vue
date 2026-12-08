<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { projects } from '../../data/projects'
import ConsoleState from '../components/ConsoleState.vue'

const search = ref('')
const rows = computed(() =>
  projects.filter((item) => `${item.name} ${item.category}`.includes(search.value.trim())),
)
</script>

<template>
  <section class="cc-card">
    <header class="cc-card-head">
      <h2>已入驻工具</h2>
      <div class="cc-toolbar">
        <input
          v-model="search"
          type="search"
          aria-label="搜索工具"
          placeholder="按名称或游戏搜索"
        /><RouterLink class="cc-btn" to="/console/gamedata-import?tab=third-party"
          >令牌管理</RouterLink
        >
      </div>
    </header>
    <ConsoleState :empty="rows.length ? undefined : '没有匹配的工具。'">
      <div class="cc-table-wrap">
        <table class="cc-table">
          <thead>
            <tr>
              <th>工具名称</th>
              <th>游戏</th>
              <th>接入方式</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in rows" :key="item.slug">
              <td>
                <strong>{{ item.name }}</strong>
                <p class="cc-muted">{{ item.description }}</p>
              </td>
              <td>{{ item.category }}</td>
              <td>
                <span class="cc-pill">{{ item.connection.modeLabel }}</span>
              </td>
              <td>
                <RouterLink
                  v-if="item.connection.mode === 'oauth'"
                  class="cc-link"
                  to="/console/user/oauth-grants"
                  >管理授权</RouterLink
                ><RouterLink
                  v-else-if="item.connection.mode === 'token'"
                  class="cc-link"
                  to="/console/gamedata-import?tab=third-party"
                  >管理令牌</RouterLink
                ><RouterLink v-else class="cc-link" to="/console/user-guide#data"
                  >查看同步说明</RouterLink
                >
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </ConsoleState>
  </section>
</template>
