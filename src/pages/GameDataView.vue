<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import GameDataHeader from '../components/GameDataHeader.vue'
import { createMessage } from '../utils/message'
import {
  allocateAkProfile,
  type AkProfileCreateResultVO,
  deleteAkProfile,
  getAkOperators,
  listAkAccounts,
  saveAkOperators,
  updateAkAccountNote,
  type AkAccountVO,
  type AkOperatorVO,
} from '../api/user-center/ak-account-api'
import { issuePat, listPats, matchesGamePat, type PatVO } from '../api/user-center/pat-api'
import { getTclToken, getTclUid } from '../api/user-center/request'
import OperatorRosterTable from '../components/OperatorRosterTable.vue'
import {
  buildManualUploadPayload,
  buildRosterRows,
  editRosterField,
  getRosterRarity,
  type EditableField,
  type RosterRow,
} from '../utils/operator-roster'
import {
  EMPTY_OPERATOR_STATIC_DATA,
  getOperatorDisplayName,
  getOperatorEntry,
  loadOperatorStaticData,
  type OperatorStaticData,
} from '../utils/operator-table'
import GameArchiveLogin from '../components/GameArchiveLogin.vue'
import GameArchiveCard from '../components/GameArchiveCard.vue'
import GameArchiveTokens from '../components/GameArchiveTokens.vue'
import ManualArchiveDialog from '../components/ManualArchiveDialog.vue'
import { formatDateTime } from '../utils/archive-time'
import '../assets/css/game-archives.css'
import type { AkDataSource } from '../types/skland-import'
import sklandIcon from '../assets/skland.webp'

/**
 * 游戏数据管理页（/gamedata/arknights）
 *
 * 独立于「通用数据维护」页的酸橙云链路：只面对 TCL 的 /user/ak-accounts 接口，
 * 用森空岛的三种凭证来源拉取账号数据，选定账号后上传到当前登录用户。
 * 干员数据分页展示，手动修改先保留为本地草稿，点击上传后批量保存修改过的条目到当前档案。
 */

/** 每页展示的干员行数，保持单页渲染量可控。 */
const pageSize = ref(50)
const tableStart = ref<HTMLElement>()
const manualToolbar = ref<HTMLElement>()
const ACCOUNT_NOTE_MAX_LENGTH = 255
const loggedIn = Boolean(getTclToken())
const expandedFilters = ref(false)

const accounts = ref<AkAccountVO[]>([])
const isLoadingAccounts = ref(false)
const accountsLoaded = ref(false)
const accountGrid = ref<HTMLElement | null>(null)

/** 当前查看干员数据的账号 uid，空串表示未选择 */
const activeAkUid = ref('')
const archiveQuery = useRoute().query
const archiveNotFound = ref(false)
const activeSource = ref<AkDataSource>('skland')
const deleteTarget = ref<AkAccountVO | null>(null)
const deleteAccountDialog = computed({
  get: () => deleteTarget.value !== null,
  set: (open: boolean) => {
    if (!open) deleteTarget.value = null
  },
})
const isDeletingProfile = ref(false)
const isCreatingProfile = ref(false)
const creationOpen = ref(false)
type TokenMode = 'read' | 'write'
const creationResult = ref<{ uid: string; tokens: { mode: TokenMode; token?: string }[] }>()
const detailsOpen = ref(false)
const isSavingAccountNote = ref(false)
const accountNoteDraft = ref('')
const pats = ref<PatVO[]>([])
const patStatus = ref<'loading' | 'ready' | 'error'>('loading')
const gameDataTokenScopes = {
  read: 'arknights-data.read',
  write: 'arknights-data.write',
} as const
const gameDataTokenExpiry = 180 * 86400
const generatingGameDataToken = ref<'read' | 'write' | null>(null)
const operators = ref<AkOperatorVO[]>([])
const isLoadingOperators = ref(false)
const sourceLoadError = ref(false)

const keyword = ref<string | null>('')
const currentPage = ref(1)

/** 干员静态表（名称 / 星级 / 职业），异步加载，缺失时按 charId 降级展示 */
const operatorStatic = ref<OperatorStaticData>(EMPTY_OPERATOR_STATIC_DATA)
const loadingCatalog = ref(true)

/** 手动修改默认关闭；未上传的修改只保留在当前编辑状态。 */
const isManualEditing = ref(false)
const editingDrafts = ref<Record<string, Record<string, RosterRow>>>({})
const sourceKey = computed(() => `${activeSource.value}:${activeAkUid.value || 'new'}`)
const activeAccount = computed(() =>
  accounts.value.find(
    (account) =>
      account.akUid === activeAkUid.value && account.source === activeSource.value,
  ),
)
const activeReadToken = computed(() => findActiveGameDataToken(gameDataTokenScopes.read))
const activeWriteToken = computed(() => findActiveGameDataToken(gameDataTokenScopes.write))
const sklandUpdate = computed(() => ({
  path: '/gamedata-import',
  query: {
    sklandGame: 'arknights', sklandAkUid: activeAkUid.value, sklandAkSource: activeSource.value,
  },
}))
const jsonUpdate = computed(() => ({
  path: '/gamedata-import',
  query: { tab: 'json', targetGame: 'arknights', source: activeSource.value, akUid: activeAkUid.value },
}))
const currentDrafts = computed(() => editingDrafts.value[sourceKey.value] || {})
const dirtyCount = computed(() => Object.keys(currentDrafts.value).length)
const isSavingManual = ref(false)
const editDisabledReason = computed(() => {
  if (!getTclUid()) return '未获取到账号信息，请重新登录'
  if (isSavingManual.value) return '正在保存修改'
  if (isLoadingAccounts.value || isLoadingOperators.value) return '正在读取档案数据'
  if (!activeAccount.value) return '请选择游戏档案'
  if (sourceLoadError.value) return '请先重试读取干员数据'
  if (loadingCatalog.value) return '正在加载干员图鉴'
  if (!Object.keys(operatorStatic.value.operators).length) return '干员图鉴加载失败，请刷新页面'
  return ''
})
const canStartManualEditing = computed(() => !editDisabledReason.value)
const canEditOperators = computed(() => isManualEditing.value && canStartManualEditing.value)

