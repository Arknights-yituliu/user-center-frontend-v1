<script setup lang="ts">
import { onBeforeUnmount, reactive } from 'vue'
import { RouterLink } from 'vue-router'
import { TCL_BASE_URL } from '../api/BASE_URL'
import arknightsIcon from '../assets/ak.webp'
import endfieldIcon from '../assets/ef.webp'
import {
  PAT_READ_PATHS as readPaths,
  readPatGameData,
  type PatGame,
} from '../api/user-center/pat-data-api'

interface ReadResult {
  path: string
  status: number | null
  body: unknown
}

interface GameTest {
  game: PatGame
  title: string
  icon: string
  token: string
  loading: boolean
  message: string
  results: ReadResult[]
}

const tests = reactive<GameTest[]>([
  {
    game: 'arknights',
    title: '明日方舟',
    icon: arknightsIcon,
    token: '',
    loading: false,
    message: '',
    results: [],
  },
  {
    game: 'endfield',
    title: '终末地',
    icon: endfieldIcon,
    token: '',
    loading: false,
    message: '',
    results: [],
  },
])

const controllers = new Set<AbortController>()

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isSuccess(result: ReadResult): boolean {
  return (
    result.status !== null &&
    result.status >= 200 &&
    result.status < 300 &&
    isRecord(result.body) &&
    result.body.code === 200
  )
}

function formatJson(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2)
}

async function testRead(item: GameTest): Promise<void> {
  const token = item.token.trim().replace(/^Bearer\s+/i, '')
  if (item.loading || !token) return
  const controller = new AbortController()
  controllers.add(controller)
  item.loading = true
  item.results = []
  item.message = '正在读取…'

  try {
    const response = await readPatGameData(item.game, token, controller.signal)
    const result = { path: readPaths[item.game], status: response.status, body: response.data }
    item.results.push(result)
    item.message = isSuccess(result) ? '数据读取成功。' : '读取失败，请查看返回 JSON。'
  } catch (error) {
    if (controller.signal.aborted) return
    item.message = '读取失败。'
    item.results.push({
      path: '请求错误',
      status: null,
      body: { error: error instanceof Error ? error.message : '网络请求失败' },
    })
  } finally {
    controllers.delete(controller)
    item.loading = false
  }
}

onBeforeUnmount(() => {
  for (const controller of controllers) controller.abort()
})
</script>

<template>
  <v-container>
    <h1>Token 读取测试</h1>
    <p><RouterLink to="/developer">返回开发者中心</RouterLink></p>
    <p>粘贴对应游戏的读 Token，测试数据读取接口。下方直接展示完整返回 JSON。</p>

    <section v-for="item in tests" :key="item.game" :data-game="item.game">
      <h2 class="read-token-game-title">
        <img :src="item.icon" alt="" aria-hidden="true" />
        <span>{{ item.title }}</span>
      </h2>
      <p>
        数据读取接口：
        <code>GET {{ TCL_BASE_URL }}{{ readPaths[item.game] }}</code>
      </p>
      <p v-if="item.game === 'endfield'">
        按令牌绑定的角色和服务器读取玩家数据。此前生成的令牌若读取失败，请在对应服务器的账号下重新生成。
      </p>
      <form @submit.prevent="testRead(item)">
        <v-textarea
          v-model="item.token"
          @update:model-value="item.results = []; item.message = ''"
          :label="`${item.title}读 Token`"
          rows="2"
          variant="outlined"
          autocomplete="off"
          spellcheck="false"
          :disabled="item.loading"
          hide-details
        />
        <v-btn type="submit" :loading="item.loading" :disabled="item.loading || !item.token.trim()">
          测试读取
        </v-btn>
      </form>
      <p role="status">{{ item.message }}</p>
      <div v-for="(result, index) in item.results" :key="index">
        <p>
          {{ result.path
          }}<template v-if="result.status !== null"> · HTTP {{ result.status }}</template>
        </p>
        <div
          class="json-preview"
          role="region"
          :aria-label="`${item.title}接口返回 JSON`"
          tabindex="0"
        >
          <pre>{{ formatJson(result.body) }}</pre>
        </div>
      </div>
    </section>
  </v-container>
</template>

<style scoped>
section code {
  overflow-wrap: anywhere;
}

.read-token-game-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.read-token-game-title img {
  display: block;
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  object-fit: contain;
}

.json-preview {
  height: 400px;
  overflow: auto;
  padding: 12px 16px;
  border: 1px solid var(--site-line);
  border-radius: 4px;
  background: #1e1e1e;
  color: #fff;
}

.json-preview pre {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
