<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SecondaryPageHeader from '../components/SecondaryPageHeader.vue'
import SklandImportView from './SklandImportView.vue'
import arknightsIcon from '../assets/ak.webp'
import endfieldIcon from '../assets/ef.webp'
import { listAkAccounts, type AkAccountVO } from '../api/user-center/ak-account-api'
import { listEfAccounts, type EfAccount } from '../api/user-center/ef-account-api'
import type { AkDataSource, GameDataImportTarget, GameScope } from '../types/skland-import'

type GameDataImportTabId = 'skland' | 'json' | 'third-party'

interface GameDataImportTab {
  id: GameDataImportTabId
  label: string
}

const tabs: GameDataImportTab[] = [
  { id: 'skland', label: '森空岛导入' },
  { id: 'json', label: '通过json导入' },
  { id: 'third-party', label: '第三方授权' },
]

const route = useRoute()
const router = useRouter()
const jsonContent = ref('')
const jsonFileInput = ref<HTMLInputElement | null>(null)
const akAccounts = ref<AkAccountVO[]>([])
const efAccounts = ref<EfAccount[]>([])
const cloudAccountsLoading = ref(true)
const cloudAccountsError = ref('')

type JsonInspectionState = 'empty' | 'invalid' | 'valid'

interface JsonInspection {
  state: JsonInspectionState
  message: string
  game: GameScope | null
  identity: GameDataImportTarget | null
}

interface JsonAccountOption {
  key: string
  title: string
  meta: string
  target: GameDataImportTarget
}

const NEW_JSON_TARGET_KEY = '__new__'
const SKIP_JSON_TARGET_KEY = '__skip__'

function isTabId(value: unknown): value is GameDataImportTabId {
  return tabs.some((tab) => tab.id === value)
}

function queryString(value: unknown): string {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first.trim() : ''
}

function parseImportTarget(query: Record<string, unknown>): GameDataImportTarget | null {
  const targetGame = queryString(query.targetGame)
  const source = queryString(query.source) === 'manual' ? 'manual' : 'skland'
  const akUid = queryString(query.akUid)
  const roleId = queryString(query.roleId)
  const serverId = queryString(query.serverId)

  if ((targetGame === 'arknights' || (!targetGame && akUid)) && akUid) {
    return { game: 'arknights', source, akUid }
  }
  if ((targetGame === 'endfield' || (!targetGame && roleId && serverId)) && roleId && serverId) {
    return { game: 'endfield', roleId, serverId }
  }
  return null
}

const routeTarget = computed<GameDataImportTarget | null>(() => parseImportTarget(route.query))

const activeTab = computed<GameDataImportTabId>(() => {
  const queryTab = Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab
  return isTabId(queryTab) ? queryTab : 'skland'
})

function selectTab(tab: GameDataImportTabId): void {
  if (tab === activeTab.value) return

  const query = { ...route.query }
  if (tab === 'skland') delete query.tab
  else query.tab = tab

  void router.replace({
    path: route.path,
    query,
    hash: route.hash,
  })
}

function openJsonFilePicker(): void {
  jsonFileInput.value?.click()
}

async function handleJsonFileChange(event: Event): Promise<void> {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return

  const file = input.files?.[0]
  if (!file) return

  try {
    jsonContent.value = await file.text()
  } catch {
    jsonContent.value = ''
  } finally {
    input.value = ''
  }
}

async function loadCloudAccounts(): Promise<void> {
  cloudAccountsLoading.value = true
  cloudAccountsError.value = ''

  const [akResult, efResult] = await Promise.allSettled([listAkAccounts(), listEfAccounts()])
  if (akResult.status === 'fulfilled') akAccounts.value = akResult.value.data ?? []
  if (efResult.status === 'fulfilled') efAccounts.value = efResult.value

  if (akResult.status === 'rejected' || efResult.status === 'rejected') {
    cloudAccountsError.value = '酸橙云账号状态读取失败，暂时无法完成已有账号匹配。'
  }
  cloudAccountsLoading.value = false
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function findJsonValue(value: unknown, keys: string[], depth = 0): unknown {
  if (depth > 4) return undefined
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findJsonValue(item, keys, depth + 1)
      if (found !== undefined) return found
    }
    return undefined
  }
  if (!isRecord(value)) return undefined

  for (const key of keys) {
    if (key in value) return value[key]
  }
  for (const child of Object.values(value)) {
    const found = findJsonValue(child, keys, depth + 1)
    if (found !== undefined) return found
  }
  return undefined
}