/** 可选星级筛选项 */
const rarityOptions = [1, 2, 3, 4, 5, 6]
const ownedOptions: Array<0 | 1> = [1, 0]
const yearOptions = computed(() => {
  const years = Object.values(operatorStatic.value.operators).map((entry) => entry.releaseYear)
  return [...new Set(years.filter((year): year is number => year !== undefined))].sort((a, b) => a - b)
})
const rarityFilter = ref<Array<number | 'all'>>(['all', ...rarityOptions])
const ownedFilter = ref<Array<0 | 1 | 'all'>>(['all', ...ownedOptions])
const professionFilter = ref<string[]>(['all'])
const yearFilter = ref<Array<number | 'all'>>(['all'])
const professionOptions = computed(() =>
  Object.entries(operatorStatic.value.professionLabels).map(([value, title]) => ({
    title,
    value,
  })),
)
type FilterValue = string | number

function allFilterValues<T extends FilterValue>(options: T[]): Array<T | 'all'> {
  return ['all', ...options]
}

function normalizeFilterSelection<T extends FilterValue>(
  selection: unknown,
  options: T[],
  current: Array<T | 'all'>,
): Array<T | 'all'> {
  const selected = Array.isArray(selection)
    ? selection.filter(
        (item): item is T | 'all' =>
          item === 'all' || options.includes(item as T),
      )
    : []
  const selectedOptions = selected.filter((item): item is T => item !== 'all')
  const currentOptions = current.includes('all')
    ? options
    : current.filter((item): item is T => item !== 'all' && options.includes(item))
  const currentAll = options.length > 0 && options.every((item) => currentOptions.includes(item))

  if (selected.includes('all')) {
    // 全选状态下点击普通选项：撤销 all 标记，只保留剩余普通选项。
    if (currentAll && selectedOptions.length < options.length) {
      return selectedOptions.length ? selectedOptions : currentOptions
    }
    // 从部分选择点击 all，或 all 被切换为未选中时，恢复整组全选。
    return allFilterValues(options)
  }

  if (selectedOptions.length === options.length) {
    return allFilterValues(options)
  }

  if (!selectedOptions.length) {
    // 禁止全空：点击最后一个选项时保持当前选择。
    if (currentOptions.length) return currentOptions
    const firstOption = options[0]
    return firstOption === undefined ? ['all'] : [firstOption]
  }
  return selectedOptions
}

function filterToggleValues<T extends FilterValue>(
  selection: Array<T | 'all'>,
  options: T[],
): Array<T | 'all'> {
  return selection.includes('all') ? allFilterValues(options) : selection
}

const professionFilterValues = computed(() => professionOptions.value.map((option) => option.value))
const rarityToggleValues = computed(() => filterToggleValues(rarityFilter.value, rarityOptions))
const ownedToggleValues = computed(() => filterToggleValues(ownedFilter.value, ownedOptions))
const professionToggleValues = computed(() =>
  filterToggleValues(professionFilter.value, professionFilterValues.value),
)
const yearToggleValues = computed(() => filterToggleValues(yearFilter.value, yearOptions.value))

function updateRarityFilter(value: unknown): void {
  rarityFilter.value = normalizeFilterSelection(value, rarityOptions, rarityFilter.value)
}

function updateOwnedFilter(value: unknown): void {
  ownedFilter.value = normalizeFilterSelection(value, ownedOptions, ownedFilter.value)
}

function updateProfessionFilter(value: unknown): void {
  professionFilter.value = normalizeFilterSelection(
    value,
    professionFilterValues.value,
    professionFilter.value,
  )
}

function updateYearFilter(value: unknown): void {
  yearFilter.value = normalizeFilterSelection(value, yearOptions.value, yearFilter.value)
}

function resetRosterFilters(): void {
  expandedFilters.value = false
  keyword.value = ''
  rarityFilter.value = allFilterValues(rarityOptions)
  ownedFilter.value = allFilterValues(ownedOptions)
  professionFilter.value = ['all']
  yearFilter.value = ['all']
}

const originalRows = computed(() =>
  !activeAkUid.value || sourceLoadError.value
    ? []
    : buildRosterRows(operators.value, operatorStatic.value, {}, activeSource.value !== 'skland'),
)
const rosterRows = computed(() =>
  originalRows.value.map((row) => currentDrafts.value[row.id] ?? row),
)
const operatorTotal = computed(() => rosterRows.value.length)
const recruitedCount = computed(() => rosterRows.value.filter((row) => row.owned === 1).length)
const emptyRecruitment = computed(() =>
  !isManualEditing.value && !isLoadingOperators.value && !sourceLoadError.value &&
  !loadingCatalog.value && operatorTotal.value > 0 && recruitedCount.value === 0,
)

/** 按原始招募状态筛选，避免正在编辑的干员离开当前列表。 */
const filteredOperators = computed(() => {
  const text = (keyword.value ?? '').trim().toLowerCase()
  return originalRows.value.filter((operator) => {
    if (
      !rarityFilter.value.includes('all') &&
      !rarityFilter.value.includes(getRosterRarity(operator, operatorStatic.value))
    )
      return false
    if (!ownedFilter.value.includes('all') && !ownedFilter.value.includes(operator.owned)) return false
    const entry = getOperatorEntry(operatorStatic.value, operator.id)
    if (
      !professionFilter.value.includes('all') &&
      (!entry?.profession || !professionFilter.value.includes(entry.profession))
    )
      return false
    if (
      !yearFilter.value.includes('all') &&
      (!entry?.releaseYear || !yearFilter.value.includes(entry.releaseYear))
    )
      return false
    if (!text) return true
    if (operator.id.toLowerCase().includes(text)) return true
    const name = getOperatorDisplayName(operatorStatic.value, operator.id)
    return name.toLowerCase().includes(text)
  })
})

/** 总页数（至少一页） */
const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredOperators.value.length / pageSize.value)),
)

