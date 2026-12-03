<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import SecondaryPageHeader from '../components/SecondaryPageHeader.vue'
import { createMessage } from '../utils/message'
import {
  createAkProfile,
  deleteAkProfile,
  getAkOperators,
  listAkAccounts,
  saveAkOperators,
  updateAkAccountNote,
  type AkAccountVO,
  type AkOperatorVO,
} from '../api/user-center/ak-account-api'
import { issuePat, listPats, matchesAkReadPatSource, type PatVO } from '../api/user-center/pat-api'
import { getTclToken, getTclUid } from '../api/user-center/request'
import OperatorRosterTable from '../components/OperatorRosterTable.vue'
import {
  buildManualUploadPayload,
  buildRosterRows,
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
import { copyText } from '../utils/copy-text'
import { maskTokenMiddle } from '../utils/token-display'
import type { AkDataSource } from '../types/skland-import'
import sklandIcon from '../assets/skland.webp'

/**
 * 游戏数据管理页（/gamedata/arknights）
 *
 * 独立于「通用数据维护」页的酸橙云链路：只面对 TCL 的 /user/ak-accounts 接口，
 * 用森空岛的三种凭证来源拉取账号数据，选定账号后上传到当前登录用户。
 * 干员数据分页展示，手动修改先保留为本地草稿，点击上传后批量保存修改过的条目到个人手动版。
 */

/** 每页展示的干员行数，保持单页渲染量可控。 */
const PAGE_SIZE = 50
const ACCOUNT_NOTE_MAX_LENGTH = 255

const accounts = ref<AkAccountVO[]>([])
const isLoadingAccounts = ref(false)

/** 当前查看干员数据的账号 uid，空串表示未选择 */
const activeAkUid = ref('')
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
const isEditingAccountNote = ref(false)
const isSavingAccountNote = ref(false)
const accountNoteDraft = ref('')
const importMethodMenuRef = ref<HTMLElement | null>(null)
const isImportMethodMenuOpen = ref(false)
const pats = ref<PatVO[]>([])
const gameDataTokenScopes = {
  read: 'arknights-data.read',
  write: 'arknights-data.write',
} as const
const gameDataTokenExpiry = 180 * 86400
const generatingGameDataToken = ref<'read' | 'write' | null>(null)
const operators = ref<AkOperatorVO[]>([])
const isLoadingOperators = ref(false)
const sourceLoadError = ref(false)

const keyword = ref('')
const currentPage = ref(1)

/** 干员静态表（名称 / 星级 / 职业），异步加载，缺失时按 charId 降级展示 */
const operatorStatic = ref<OperatorStaticData>(EMPTY_OPERATOR_STATIC_DATA)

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
const activeAccountRemark = computed(() => activeAccount.value?.note ?? '')
const activeReadToken = computed(() => findActiveGameDataToken(gameDataTokenScopes.read))
const activeWriteToken = computed(() => findActiveGameDataToken(gameDataTokenScopes.write))
const currentDrafts = computed(() => editingDrafts.value[sourceKey.value] || {})
const dirtyCount = computed(() => Object.keys(currentDrafts.value).length)
const isSavingManual = ref(false)
const canStartManualEditing = computed(
  () =>
    Boolean(getTclUid()) &&
    activeSource.value !== 'skland' &&
    Object.keys(operatorStatic.value.operators).length > 0 &&
    !isLoadingAccounts.value &&
    !isLoadingOperators.value &&
    !sourceLoadError.value &&
    !isSavingManual.value,
)
const canEditOperators = computed(() => isManualEditing.value && canStartManualEditing.value)

/** 可选星级筛选项 */
const rarityOptions = [1, 2, 3, 4, 5, 6]
const ownedOptions: Array<0 | 1> = [1, 0]
const yearOptions = Array.from({ length: 8 }, (_, index) => 2019 + index)
const rarityFilter = ref<Array<number | 'all'>>(['all', ...rarityOptions])
const ownedFilter = ref<Array<0 | 1 | 'all'>>(['all', ...ownedOptions])
const professionFilter = ref<string[]>(['all'])
const yearFilter = ref<Array<number | 'all'>>(['all', ...yearOptions])
const professionOptions = computed(() => [
  ...Object.entries(operatorStatic.value.professionLabels).map(([value, title]) => ({
    title,
    value,
  })),
])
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
const yearToggleValues = computed(() => filterToggleValues(yearFilter.value, yearOptions))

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
  yearFilter.value = normalizeFilterSelection(value, yearOptions, yearFilter.value)
}

function resetRosterFilters(): void {
  keyword.value = ''
  rarityFilter.value = allFilterValues(rarityOptions)
  ownedFilter.value = allFilterValues(ownedOptions)
  professionFilter.value = ['all']
  yearFilter.value = allFilterValues(yearOptions)
}

/** 补齐完整图鉴，并叠加当前来源的本地草稿；上传从此集合提取修改条目。 */
const rosterRows = computed(() =>
  (!activeAkUid.value && !isManualEditing.value) || sourceLoadError.value
    ? []
    : buildRosterRows(
        operators.value,
        operatorStatic.value,
        currentDrafts.value,
        activeSource.value !== 'skland',
      ),
)
const operatorTotal = computed(() => rosterRows.value.length)
const recruitedCount = computed(() => rosterRows.value.filter((row) => row.owned === 1).length)

