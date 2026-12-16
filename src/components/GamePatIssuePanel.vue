<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { AkAccountVO } from '../api/user-center/ak-account-api'
import type { EfAccount } from '../api/user-center/ef-account-api'
import {
  endfieldAccessHint,
  matchesGamePat,
  issuePat,
  listPats,
  listPatScopes,
  revokePat,
  type PatIssueVO,
  type PatPayload,
  type PatScopeOption,
} from '../api/user-center/pat-api'
import { TCL_CLIENT_ID } from '../api/user-center/client-id'
import { getTclToken } from '../api/user-center/request'
import { targetKey } from '../types/skland-import'
import { copyText } from '../utils/copy-text'
import { createMessage } from '../utils/message'
import { maskTokenMiddle } from '../utils/token-display'

const props = defineProps<{
  akAccounts: AkAccountVO[]
  efAccounts: EfAccount[]
  accountsLoading: boolean
  accountsError: string
}>()

type GamePatMode = 'read' | 'write' | 'custom'
const gamePatModes = {
  read: { name: '游戏读 PAT', scope: 'gama-data.read' },
  write: { name: '游戏写 PAT', scope: 'gama-data.write' },
} as const
const customPatName = '自定义 PAT'
const validDays = 180
const customTargetKey = ref('')
const scopeOptions = ref<PatScopeOption[]>([])
const selectedScopeCodes = ref<string[]>([])
const scopesLoading = ref(true)
const scopesError = ref(false)
const signing = ref<GamePatMode | null>(null)
const issuedPats = ref<PatIssueVO[]>([])
const revokedPatIds = new Set<number>()
const revokeTarget = ref<PatIssueVO | null>(null)
const revoking = ref(false)
const revokeDialogOpen = computed({
  get: () => revokeTarget.value !== null,
  set: (open: boolean) => {
    if (!open && !revoking.value) revokeTarget.value = null
  },
})
const readTargets = computed<{ key: string; label: string; payload: PatPayload }[]>(() => [
  ...props.akAccounts.map((account) => ({
    key: targetKey('arknights', [account.source, account.akUid]),
    label: [
      '明日方舟',
      account.nickName?.trim(),
      account.akUid,
      account.source === 'skland' ? account.channelName || '森空岛' : '个人存档',
    ]
      .filter(Boolean)
      .join(' · '),
    payload: {
      game_uid: account.akUid,
      game_name: '明日方舟',
      source: account.source,
    },
  })),
  ...props.efAccounts.map((account) => ({
    key: targetKey('endfield', [account.serverId, account.roleId]),
    label: `终末地 · ${account.roleId} · 服务器 ${account.serverId || '未指定'}`,
    payload: {
      game_uid: account.roleId,
      game_name: '终末地',
      server_id: account.serverId,
    },
  })),
])
const readPat = computed(() =>
  issuedPats.value.find((pat) => pat.scope === gamePatModes.read.scope && !pat.payload),
)
const writePats = computed(() =>
  issuedPats.value.filter((pat) => pat.scope === gamePatModes.write.scope && !pat.payload),
)
const customScopes = computed(() =>
  scopeOptions.value
    .filter((scope) => selectedScopeCodes.value.includes(scope.code))
    .map((scope) => scope.code),
)
const canCustomReadGame = computed(() =>
  customScopes.value.some((scope) =>
    ['gama-data.read', 'arknights-data.read', 'endfield-data.read'].includes(scope),
  ),
)
const customReadTargets = computed(() =>
  readTargets.value.filter(
    (target) =>
      customScopes.value.includes('gama-data.read') ||
      customScopes.value.includes(
        target.payload.game_name === '明日方舟' ? 'arknights-data.read' : 'endfield-data.read',
      ),
  ),
)
const customReadTarget = computed(() =>
  customReadTargets.value.find((target) => target.key === customTargetKey.value),
)
watch(customReadTarget, (target) => {
  if (!target) customTargetKey.value = ''
})
const customPat = computed(() => {
  const target = customReadTarget.value?.payload
  const scope = customScopes.value.join(',')
  if (!scope) return undefined
  return issuedPats.value.find((pat) => {
    if (pat.scope !== scope) return false
    if (!target) return !pat.payload
    if (matchesGamePat(pat, scope, target)) return true
    if (scope === 'arknights-data.read' || scope === 'endfield-data.read') return false
    return (
      pat.payload?.game_uid === target.game_uid &&
      pat.payload?.server_id === target.server_id &&
      pat.payload?.source === target.source
    )
  })
})
const duplicateTarget = computed(() => {
  const target = customReadTarget.value?.payload
  return (
    !!target &&
    !!customPat.value &&
    matchesGamePat(customPat.value, customScopes.value.join(','), target)
  )
})