/** 当前页要渲染的干员行 */
const pageOperators = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  return filteredOperators.value.slice(start, start + pageSize.value).map((row) => currentDrafts.value[row.id] ?? row)
})

// 筛选条件变化后回到第一页，同时避免停留在超出范围的页码
watch([keyword, rarityFilter, ownedFilter, professionFilter, yearFilter], () => {
  currentPage.value = 1
})

watch(totalPages, (value) => {
  if (currentPage.value > value) currentPage.value = value
})


function accountKey(account: Pick<AkAccountVO, 'akUid' | 'source'>): string {
  return `${account.source}:${account.akUid}`
}

/** 账号卡片主标题：依次使用昵称、UID、备注和默认标题。 */
function accountDisplayName(account: Pick<AkAccountVO, 'akUid' | 'nickName' | 'note'>): string {
  return account.nickName?.trim() || account.akUid?.trim() || account.note?.trim() || '未命名干员档案'
}

function accountChannelName(account: Pick<AkAccountVO, 'channelName'>): string {
  return account.channelName?.trim() || ''
}

async function createManualProfile(note: string, modes: TokenMode[]): Promise<void> {
  if (!getTclToken()) {
    createMessage({ text: '请先登录酸橙云账号', type: 'error' })
    return
  }
  if (isCreatingProfile.value) return
  isCreatingProfile.value = true
  try {
    const session = getTclToken()
    const created = await allocateAkProfile(loadAccounts, note.trim() || undefined)
    if (session !== getTclToken()) return
    creationOpen.value = false
    await loadAccounts(created)
    if (session !== getTclToken()) return
    const uid = created.subaccountUid
    if (!accountsLoaded.value || !accounts.value.some(a => a.akUid === uid && a.source === created.source)) {
      createMessage({ text: '档案已创建，请刷新列表核对。', type: 'warning' })
      return
    }
    if (!modes.length) {
      createMessage({ text: '游戏档案已创建', type: 'success' })
      return
    }
    // 签发响应丢失时只核对列表，不重发建档或签发请求。
    await Promise.allSettled(modes.map(mode => issueArchiveToken(mode, uid, created.source)))
    await loadPats()
    if (session !== getTclToken()) return
    creationResult.value = {
      uid,
      tokens: modes.map(mode => ({
        mode,
        token: findActiveGameDataToken(gameDataTokenScopes[mode], uid, created.source)?.token,
      })),
    }
  } catch (error) {
    createMessage({ text: error instanceof Error ? error.message : '创建档案失败', type: 'error' })
  } finally {
    isCreatingProfile.value = false
  }
}

async function submitDeleteProfile(): Promise<void> {
  const account = deleteTarget.value
  if (!account || isDeletingProfile.value) return
  const { akUid, source } = account
  isDeletingProfile.value = true
  try {
    await deleteAkProfile(akUid, source)
    const key = accountKey(account)
    delete editingDrafts.value[key]
    accounts.value = accounts.value.filter((item) => accountKey(item) !== key)
    if (sourceKey.value === key) {
      activeAkUid.value = ''
      activeSource.value = 'skland'
      operators.value = []
      isManualEditing.value = false
      sourceLoadError.value = false
      detailsOpen.value = false
    }
    deleteAccountDialog.value = false
    createMessage({ text: `已删除游戏档案 ${accountDisplayName(account)}`, type: 'success' })
    await loadAccounts()
  } catch {
    // 请求层显示删除失败的原因。
  } finally {
    isDeletingProfile.value = false
  }
}

function openAccountDetails(account: AkAccountVO): void {
  accountNoteDraft.value = account.note ?? ''
  detailsOpen.value = true
}

async function confirmAccountNoteEdit(): Promise<void> {
  const account = activeAccount.value
  if (!account || isSavingAccountNote.value) return
  const key = accountKey(account)
  isSavingAccountNote.value = true
  try {
    const { data } = await updateAkAccountNote(account.akUid, account.source, accountNoteDraft.value)
    accounts.value = accounts.value.map((item) =>
      accountKey(item) === key ? { ...item, note: data.note } : item,
    )
    detailsOpen.value = false
    createMessage({ text: '档案备注已保存', type: 'success' })
  } catch {
    // 请求层展示错误，保留草稿以便重试。
  } finally {
    isSavingAccountNote.value = false
  }
}

function discardManualEdits(): void {
  editingDrafts.value = {}
  isManualEditing.value = false
}

function startManualEditing(): void {
  if (!canStartManualEditing.value) return
  editingDrafts.value = {}
  isManualEditing.value = true
}

function cancelManualEditing(): void {
  discardManualEdits()
}

/**
 * 快捷复制只接受明日方舟专属单项权限，避免把更高权限的令牌标为只读或只写。
 *
 * PAT 在签发时就绑定了游戏账号（`payload.game_uid`），只读取绑定到当前账号的令牌；
 * 无法匹配账号的旧 Token 不再作为兼容数据展示。
 */
function findActiveGameDataToken(scopeCode: string, uid = activeAkUid.value, source = activeSource.value): PatVO | undefined {
  return pats.value.find(record => record.expiresInSeconds > 0 && matchesGamePat(record, scopeCode, {
    game_uid: uid, source,
  }))
}

function issueArchiveToken(scope: TokenMode, uid: string, source: string) {
  const label = scope === 'read' ? '读token' : '写token'
  return issuePat({
    expiresIn: gameDataTokenExpiry,
    name: `明日方舟-${uid}-${label}`.slice(0, 50),
    scope: gameDataTokenScopes[scope],
    payload: { game_uid: uid, game_name: '明日方舟', source },
  })
}

async function generateGameDataToken(scope: 'read' | 'write'): Promise<void> {
  if (patStatus.value !== 'ready' || !activeAkUid.value || generatingGameDataToken.value) return
  if (findActiveGameDataToken(gameDataTokenScopes[scope])) return
  generatingGameDataToken.value = scope
  try {
    await issueArchiveToken(scope, activeAkUid.value, activeSource.value)
  } catch {
    // 请求层已提示；响应丢失时也要核对签发结果。
  } finally {
    await loadPats()
    generatingGameDataToken.value = null
  }
}