/** 关键字、星级、招募状态、职业和实装年份同时匹配，招募状态包含本地草稿的修改。 */
const filteredOperators = computed(() => {
  const text = keyword.value.trim().toLowerCase()
  return rosterRows.value.filter((operator) => {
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
  Math.max(1, Math.ceil(filteredOperators.value.length / PAGE_SIZE)),
)

/** 当前页要渲染的干员行 */
const pageOperators = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE
  return filteredOperators.value.slice(start, start + PAGE_SIZE)
})

// 筛选条件变化后回到第一页，同时避免停留在超出范围的页码
watch([keyword, rarityFilter, ownedFilter, professionFilter, yearFilter], () => {
  currentPage.value = 1
})

watch(totalPages, (value) => {
  if (currentPage.value > value) currentPage.value = value
})

/**
 * 格式化接口返回的时间字符串
 * @param value ISO-8601 时间
 * @returns yyyy-MM-dd HH:mm，解析失败时原样返回
 */
function formatDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value || '-'
  const pad = (input: number): string => String(input).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}

function accountKey(account: Pick<AkAccountVO, 'akUid' | 'source'>): string {
  return `${account.source}:${account.akUid}`
}

/** 账号卡片主标题：优先显示森空岛昵称，缺失时回退到 UID。 */
function accountDisplayName(account: Pick<AkAccountVO, 'akUid' | 'nickName'>): string {
  return account.nickName?.trim() || account.akUid
}

function accountChannelName(account: Pick<AkAccountVO, 'channelName'>): string {
  return account.channelName?.trim() || ''
}

function toggleImportMethodMenu(): void {
  isImportMethodMenuOpen.value = !isImportMethodMenuOpen.value
}

function closeImportMethodMenu(): void {
  isImportMethodMenuOpen.value = false
}

function nextManualProfileUid(ownerUid: string, existingAccounts: AkAccountVO[]): string | null {
  const usedUids = new Set(existingAccounts.map((account) => account.akUid))
  for (let suffix = 0; suffix <= 9; suffix += 1) {
    const profileUid = `${ownerUid}_${suffix}`
    if (profileUid.length <= 32 && !usedUids.has(profileUid)) return profileUid
  }
  return null
}

async function createManualProfile(): Promise<void> {
  closeImportMethodMenu()
  const ownerUid = getTclUid()
  if (!getTclToken() || !ownerUid) {
    createMessage({ text: '请先登录酸橙云账号', type: 'error' })
    return
  }
  if (isCreatingProfile.value) return
  isCreatingProfile.value = true
  try {
    const response = await listAkAccounts()
    const latestAccounts = response.data || []
    accounts.value = latestAccounts
    const uid = nextManualProfileUid(ownerUid, latestAccounts)
    if (!uid) {
      createMessage({ text: '当前没有可用的手动档案标识，请联系管理员扩展创建规则', type: 'error' })
      return
    }
    const createResponse = await createAkProfile(uid)
    const createdUid = createResponse.data?.subaccountUid || uid
    createMessage({ text: '游戏档案已创建', type: 'success' })
    await loadAccounts(createdUid)
  } catch {
    // 业务错误已由 tclRequest 统一提示。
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
      cancelAccountNoteEdit()
    }
    deleteAccountDialog.value = false
    createMessage({
      text: source === 'skland' ? `已解除森空岛账号 ${akUid} 的绑定` : `已删除个人存档 ${akUid}`,
      type: 'success',
    })
    await loadAccounts()
  } catch {
    // 请求层显示删除失败的原因。
  } finally {
    isDeletingProfile.value = false
  }
}

function handleImportMethodDocumentClick(event: MouseEvent): void {
  const target = event.target
  if (!(target instanceof Node)) return
  if (!importMethodMenuRef.value?.contains(target)) closeImportMethodMenu()
}

function handleImportMethodDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') closeImportMethodMenu()
}

function startAccountNoteEdit(): void {
  accountNoteDraft.value = activeAccountRemark.value
  isEditingAccountNote.value = true
}

async function confirmAccountNoteEdit(): Promise<void> {
  const account = activeAccount.value
  if (!account || !isEditingAccountNote.value || isSavingAccountNote.value) return
  const key = accountKey(account)
  isSavingAccountNote.value = true
  try {
    const { data } = await updateAkAccountNote(account.akUid, account.source, accountNoteDraft.value)
    accounts.value = accounts.value.map((item) =>
      accountKey(item) === key ? { ...item, note: data.note } : item,
    )
    if (sourceKey.value === key) cancelAccountNoteEdit()
    createMessage({ text: '档案备注已保存', type: 'success' })
  } catch {
    // 请求层展示错误，保留草稿以便重试。
  } finally {
    isSavingAccountNote.value = false
  }
}

