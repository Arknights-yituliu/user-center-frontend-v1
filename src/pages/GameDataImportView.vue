<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SecondaryPageHeader from '../components/SecondaryPageHeader.vue'
import AkOperatorPreview from '../components/AkOperatorPreview.vue'
import SklandImportView from './SklandImportView.vue'
import arknightsIcon from '../assets/ak.webp'
import { listAkAccounts, type AkAccountVO } from '../api/user-center/ak-account-api'
import { listEfAccounts, type EfAccount } from '../api/user-center/ef-account-api'
import type { ArknightsImportTarget } from '../types/skland-import'
import { parseMaaOperBox } from '../utils/maa-operbox'

type GameDataImportTabId = 'skland' | 'json' | 'third-party'

interface GameDataImportTab {
  id: GameDataImportTabId
  label: string
}

const tabs: GameDataImportTab[] = [
  { id: 'skland', label: '森空岛导入' },
  { id: 'json', label: 'MAA JSON 导入' },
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

const akAccountsUnavailable = ref(false)
const fileError = ref('')
const isReadingJsonFile = ref(false)
const previewRequested = ref(false)
const isUploading = ref(false)

function isTabId(value: unknown): value is GameDataImportTabId {
  return tabs.some((tab) => tab.id === value)
}

function queryString(value: unknown): string {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first.trim() : ''
}

const jsonAccountOptions = computed(() =>
  akAccounts.value.map((account) => {
    const source = account.source
    const target: ArknightsImportTarget = { game: 'arknights', akUid: account.akUid, source }
    return {
      key: `${source}:${account.akUid}`,
      target,
      label: [
        account.nickName?.trim(),
        account.akUid,
        source === 'skland' ? account.channelName || '森空岛' : '个人存档',
      ]
        .filter(Boolean)
        .join(' · '),
    }
  }),
)
const routeAccountKey = computed(() => {
  const uid = queryString(route.query.akUid)
  const game = queryString(route.query.targetGame)
  if (!uid || (game && game !== 'arknights')) return ''
  const source = queryString(route.query.source) || 'skland'
  const key = `${source}:${uid}`
  if (source !== 'custom' && source !== 'manual') return key
  const options = jsonAccountOptions.value
  if (options.some((option) => option.key === key)) return key
  // 旧链接可能把个人存档标成 custom 或 manual，按 UID 找回实际存档。
  return (
    options.find((option) => option.target.akUid === uid && option.target.source !== 'skland')
      ?.key ?? key
  )
})
const selectedJsonKey = ref('')
watch(
  [routeAccountKey, jsonAccountOptions],
  ([key, options]) => {
    selectedJsonKey.value = options.some((option) => option.key === key) ? key : ''
  },
  { immediate: true },
)
const selectedAccount = computed(() =>
  jsonAccountOptions.value.find((option) => option.key === selectedJsonKey.value),
)
const defaultAccount = computed(() => {
  const index = akAccounts.value.findIndex((account) => account.defaultFlag)
  return jsonAccountOptions.value[Math.max(index, 0)]
})
const additionalAccount = computed(() =>
  selectedAccount.value?.key === defaultAccount.value?.key ? undefined : selectedAccount.value,
)
const maaInput = computed(() => {
  if (!jsonContent.value.trim()) return { error: '', operators: null }
  try {
    return { error: '', operators: parseMaaOperBox(jsonContent.value) }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : '无法解析 MAA JSON。',
      operators: null,
    }
  }
})
watch(jsonContent, () => {
  previewRequested.value = false
  fileError.value = ''
})
const previewImport = computed(() => {
  if (
    fileError.value ||
    isReadingJsonFile.value ||
    (cloudAccountsLoading.value && routeAccountKey.value)
  )
    return null
  return !additionalAccount.value || previewRequested.value ? maaInput.value.operators : null
})

const activeTab = computed<GameDataImportTabId>(() => {
  const queryTab = Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab
  return isTabId(queryTab) ? queryTab : 'skland'
})

function selectTab(tab: GameDataImportTabId): void {
  if (tab === activeTab.value || isUploading.value) return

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

  fileError.value = ''
  isReadingJsonFile.value = true
  try {
    jsonContent.value = await file.text()
  } catch {
    fileError.value = '文件读取失败，请重新选择文件。'
  } finally {
    isReadingJsonFile.value = false
    input.value = ''
  }
}