async function loadPats(): Promise<void> {
  patStatus.value = 'loading'
  if (!getTclToken()) {
    pats.value = []
    patStatus.value = 'error'
    return
  }
  try {
    const response = await listPats()
    if (!Array.isArray(response.data)) throw new Error('Token 列表格式错误')
    pats.value = response.data
    patStatus.value = 'ready'
  } catch {
    pats.value = []
    patStatus.value = 'error'
  }
}

/**
 * 拉取当前用户已绑定的游戏账号列表
 * 列表返回后自动选中首个账号（最近一次导入的）
 */
async function loadAccounts(created?: AkProfileCreateResultVO): Promise<void> {
  isLoadingAccounts.value = true
  accountsLoaded.value = false
  try {
    const response = await listAkAccounts()
    if (!Array.isArray(response.data)) return
    accounts.value = response.data
    accountsLoaded.value = true
    if (!created && !activeAkUid.value && archiveQuery.akUid) {
      const target = accounts.value.find(a => a.akUid === archiveQuery.akUid && a.source === archiveQuery.source)
      archiveNotFound.value = !target
      if (target) await viewAccount(target.akUid, target.source)
      return
    }
    if (!accounts.value.length) {
      activeAkUid.value = ''
      operators.value = []
      return
    }
    if (created) {
      const profile = accounts.value.find(
        (account) => account.akUid === created.subaccountUid && account.source === created.source,
      )
      if (profile) await viewAccount(profile.akUid, profile.source)
      return
    }
    const first = accounts.value.find((account) => account.defaultFlag) ?? accounts.value[0]
    if (
      first &&
      !accounts.value.some(
        (account) =>
          account.akUid === activeAkUid.value &&
          account.source === activeSource.value,
      )
    ) {
      await viewAccount(first.akUid, first.source)
    }
  } catch {
    // 业务错误已由 tclRequest 统一提示
  } finally {
    isLoadingAccounts.value = false
    await nextTick()
    const grid = accountGrid.value
    const selected = grid?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (grid && selected && grid.scrollWidth > grid.clientWidth) {
      // 只滚动档案行，避免页面跳到顶端。
      grid.scrollLeft += selected.getBoundingClientRect().left - grid.getBoundingClientRect().left
    }
  }
}

/**
 * 读取指定账号的干员数据并切换到该账号视图
 * @param akUid 游戏账号 uid
 */
async function viewAccount(akUid: string, source: AkDataSource): Promise<void> {
  if (isSavingManual.value) return
  archiveNotFound.value = false
  discardManualEdits()
  activeAkUid.value = akUid
  activeSource.value = source
  resetRosterFilters()
  currentPage.value = 1
  await readOperators()
}

async function readOperators(): Promise<void> {
  isLoadingOperators.value = true
  sourceLoadError.value = false
  try {
    const response = await getAkOperators(activeAkUid.value, activeSource.value)
    operators.value = response.data?.items || []
  } catch {
    operators.value = []
    sourceLoadError.value = true
  } finally {
    isLoadingOperators.value = false
  }
}

/** 修改只写本地草稿，包含 owned=0 的未招募条目，不触发网络请求。 */
function updateOperatorField(row: RosterRow, field: EditableField, value: number): void {
  if (!canEditOperators.value) return
  if (field === 'owned' && value !== 0 && value !== 1) return
  const base = originalRows.value.find((item) => item.id === row.id)
  if (!base) return
  const next = editRosterField(base, currentDrafts.value[row.id] ?? base, field, value)
  const drafts = { ...currentDrafts.value }
  if (next.dirty) drafts[row.id] = next
  else delete drafts[row.id]
  editingDrafts.value[sourceKey.value] = drafts
}

/** 明确点击按钮后，将全部分页中修改过的干员一次性保存到当前游戏档案。 */
async function uploadManualOperators(): Promise<void> {
  if (!canEditOperators.value || !dirtyCount.value) return
  const source = activeSource.value
  const targetUid = activeAkUid.value
  if (!targetUid) return
  const rows = rosterRows.value.map((row) => ({
    ...row,
    rarity: getRosterRarity(row, operatorStatic.value),
  }))
  const payload = buildManualUploadPayload(rows)
  if (!payload.length) {
    return
  }
  const key = sourceKey.value
  isSavingManual.value = true
  try {
    await saveAkOperators(
      source === 'skland'
        ? { source, playerInfo: { akUid: targetUid }, operators: payload }
        : { source, subaccountInfo: { subaccountUid: targetUid }, operators: payload },
    )
    const drafts = { ...editingDrafts.value }
    delete drafts[key]
    editingDrafts.value = drafts
    // 保存后按当前档案来源重新读取，避免把当前视图切换到其他档案。
    operators.value = []
    isManualEditing.value = false
    createMessage({ text: `已上传 ${payload.length} 名干员的修改`, type: 'success' })
    await readOperators()
    await loadAccounts()
  } catch {
    // 上传失败保留草稿，用户可直接重试。
  } finally {
    isSavingManual.value = false
  }
}

function undoOperator(id: string): void {
  if (canEditOperators.value) delete currentDrafts.value[id]
}

async function goToPage(page: number): Promise<void> {
  currentPage.value = page
  await nextTick()
  const top = tableStart.value?.getBoundingClientRect().top
  const offset = 72 + (isManualEditing.value ? manualToolbar.value?.offsetHeight ?? 0 : 0)
  if (top !== undefined && top < offset) window.scrollBy(0, top - offset)
}

if (loggedIn) {
  void loadAccounts()
  void loadPats()

// 干员静态表（名称 / 星级 / 职业）异步补全，失败时不影响表格本身的展示
  void loadOperatorStaticData()
  .then((data) => { operatorStatic.value = data })
  .catch(() => { operatorStatic.value = EMPTY_OPERATOR_STATIC_DATA })
  .finally(() => { loadingCatalog.value = false })
}
</script>