async function loadScopes(): Promise<void> {
  scopesLoading.value = true
  scopesError.value = false
  try {
    const { data } = await listPatScopes()
    scopeOptions.value = data ?? []
  } catch {
    scopesError.value = true
  } finally {
    scopesLoading.value = false
  }
}

onMounted(async () => {
  void loadScopes()
  try {
    const { data } = await listPats()
    const known = issuedPats.value
    issuedPats.value = [
      ...known,
      ...(data ?? []).filter(
        (pat) =>
          pat.clientId === TCL_CLIENT_ID &&
          pat.expiresInSeconds > 0 &&
          !revokedPatIds.has(pat.id) &&
          !known.some((entry) => entry.id === pat.id),
      ),
    ]
  } catch {
    // 请求层展示错误，仍可签发新令牌。
  }
})

async function signGamePat(mode: GamePatMode): Promise<void> {
  if (signing.value) return
  if (
    mode === 'custom' &&
    (duplicateTarget.value ||
      scopesLoading.value ||
      scopesError.value ||
      !customScopes.value.length)
  )
    return
  if (!getTclToken()) {
    createMessage({ text: '请先登录酸橙云账号', type: 'error' })
    return
  }

  const { name, scope } =
    mode === 'custom'
      ? { name: customPatName, scope: customScopes.value.join(',') }
      : gamePatModes[mode]
  const payload = mode === 'custom' ? customReadTarget.value?.payload : undefined
  signing.value = mode
  try {
    const { data } = await issuePat({
      name,
      scope,
      expiresIn: validDays * 86400,
      ...(payload ? { payload } : {}),
    })
    issuedPats.value = [data, ...issuedPats.value.filter((pat) => pat.id !== data.id)]
    createMessage({ text: `${name} 已签发`, type: 'success' })
  } catch {
    // 请求层展示错误。
  } finally {
    signing.value = null
  }
}

async function copyPat(pat: PatIssueVO): Promise<void> {
  try {
    await copyText(pat.token)
    createMessage({ text: 'PAT 已复制', type: 'success' })
  } catch {
    createMessage({ text: '复制失败，请重试。', type: 'error' })
  }
}

async function confirmRevokePat(): Promise<void> {
  const target = revokeTarget.value
  if (!target || revoking.value) return
  if (!getTclToken()) {
    createMessage({ text: '请先登录酸橙云账号', type: 'error' })
    return
  }

  revoking.value = true
  try {
    await revokePat(target.id)
    revokedPatIds.add(target.id)
    issuedPats.value = issuedPats.value.filter((pat) => pat.id !== target.id)
    revokeTarget.value = null
    createMessage({ text: 'PAT 已撤销', type: 'success' })
  } catch {
    // 请求层展示失败原因，保留确认弹窗以便重试。
  } finally {
    revoking.value = false
  }
}
</script>