function cancelAccountNoteEdit(): void {
  isEditingAccountNote.value = false
  accountNoteDraft.value = ''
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
 * 按 /projects 页面的规则匹配当前账号的有效 Token
 *
 * PAT 在签发时就绑定了游戏账号（`payload.game_uid`），只读取绑定到当前账号的令牌；
 * 无法匹配账号的旧 Token 不再作为兼容数据展示。
 */
function findActiveGameDataToken(scopeCode: string): PatVO | undefined {
  const usable = pats.value.filter(
    (record) => record.expiresInSeconds > 0 && coversGameDataScope(record.scope, scopeCode),
  )
  return usable.find((record) => {
    if ((record.payload?.game_uid || '').trim() !== activeAkUid.value) return false
    return (
      scopeCode !== gameDataTokenScopes.read || matchesAkReadPatSource(record, activeSource.value)
    )
  })
}

function coversGameDataScope(recordScope: string, scopeCode: string): boolean {
  const scopes = recordScope
    .split(',')
    .map((scope) => scope.trim())
    .filter(Boolean)
  const parentScope = scopeCode.replace(/^arknights-data\.(read|write)$/, 'gama-data.$1')
  return scopes.includes(scopeCode) || scopes.includes(parentScope) || scopes.includes('all')
}

/** 与 /projects 页面保持一致，只展示 Token 首尾，复制时使用完整值。 */
function maskedGameDataToken(record?: PatVO): string {
  return maskTokenMiddle(record?.token || '')
}

async function copyGameDataToken(record: PatVO | undefined): Promise<void> {
  if (!record) return
  try {
    await copyText(record.token)
  } catch {
    return
  }
}

function gameDataTokenName(scope: 'read' | 'write'): string {
  const label = scope === 'read' ? '读token' : '写token'
  const name = `明日方舟-${activeAkUid.value}-${label}`
  return name.length > 50 ? name.slice(0, 50) : name
}

async function generateGameDataToken(scope: 'read' | 'write'): Promise<void> {
  if (!activeAkUid.value || generatingGameDataToken.value) return
  generatingGameDataToken.value = scope
  try {
    await issuePat({
      expiresIn: gameDataTokenExpiry,
      name: gameDataTokenName(scope),
      scope: gameDataTokenScopes[scope],
      payload: {
        game_uid: activeAkUid.value,
        game_name: '明日方舟',
        source: activeSource.value,
      },
    })
    await loadPats()
  } finally {
    generatingGameDataToken.value = null
  }
}

/** 读取 /projects 页面管理的 PAT，不在本页生成或吊销 Token。 */
async function loadPats(): Promise<void> {
  if (!getTclToken()) {
    pats.value = []
    return
  }
  try {
    const response = await listPats()
    pats.value = response.data || []
  } catch {
    pats.value = []
  }
}

/**
 * 拉取当前用户已绑定的游戏账号列表
 * 列表返回后自动选中首个账号（最近一次导入的）
 */
async function loadAccounts(createdProfileUid?: string): Promise<void> {
  isLoadingAccounts.value = true
  try {
    const response = await listAkAccounts()
    accounts.value = response.data || []
    if (createdProfileUid) {
      const profile = accounts.value.find(
        (account) => account.akUid === createdProfileUid && account.source !== 'skland',
      )
      if (profile) {
        await viewAccount(profile.akUid, profile.source)
        return
      }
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
  }
}

/**
 * 读取指定账号的干员数据并切换到该账号视图
 * @param akUid 游戏账号 uid
 */
async function viewAccount(akUid: string, source: AkDataSource): Promise<void> {
  if (isSavingManual.value) return
  discardManualEdits()
  isEditingAccountNote.value = false
  accountNoteDraft.value = ''
  activeAkUid.value = akUid
  activeSource.value = source
  resetRosterFilters()
  currentPage.value = 1
  isLoadingOperators.value = true
  sourceLoadError.value = false
  try {
    const response = await getAkOperators(akUid, source)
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
  const next: RosterRow = { ...row, [field]: value, dirty: true }
  editingDrafts.value = {
    ...editingDrafts.value,
    [sourceKey.value]: { ...currentDrafts.value, [row.id]: next },
  }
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
    await saveAkOperators({
      source,
      subaccountInfo: { subaccountUid: targetUid },
      operators: payload,
    })
    const drafts = { ...editingDrafts.value }
    delete drafts[key]
    editingDrafts.value = drafts
    // 保存后按当前档案来源重新读取，避免把当前视图切换到其他档案。
    operators.value = []
    isManualEditing.value = false
    createMessage({ text: `已上传 ${payload.length} 名干员的修改`, type: 'success' })
    isLoadingOperators.value = true
    try {
      const response = await getAkOperators(targetUid, source)
      operators.value = response.data?.items || []
      sourceLoadError.value = false
    } catch {
      sourceLoadError.value = true
    } finally {
      isLoadingOperators.value = false
    }
    await loadAccounts()
  } catch {
    // 上传失败保留草稿，用户可直接重试。
  } finally {
    isSavingManual.value = false
  }
}

/** 切换到上一页 */
function goPrevPage(): void {
  if (currentPage.value > 1) currentPage.value -= 1
}

/** 切换到下一页 */
function goNextPage(): void {
  if (currentPage.value < totalPages.value) currentPage.value += 1
}

void loadAccounts()
void loadPats()

// 干员静态表（名称 / 星级 / 职业）异步补全，失败时不影响表格本身的展示
void loadOperatorStaticData().then((data) => {
  operatorStatic.value = data
})
onMounted(() => {
  document.addEventListener('click', handleImportMethodDocumentClick)
  document.addEventListener('keydown', handleImportMethodDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleImportMethodDocumentClick)
  document.removeEventListener('keydown', handleImportMethodDocumentKeydown)
})
</script>

<template>
  <main class="common-data-page">
    <SecondaryPageHeader
      title-id="game-data-title"
      kicker="GAME DATA"
      title-a="游戏数据·明日方舟"
      description="把森空岛上的《明日方舟》账号数据导入到你的酸橙云账号，集中查看与更新。"
    >
      <template #visual>
        <div class="common-data-header-texture" aria-hidden="true">
          <span class="common-data-pattern-stack common-data-pattern-stack-back"></span>
          <span class="common-data-pattern-stack common-data-pattern-stack-middle"></span>
          <span class="common-data-pattern-stack common-data-pattern-stack-front"></span>
          <span class="common-data-pattern-rule common-data-pattern-rule-top"></span>
          <span class="common-data-pattern-rule common-data-pattern-rule-middle"></span>
          <span class="common-data-pattern-rule common-data-pattern-rule-bottom"></span>
          <span class="common-data-pattern-marker common-data-pattern-marker-blue"></span>
          <span class="common-data-pattern-marker common-data-pattern-marker-pink"></span>
          <span class="common-data-pattern-marker common-data-pattern-marker-green"></span>
          <span class="common-data-pattern-scan"></span>
        </div>
      </template>
    </SecondaryPageHeader>

    <section class="operator-editor-section" aria-labelledby="game-data-accounts-title">
      <div class="operator-section-heading">
        <div>
          <p class="operator-section-label">01 / ACCOUNTS</p>
          <h2 id="game-data-accounts-title">游戏档案</h2>
        </div>
        <div class="operator-editor-summary">
          <span>共</span>
          <strong>{{ accounts.length }}</strong>
          <small>份干员档案</small>
        </div>
      </div>

      <div v-if="isLoadingAccounts" class="operator-editor-shell">
        <div class="operator-editor-empty">
          <v-progress-circular indeterminate color="primary" size="30"></v-progress-circular>
          <h3>正在读取游戏档案。</h3>
          <p>正在向酸橙云查询你已经绑定的游戏档案。</p>
        </div>
      </div>

      <div v-else class="operator-account-grid">
        <button
          v-for="account in accounts"
          :key="`${account.source}:${account.akUid}`"
          class="operator-account-card"
          :class="{
            'operator-account-card-active':
              account.akUid === activeAkUid && account.source === activeSource,
          }"
          type="button"
          :disabled="isSavingManual || isLoadingOperators"
          @click="viewAccount(account.akUid, account.source)"
        >
          <span class="operator-account-card-title-row">
            <span class="operator-account-card-title">{{ accountDisplayName(account) }}</span>
            <img
              v-if="(account.source || 'skland') === 'skland'"
              class="operator-account-source-icon"
              :src="sklandIcon"
              alt="森空岛来源"
            />
            <span v-if="accountChannelName(account)" class="operator-account-channel-badge">
              {{ accountChannelName(account) }}
            </span>
          </span>
          <span v-if="account.note" class="operator-account-card-subtitle">
            {{ account.note }}
          </span>
          <span class="operator-account-card-meta">
            <small>游戏 UID</small>
            <strong>{{ account.akUid }}</strong>
          </span>
          <span class="operator-account-card-meta">
            <small>创建时间</small>
            <strong>{{ formatDateTime(account.createTime) }}</strong>
          </span>
          <span class="operator-account-card-meta">
            <small>上次更新时间</small>
            <strong>{{ formatDateTime(account.updateTime) }}</strong>
          </span>
        </button>
        <div ref="importMethodMenuRef" class="operator-account-add-wrap">
          <button
            class="operator-account-card operator-account-card-add"
            type="button"
            aria-label="添加新的游戏档案"
            :aria-expanded="isImportMethodMenuOpen"
            aria-controls="operator-account-import-menu"
            @click.stop="toggleImportMethodMenu"
          >
            <span class="operator-account-card-add-symbol" aria-hidden="true">+</span>
          </button>
          <div
            v-if="isImportMethodMenuOpen"
            id="operator-account-import-menu"
            class="operator-account-import-menu"
            role="menu"
          >
            <p class="operator-account-import-menu-title">添加游戏档案</p>
            <RouterLink
              class="operator-account-import-option"
              role="menuitem"
              to="/gamedata-import"
              @click="closeImportMethodMenu"
            >
              通过森空岛导入
            </RouterLink>
            <RouterLink
              class="operator-account-import-option"
              role="menuitem"
              to="/gamedata-import?tab=json"
              @click="closeImportMethodMenu"
            >
              通过json导入
            </RouterLink>
            <button
              class="operator-account-import-option"
              type="button"
              role="menuitem"
              :disabled="isSavingManual || isLoadingOperators || isCreatingProfile"
              @click="createManualProfile"
            >
              手动创建游戏档案
            </button>
          </div>
        </div>
      </div>

      <div v-if="activeAkUid" class="operator-account-action-bar" aria-label="档案操作">
        <div class="operator-account-action-group">
          <div class="operator-account-token-action">
            <div class="operator-account-token-heading">
              <span>只读 Token</span>
              <button
                v-if="activeReadToken"
                class="operator-account-copy-button"
                type="button"
                aria-label="复制只读 Token"
                @click="copyGameDataToken(activeReadToken)"
              >
                <v-icon icon="mdi-content-copy" size="15" aria-hidden="true"></v-icon>
              </button>
              <button
                v-else
                class="operator-account-action"
                type="button"
                :disabled="generatingGameDataToken === 'read'"
                @click="generateGameDataToken('read')"
              >
                尚未生成token，点击生成
              </button>
            </div>
            <code v-if="activeReadToken">{{ maskedGameDataToken(activeReadToken) }}</code>
          </div>
          <div class="operator-account-token-action">
            <div class="operator-account-token-heading">
              <span>只写 Token</span>
              <button
                v-if="activeWriteToken"
                class="operator-account-copy-button"
                type="button"
                aria-label="复制只写 Token"
                @click="copyGameDataToken(activeWriteToken)"
              >
                <v-icon icon="mdi-content-copy" size="15" aria-hidden="true"></v-icon>
              </button>
              <button
                v-else
                class="operator-account-action"
                type="button"
                :disabled="generatingGameDataToken === 'write'"
                @click="generateGameDataToken('write')"
              >
                尚未生成token，点击生成
              </button>
            </div>
            <code v-if="activeWriteToken">{{ maskedGameDataToken(activeWriteToken) }}</code>
          </div>
          <RouterLink class="operator-account-action operator-account-action-link" to="/projects">
            前往授权管理设置 Token
          </RouterLink>
        </div>
        <div class="operator-account-action-group operator-account-action-group-stacked">
          <div class="operator-account-action-row">
            <span class="operator-account-action-label">更新数据</span>
            <div class="operator-account-action-options">
              <RouterLink
                class="operator-account-action operator-account-action-link"
                :to="{
                  path: '/gamedata-import',
                  query: {
                    sklandGame: 'arknights',
                    sklandAkUid: activeAkUid,
                    sklandAkSource: activeSource,
                    sklandNickname: activeAccount?.nickName || undefined,
                    sklandServerName: activeAccount?.channelName || undefined,
                  },
                }"
              >
                通过森空岛更新
              </RouterLink>
              <RouterLink
                class="operator-account-action operator-account-action-link"
                :to="{
                  path: '/gamedata-import',
                  query: {
                    tab: 'json',
                    targetGame: 'arknights',
                    source: activeSource,
                    akUid: activeAkUid,
                  },
                }"
              >
                通过上传 JSON 更新
              </RouterLink>
            </div>
          </div>
          <div class="operator-account-action-row">
            <span class="operator-account-action-label">档案备注</span>
            <div v-if="!isEditingAccountNote" class="operator-account-action-options">
              <span class="operator-account-note-value" :title="activeAccountRemark">
                {{ activeAccountRemark }}
              </span>
              <button
                class="operator-account-action"
                type="button"
                :disabled="isSavingAccountNote"
                @click="startAccountNoteEdit"
              >
                编辑
              </button>
            </div>
            <div v-else class="operator-account-action-options operator-account-note-editor">
              <input
                v-model="accountNoteDraft"
                class="operator-account-note-input"
                type="text"
                :maxlength="ACCOUNT_NOTE_MAX_LENGTH"
                :disabled="isSavingAccountNote"
                aria-label="档案备注"
              />
              <button
                class="operator-account-action"
                type="button"
                :disabled="isSavingAccountNote"
                @click="confirmAccountNoteEdit"
              >
                {{ isSavingAccountNote ? '保存中…' : '确认' }}
              </button>
              <button
                class="operator-account-action"
                type="button"
                :disabled="isSavingAccountNote"
                @click="cancelAccountNoteEdit"
              >
                取消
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
              {{ activeAccount.source === 'skland' ? '解除森空岛绑定' : '删除游戏档案' }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <v-dialog v-model="deleteAccountDialog" :persistent="isDeletingProfile" max-width="460">
      <v-card rounded="4">
        <v-card-title>
          {{ deleteTarget?.source === 'skland' ? '解除森空岛绑定' : '删除游戏档案' }}
        </v-card-title>
        <v-card-text>
          <p v-if="deleteTarget?.source === 'skland'">
            解除当前酸橙云账号与此森空岛账号的绑定，共享游戏数据会保留。
          </p>
          <p v-else>删除此个人存档及其中的干员数据。</p>
          <strong v-if="deleteTarget" class="operator-delete-target">
            {{ accountDisplayName(deleteTarget) }}
            <template v-if="deleteTarget.nickName?.trim()"> · UID {{ deleteTarget.akUid }}</template>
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
            {{ deleteTarget?.source === 'skland' ? '确认解绑' : '确认删除' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <section class="operator-editor-section" aria-labelledby="game-data-roster-title">
      <div class="operator-section-heading">
        <div>
          <p class="operator-section-label">02 / OPERATORS</p>
          <h2 id="game-data-roster-title">干员数据</h2>
        </div>
        <div v-if="accounts.length" class="operator-editor-summary">
          <span>已招募</span>
          <strong>{{ recruitedCount }}</strong>
          <small>/ {{ operatorTotal }} 名干员</small>
        </div>
      </div>

      <div v-if="isLoadingAccounts" class="operator-editor-shell">
        <v-progress-circular indeterminate color="primary" size="30"></v-progress-circular>
        <p>正在读取游戏档案。</p>
      </div>

      <div v-else-if="!accounts.length" class="operator-editor-shell">
        <p>导入干员后，你的干员会显示在此处</p>
      </div>

      <template v-else>
        <div class="operator-roster-layout">
          <div class="operator-roster-controls operator-editor-shell">
            <div class="operator-manual-toolbar">
              <div class="operator-manual-account">
                <span class="operator-manual-account-item">
                  <small>游戏 UID</small>
                  <strong>{{ activeAkUid }}</strong>
                </span>
                <span v-if="activeAccount?.nickName?.trim()" class="operator-manual-account-item">
                  <small>账号昵称</small>
                  <strong>{{ activeAccount.nickName }}</strong>
                </span>
              </div>
              <div class="operator-manual-actions">
                <template v-if="isManualEditing">
                  <span class="operator-manual-status" aria-live="polite">
                    修改了 {{ dirtyCount }} 个干员的数据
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
                <button
                  v-else
                  class="operator-manual-button operator-manual-button--accent"
                  type="button"
                  :disabled="!canStartManualEditing"
                  @click="startManualEditing"
                >
                  手动编辑模式
                </button>
              </div>
            </div>
            <div class="operator-roster-filters" role="group" aria-label="干员筛选">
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
              <fieldset class="operator-filter-group">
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
              <fieldset class="operator-filter-group">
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
          </div>

          <div class="operator-roster-data operator-editor-shell">
            <div v-if="isLoadingOperators" class="operator-editor-empty">
              <v-progress-circular indeterminate color="primary" size="30"></v-progress-circular>
              <h3>正在读取干员数据。</h3>
              <p>正在向酸橙云查询该游戏档案下的干员记录。</p>
            </div>

            <div v-else-if="sourceLoadError" class="operator-editor-empty">
              <h3>干员数据读取失败。</h3>
            </div>

            <div v-else-if="!filteredOperators.length" class="operator-editor-empty">
              <v-icon icon="mdi-filter-off-outline" size="30"></v-icon>
              <h3>{{ operatorTotal ? '没有匹配的干员。' : '该游戏档案还没有干员数据。' }}</h3>
              <p v-if="operatorTotal">调整搜索关键词或筛选条件后再试。</p>
            </div>

            <template v-else>
              <OperatorRosterTable
                :rows="pageOperators"
                :operator-static="operatorStatic"
                :editable="canEditOperators"
                @edit="updateOperatorField"
              />

              <div class="operator-roster-pagination">
                <span>第 {{ currentPage }} / {{ totalPages }} 页</span>
                <button
                  class="operator-editor-secondary"
                  type="button"
                  :disabled="currentPage <= 1"
                  @click="goPrevPage"
                >
                  上一页
                </button>
                <button
                  class="operator-editor-secondary"
                  type="button"
                  :disabled="currentPage >= totalPages"
                  @click="goNextPage"
                >
                  下一页
                </button>
              </div>
            </template>
          </div>
        </div>
      </template>

    </section>

    <footer class="common-data-footer">
      <span>酸橙云 · 让工具数据跟着用户走</span>
      <RouterLink to="/projects">
        查看工具授权
        <v-icon icon="mdi-arrow-top-right" size="16"></v-icon>
      </RouterLink>
    </footer>
  </main>
</template>

<style scoped>
.common-data-page {
  width: min(1120px, calc(100% - 64px));
  margin: 0 auto;
  padding: 30px 0 76px;
}

.operator-editor-primary:focus-visible,
.operator-editor-secondary:focus-visible,
.operator-manual-button:focus-visible,
.operator-account-card:focus-visible,
.operator-editor-empty button:focus-visible {
  outline: 3px solid var(--site-warm);
  outline-offset: 3px;
}

.operator-section-label {
  margin: 0;
  color: var(--site-accent);
  font-size: 12px;
  font-weight: 750;
  letter-spacing: 0.08em;
}

/* ---- 页头纹理（与通用数据维护页保持同一套几何图案）---- */
.common-data-header-texture {
  --pattern-blue: rgb(25 118 197 / 0.32);
  --pattern-blue-soft: rgb(25 118 197 / 0.08);
  --pattern-pink: rgb(239 120 168 / 0.58);
  --pattern-green: rgb(54 191 200 / 0.58);
  position: absolute;
  z-index: 0;
  inset: 0 0 0 auto;
  width: 100%;
  overflow: hidden;
  pointer-events: none;
}

.common-data-header-texture::before {
  position: absolute;
  inset: 14% 0 10% 8%;
  background:
    linear-gradient(
      90deg,
      transparent 0 12%,
      var(--pattern-blue-soft) 12% 12.3%,
      transparent 12.3% 100%
    ),
    linear-gradient(
      0deg,
      transparent 0 18%,
      var(--pattern-blue-soft) 18% 18.5%,
      transparent 18.5% 100%
    );
  -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 30%, #000 100%);
  mask-image: linear-gradient(90deg, transparent 0%, #000 30%, #000 100%);
  content: '';
}

.common-data-header-texture::after {
  position: absolute;
  top: 15%;
  bottom: 12%;
  left: 10%;
  width: 1px;
  background: var(--pattern-pink);
  content: '';
  animation: common-data-pattern-scan 8s ease-in-out infinite;
  opacity: 0;
}

.common-data-pattern-stack {
  position: absolute;
  width: 72%;
  height: 31%;
  border: 1px solid var(--pattern-blue);
  background: rgb(255 253 246 / 0.15);
  transform: skewY(-7deg);
}

.common-data-pattern-stack::before {
  position: absolute;
  top: 28%;
  left: 12%;
  width: 48%;
  height: 1px;
  background: var(--pattern-blue);
  box-shadow:
    0 17px 0 var(--pattern-blue-soft),
    0 34px 0 var(--pattern-blue-soft);
  content: '';
}

.common-data-pattern-stack::after {
  position: absolute;
  top: 22%;
  right: 12%;
  width: 16px;
  height: 16px;
  border: 1px solid currentColor;
  color: var(--pattern-blue);
  content: '';
}

.common-data-pattern-stack-back {
  top: 12%;
  right: 0;
  opacity: 0.5;
}

.common-data-pattern-stack-middle {
  top: 27%;
  right: 10%;
  border-color: var(--pattern-pink);
  color: var(--pattern-pink);
  opacity: 0.72;
}

.common-data-pattern-stack-middle::before {
  background: var(--pattern-pink);
  box-shadow:
    0 17px 0 rgb(239 120 168 / 0.16),
    0 34px 0 rgb(239 120 168 / 0.16);
}

.common-data-pattern-stack-front {
  top: 42%;
  right: 20%;
  border-color: var(--pattern-green);
  color: var(--pattern-green);
  opacity: 0.9;
}

.common-data-pattern-stack-front::before {
  background: var(--pattern-green);
  box-shadow:
    0 17px 0 rgb(54 191 200 / 0.16),
    0 34px 0 rgb(54 191 200 / 0.16);
}

.common-data-pattern-rule {
  position: absolute;
  height: 1px;
  background: var(--pattern-blue);
}

.common-data-pattern-rule-top {
  top: 24%;
  left: 3%;
  width: 26%;
}

.common-data-pattern-rule-middle {
  top: 56%;
  left: 0;
  width: 22%;
  background: var(--pattern-pink);
}

.common-data-pattern-rule-bottom {
  right: 0;
  bottom: 15%;
  width: 34%;
  background: var(--pattern-green);
}

.common-data-pattern-marker {
  position: absolute;
  width: 9px;
  height: 9px;
  border: 1px solid currentColor;
  background: var(--site-surface);
  color: var(--pattern-blue);
  animation: common-data-pattern-pulse 6s ease-in-out infinite;
}

.common-data-pattern-marker-blue {
  top: 22%;
  left: 7%;
}

.common-data-pattern-marker-pink {
  top: 55%;
  left: 21%;
  color: var(--pattern-pink);
  animation-delay: -1s;
}

.common-data-pattern-marker-green {
  right: 11%;
  bottom: 14%;
  color: var(--pattern-green);
  animation-delay: -2s;
}

.common-data-pattern-scan {
  position: absolute;
  top: 13%;
  bottom: 10%;
  left: 14%;
  width: 2px;
  background: var(--pattern-pink);
  opacity: 0;
  animation: common-data-pattern-scan 8s ease-in-out infinite;
}

@keyframes common-data-pattern-scan {
  0%,
  12% {
    left: 14%;
    opacity: 0;
  }

  28%,
  72% {
    opacity: 0.24;
  }

  88%,
  100% {
    left: 88%;
    opacity: 0;
  }
}

@keyframes common-data-pattern-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 0 transparent;
    transform: scale(1);
  }

  48% {
    box-shadow: 0 0 0 3px rgb(25 118 197 / 0.1);
    transform: scale(1.06);
  }

  62% {
    box-shadow: 0 0 0 0 transparent;
    transform: scale(1);
  }
}

/* ---- 区块标题 ---- */
.operator-section-heading {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 28px;
}

.operator-section-heading h2 {
  margin: 8px 0 0;
  color: var(--site-ink);
  font-size: 32px;
  font-weight: 700;
  line-height: 1.15;
}

.operator-section-heading p:last-child {
  max-width: 560px;
  margin: 10px 0 0;
  color: var(--site-muted);
  font-size: 13px;
  line-height: 1.7;
}

.operator-editor-section {
  padding-top: 48px;
}

/* ---- 计数 ---- */
.operator-editor-summary {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 8px 0 4px;
  color: var(--site-muted);
}

.operator-editor-summary span,
.operator-editor-summary small {
  font-size: 11px;
}

.operator-editor-summary strong {
  color: var(--site-accent);
  font-size: 40px;
  font-weight: 750;
  line-height: 1;
}

/* ---- 已绑定账号卡片 ---- */
.operator-account-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 12px;
  padding-top: 16px;
}

.operator-account-card {
  display: grid;
  row-gap: 6px;
  min-height: 120px;
  padding: 14px 16px 16px;
  border: 1px solid var(--site-line);
  border-top: 5px solid var(--site-accent);
  border-radius: 8px;
  background: var(--site-surface);
  cursor: pointer;
  text-align: left;
}

.operator-account-card:hover {
  border-color: var(--site-accent);
}

.operator-account-card-active {
  border-top-color: var(--site-pink);
  background: var(--site-accent-soft);
}

.operator-account-card-add {
  place-items: center;
  border: 1px dashed var(--site-line);
  background: transparent;
  color: var(--site-accent);
  cursor: pointer;
}

.operator-account-card-add:hover {
  border-color: var(--site-accent);
  background: var(--site-accent-soft);
}

.operator-account-add-wrap {
  position: relative;
  min-width: 0;
}

.operator-account-add-wrap .operator-account-card-add {
  width: 100%;
  height: 100%;
}

.operator-account-import-menu {
  position: absolute;
  z-index: 10;
  top: calc(100% + 10px);
  left: 0;
  display: grid;
  width: min(260px, calc(100vw - 32px));
  gap: 8px;
  padding: 14px;
  border: 1px solid var(--site-line);
  border-radius: 8px;
  background: var(--site-surface);
  box-shadow: 0 12px 24px rgb(0 0 0 / 0.12);
}

.operator-account-import-menu-title {
  margin: 0 0 4px;
  color: var(--site-ink);
  font-size: 13px;
  font-weight: 750;
}

.operator-account-import-option {
  display: flex;
  min-height: 36px;
  align-items: center;
  padding: 8px 10px;
  border: 1px solid var(--site-line);
  border-radius: 4px;
  color: var(--site-ink);
  font-size: 12px;
  font-weight: 700;
  text-decoration: none;
}

.operator-account-import-option:hover,
.operator-account-import-option:focus-visible {
  border-color: var(--site-accent);
  background: var(--site-accent-soft);
  color: var(--site-ink);
}

.operator-account-import-option:focus-visible {
  outline: 3px solid var(--site-warm);
  outline-offset: -3px;
}

.operator-account-card-add-symbol {
  font-size: 34px;
  font-weight: 400;
  line-height: 1;
}

.operator-account-card-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  min-width: 0;
}