function jsonText(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
}

function normalizeGame(value: unknown): GameScope | null {
  const text = jsonText(value)
    .toLowerCase()
    .replace(/[\s_-]/g, '')
  if (text === 'arknights' || text === 'ak' || text.includes('明日方舟')) return 'arknights'
  if (text === 'endfield' || text === 'ef' || text.includes('终末地')) return 'endfield'
  return null
}

function normalizeSource(value: unknown): AkDataSource | undefined {
  const text = jsonText(value).toLowerCase()
  if (text === 'manual' || text.includes('手动')) return 'manual'
  if (text === 'skland' || text.includes('森空岛')) return 'skland'
  return undefined
}

function inspectJson(content: string, fallbackTarget: GameDataImportTarget | null): JsonInspection {
  if (!content.trim()) {
    return {
      state: 'empty',
      message: '等待选择或粘贴 JSON 内容。',
      game: fallbackTarget?.game ?? null,
      identity: null,
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'JSON 语法无法解析。'
    return { state: 'invalid', message, game: null, identity: null }
  }

  if (Array.isArray(parsed)) {
    return {
      state: 'invalid',
      message: '当前第一版只支持单个 JSON 对象，JSON 数组格式待确认。',
      game: null,
      identity: null,
    }
  }

  if (!isRecord(parsed)) {
    return {
      state: 'invalid',
      message: 'JSON 顶层必须是对象。',
      game: null,
      identity: null,
    }
  }

  const explicitGame = normalizeGame(
    findJsonValue(parsed, ['game', 'gameType', 'gameId', 'project']),
  )
  const akUid = jsonText(findJsonValue(parsed, ['akUid']))
  const roleId = jsonText(findJsonValue(parsed, ['roleId']))
  const serverId = jsonText(findJsonValue(parsed, ['serverId']))
  const source = normalizeSource(findJsonValue(parsed, ['source', 'dataSource']))

  if (!explicitGame && akUid && (roleId || serverId)) {
    return {
      state: 'invalid',
      message: '同时发现明日方舟和终末地身份字段，无法确定 JSON 对应的游戏。',
      game: null,
      identity: null,
    }
  }

  const game =
    explicitGame ??
    (akUid ? 'arknights' : roleId || serverId ? 'endfield' : (fallbackTarget?.game ?? null))
  if (game === 'arknights') {
    const identity = akUid
      ? {
          game,
          source:
            source ?? (fallbackTarget?.game === 'arknights' ? fallbackTarget.source : 'skland'),
          akUid,
        }
      : null
    return {
      state: 'valid',
      message: identity
        ? `已识别明日方舟 UID ${identity.akUid}。`
        : 'JSON 语法正确，但未识别完整的明日方舟 UID。',
      game,
      identity,
    }
  }

  if (game === 'endfield') {
    const identity = roleId && serverId ? { game, roleId, serverId } : null
    return {
      state: 'valid',
      message: identity
        ? `已识别终末地 roleId ${identity.roleId} / serverId ${identity.serverId}。`
        : 'JSON 语法正确，但未识别完整的终末地 roleId 和 serverId。',
      game,
      identity,
    }
  }

  return {
    state: 'valid',
    message: 'JSON 语法正确，但未识别游戏和子账号身份。',
    game: null,
    identity: null,
  }
}

function sameTarget(left: GameDataImportTarget, right: GameDataImportTarget): boolean {
  if (left.game !== right.game) return false
  if (left.game === 'arknights' && right.game === 'arknights') {
    return left.source === right.source && left.akUid === right.akUid
  }
  if (left.game === 'endfield' && right.game === 'endfield') {
    return left.roleId === right.roleId && left.serverId === right.serverId
  }
  return false
}

const jsonInspection = computed(() => inspectJson(jsonContent.value, routeTarget.value))
const jsonGame = computed(() => jsonInspection.value.game ?? routeTarget.value?.game ?? null)
const jsonGameIcon = computed(() => {
  if (jsonGame.value === 'arknights') return arknightsIcon
  if (jsonGame.value === 'endfield') return endfieldIcon
  return ''
})
const jsonTargetConflict = computed(() => {
  const routeValue = routeTarget.value
  const identity = jsonInspection.value.identity
  if (!routeValue) return false
  if (jsonInspection.value.game && jsonInspection.value.game !== routeValue.game) return true
  return identity ? !sameTarget(identity, routeValue) : false
})
const jsonTarget = computed<GameDataImportTarget | null>(() => {
  if (jsonInspection.value.identity) return jsonInspection.value.identity
  if (jsonInspection.value.game) {
    return routeTarget.value?.game === jsonInspection.value.game ? routeTarget.value : null
  }
  return routeTarget.value
})

const jsonAccountOptions = computed<JsonAccountOption[]>(() => {
  if (jsonGame.value === 'arknights') {
    return akAccounts.value.map((account) => {
      const source = account.source ?? 'skland'
      return {
        key: `arknights:${source}:${account.akUid}`,
        title: account.nickName?.trim() || account.akUid,
        meta: `${account.akUid} · ${source === 'manual' ? '手动数据' : account.channelName || '森空岛'}`,
        target: { game: 'arknights', source, akUid: account.akUid },
      }
    })
  }
  if (jsonGame.value === 'endfield') {
    return efAccounts.value.map((account) => ({
      key: `endfield:${account.serverId}:${account.roleId}`,
      title: account.roleId,
      meta: `roleId ${account.roleId} · serverId ${account.serverId || '默认'}`,
      target: { game: 'endfield', roleId: account.roleId, serverId: account.serverId },
    }))
  }
  return []
})

const selectedJsonTargetKey = ref('')
function syncJsonTargetSelection(): void {
  if (cloudAccountsLoading.value || !jsonGame.value) {
    selectedJsonTargetKey.value = ''
    return
  }

  const identity = jsonTarget.value
  if (identity) {
    const matched = jsonAccountOptions.value.find((option) => sameTarget(option.target, identity))
    selectedJsonTargetKey.value = matched?.key ?? NEW_JSON_TARGET_KEY
    return
  }
  selectedJsonTargetKey.value = SKIP_JSON_TARGET_KEY
}

watch(
  [jsonInspection, routeTarget, jsonAccountOptions, cloudAccountsLoading, cloudAccountsError],
  syncJsonTargetSelection,
  { immediate: true },
)

const selectedJsonAccount = computed(
  () =>
    jsonAccountOptions.value.find((option) => option.key === selectedJsonTargetKey.value) ?? null,
)
const jsonCanCreateNew = computed(() =>
  Boolean(
    jsonTarget.value &&
    !jsonAccountOptions.value.some((option) => sameTarget(option.target, jsonTarget.value!)),
  ),
)
const jsonSelectionConflict = computed(() => {
  if (!selectedJsonAccount.value || !jsonTarget.value) return false
  return !sameTarget(selectedJsonAccount.value.target, jsonTarget.value)
})
const jsonTargetStatus = computed(() => {
  if (jsonInspection.value.state === 'empty') return '等待 JSON 内容'
  if (jsonInspection.value.state === 'invalid') return 'JSON 校验失败'
  if (cloudAccountsLoading.value) return '正在核对已有子账号'
  if (cloudAccountsError.value) return '无法完成已有账号匹配'
  if (selectedJsonTargetKey.value === SKIP_JSON_TARGET_KEY) return '不导入此 JSON'
  if (jsonTargetConflict.value) return 'JSON 身份优先，URL 目标仅作提示'
  if (jsonSelectionConflict.value) return '当前选择与 JSON 身份不一致'
  if (selectedJsonAccount.value) return '已匹配已有子账号'
  if (selectedJsonTargetKey.value === NEW_JSON_TARGET_KEY) return '将新建子账号'
  if (jsonTarget.value && jsonCanCreateNew.value) return '将新建子账号'
  return '请选择导入目标'
})

void loadCloudAccounts()
</script>

<template>
  <div class="gamedata-import-page">
    <SecondaryPageHeader
      title-id="gamedata-import-title"
      kicker="DATA IMPORT"
      title-a="数据导入"
      visual-icon="mdi-database-import-outline"
    />

    <div class="gamedata-import-tabs-wrap">
      <nav class="gamedata-import-tabs" role="tablist" aria-label="数据导入方式">
        <button
          v-for="tab in tabs"
          :id="`gamedata-import-tab-${tab.id}`"
          :key="tab.id"
          class="gamedata-import-tab"
          :class="{ active: activeTab === tab.id }"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          aria-controls="gamedata-import-tab-panel"
          @click="selectTab(tab.id)"
        >
          {{ tab.label }}
        </button>
      </nav>
    </div>

    <section
      id="gamedata-import-tab-panel"
      class="gamedata-import-tab-panel"
      role="tabpanel"
      :aria-label="tabs.find((tab) => tab.id === activeTab)?.label"
      :aria-labelledby="`gamedata-import-tab-${activeTab}`"
    >
      <SklandImportView
        v-if="activeTab === 'skland'"
        embedded
        :target="routeTarget"
        :ak-accounts="akAccounts"
        :ef-accounts="efAccounts"
        :accounts-loading="cloudAccountsLoading"
        :accounts-error="cloudAccountsError"
      />

      <div v-else-if="activeTab === 'json'" class="gamedata-import-json-panel">
        <input
          ref="jsonFileInput"
          class="gamedata-import-file-input"
          type="file"
          accept=".json,application/json"
          @change="handleJsonFileChange"
        />

        <div class="gamedata-import-json-actions">
          <button type="button" class="gamedata-import-json-button" @click="openJsonFilePicker">
            选择json文件
          </button>
          <button
            type="button"
            class="gamedata-import-json-button gamedata-import-json-button-secondary"
            disabled
          >
            导入json
          </button>
        </div>

        <textarea
          v-model="jsonContent"
          class="gamedata-import-json-editor"
          aria-label="JSON 文件内容"
          placeholder="选择 JSON 文件后，文件内容会显示在这里。"
          spellcheck="false"
        ></textarea>

        <div
          class="gamedata-import-json-status"
          :class="{
            'is-error': jsonInspection.state === 'invalid',
            'is-warning': jsonTargetConflict || jsonSelectionConflict,
            'is-success':
              jsonInspection.state === 'valid' &&
              !jsonTargetConflict &&
              !jsonSelectionConflict &&
              selectedJsonTargetKey !== SKIP_JSON_TARGET_KEY,
          }"
          role="status"
        >
          <strong>{{ jsonTargetStatus }}</strong>
          <span>{{ jsonInspection.message }}</span>
        </div>

        <section
          v-if="jsonGame"
          class="gamedata-import-json-targets"
          aria-labelledby="json-target-title"
        >
          <div class="gamedata-import-json-target-heading">
            <div class="gamedata-import-json-target-title">
              <img
                v-if="jsonGameIcon"
                class="gamedata-import-json-target-icon"
                :src="jsonGameIcon"
                alt=""
                aria-hidden="true"
              />
              <div>
                <p class="gamedata-import-json-target-label">IMPORT TARGET</p>
                <h3 id="json-target-title">选择要写入的子账号</h3>
              </div>
            </div>
            <span v-if="cloudAccountsLoading" class="gamedata-import-json-target-loading">
              正在读取云端账号…
            </span>
          </div>

          <p v-if="jsonTargetConflict" class="gamedata-import-json-target-warning" role="status">
            URL 指定目标与 JSON 身份不一致，当前以 JSON 身份为准；你仍可以选择其他同游戏子账号。
          </p>
          <div v-if="cloudAccountsError" class="gamedata-import-json-target-error" role="alert">
            {{ cloudAccountsError }}
          </div>

          <div class="gamedata-import-json-account-list">
            <label
              v-for="option in jsonAccountOptions"
              :key="option.key"
              class="gamedata-import-json-account"
              :class="{ 'is-selected': selectedJsonTargetKey === option.key }"
            >
              <input
                type="radio"
                name="json-import-target"
                :value="option.key"
                :checked="selectedJsonTargetKey === option.key"
                @change="selectedJsonTargetKey = option.key"
              />
              <span>
                <strong>{{ option.title }}</strong>
                <small>{{ option.meta }}</small>
              </span>
              <em v-if="jsonTarget && sameTarget(option.target, jsonTarget)">已匹配</em>
            </label>

            <label
              v-if="jsonCanCreateNew"
              class="gamedata-import-json-account gamedata-import-json-account-new"
              :class="{ 'is-selected': selectedJsonTargetKey === NEW_JSON_TARGET_KEY }"
            >
              <input
                type="radio"
                name="json-import-target"
                :value="NEW_JSON_TARGET_KEY"
                :checked="selectedJsonTargetKey === NEW_JSON_TARGET_KEY"
                @change="selectedJsonTargetKey = NEW_JSON_TARGET_KEY"
              />
              <span>
                <strong>新建子账号</strong>
                <small>未找到相同身份，导入后将建立新的子账号</small>
              </span>
              <em>将新建</em>
            </label>

            <label
              class="gamedata-import-json-account gamedata-import-json-account-skip"
              :class="{ 'is-selected': selectedJsonTargetKey === SKIP_JSON_TARGET_KEY }"
            >
              <input
                type="radio"
                name="json-import-target"
                :value="SKIP_JSON_TARGET_KEY"
                :checked="selectedJsonTargetKey === SKIP_JSON_TARGET_KEY"
                @change="selectedJsonTargetKey = SKIP_JSON_TARGET_KEY"
              />
              <span>
                <strong>不导入</strong>
                <small>保留 JSON 内容，但不选择写入目标</small>
              </span>
            </label>

            <p
              v-if="!jsonAccountOptions.length && !jsonCanCreateNew && !cloudAccountsLoading"
              class="gamedata-import-json-target-empty"
            >
              当前没有可匹配的已有子账号，且 JSON 身份字段不足以新建账号。
            </p>
          </div>
        </section>
      </div>

      <div v-else class="gamedata-import-simple-panel">
        <p class="gamedata-import-third-party-copy">
          该功能将完全授权其他应用管理你所有的酸橙云数据，如只需更新部分数据，建议使用对应游戏和账号的只写token
        </p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.gamedata-import-page {
  width: min(1280px, 100%);
  margin: 0 auto;
  padding: 40px 32px 72px;
}