<template>
  <div class="game-pat-panel">
    <section class="game-pat-card" aria-labelledby="game-read-pat">
      <h2 id="game-read-pat">游戏读 PAT</h2>
      <p>仅授予游戏数据读取权限。{{ endfieldAccessHint(gamePatModes.read.scope) }}</p>
      <div class="game-pat-actions">
        <v-btn
          color="primary"
          :disabled="!!signing"
          :loading="signing === 'read'"
          @click="signGamePat('read')"
        >
          签发游戏读 PAT
        </v-btn>
        <v-btn v-if="readPat" variant="outlined" @click="copyPat(readPat)">复制读 PAT</v-btn>
        <v-btn v-if="readPat" color="error" variant="text" @click="revokeTarget = readPat">
          撤销
        </v-btn>
      </div>
      <code v-if="readPat" aria-label="已签发的游戏读 PAT">{{
        maskTokenMiddle(readPat.token)
      }}</code>
    </section>

    <section class="game-pat-card" aria-labelledby="game-write-pat">
      <h2 id="game-write-pat">游戏写 PAT</h2>
      <p>仅授予游戏数据写入权限。{{ endfieldAccessHint(gamePatModes.write.scope) }}</p>
      <div class="game-pat-actions">
        <v-btn
          color="primary"
          :disabled="!!signing"
          :loading="signing === 'write'"
          @click="signGamePat('write')"
        >
          签发游戏写 PAT
        </v-btn>
      </div>
      <ul v-if="writePats.length" class="game-pat-token-list" aria-label="已签发的游戏写 PAT">
        <li v-for="pat in writePats" :key="pat.id">
          <code>{{ maskTokenMiddle(pat.token) }}</code>
          <div class="game-pat-actions">
            <v-btn size="small" variant="outlined" @click="copyPat(pat)">复制写 PAT</v-btn>
            <v-btn size="small" color="error" variant="text" @click="revokeTarget = pat">
              撤销
            </v-btn>
          </div>
        </li>
      </ul>
    </section>

    <section class="game-pat-card" aria-labelledby="custom-game-pat">
      <h2 id="custom-game-pat">自定义 PAT</h2>
      <fieldset class="game-pat-scopes" :disabled="!!signing || scopesLoading">
        <legend>权限</legend>
        <p v-if="scopesLoading" role="status">正在读取权限…</p>
        <p v-else-if="scopesError" role="alert">可选权限读取失败。</p>
        <p v-else-if="!scopeOptions.length" role="status">暂无可自选的权限。</p>
        <div v-else class="game-pat-scope-scroll" tabindex="0" aria-label="可选权限">
          <table class="game-pat-scope-table">
            <thead>
              <tr>
                <th scope="col">选择</th>
                <th scope="col">权限</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="scope in scopeOptions" :key="scope.code">
                <td>
                  <input
                    :id="`game-pat-scope-${scope.code}`"
                    v-model="selectedScopeCodes"
                    type="checkbox"
                    :value="scope.code"
                  />
                </td>
                <td>
                  <label :for="`game-pat-scope-${scope.code}`">
                    {{ scope.desc }}
                    <code>{{ scope.code }}</code>
                  </label>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </fieldset>
      <v-btn v-if="scopesError" class="game-pat-retry" variant="text" @click="loadScopes"
        >重试</v-btn
      >
      <template v-if="canCustomReadGame">
        <label for="custom-pat-target">读取档案（可选）</label>
        <select
          id="custom-pat-target"
          v-model="customTargetKey"
          :disabled="accountsLoading || !!signing"
        >
          <option value="">不指定档案</option>
          <option v-for="target in customReadTargets" :key="target.key" :value="target.key">
            {{ target.label }}
          </option>
        </select>
        <p v-if="accountsError" role="status">{{ accountsError }}</p>
      </template>
      <p v-if="duplicateTarget" role="status">
        该档案已有相同单项权限的有效 Token，可直接复制，撤销或过期后可重新签发。
      </p>
      <p v-if="customScopes.length">
        {{ endfieldAccessHint(customScopes.join(','), !!customReadTarget) }}
      </p>
      <div class="game-pat-actions">
        <v-btn
          color="primary"
          :disabled="
            duplicateTarget || !customScopes.length || scopesLoading || scopesError || !!signing
          "
          :loading="signing === 'custom'"
          @click="signGamePat('custom')"
        >
          签发自定义 PAT
        </v-btn>
        <v-btn v-if="customPat" variant="outlined" @click="copyPat(customPat)"
          >复制自定义 PAT</v-btn
        >
        <v-btn v-if="customPat" color="error" variant="text" @click="revokeTarget = customPat">
          撤销
        </v-btn>
      </div>
      <div v-if="customPat">
        <p>当前匹配的权限 {{ customPat.scope }}</p>

        <code aria-label="已签发的自定义 PAT">{{ maskTokenMiddle(customPat.token) }}</code>
      </div>
    </section>
    <p class="game-pat-expiry">新签发的 PAT 有效期为 {{ validDays }} 天。</p>

    <v-dialog v-model="revokeDialogOpen" :persistent="revoking" max-width="440">
      <v-card v-if="revokeTarget" rounded="4">
        <v-card-title>撤销 PAT</v-card-title>
        <v-card-text>
          <p>{{ revokeTarget.name }}</p>
          <code class="game-pat-revoke-token">{{ maskTokenMiddle(revokeTarget.token) }}</code>
          <p>确认后，这枚 PAT 将立即失效。</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" :disabled="revoking" @click="revokeDialogOpen = false">
            取消
          </v-btn>
          <v-btn color="error" :loading="revoking" @click="confirmRevokePat">确认撤销</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.game-pat-panel {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  gap: 16px;
  color: var(--site-ink);
}
.game-pat-card {
  min-width: 0;
  display: grid;
  align-content: start;
  gap: 12px;
  padding: clamp(16px, 3vw, 28px);
  border: 1px solid var(--site-line);
  background: var(--site-surface);
}
.game-pat-card h2 {
  font-size: 19px;
}
.game-pat-card p,
.game-pat-expiry {
  color: var(--site-muted);
  font-size: 13px;
}
.game-pat-card label {
  font-size: 13px;
  font-weight: 700;
}
.game-pat-card select {
  width: 100%;
  min-width: 0;
  min-height: 42px;
  padding: 0 10px;
  border: 1px solid var(--site-line);
  background: var(--site-surface);
  color: var(--site-ink);
  appearance: auto;
}
.game-pat-card select:disabled {
  opacity: 0.6;
}
.game-pat-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.game-pat-token-list {
  display: grid;
  gap: 8px;
  padding: 0;
  list-style: none;
}
.game-pat-token-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
  padding-top: 8px;
  border-top: 1px solid var(--site-line);
}
.game-pat-token-list code {
  min-width: 0;
  flex: 1 1 160px;
}
.game-pat-scopes {
  display: grid;
  min-width: 0;
  gap: 8px;
  border: 0;
  padding: 0;
}
.game-pat-scopes legend {
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 700;
}
.game-pat-scope-scroll {
  box-sizing: border-box;
  height: 350px;
  overflow: auto;
  border: 1px solid var(--site-line);
}
.game-pat-scope-scroll:focus-visible {
  outline: 2px solid var(--site-accent);
  outline-offset: 2px;
}
.game-pat-scope-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  text-align: left;
}
.game-pat-scope-table th,
.game-pat-scope-table td {
  padding: 4px 8px;
  border-bottom: 1px solid var(--site-line);
}
.game-pat-scope-table th {
  position: sticky;
  top: 0;
  background: var(--site-accent-soft);
  color: var(--site-ink);
  font-size: 12px;
  white-space: nowrap;
}
.game-pat-scope-table :is(th, td):first-child {
  width: 1%;
  text-align: center;
}
.game-pat-scope-table input {
  appearance: auto;
  accent-color: var(--site-accent);
}
.game-pat-scope-table code {
  display: block;
  color: var(--site-muted);
  font-size: 11px;
}
.game-pat-retry {
  justify-self: start;
}
.game-pat-card code,
.game-pat-revoke-token {
  overflow-wrap: anywhere;
}
.game-pat-expiry {
  grid-column: 1 / -1;
}
</style>