<template>
  <main class="common-data-page">
    <GameDataHeader game="arknights" title-id="game-data-title" />

    <GameArchiveLogin v-if="!loggedIn" />
    <section v-else class="operator-editor-section" aria-labelledby="game-data-accounts-title">
      <div class="operator-section-heading">
        <h2 id="game-data-accounts-title">游戏档案</h2>
        <span v-if="accountsLoaded && !isLoadingAccounts" class="operator-editor-summary">{{ accounts.length }} 份</span>
      </div>

      <p v-if="archiveNotFound" role="alert">未找到刚导入的档案，请核对档案列表。</p>
      <div v-if="isLoadingAccounts" class="operator-editor-shell">
        <div class="operator-editor-empty" role="status">
          <v-progress-circular indeterminate color="primary" size="24" />
          <span>正在读取游戏档案…</span>
        </div>
      </div>

      <div v-else-if="!accountsLoaded" class="operator-editor-empty operator-editor-shell" role="alert">
        游戏档案读取失败
        <button class="operator-import-button" type="button" @click="loadAccounts()">重试</button>
      </div>
      <div v-else-if="!accounts.length" class="operator-first-import">
        <RouterLink class="operator-import-button" to="/gamedata-import?sklandGame=arknights">
          <img :src="sklandIcon" alt="" width="18" height="18" />森空岛导入
        </RouterLink>
        <RouterLink class="operator-import-button" to="/gamedata-import?tab=json">
          <v-icon icon="mdi-code-braces" size="18" />JSON 导入
        </RouterLink>
        <button class="operator-import-button" type="button" :disabled="isCreatingProfile" @click="creationOpen = true">
          <v-icon icon="mdi-plus" size="18" />{{ isCreatingProfile ? '创建中…' : '手动创建档案' }}
        </button>
      </div>
      <div v-else ref="accountGrid" class="operator-account-grid">
        <GameArchiveCard
          v-for="account in accounts"
          :key="accountKey(account)"
          :selected="accountKey(account) === sourceKey"
          :uid="account.akUid"
          :title-text="accountDisplayName(account)"
          :skland="(account.source || 'skland') === 'skland'"
          :server="accountChannelName(account)"
          :note="account.note"
          :updated="account.updateTime"
          :disabled="isSavingManual || isLoadingOperators"
          @click="accountKey(account) !== sourceKey && viewAccount(account.akUid, account.source)"
        />
        <v-menu location="bottom start" :offset="8" :min-width="0">
          <template #activator="{ props }">
            <button
              v-bind="props"
              class="operator-account-card operator-account-card-add"
              type="button"
              aria-label="添加游戏档案"
            >
              <v-icon icon="mdi-plus" size="34" />
            </button>
          </template>
          <div class="operator-account-import-menu" role="menu">
              <p class="operator-account-import-menu-title">添加游戏档案</p>
              <RouterLink
                class="operator-account-import-option"
                role="menuitem"
                to="/gamedata-import?sklandGame=arknights"
              >
                通过森空岛导入
              </RouterLink>
              <RouterLink
                class="operator-account-import-option"
                role="menuitem"
                to="/gamedata-import?tab=json"
              >
                通过 JSON 导入
              </RouterLink>
              <button
                class="operator-account-import-option"
                type="button"
                role="menuitem"
                :disabled="isSavingManual || isLoadingOperators || isCreatingProfile"
                @click="creationOpen = true"
              >
                手动创建游戏档案
              </button>
          </div>
        </v-menu>
      </div>

      <div v-if="activeAccount && accountsLoaded && !isLoadingAccounts" class="operator-account-action-bar" aria-label="档案操作">
        <GameArchiveTokens
          :pat-status="patStatus"
          :active-read-token="activeReadToken"
          :active-write-token="activeWriteToken"
          :generating-game-data-token="generatingGameDataToken"
          @generate="generateGameDataToken"
          @retry="loadPats"
        />
        <div class="operator-account-action-group operator-account-action-group-stacked">
          <div class="operator-account-action-row">
            <span class="operator-account-action-label">更新数据</span>
            <div class="operator-account-action-options">
              <RouterLink class="operator-import-button" :to="sklandUpdate">
                <img :src="sklandIcon" alt="" width="18" height="18" />森空岛更新
              </RouterLink>
              <RouterLink class="operator-import-button" :to="jsonUpdate">
                <v-icon icon="mdi-code-braces" size="18" />JSON 更新
              </RouterLink>
            </div>
          </div>
          <div v-if="activeAccount" class="operator-account-action-row">
            <span class="operator-account-action-label">档案备注</span>
            <div class="operator-account-action-options">
              <span v-if="activeAccount.note" class="operator-note-text">{{ activeAccount.note }}</span>
              <button
                class="operator-account-action operator-account-action-link"
                type="button"
                @click="openAccountDetails(activeAccount)"
              >
                <v-icon icon="mdi-pencil-outline" size="15" />
                {{ activeAccount.note ? '编辑备注' : '添加备注' }}
              </button>
            </div>
          </div>
          <div v-if="activeAccount" class="operator-account-action-row">
            <button
              class="operator-account-action operator-account-action-danger"
              :disabled="
                isSavingManual || isLoadingAccounts || isLoadingOperators || isSavingAccountNote
              "
              type="button"
              @click="deleteTarget = activeAccount ?? null"
            >
              删除游戏档案
            </button>
          </div>
        </div>
      </div>
    </section>

    <ManualArchiveDialog
      v-if="creationOpen || creationResult || isCreatingProfile"
      :busy="isCreatingProfile" :result="creationResult" :note-limit="ACCOUNT_NOTE_MAX_LENGTH"
      @submit="createManualProfile" @close="creationOpen = false; creationResult = undefined"
    />
    <v-dialog v-model="detailsOpen" :persistent="isSavingAccountNote" max-width="440">
      <v-card v-if="activeAccount" rounded="4">
        <v-card-title>编辑档案备注</v-card-title>
        <form @submit.prevent="confirmAccountNoteEdit">
          <v-card-text>
            <strong>{{ accountDisplayName(activeAccount) }}</strong>
            <p v-if="activeAccount.nickName?.trim() && activeAccount.akUid?.trim()">游戏 UID：{{ activeAccount.akUid }}</p>
            <p>创建时间：{{ formatDateTime(activeAccount.createTime) }}</p>
            <v-text-field
              v-model="accountNoteDraft"
              class="mt-4"
              label="档案备注"
              variant="outlined"
              density="compact"
              :maxlength="ACCOUNT_NOTE_MAX_LENGTH"
              :disabled="isSavingAccountNote"
              hide-details
            />
          </v-card-text>
          <v-card-actions>
            <v-btn type="button" :disabled="isSavingAccountNote" @click="detailsOpen = false">取消</v-btn>
            <v-btn
              type="submit"
              color="primary"
              :loading="isSavingAccountNote"
              :disabled="accountNoteDraft === (activeAccount.note ?? '') || isSavingAccountNote"
            >保存备注</v-btn>
          </v-card-actions>
        </form>
      </v-card>
    </v-dialog>

    <v-dialog v-model="deleteAccountDialog" :persistent="isDeletingProfile" max-width="460">
      <v-card rounded="4">
        <v-card-title>
          删除游戏档案
        </v-card-title>
        <v-card-text>
          <p>删除此游戏档案及其中的干员数据。</p>
          <strong v-if="deleteTarget" class="operator-delete-target">
            {{ accountDisplayName(deleteTarget) }}
            <template v-if="deleteTarget.nickName?.trim() && deleteTarget.akUid?.trim()"> · UID {{ deleteTarget.akUid }}</template>
          </strong>
        </v-card-text>
        <v-card-actions class="operator-delete-actions">
          <v-btn variant="text" :disabled="isDeletingProfile" @click="deleteAccountDialog = false">
            取消
          </v-btn>
          <v-btn
            color="error"
            prepend-icon="mdi-delete-outline"
            :disabled="!deleteTarget"
            :loading="isDeletingProfile"
            @click="submitDeleteProfile"
          >
            确认删除
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <section v-if="accountsLoaded && !isLoadingAccounts && accounts.length" class="operator-editor-section" aria-labelledby="game-data-roster-title">
      <div class="operator-section-heading">
        <h2 id="game-data-roster-title">干员数据</h2>
        <span v-if="!isLoadingOperators && !sourceLoadError && !loadingCatalog" class="operator-editor-summary">
          {{ emptyRecruitment ? '尚无已招募干员' : `已招募 ${recruitedCount} / ${operatorTotal}` }}
        </span>
      </div>

        <div class="operator-roster-layout">
          <div ref="manualToolbar" class="operator-manual-toolbar operator-editor-shell" :class="{ 'is-editing': isManualEditing }">
            <div class="operator-manual-account">
              <div v-if="activeAccount" class="operator-manual-identity">
                <strong v-if="activeAccount.nickName?.trim()">{{ activeAccount.nickName }}</strong>
                <img
                  v-if="(activeAccount.source || 'skland') === 'skland'"
                  class="operator-account-source-icon"
                  :src="sklandIcon"
                  alt="森空岛来源"
                  title="森空岛"
                />
                <span v-if="accountChannelName(activeAccount)" class="operator-account-channel-badge">
                  {{ accountChannelName(activeAccount) }}
                </span>
                <span v-if="activeAccount.note" class="operator-manual-note" :title="activeAccount.note">
                  {{ activeAccount.note }}
                </span>
              </div>
              <span class="operator-manual-uid">UID {{ activeAkUid }}</span>
            </div>
            <div class="operator-manual-actions">
              <template v-if="emptyRecruitment">
                <RouterLink class="operator-import-button" :to="sklandUpdate">
                  <img :src="sklandIcon" width="18" height="18" alt="" />森空岛更新
                </RouterLink>
                <RouterLink class="operator-import-button" :to="jsonUpdate">
                  <v-icon icon="mdi-code-braces" size="18" />JSON 更新
                </RouterLink>
              </template>
              <template v-if="isManualEditing">
                <span class="operator-manual-status" aria-live="polite">
                  已修改 {{ dirtyCount }} 名干员
                </span>
                <button
                  class="operator-manual-button operator-manual-button--accent"
                  type="button"
                  :disabled="!canEditOperators || !dirtyCount"
                  @click="uploadManualOperators"
                >
                  <v-icon
                    :icon="isSavingManual ? 'mdi-loading' : 'mdi-cloud-upload-outline'"
                    size="16"
                  ></v-icon>
                  {{ isSavingManual ? '上传中…' : '保存并上传' }}
                </button>
                <button
                  class="operator-manual-button operator-manual-button--neutral"
                  type="button"
                  :disabled="isSavingManual"
                  @click="cancelManualEditing"
                >
                  取消修改
                </button>
              </template>
              <small v-if="!isManualEditing && editDisabledReason" id="edit-disabled-reason" role="status">
                {{ editDisabledReason }}
              </small>
              <button
                v-if="!isManualEditing"
                class="operator-manual-button operator-manual-button--accent"
                type="button"
                :aria-describedby="editDisabledReason ? 'edit-disabled-reason' : undefined"
                :disabled="!canStartManualEditing"
                @click="startManualEditing"
              >
                手动修改数据
              </button>
            </div>
          </div>
          <div class="operator-roster-controls operator-editor-shell">
            <div class="portrait-filter-heading">
              <span>横屏可查看完整筛选项</span>
              <button type="button" class="operator-account-action operator-account-action-link"
                :aria-expanded="expandedFilters" @click="expandedFilters = !expandedFilters">
                {{ expandedFilters ? '收起' : '职业与年份' }}
                <span v-if="!expandedFilters && (!professionFilter.includes('all') || !yearFilter.includes('all'))">已筛选</span>
                <v-icon :icon="expandedFilters ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
              </button>
            </div>
            <div class="operator-roster-filters" :class="{ expanded: expandedFilters }" role="group" aria-label="干员筛选">
              <fieldset class="operator-filter-group">
                <v-btn-toggle
                  :model-value="rarityToggleValues"
                  class="operator-filter-toggle"
                  density="compact"
                  mandatory
                  multiple
                  selected-class="operator-filter-button-active"
                  aria-label="星级筛选"
                  :disabled="!activeAkUid && !isManualEditing"
                  @update:model-value="updateRarityFilter"
                >
                  <v-btn value="all">
                    全部
                  </v-btn>
                  <v-btn v-for="value in rarityOptions" :key="value" :value="value">
                    {{ value }} 星
                  </v-btn>
                </v-btn-toggle>
              </fieldset>
              <fieldset class="operator-filter-group">
                <v-btn-toggle
                  :model-value="ownedToggleValues"
                  class="operator-filter-toggle"
                  density="compact"
                  mandatory
                  multiple
                  selected-class="operator-filter-button-active"
                  aria-label="招募状态筛选"
                  :disabled="!activeAkUid && !isManualEditing"
                  @update:model-value="updateOwnedFilter"
                >
                  <v-btn value="all">
                    全部
                  </v-btn>
                  <v-btn :value="1">
                    已招募
                  </v-btn>
                  <v-btn :value="0">
                    未招募
                  </v-btn>
                </v-btn-toggle>
              </fieldset>
              <fieldset class="operator-filter-group additional-filter">
                <v-btn-toggle
                  :model-value="professionToggleValues"
                  class="operator-filter-toggle"
                  density="compact"
                  mandatory
                  multiple
                  selected-class="operator-filter-button-active"
                  aria-label="职业筛选"
                  :disabled="!activeAkUid && !isManualEditing"
                  @update:model-value="updateProfessionFilter"
                >
                  <v-btn value="all">
                    全部
                  </v-btn>
                  <v-btn
                    v-for="option in professionOptions"
                    :key="option.value"
                    :value="option.value"
                  >
                    {{ option.title }}
                  </v-btn>
                </v-btn-toggle>
              </fieldset>
              <fieldset v-if="yearOptions.length" class="operator-filter-group additional-filter">
                <v-btn-toggle
                  :model-value="yearToggleValues"
                  class="operator-filter-toggle"
                  density="compact"
                  mandatory
                  multiple
                  selected-class="operator-filter-button-active"
                  aria-label="实装年份筛选"
                  :disabled="!activeAkUid && !isManualEditing"
                  @update:model-value="updateYearFilter"
                >
                  <v-btn value="all">
                    全部
                  </v-btn>
                  <v-btn v-for="value in yearOptions" :key="value" :value="value">
                    {{ value }}
                  </v-btn>
                </v-btn-toggle>
              </fieldset>
            </div>
          </div>

          <div class="operator-roster-search">
            <v-text-field
              v-model="keyword"
              class="operator-search-field"
              label="搜索干员"
              prepend-inner-icon="mdi-magnify"
              variant="underlined"
              density="compact"
              clearable
              :disabled="!activeAkUid && !isManualEditing"
              hide-details
            ></v-text-field>
            <span v-if="!isLoadingOperators && !sourceLoadError && !loadingCatalog && operatorTotal" class="match-count" aria-live="polite">
              匹配 {{ filteredOperators.length }} 名
            </span>
          </div>

          <div ref="tableStart" class="operator-roster-data operator-editor-shell">
            <div v-if="isLoadingOperators" class="operator-editor-empty">
              <v-progress-circular indeterminate color="primary" size="30"></v-progress-circular>
              <h3>正在读取干员数据。</h3>
              <p>正在向酸橙云查询该游戏档案下的干员记录。</p>
            </div>

            <div v-else-if="sourceLoadError" class="operator-editor-empty">
              <h3>干员数据读取失败</h3>
              <button type="button" class="operator-import-button" @click="readOperators">重试</button>
            </div>

            <div v-else-if="!filteredOperators.length" class="operator-editor-empty">
              <v-icon icon="mdi-filter-off-outline" size="30"></v-icon>
              <h3>{{ operatorTotal ? '没有匹配的干员' : loadingCatalog ? '正在加载干员图鉴…' : '干员图鉴加载失败' }}</h3>
            </div>

            <template v-else>
              <OperatorRosterTable
                :rows="pageOperators"
                :editing-toolbar="isManualEditing ? manualToolbar : undefined"
                :mixed-ownership="ownedFilter.includes('all') && pageOperators.some(row => row.owned)"
                :operator-static="operatorStatic"
                :editable="canEditOperators"
                @edit="updateOperatorField"
                @undo="undoOperator"
              />

              <div class="operator-roster-pagination">
                <span>共 {{ filteredOperators.length }} 名</span>
                <select v-model.number="pageSize" aria-label="每页人数" @change="goToPage(1)">
                  <option v-for="size in [20, 50, 100]" :key="size" :value="size">每页 {{ size }} 名</option>
                </select>
                <div class="page-navigation">
                <button
                  class="operator-editor-secondary"
                  type="button"
                  :disabled="currentPage <= 1"
                  @click="goToPage(currentPage - 1)"
                >
                  上一页
                </button>
                <select v-model.number="currentPage" aria-label="跳转页码" @change="goToPage(currentPage)">
                  <option v-for="page in totalPages" :key="page" :value="page">{{ page }} / {{ totalPages }} 页</option>
                </select>
                <button
                  class="operator-editor-secondary"
                  type="button"
                  :disabled="currentPage >= totalPages"
                  @click="goToPage(currentPage + 1)"
                >
                  下一页
                </button>
                </div>
              </div>
            </template>
          </div>
        </div>
    </section>
  </main>
