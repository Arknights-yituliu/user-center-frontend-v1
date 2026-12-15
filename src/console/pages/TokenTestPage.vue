<script setup lang="ts">
import { ref, onUnmounted } from 'vue'
import { RouterLink } from 'vue-router'
import { PAT_READ_PATHS, readPatGameData, type PatGame } from '../../api/user-center/pat-data-api'
import { gameLabel } from '../../types/skland-import'
import { useAction } from '../state'

const token = ref('')
const game = ref<PatGame>('arknights')
const result = ref<{ status: number; data: unknown }>()
const controller = new AbortController()
const { busy, error, run } = useAction()
onUnmounted(() => controller.abort())

function submit(): void {
  void run(async () => {
    result.value = undefined
    const response = await readPatGameData(game.value, token.value, controller.signal)
    result.value = { status: response.status, data: response.data }
  })
}
</script>

<template>
  <section class="cc-card">
    <header class="cc-card-head">
      <h2>读取云端数据</h2>
      <RouterLink class="cc-link" to="/console/gamedata-import?tab=third-party"
        >管理令牌</RouterLink
      >
    </header>
    <form class="cc-form cc-card-body" @submit.prevent="submit">
      <label class="cc-field"
        ><span>游戏</span
        ><select v-model="game" :disabled="busy">
          <option v-for="(_, key) in PAT_READ_PATHS" :key="key" :value="key">
            {{ gameLabel(key) }}
          </option>
        </select></label
      >
      <label class="cc-field"
        ><span>个人访问令牌</span
        ><input v-model="token" type="password" required autocomplete="off" :disabled="busy"
      /></label>
      <p class="cc-muted">GET {{ PAT_READ_PATHS[game] }}</p>
      <div>
        <button class="cc-btn cc-primary" type="submit" :disabled="busy">
          {{ busy ? '正在读取…' : '发送读取请求' }}
        </button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
    </form>
  </section>
  <section v-if="result" class="cc-card">
    <header class="cc-card-head">
      <h2>接口响应</h2>
      <span class="cc-pill">HTTP {{ result.status }}</span>
    </header>
    <div class="cc-card-body">
      <pre class="cc-code">{{ JSON.stringify(result.data, null, 2) }}</pre>
    </div>
  </section>
</template>