.operator-account-card-title {
  overflow-wrap: anywhere;
  color: var(--site-ink);
  font-size: 20px;
  font-weight: 750;
}

.operator-account-source-icon {
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  object-fit: contain;
}

.operator-account-channel-badge {
  display: inline-flex;
  align-items: center;
  min-height: 20px;
  padding: 2px 7px;
  border: 1px solid var(--site-line);
  border-radius: 4px;
  background: var(--site-accent-soft);
  color: var(--site-accent);
  font-size: 10px;
  font-weight: 750;
  line-height: 1.2;
  white-space: nowrap;
}

.operator-account-card-subtitle {
  overflow-wrap: anywhere;
  color: var(--site-muted);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.25;
}

.operator-account-card-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  color: var(--site-muted);
  font-size: 11px;
  line-height: 1.2;
}

.operator-account-card-meta strong {
  color: var(--site-ink);
  font-size: 11px;
  font-weight: 750;
}

.operator-account-action-bar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  margin-top: 14px;
  border: 1px solid var(--site-line);
  border-radius: 8px;
  background: rgb(234 247 247 / 0.5);
  overflow: hidden;
}

.operator-account-action-group {
  display: grid;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 20px;
  min-width: 0;
  padding: 14px 18px;
}

.operator-account-action-group + .operator-account-action-group {
  border-left: 1px solid var(--site-line);
}