.gamedata-import-tabs-wrap {
  margin-top: 28px;
}

.gamedata-import-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.gamedata-import-tab {
  display: flex;
  min-height: 88px;
  align-items: center;
  padding: 16px 18px;
  border: 1px solid var(--site-line);
  background: var(--site-surface);
  color: var(--site-ink);
  cursor: pointer;
  font-size: 13px;
  font-weight: 700;
  text-align: left;
  transition:
    background-color 160ms ease,
    border-color 160ms ease,
    box-shadow 160ms ease,
    transform 160ms ease;
}

.gamedata-import-tab:hover,
.gamedata-import-tab.active {
  border-color: var(--site-ink);
  background: var(--site-accent-soft);
  box-shadow: 6px 6px 0 var(--site-accent);
  transform: translate(-2px, -2px);
}

.gamedata-import-tab.active {
  border-left-width: 6px;
}

.gamedata-import-tab:focus-visible {
  z-index: 1;
  outline: 3px solid var(--site-warm);
  outline-offset: -3px;
}

.gamedata-import-tab-panel {
  min-width: 0;
  margin-top: 28px;
}

.gamedata-import-simple-panel,
.gamedata-import-json-panel {
  display: flex;
  padding: 28px;
  border: 1px solid var(--site-line);
  background: var(--site-surface);
}