async function loadCloudAccounts(): Promise<void> {
  cloudAccountsLoading.value = true
  cloudAccountsError.value = ''

  const [akResult, efResult] = await Promise.allSettled([listAkAccounts(), listEfAccounts()])
  akAccountsUnavailable.value = akResult.status === 'rejected'
  if (akResult.status === 'fulfilled') akAccounts.value = akResult.value.data ?? []
  if (efResult.status === 'fulfilled') efAccounts.value = efResult.value

  if (akResult.status === 'rejected' || efResult.status === 'rejected') {
    cloudAccountsError.value = '酸橙云账号状态读取失败，暂时无法完成已有账号匹配。'
  }
  cloudAccountsLoading.value = false
}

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
          :disabled="isUploading"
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

        <section class="gamedata-import-json-targets" aria-labelledby="json-target-title">
          <div class="gamedata-import-json-target-heading">
            <div class="gamedata-import-json-target-title">
              <img
                class="gamedata-import-json-target-icon"
                :src="arknightsIcon"
                alt=""
                aria-hidden="true"
              />
              <label id="json-target-title" for="json-target-account">选择存档</label>
            </div>
            <span v-if="cloudAccountsLoading" class="gamedata-import-json-target-loading">
              正在读取云端账号…
            </span>
          </div>

          <div v-if="akAccountsUnavailable" class="gamedata-import-json-target-error" role="alert">
            无法读取云端账号，当前可预览 MAA 练度。
          </div>
          <select
            id="json-target-account"
            v-model="selectedJsonKey"
            class="gamedata-import-json-account-select"
            :disabled="cloudAccountsLoading || isUploading"
            aria-describedby="json-target-hint"
          >
            <option value="">请选择存档</option>
            <option v-for="option in jsonAccountOptions" :key="option.key" :value="option.key">
              {{ option.label }}{{ option.key === defaultAccount?.key ? '（默认底稿）' : '' }}
            </option>
          </select>
          <div id="json-target-hint" class="gamedata-import-json-status">
            必须选择一个存档！选择存档后，会与maa json的干员练度进行合并，以二者最高练度为准。上传时将更新选择的存档。
          </div>
        </section>

        <div class="gamedata-import-json-actions">
          <button
            type="button"
            class="gamedata-import-json-button"
            :disabled="isUploading || isReadingJsonFile"
            @click="openJsonFilePicker"
          >
            选择 MAA JSON 文件
          </button>
          <button
            v-if="additionalAccount"
            type="button"
            class="gamedata-import-json-button gamedata-import-json-button-secondary"
            :disabled="isUploading || isReadingJsonFile || !maaInput.operators || !!fileError"
            @click="previewRequested = true"
          >
            生成合并预览
          </button>
        </div>

        <textarea
          v-model="jsonContent"
          class="gamedata-import-json-editor"
          aria-label="JSON 文件内容"
          placeholder="选择文件或粘贴 MAA「干员识别」导出的 JSON 数组。"
          spellcheck="false"
          :readonly="isUploading || isReadingJsonFile"
        ></textarea>

        <div
          class="gamedata-import-json-status"
          :class="{ 'is-error': fileError || maaInput.error, 'is-success': previewImport }"
          role="status"
        >
          <span v-if="fileError || maaInput.error">{{ fileError || maaInput.error }}</span>
          <span v-else-if="maaInput.operators">
            识别到 {{ maaInput.operators.length }} 条已拥有干员记录。
            {{
              defaultAccount
                ? '以默认存档为底稿，先合并所选存档，再合并 MAA 练度，各字段取较高值。'
                : '没有默认账号记录时，从 MAA 生成练度，缺失字段使用默认值。'
            }}
          </span>
          <span v-else>等待选择或粘贴 MAA 干员识别 JSON。</span>
        </div>

        <AkOperatorPreview
          v-if="defaultAccount || previewImport"
          :key="JSON.stringify([defaultAccount?.key, additionalAccount?.key])"
          :baseline="defaultAccount?.target"
          :target="additionalAccount?.target"
          :destination="selectedAccount?.target"
          :imported="previewImport"
          @uploading="isUploading = $event"
        />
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

.gamedata-import-json-status.is-success {
  border-left-color: var(--site-green);
}

.gamedata-import-json-status.is-error {
  border-left-color: var(--site-pink);
  background: rgb(239 120 168 / 0.1);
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

.gamedata-import-json-target-title label {
  color: var(--site-ink);
  font-size: 16px;
  font-weight: 700;
}

.gamedata-import-json-target-loading {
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

.gamedata-import-json-account-select {
  width: 100%;
  min-height: 42px;
  padding: 8px 12px;
  border: 1px solid var(--site-line);
  background-color: var(--site-surface);
  color: var(--site-ink);
  appearance: auto;
}

.gamedata-import-json-account-select:focus-visible {
  outline: 2px solid var(--site-accent);
  outline-offset: 1px;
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