.operator-account-action-group-stacked {
  display: grid;
  align-items: stretch;
  gap: 0;
}

.operator-account-action-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-width: 0;
  min-height: 42px;
}

.operator-account-action-label {
  flex: 0 0 auto;
  color: var(--site-muted);
  font-size: 12px;
  font-weight: 750;
}

.operator-account-action-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px 16px;
  min-width: 0;
}

.operator-account-note-value {
  max-width: 180px;
  overflow: hidden;
  color: var(--site-ink);
  font-size: 12px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.operator-account-note-editor {
  flex: 1 1 auto;
}

.operator-account-note-input {
  min-width: 0;
  width: min(180px, 100%);
  padding: 5px 8px;
  border: 1px solid var(--site-line);
  border-radius: 3px;
  color: var(--site-ink);
  background: var(--site-surface);
  font: inherit;
  font-size: 12px;
  outline: none;
}

.operator-account-note-input:focus {
  border-color: var(--site-accent);
}

.operator-account-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 2px 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--site-ink);
  cursor: pointer;
  font-size: 12px;
  font-weight: 750;
  white-space: nowrap;
  text-align: left;
  text-decoration: none;
}

.operator-account-action:not(:disabled):hover {
  color: var(--site-accent);
  text-decoration: underline;
  text-underline-offset: 4px;
}