.gamedata-import-simple-panel {
  min-height: 180px;
  align-items: center;
  justify-content: center;
}

.gamedata-import-json-panel {
  flex-direction: column;
  gap: 16px;
}

.gamedata-import-file-input {
  display: none;
}

.gamedata-import-json-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.gamedata-import-json-button {
  min-height: 42px;
  padding: 0 18px;
  border: 1px solid var(--site-accent);
  background: var(--site-accent);
  color: var(--site-surface);
  cursor: pointer;
  font-size: 13px;
  font-weight: 700;
}

.gamedata-import-json-button:hover {
  background: var(--site-ink);
  border-color: var(--site-ink);
}

.gamedata-import-json-button-secondary {
  background: var(--site-surface);
  color: var(--site-accent);
}

.gamedata-import-json-button-secondary:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.gamedata-import-json-editor {
  width: 100%;
  min-height: 280px;
  padding: 14px;
  border: 1px solid var(--site-line);
  background: var(--site-surface);
  color: var(--site-ink);
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
}

.gamedata-import-json-editor:focus {
  outline: 2px solid var(--site-accent);
  outline-offset: 1px;
}

.gamedata-import-json-status {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 10px;
  padding: 12px 14px;
  border-left: 4px solid var(--site-line);
  background: var(--site-accent-soft);
  color: var(--site-muted);
  font-size: 12.5px;
  line-height: 1.6;
}

