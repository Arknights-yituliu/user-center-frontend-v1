<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { listAkAccounts } from '../../api/user-center/ak-account-api'
import { listEfAccounts } from '../../api/user-center/ef-account-api'
import {
  endfieldAccessHint,
  matchesGamePat,
  issuePat,
  listPatScopes,
  listPats,
  revokePat,
  revokeAllPats,
  type PatIssueVO,
  type PatPayload,
  type PatScopeOption,
  type PatVO,
} from '../../api/user-center/pat-api'
import { copyText } from '../../utils/copy-text'
import { akKey, akLabel, efKey } from '../game'
import { useAction, useLoad } from '../state'
import ConsoleState from './ConsoleState.vue'

const scopes = useLoad<PatScopeOption[]>([], async () => (await listPatScopes()).data ?? [])
const tokens = useLoad<PatVO[]>([], async () => (await listPats()).data ?? [])
const { busy, error, notice, run } = useAction()
const issued = ref<PatIssueVO>()
const purpose = ref('')
const hours = ref(24)
const selectedScopes = ref<string[]>([])
const chosenAccount = ref('')
const pending = ref<number | 'all' | null>(null)
type Target = { key: string; label: string; payload: PatPayload }
const ak = useLoad<Target[]>([], async () =>
  ((await listAkAccounts()).data ?? []).map((account) => ({
    key: akKey(account),
    label: `明日方舟 · ${akLabel(account)}`,
    payload: { game_name: '明日方舟', game_uid: account.akUid, source: account.source },
  })),
)
const ef = useLoad<Target[]>([], async () =>
  (await listEfAccounts()).map((account) => ({
    key: efKey(account),
    label: `终末地 · ${account.roleId} / ${account.serverId}`,
    payload: {
      game_name: '终末地',
      game_uid: account.roleId,
      server_id: account.serverId,
      source: account.source,
    },
  })),
)
const accounts = computed(() => [...ak.data.value, ...ef.data.value])
const effectiveScopes = computed(() =>
  scopes.data.value
    .filter((scope) => selectedScopes.value.includes(scope.code))
    .map((scope) => scope.code),
)

const duplicateTarget = computed(() => {
  const target = accounts.value.find((account) => account.key === chosenAccount.value)
  return (
    target &&
    tokens.data.value.some(
      (pat) =>
        pat.expiresInSeconds > 0 &&
        matchesGamePat(pat, effectiveScopes.value.join(','), target.payload),
    )
  )
})

function loadAccounts(): void {
  void ak.load()
  void ef.load()
}

onMounted(() => {
  void scopes.load()
  void tokens.load()
  loadAccounts()
})

function create(): void {
  void run(async () => {
    if (duplicateTarget.value) return
    issued.value = undefined
    const name = purpose.value.trim()
    if (!name || !effectiveScopes.value.length) throw new Error('请输入用途并选择权限。')
    const target = accounts.value.find((account) => account.key === chosenAccount.value)
    if (chosenAccount.value && !target) throw new Error('所选游戏档案已不可用。')
    const { data } = await issuePat({
      name,
      expiresIn: hours.value * 3600,
      scope: effectiveScopes.value.join(','),
      payload: target?.payload,
    })
    if (!data?.token) throw new Error('服务端未返回新令牌。')
    issued.value = data
    await tokens.load()
  })
}

function revealCopy(token: string): void {
  if (!token) return
  void run(async () => {
    await copyText(token)
    notice.value = '已复制令牌。'
  })
}

function revoke(): void {
  const target = pending.value
  if (target === null) return
  void run(async () => {
    if (target === 'all') await revokeAllPats()
    else await revokePat(target)
    pending.value = null
    issued.value = undefined
    await tokens.load()
    notice.value = '令牌已撤销。'
  })
}
</script>