.operator-account-action:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.operator-account-action:focus-visible {
  outline: 2px solid var(--site-accent);
  outline-offset: 4px;
}

.operator-account-token-action {
  display: grid;
  grid-template-rows: 18px 10px;
  row-gap: 0;
  height: 28px;
  min-height: 28px;
  color: var(--site-ink);
  font-size: 12px;
  font-weight: 750;
  min-width: 0;
}

.operator-account-token-heading {
  display: flex;
  min-width: 0;
  height: 18px;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.operator-account-token-action code {
  display: block;
  overflow: hidden;
  min-width: 0;
  color: var(--site-muted);
  font-family: inherit;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0;
  line-height: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.operator-account-copy-button {
  display: grid;
  width: 18px;
  height: 18px;
  place-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: currentColor;
  cursor: pointer;
}

.operator-account-token-heading .operator-account-action {
  min-height: 18px;
  height: 18px;
  min-width: 0;
  overflow: hidden;
  padding: 0;
  font-size: 11px;
  line-height: 18px;
  text-overflow: ellipsis;
}

.operator-account-copy-button:hover {
  color: var(--site-accent);
}

.operator-account-copy-button:focus-visible {
  outline: 2px solid var(--site-accent);
  outline-offset: 2px;
}

.operator-account-action-link {
  color: var(--site-accent);
}

.operator-account-action-danger {
  color: #b8324c;
}

.operator-account-action-danger:not(:disabled):hover {
  color: #b8324c;
}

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
.operator-editor-shell {
  margin-top: 22px;
  border: 1px solid var(--site-line);
  background: var(--site-surface);
}

.operator-roster-layout {
  display: grid;
  gap: 16px;
  margin-top: 18px;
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
  border-bottom: 1px solid var(--site-line);
}

.operator-manual-account {
  display: flex;
  min-width: 0;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px 18px;
}

.operator-manual-account-item {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  gap: 6px;
}

.operator-manual-account-item small {
  color: var(--site-muted);
  font-size: 11px;
  white-space: nowrap;
}

.operator-manual-account-item strong {
  min-width: 0;
  overflow: hidden;
  color: var(--site-ink);
  font-size: 13px;
  font-weight: 750;
  text-overflow: ellipsis;
  white-space: nowrap;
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
  padding: 0 10px;
  border-radius: 0;
  background: transparent;
  color: var(--site-ink);
  font-size: 16px;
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
  background: var(--site-accent-soft);
  color: var(--site-accent);
}

.operator-filter-toggle :deep(.v-btn:disabled) {
  cursor: not-allowed;
  opacity: 0.55;
}

.operator-roster-pagination {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 14px 22px 18px;
  color: var(--site-muted);
  font-size: 11px;
}

.operator-roster-pagination span {
  margin-right: 4px;
}

/* ---- 空态 ---- */
.operator-editor-empty {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 60px 24px;
  color: var(--site-muted);
  text-align: center;
}

.operator-editor-empty .v-icon {
  color: var(--site-accent);
}

.operator-editor-empty h3 {
  color: var(--site-ink);
  font-size: 22px;
  font-weight: 700;
}

.operator-editor-empty p {
  max-width: 420px;
  margin: 0 0 10px;
  font-size: 13px;
}

/* ---- 页脚 ---- */
.common-data-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding-top: 26px;
  color: var(--site-muted);
  font-size: 11px;
}

.common-data-footer a {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--site-ink);
  font-weight: 750;
}