.gamedata-import-json-status strong {
  color: var(--site-ink);
  font-weight: 750;
}

.gamedata-import-json-status.is-success {
  border-left-color: var(--site-green);
}

.gamedata-import-json-status.is-error {
  border-left-color: var(--site-pink);
  background: rgb(239 120 168 / 0.1);
}

.gamedata-import-json-status.is-warning {
  border-left-color: var(--site-warm);
  background: rgb(235 158 60 / 0.12);
}

.gamedata-import-json-targets {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  border: 1px solid var(--site-line);
  background: var(--site-surface);
}

.gamedata-import-json-target-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
}

.gamedata-import-json-target-title {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}

.gamedata-import-json-target-icon {
  display: block;
  width: 30px;
  height: 30px;
  flex: 0 0 30px;
  object-fit: contain;
}

.gamedata-import-json-target-label {
  margin: 0 0 6px;
  color: var(--site-accent);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.14em;
}

.gamedata-import-json-target-heading h3 {
  margin: 0;
  color: var(--site-ink);
  font-size: 16px;
}

.gamedata-import-json-target-loading,
.gamedata-import-json-target-empty {
  margin: 0;
  color: var(--site-muted);
  font-size: 12px;
  line-height: 1.6;
}

.gamedata-import-json-target-error {
  margin: 0;
  padding: 10px 12px;
  border-left: 4px solid var(--site-pink);
  background: rgb(239 120 168 / 0.1);
  color: #9c2451;
  font-size: 12.5px;
  line-height: 1.6;
}