</template>

<style scoped>
.operator-delete-target {
  display: block;
  color: var(--site-ink);
  font-size: 16px;
}

.operator-delete-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
}

.operator-delete-actions :deep(.v-btn) {
  min-width: 0;
  padding-inline: 4px;
}

/* ---- 编辑区外壳与工具条 ---- */
.operator-roster-layout {
  display: grid;
  gap: 12px;
  margin-top: 12px;
}

.operator-roster-layout > .operator-editor-shell {
  margin-top: 0;
}

.operator-roster-controls,
.operator-roster-data {
  min-width: 0;
}

.operator-manual-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 22px;
  margin-bottom: -13px;
}

.operator-manual-toolbar.is-editing {
  position: sticky;
  top: 60px;
  z-index: 10;
  box-shadow: 0 3px 8px rgb(23 58 99 / 0.08);
}

.operator-manual-account {
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 13px;
  color: var(--site-ink);
}

.operator-manual-identity {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

.operator-manual-uid {
  font-variant-numeric: tabular-nums;
  font-size: 12px;
}

.operator-manual-note {
  color: var(--site-muted);
  font-size: 12px;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

.operator-manual-status {
  color: var(--site-muted);
  font-size: 12px;
  white-space: nowrap;
}

.operator-manual-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 12px;
}

#edit-disabled-reason {
  color: var(--site-muted);
  font-size: 12px;
}