.common-data-footer a:hover {
  color: var(--site-accent);
}

@media (max-width: 900px) {
  .common-data-page {
    width: min(100% - 48px, 700px);
  }

  .common-data-header-texture {
    width: 100%;
    opacity: 0.6;
  }

  .operator-roster-filters {
    gap: 12px 16px;
  }

  .operator-account-action-bar {
    grid-template-columns: 1fr;
  }

  .operator-account-action-group + .operator-account-action-group {
    border-top: 1px solid var(--site-line);
    border-left: 0;
  }
}

@media (max-width: 600px) {
  .operator-manual-toolbar {
    grid-template-columns: 1fr;
    align-items: flex-start;
    gap: 12px;
    padding: 14px 18px;
  }

  .operator-manual-status {
    flex: 1 1 auto;
  }

  .operator-manual-actions {
    justify-content: flex-start;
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
  .common-data-page {
    width: calc(100% - 32px);
    padding-top: 24px;
  }

  .common-data-header-texture {
    opacity: 0.46;
  }

  .operator-section-heading {
    align-items: flex-start;
    flex-direction: column;
    gap: 16px;
  }

  .operator-section-heading h2 {
    font-size: 28px;
  }

  .operator-account-action-row {
    align-items: flex-start;
    flex-direction: column;
    gap: 6px;
    padding: 8px 0;
  }

  .operator-account-action-options {
    justify-content: flex-start;
    width: 100%;
  }

  .operator-roster-filters {
    padding: 14px 18px;
  }

  .operator-editor-summary {
    padding-top: 0;
  }

  .operator-roster-pagination {
    justify-content: flex-start;
    flex-wrap: wrap;
  }

  .common-data-footer {
    align-items: flex-start;
    flex-direction: column;
  }
}

@media (prefers-reduced-motion: reduce) {
  .common-data-header-texture::after,
  .common-data-pattern-scan,
  .common-data-pattern-marker {
    animation: none;
  }
}
</style>