.gamedata-import-json-target-warning {
  margin: 0;
  padding: 10px 12px;
  border-left: 4px solid var(--site-warm);
  background: rgb(235 158 60 / 0.12);
  color: #8a5a13;
  font-size: 12.5px;
  line-height: 1.6;
}

.gamedata-import-json-account-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.gamedata-import-json-account {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid var(--site-line);
  background: var(--site-surface);
  color: var(--site-ink);
  cursor: pointer;
}

.gamedata-import-json-account input {
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
  accent-color: var(--site-accent);
}

.gamedata-import-json-account > span {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.gamedata-import-json-account strong,
.gamedata-import-json-account small {
  overflow-wrap: anywhere;
}

.gamedata-import-json-account strong {
  font-size: 13px;
}

.gamedata-import-json-account small {
  color: var(--site-muted);
  font-size: 11.5px;
}

.gamedata-import-json-account em {
  flex: 0 0 auto;
  padding: 2px 7px;
  border: 1px solid var(--site-accent);
  color: var(--site-accent);
  font-size: 10.5px;
  font-style: normal;
  font-weight: 700;
}

.gamedata-import-json-account.is-selected {
  border-color: var(--site-accent);
  background: var(--site-accent-soft);
  box-shadow: inset 0 0 0 1px var(--site-accent);
}

.gamedata-import-json-account-new,
.gamedata-import-json-account-skip {
  border-style: dashed;
}

.gamedata-import-third-party-copy {
  max-width: 760px;
  margin: 0;
  color: var(--site-ink);
  font-size: 15px;
  line-height: 1.8;
}

@media (max-width: 760px) {
  .gamedata-import-page {
    padding: 24px 16px 48px;
  }

  .gamedata-import-tabs-wrap {
    margin-top: 20px;
  }

  .gamedata-import-tab {
    min-height: 72px;
    padding: 12px 10px;
    font-size: 11px;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .gamedata-import-simple-panel,
  .gamedata-import-json-panel {
    padding: 18px;
  }

  .gamedata-import-json-actions {
    align-items: stretch;
    flex-wrap: wrap;
  }

  .gamedata-import-json-button {
    flex: 1 1 160px;
  }
}
</style>