<template>
  <form class="cc-card-body cc-form" @submit.prevent="create">
    <h2 class="pat-heading">签发令牌</h2>
    <label class="cc-field"
      ><span>用途</span
      ><input v-model="purpose" maxlength="50" required placeholder="给工具使用的令牌名称"
    /></label>
    <label class="cc-field"
      ><span>有效期</span
      ><select v-model.number="hours">
        <option :value="24">1 天</option>
        <option :value="168">7 天</option>
        <option :value="720">30 天</option>
        <option :value="2160">90 天</option>
      </select></label
    >
    <label class="cc-field"
      ><span>默认游戏档案（可选）</span
      ><select v-model="chosenAccount">
        <option value="">不指定档案</option>
        <option v-for="item in accounts" :key="item.key" :value="item.key">{{ item.label }}</option>
      </select></label
    >
    <div v-if="ak.error.value || ef.error.value" class="cc-toolbar">
      <p role="alert">部分游戏档案加载失败。</p>
      <button class="cc-btn" type="button" @click="loadAccounts">重试</button>
    </div>
    <fieldset class="pat-scopes" :disabled="busy || scopes.loading.value">
      <legend>权限范围</legend>
      <div class="cc-checks">
        <label v-for="item in scopes.data.value" :key="item.code"
          ><input v-model="selectedScopes" type="checkbox" :value="item.code" />{{
            item.desc || item.code
          }}</label
        >
      </div>
    </fieldset>
    <p v-if="duplicateTarget" role="status">
      该档案已有相同单项权限的有效 Token，可在下方复制，撤销或过期后可重新签发。
    </p>
    <p v-if="effectiveScopes.length">
      {{ endfieldAccessHint(effectiveScopes.join(','), !!chosenAccount) }}
    </p>
    <div v-if="scopes.error.value" class="cc-toolbar">
      <p role="alert">{{ scopes.error.value }}</p>
      <button class="cc-btn" type="button" @click="scopes.load">重试</button>
    </div>
    <div class="cc-toolbar">
      <button
        class="cc-btn cc-primary"
        type="submit"
        :disabled="busy || duplicateTarget || !effectiveScopes.length"
      >
        签发 PAT</button
      ><RouterLink class="cc-link" to="/console/read-token-test">测试读取</RouterLink>
    </div>
    <div v-if="issued" class="cc-inline">
      <input :value="issued.token" type="password" readonly aria-label="新令牌" /><button
        class="cc-btn"
        type="button"
        @click="revealCopy(issued.token)"
      >
        复制新令牌
      </button>
      <small>{{ endfieldAccessHint(issued.scope, !!issued.payload) }}</small>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="notice" role="status">{{ notice }}</p>
  </form>
  <header class="cc-card-head">
    <h2>我的令牌</h2>
    <div class="cc-toolbar">
      <button class="cc-btn" :disabled="busy || tokens.loading.value" @click="tokens.load">
        刷新</button
      ><button
        v-if="tokens.data.value.length"
        class="cc-btn cc-danger"
        :disabled="busy"
        @click="pending = 'all'"
      >
        全部撤销
      </button>
    </div>
  </header>
  <div v-if="pending !== null" class="cc-card-body cc-toolbar">
    <strong>{{ pending === 'all' ? '撤销所有个人访问令牌？' : '撤销这个令牌？' }}</strong
    ><button class="cc-btn cc-danger" :disabled="busy" @click="revoke">确认撤销</button
    ><button class="cc-btn" :disabled="busy" @click="pending = null">取消</button>
  </div>
  <ConsoleState
    :loading="tokens.loading.value"
    :error="tokens.error.value"
    :empty="tokens.data.value.length ? undefined : '还没有签发过个人访问令牌。'"
  >
    <template #retry><button class="cc-btn" @click="tokens.load">重新加载</button></template>
    <div class="cc-table-wrap">
      <table class="cc-table">
        <thead>
          <tr>
            <th>用途</th>
            <th>应用</th>
            <th>令牌前缀</th>
            <th>权限</th>
            <th>到期时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in tokens.data.value" :key="item.id">
            <td>{{ item.name }}</td>
            <td>{{ item.clientId }}</td>
            <td>
              <code>{{ item.tokenPrefix || '—' }}</code>
            </td>
            <td>
              {{ item.scope }}
              <div>{{ endfieldAccessHint(item.scope, !!item.payload) }}</div>
            </td>
            <td>{{ item.expireTime || '—' }}</td>
            <td>
              <div class="cc-toolbar">
                <button
                  v-if="item.token"
                  class="cc-btn"
                  :disabled="busy"
                  @click="revealCopy(item.token)"
                >
                  复制</button
                ><button class="cc-btn cc-danger" :disabled="busy" @click="pending = item.id">
                  撤销
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </ConsoleState>
</template>

<style scoped>
.pat-heading {
  margin: 0;
  font-size: 16px;
}
.pat-scopes {
  min-width: 0;
  padding: 8px 10px 10px;
  border: 1px solid var(--cc-line);
}
</style>
