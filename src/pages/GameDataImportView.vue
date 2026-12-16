<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SecondaryPageHeader from '../components/SecondaryPageHeader.vue'
import AkOperatorPreview from '../components/AkOperatorPreview.vue'
import '../assets/css/game-archives.css'
import sklandIcon from '../assets/skland.webp'
import SklandImportView from './SklandImportView.vue'
import arknightsIcon from '../assets/ak.webp'
import {
  createAkProfile,
  listAkAccounts,
  saveAkOperators,
  type AkAccountVO,
  type AkOperatorVO,
} from '../api/user-center/ak-account-api'
import { listEfAccounts, type EfAccount } from '../api/user-center/ef-account-api'
import { getTclToken, getTclUid } from '../api/user-center/request'
import type { ArknightsImportTarget, ImportOutcome } from '../types/skland-import'
import ImportResults from '../components/ImportResults.vue'
import { parseMaaOperBox } from '../utils/maa-operbox'
import { toOperatorSaveItem } from '../utils/operator-roster'

type GameDataImportTabId = 'skland' | 'json'
type UploadMode = 'overwrite' | 'save-as'

interface GameDataImportTab {
  id: GameDataImportTabId
  label: string
}

const tabs: GameDataImportTab[] = [
  { id: 'skland', label: '森空岛导入' },
  { id: 'json', label: 'MAA JSON 导入' },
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
const uploadMode = ref<UploadMode | null>(null)
const isUploading = computed(() => uploadMode.value !== null)
const previewRevision = ref(0)
const pendingSaveAsUid = ref('')
const jsonResult = ref<ImportOutcome>()

function restartJson() {
  jsonResult.value = undefined
  jsonContent.value = ''
  fileError.value = ''
  pendingSaveAsUid.value = ''
  selectedJsonKey.value = ''
  previewRevision.value++
}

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
        source === 'skland' ? account.channelName || '森空岛' : '个人档案',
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
  ([routeKey, options], [previousRouteKey, previousOptions]) => {
    const key =
      routeKey !== previousRouteKey || !previousOptions?.length ? routeKey : selectedJsonKey.value
    selectedJsonKey.value = options.some((option) => option.key === key) ? key : ''
  },
  { immediate: true },
)
const selectedAccount = computed(() =>
  jsonAccountOptions.value.find((option) => option.key === selectedJsonKey.value),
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
  fileError.value = ''
  jsonResult.value = undefined
})
const previewImport = computed(() => {
  if (
    fileError.value ||
    isReadingJsonFile.value ||
    (cloudAccountsLoading.value && routeAccountKey.value)
  )
    return null
  return maaInput.value.operators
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

  jsonResult.value = undefined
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

async function prepareSaveAsProfile(): Promise<AkAccountVO> {
  const uid = getTclUid()
  if (!getTclToken() || !/^[1-9][0-9]*$/.test(uid)) {
    throw new Error('请先登录酸橙云账号')
  }

  // 以最新账号列表为准，第三方个人存档也占用同一组数字后缀。
  const { data: accounts } = await listAkAccounts(true)
  if (!Array.isArray(accounts)) throw new Error('游戏档案加载失败')
  akAccounts.value = accounts ?? []
  const profiles = akAccounts.value.filter((account) => account.source !== 'skland')
  const pending = profiles.find(
    (account) => account.akUid === pendingSaveAsUid.value && account.akUid.startsWith(`${uid}_`),
  )
  if (pending) return pending
  if (pendingSaveAsUid.value) throw new Error('暂未读取到新档案，请刷新后核对')

  const used = new Set(profiles.map((profile) => profile.akUid))
  const subaccountUid = Array.from({ length: 10 }, (_, suffix) => `${uid}_${suffix}`).find(
    (candidate) => !used.has(candidate),
  )
  if (!subaccountUid) {
    throw new Error('10 个档案位均已占用，请删除一个档案后再试')
  }

  const { data: created } = await createAkProfile(subaccountUid, undefined, true)
  if (created.subaccountUid !== subaccountUid || created.source !== 'custom') {
    throw new Error('该档案位已被占用，请重新创建')
  }
  pendingSaveAsUid.value = created.subaccountUid
  const { data: refreshed } = await listAkAccounts(true)
  akAccounts.value = refreshed ?? []
  const profile = akAccounts.value.find(
    (account) => account.akUid === created.subaccountUid && account.source !== 'skland',
  )
  if (!profile) {
    throw new Error('暂未读取到新档案，请刷新后核对')
  }
  return profile
}

async function uploadOperators(mode: UploadMode, rows: AkOperatorVO[]): Promise<void> {
  if (isUploading.value || cloudAccountsLoading.value || !rows.length) return
  const operators = rows.map(toOperatorSaveItem)
  uploadMode.value = mode
  jsonResult.value = undefined
  let target: ArknightsImportTarget | undefined
  try {
    const destination =
      mode === 'overwrite' ? selectedAccount.value?.target : await prepareSaveAsProfile()
    if (!destination) throw new Error('请选择目标档案')

    const { akUid, source } = destination
    target = { game: 'arknights', akUid, source }
    const { data } = await saveAkOperators(
      source === 'skland'
        ? { source: 'skland', playerInfo: { akUid }, operators }
        : { source, subaccountInfo: { subaccountUid: akUid }, operators },
      true,
    )
    if (source !== 'skland' && akUid === pendingSaveAsUid.value) pendingSaveAsUid.value = ''
    if (mode === 'save-as') selectedJsonKey.value = `${source}:${akUid}`
    previewRevision.value += 1
    const { createdCount, updatedCount, unchangedCount } = data
    jsonResult.value = {
      game: 'arknights',
      ok: true,
      destination: target,
      summary:
        createdCount || updatedCount
          ? `新增 ${createdCount}、更新 ${updatedCount}、未变化 ${unchangedCount}`
          : '数据无变化',
    }
  } catch (e) {
    const cause = e as { code?: string | number; msg?: string; message?: string } | null
    const created = mode === 'save-as' && pendingSaveAsUid.value
    const message = cause?.msg || cause?.message || '请稍后再试'
    jsonResult.value = {
      game: 'arknights',
      ok: false,
      destination: target,
      unconfirmed:
        !!target && ['ECONNABORTED', 'ETIMEDOUT', 'ERR_NETWORK'].includes(String(cause?.code)),
      error: {
        game: 'arknights',
        stage: 'upload',
        code: cause?.code,
        message: created ? `档案 ${created} 已创建，数据未确认写入。${message}` : message,
      },
    }
  } finally {
    uploadMode.value = null
  }
}

async function loadCloudAccounts(): Promise<void> {
  cloudAccountsLoading.value = true
  cloudAccountsError.value = ''

  const [akResult, efResult] = await Promise.allSettled([
    listAkAccounts(true),
    listEfAccounts(true),
  ])
  akAccountsUnavailable.value = akResult.status === 'rejected'
  if (akResult.status === 'fulfilled') akAccounts.value = akResult.value.data ?? []
  if (efResult.status === 'fulfilled') efAccounts.value = efResult.value

  if (akResult.status === 'rejected' || efResult.status === 'rejected') {
    cloudAccountsError.value = '部分游戏档案加载失败，暂时无法自动匹配。'
  }
  cloudAccountsLoading.value = false
}

void loadCloudAccounts()
</script>

<template>
  <div class="common-data-page">
    <SecondaryPageHeader
      title-id="gamedata-import-title"
      kicker="DATA IMPORT"
      title-a="数据导入"
      description="从森空岛或 MAA 导入游戏数据"
      visual-icon="mdi-database-import-outline"
    />

    <div class="operator-editor-section">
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
          <img v-if="tab.id === 'skland'" :src="sklandIcon" alt="" width="24" height="24" />
          <v-icon v-else icon="mdi-code-braces" size="24" aria-hidden="true" />
          {{ tab.label }}
        </button>
      </nav>
    </div>

    <section
      id="gamedata-import-tab-panel"
      class="operator-editor-section gamedata-import-tab-panel"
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
              <label id="json-target-title" for="json-target-account">选择目标档案</label>
            </div>
            <span v-if="cloudAccountsLoading" class="gamedata-import-json-target-loading">
              正在加载游戏档案…
            </span>
          </div>

          <div v-if="akAccountsUnavailable" class="gamedata-import-json-target-error" role="alert">
            游戏档案加载失败，仍可预览导入数据
          </div>
          <select
            id="json-target-account"
            v-model="selectedJsonKey"
            @change="jsonResult = undefined"
            class="gamedata-import-json-account-select"
            :disabled="cloudAccountsLoading || isUploading"
            aria-describedby="json-target-hint"
          >
            <option value="">请选择目标档案</option>
            <option v-for="option in jsonAccountOptions" :key="option.key" :value="option.key">
              {{ option.label }}
            </option>
          </select>
          <div id="json-target-hint" class="gamedata-import-json-status">
            <span>
              可更新已有档案或创建新档案
              <br />
              与现有数据合并时，各项练度取较高值
            </span>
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
          v-if="fileError || maaInput.error || maaInput.operators"
          class="gamedata-import-json-status"
          :class="{ 'is-error': fileError || maaInput.error, 'is-success': previewImport }"
          role="status"
        >
          <span v-if="fileError || maaInput.error">{{ fileError || maaInput.error }}</span>
          <span v-else-if="maaInput.operators">
            识别到 {{ maaInput.operators.length }} 条已拥有干员记录。
          </span>
        </div>

        <ImportResults v-if="jsonResult" :results="[jsonResult]" @restart="restartJson" />
        <AkOperatorPreview
          v-if="!jsonResult?.ok"
          :key="JSON.stringify([selectedAccount?.key, previewRevision])"
          :destination="selectedAccount?.target"
          :imported="previewImport"
          :upload-mode="uploadMode"
          :accounts-loading="cloudAccountsLoading"
          @overwrite="uploadOperators('overwrite', $event)"
          @save-as="uploadOperators('save-as', $event)"
        />
      </div>
    </section>
  </div>
</template>

<style scoped>
.gamedata-import-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.gamedata-import-tab {
  display: flex;
  min-height: 64px;
  gap: 10px;
  justify-content: center;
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
}

.gamedata-import-json-panel {
  display: flex;
  padding: 28px;
  border: 1px solid var(--site-line);
  background: var(--site-surface);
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

@media (max-width: 760px) {
  .gamedata-import-tab {
    min-height: 56px;
    padding: 10px 4px;
    gap: 5px;
    font-size: 12px;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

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