.operator-manual-button {
  display: inline-flex;
  height: 32px;
  min-height: 32px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 12px;
  border: 1px solid var(--site-line);
  border-radius: 4px;
  background: transparent;
  color: var(--site-ink);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
}

.operator-manual-button--accent {
  border-color: var(--site-accent);
  color: var(--site-accent);
}

.operator-manual-button--neutral {
  color: var(--site-muted);
}

.operator-manual-button:hover:not(:disabled) {
  background: var(--site-accent-soft);
}

.operator-manual-button--accent:hover:not(:disabled) {
  color: var(--site-accent);
}

.operator-manual-button--neutral:hover:not(:disabled) {
  border-color: var(--site-muted);
  color: var(--site-ink);
}

.operator-manual-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.operator-search-field {
  flex: 0 1 360px;
  min-width: 0;
  width: min(100%, 360px);
  margin: 0;
}

.operator-search-field :deep(.v-field--variant-underlined) {
  --v-field-padding-bottom: 4px;
}

.match-count {
  margin-left: 14px;
  white-space: nowrap;
  color: var(--site-muted);
  font-size: 13px;
}

.operator-roster-search {
  display: flex;
  min-width: 0;
  align-items: center;
  padding: 0;
}

.operator-roster-filters {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 14px 20px;
  padding: 14px 22px;
}

.operator-filter-group {
  width: max-content;
  min-width: 0;
  max-width: 100%;
  margin: 0;
  padding: 0;
  border: 0;
}

.operator-filter-toggle {
  display: inline-flex;
  height: 34px;
  max-width: 100%;
  overflow-x: auto;
  vertical-align: top;
  border: 1px solid var(--site-line);
  border-radius: 4px;
  background: var(--site-surface);
}

.operator-filter-toggle :deep(.v-btn) {
  height: 34px;
  min-width: 0;
  min-height: 34px;
  padding: 0 8px;
  border-radius: 0;
  background: transparent;
  color: var(--site-ink);
  font-size: 14px;
  font-weight: 700;
  line-height: 1.2;
  box-shadow: none;
}

.operator-filter-toggle :deep(.v-btn:not(:last-child)) {
  border-inline-end: 1px solid var(--site-line);
}

.operator-filter-toggle :deep(.v-btn:first-child) {
  border-radius: 3px 0 0 3px;
}

.operator-filter-toggle :deep(.v-btn:last-child) {
  border-radius: 0 3px 3px 0;
}

.operator-filter-toggle :deep(.v-btn:hover:not(:disabled)) {
  background: var(--site-accent-soft);
  color: var(--site-accent);
}

.operator-filter-toggle :deep(.operator-filter-button-active) {
  background: color-mix(in srgb, var(--site-accent-soft) 55%, var(--site-surface));
  color: var(--site-accent);
}

.operator-filter-toggle :deep(.v-btn:disabled) {
  cursor: not-allowed;
  opacity: 0.55;
}

.operator-roster-pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 14px 22px 18px;
  color: var(--site-muted);
  font-size: 13px;
}

.page-navigation {
  display: flex;
  align-items: center;
  gap: 6px;
}

.operator-roster-pagination select {
  appearance: auto;
  min-height: 34px;
  padding: 0 4px;
  border: 1px solid var(--site-line);
  border-radius: 4px;
  color: var(--site-ink);
  background: var(--site-surface);
  cursor: pointer;
}

@media (max-width: 900px) {
  .operator-roster-filters {
    gap: 12px 16px;
  }

}

@media (max-width: 600px) {

  .operator-manual-toolbar {
    grid-template-columns: minmax(0, 1fr);
    align-items: flex-start;
    gap: 6px;
    padding: 8px 10px;
  }

  .operator-manual-status {
    flex: 1 1 auto;
  }

  .operator-manual-actions {
    justify-content: flex-start;
    gap: 6px;
  }

  .is-editing .operator-manual-button {
    padding-inline: 6px;
    gap: 3px;
  }

  .operator-roster-search {
    width: 100%;
  }

  .operator-search-field {
    flex: 1 1 auto;
    width: 100%;
  }

}

@media (max-width: 560px) {

  .operator-roster-filters {
    padding: 14px 18px;
  }

  .operator-roster-pagination {
    justify-content: center;
    padding-inline: 4px;
  }

  .page-navigation .operator-editor-secondary {
    padding-inline: 6px;
    min-width: 0;
  }

}
.portrait-filter-heading {
  display: none;
}

@media (orientation: portrait) and (max-width: 800px) {
  .portrait-filter-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    padding: 6px 10px 0;
    color: var(--site-muted);
    font-size: 12px;
  }

  .operator-roster-filters:not(.expanded) .additional-filter {
    display: none;
  }

  .operator-roster-filters {
    padding: 6px 10px 10px;
    gap: 6px;
  }

  .operator-filter-group {
    width: 100%;
  }

  .operator-filter-toggle {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    height: auto;
    width: 100%;
  }

  .operator-filter-group:nth-child(2) .operator-filter-toggle {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .additional-filter .operator-filter-toggle {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }

  .operator-filter-toggle :deep(.v-btn) {
    font-size: 12px;
    padding: 0;
  }
}
</style>
