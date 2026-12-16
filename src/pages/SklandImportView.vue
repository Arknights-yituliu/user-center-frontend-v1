<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import SecondaryPageHeader from '../components/SecondaryPageHeader.vue'
import CredentialPanel from '../components/skland-import/CredentialPanel.vue'
import ImportGuidePanel from '../components/skland-import/ImportGuidePanel.vue'
import ImportCommonQuestions from '../components/skland-import/ImportCommonQuestions.vue'
import BindingSelector from '../components/skland-import/BindingSelector.vue'
import ImportResults from '../components/ImportResults.vue'
import { useSklandCredential } from '../composables/useSklandCredential'
import { useSklandBinding } from '../composables/useSklandBinding'
import { useSklandImport } from '../composables/useSklandImport'
import { getTclToken } from '../api/user-center/request'
import type { AkAccountVO } from '../api/user-center/ak-account-api'
import type { EfAccount } from '../api/user-center/ef-account-api'
import {
  targetKey,
  type AkDataSource,
  type AkImportDestination,
  type EfImportDestination,
  type GameScope,
  type ImportDestination,
  type ImportSelection,
  type SklandTarget,
} from '../types/skland-import'
import '../assets/css/skland-import.scss'

/**
 * 森空岛数据同步内容（/gamedata-import?tab=skland）
 *
 * 一次凭证 → 一次绑定列表 → 勾选游戏与账号 → 分别拉取上传。
 * 失败不自动重试，错误按游戏展示。
 */

const props = withDefaults(
  defineProps<{
    embedded?: boolean
    akAccounts?: AkAccountVO[]
    efAccounts?: EfAccount[]
    accountsLoading?: boolean
    accountsError?: string
  }>(),
  {
    embedded: false,
    akAccounts: () => [],
    efAccounts: () => [],
    accountsLoading: false,
    accountsError: '',
  },
)

const route = useRoute()

const GAMES: GameScope[] = ['arknights', 'endfield']

const loggedIn = ref(Boolean(getTclToken()))
const step = ref<1 | 2 | 3>(1)
const selectedAkDestinationKey = ref('')
const selectedEfDestinationKey = ref('')
const akDestinationTouched = ref(false)
const efDestinationTouched = ref(false)
const akSourceTouched = ref(false)
const efSourceTouched = ref(false)

type LinkedSklandTarget =
  | {
      game: 'arknights'
      akUid?: string
      source?: 'skland' | 'manual'
      nickname?: string
      serverName?: string
    }
  | {
      game: 'endfield'
      roleId?: string
      serverId?: string
    }

function queryString(value: unknown): string {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first.trim() : ''
}

const linkedSklandTarget = computed<LinkedSklandTarget | null>(() => {
  const game = queryString(route.query.sklandGame)
  if (game === 'arknights') {
    const akUid = queryString(route.query.sklandAkUid)
    const source = queryString(route.query.sklandAkSource)
    if (!akUid && !queryString(route.query.sklandNickname)) return null
    return {
      game,
      akUid: akUid || undefined,
      source: source === 'manual' || source === 'skland' ? source : undefined,
      nickname: queryString(route.query.sklandNickname) || undefined,
      serverName: queryString(route.query.sklandServerName) || undefined,
    }
  }
  if (game === 'endfield') {
    const roleId = queryString(route.query.sklandRoleId)
    const serverId = queryString(route.query.sklandServerId)
    if (!roleId || !serverId) return null
    return { game, roleId, serverId }
  }
  return null
})

/* ---------- 绑定与选择 ---------- */

const bindingState = useSklandBinding()
const {
  loading: bindingLoading,
  akTargets,
  efTargets,
  selectedAkKey,
  selectedEfKey,
  selectedAk,
  selectedEf,
  error: bindingError,
  load: loadBinding,
  clear: clearBinding,
  select: selectTarget,
} = bindingState

/* ---------- 执行导入 ---------- */

const importerState = useSklandImport()
const {
  scope,
  running,
  results,
  sessionError,
  toggleScope,
  reset: resetImport,
} = importerState

/* ---------- 凭证 ---------- */

const credentialState = useSklandCredential({
  onReady: (value) => {
    step.value = 2
    resetDestinationState()
    void loadBinding(value)
  },
  onExpired: () => {
    clearBinding()
    resetImport()
    resetDestinationState()
    step.value = 1
  },
})
const {
  credential,
  method,
  credentialInput,
  officialInput,
  loading: credentialLoading,
  error: credentialError,
  qrImage,
  qrStatus,
  setMethod,
  submitPair,
  submitOfficial,
  reset: resetCredential,
} = credentialState

function akDestinationKey(source: AkDataSource, akUid: string): string {
  return `existing:arknights:${source}:${akUid}`
}

function akDestinationFromAccount(account: AkAccountVO): AkImportDestination {
  const source = account.source
  return {
    game: 'arknights',
    key: akDestinationKey(source, account.akUid),
    kind: 'existing',
    source,
    akUid: account.akUid,
    nickname: account.nickName?.trim() ?? '',
    serverName: account.channelName?.trim() ?? '',
    channelMasterId: '',
  }
}

function efDestinationFromAccount(account: EfAccount): EfImportDestination {
  return {
    game: 'endfield',
    key: `existing:${targetKey('endfield', [account.serverId, account.roleId])}`,
    kind: 'existing',
    roleId: account.roleId,
    serverId: account.serverId,
    serverType: '',
    serverName: '',
    nickname: '',
  }
}

function uniqueDestinations<T extends ImportDestination>(destinations: T[]): T[] {
  return Array.from(
    new Map(destinations.map((destination) => [destination.key, destination])).values(),
  )
}

const akDestinations = computed<AkImportDestination[]>(() => {
  const destinations = props.akAccounts.map(akDestinationFromAccount)
  const source = selectedAk.value
  if (source) {
    destinations.push({
      game: 'arknights',
      key: `new:${source.key}`,
      kind: 'new',
      source: 'skland',
      akUid: source.akUid,
      nickname: source.nickname,
      serverName: source.serverName,
      channelMasterId: source.channelMasterId,
    })
  }
  return uniqueDestinations(destinations)
})

const efDestinations = computed<EfImportDestination[]>(() => {
  const source = selectedEf.value
  if (!source) return []

  const existing = props.efAccounts
    .map(efDestinationFromAccount)
    .find((destination) => destinationMatchesSource(source, destination))
  if (existing) return [existing]

  return [
    {
      game: 'endfield',
      key: `new:${source.key}`,
      kind: 'new',
      roleId: source.roleId,
      serverId: source.serverId,
      serverType: source.serverType,
      serverName: source.serverName,
      nickname: source.nickname,
    },
  ]
})

function destinationMatchesSource(
  source: SklandTarget | null,
  destination: ImportDestination,
): boolean {
  if (!source || destination.kind !== 'existing' || source.game !== destination.game) return false
  if (source.game === 'arknights' && destination.game === 'arknights') {
    return source.akUid === destination.akUid && destination.source === 'skland'
  }
  if (source.game === 'endfield' && destination.game === 'endfield') {
    return source.roleId === destination.roleId && source.serverId === destination.serverId
  }
  return false
}

function recommendedDestinationKey(
  destinations: ImportDestination[],
  source: SklandTarget | null,
): string {
  if (!source || props.accountsLoading || props.accountsError) return ''
  return (
    destinations.find((destination) => destinationMatchesSource(source, destination))?.key ?? ''
  )
}

function syncDestinationSelection(game: GameScope): void {
  const selectedKey = game === 'arknights' ? selectedAkDestinationKey : selectedEfDestinationKey
  const touched = game === 'arknights' ? akDestinationTouched : efDestinationTouched
  const destinations = game === 'arknights' ? akDestinations.value : efDestinations.value
  const source = game === 'arknights' ? selectedAk.value : selectedEf.value
  const valid = !selectedKey.value || destinations.some((item) => item.key === selectedKey.value)
  const matchingKey = recommendedDestinationKey(destinations, source)

  if (matchingKey) {
    selectedKey.value = matchingKey
    touched.value = false
    return
  }
  if (!valid || !touched.value) selectedKey.value = ''
}

function onSelectSource(game: GameScope, key: string): void {
  const targets = game === 'arknights' ? akTargets.value : efTargets.value
  if (key && !targets.some((target) => target.key === key)) return

  const touched = game === 'arknights' ? akSourceTouched : efSourceTouched
  const destinationTouched = game === 'arknights' ? akDestinationTouched : efDestinationTouched
  touched.value = true
  destinationTouched.value = false
  selectTarget(game, key)
  syncDestinationSelection(game)
}

function onSelectDestination(game: GameScope, key: string): void {
  const source = game === 'arknights' ? selectedAk.value : selectedEf.value
  const destinations = game === 'arknights' ? akDestinations.value : efDestinations.value
  if (!source || !destinations.some((destination) => destination.key === key)) return

  const matchingKey = recommendedDestinationKey(destinations, source)
  if (matchingKey && matchingKey !== key) return

  if (game === 'arknights') {
    selectedAkDestinationKey.value = key
    akDestinationTouched.value = true
  } else {
    selectedEfDestinationKey.value = key
    efDestinationTouched.value = true
  }
  toggleScope(game, Boolean(source))
}

function resetDestinationState(): void {
  selectedAkDestinationKey.value = ''
  selectedEfDestinationKey.value = ''
  akDestinationTouched.value = false
  efDestinationTouched.value = false
  akSourceTouched.value = false
  efSourceTouched.value = false
}

function sameText(left: string | undefined, right: string | undefined): boolean {
  return Boolean(left && right && left.trim() === right.trim())
}

function linkedSourceScore(target: SklandTarget, linked: LinkedSklandTarget): number {
  if (target.game !== linked.game) return -1

  if (target.game === 'arknights' && linked.game === 'arknights') {
    let score = 0
    if (linked.akUid && target.akUid === linked.akUid) score += 100
    if (sameText(target.nickname, linked.nickname)) score += 20
    if (sameText(target.serverName, linked.serverName)) score += 10
    return score > 0 ? score : -1
  }

  if (target.game === 'endfield' && linked.game === 'endfield') {
    return target.roleId === linked.roleId && target.serverId === linked.serverId ? 100 : -1
  }
  return -1
}

function userSideRank(target: SklandTarget): number {
  if (target.game === 'arknights') {
    const index = props.akAccounts.findIndex(
      (account) => account.akUid === target.akUid && (account.source ?? 'skland') === 'skland',
    )
    return index >= 0 ? index : Number.MAX_SAFE_INTEGER
  }

  const index = props.efAccounts.findIndex(
    (account) => account.roleId === target.roleId && account.serverId === target.serverId,
  )
  return index >= 0 ? index : Number.MAX_SAFE_INTEGER
}

function linkedSourceKey(game: GameScope): string {
  const linked = linkedSklandTarget.value
  if (!linked || linked.game !== game) return ''

  const targets = game === 'arknights' ? akTargets.value : efTargets.value
  return (
    targets
      .map((target, index) => ({ target, index, score: linkedSourceScore(target, linked) }))
      .filter((item) => item.score > 0)
      .sort(
        (left, right) =>
          right.score - left.score ||
          userSideRank(left.target) - userSideRank(right.target) ||
          left.index - right.index,
      )[0]?.target.key ?? ''
  )
}

function applyLinkedSourceSelection(game: GameScope): void {
  const touched = game === 'arknights' ? akSourceTouched : efSourceTouched
  if (touched.value) return

  const linked = linkedSklandTarget.value
  if (!linked || linked.game !== game) return

  const targets = game === 'arknights' ? akTargets.value : efTargets.value
  if (!targets.length) return

  const nextKey = linkedSourceKey(game)
  const selectedKey = game === 'arknights' ? selectedAkKey : selectedEfKey
  const destinationTouched = game === 'arknights' ? akDestinationTouched : efDestinationTouched
  if (selectedKey.value === nextKey) return

  selectTarget(game, nextKey)
  destinationTouched.value = false
  syncDestinationSelection(game)
}

watch(
  [akTargets, efTargets, linkedSklandTarget, () => props.akAccounts, () => props.efAccounts],
  () => {
    applyLinkedSourceSelection('arknights')
    applyLinkedSourceSelection('endfield')
  },
  { immediate: true },
)

watch(
  [akDestinations, efDestinations, selectedAk, selectedEf],
  () => {
    syncDestinationSelection('arknights')
    syncDestinationSelection('endfield')
  },
  { immediate: true },
)

watch(
  [selectedAkDestinationKey, selectedEfDestinationKey, selectedAk, selectedEf],
  () => {
    toggleScope('arknights', Boolean(selectedAkDestinationKey.value && selectedAk.value))
    toggleScope('endfield', Boolean(selectedEfDestinationKey.value && selectedEf.value))
  },
  { immediate: true },
)

/* ---------- 步骤推导 ---------- */

const inScopeGames = computed(() => GAMES.filter((game) => scope[game]))
const selectedAkDestination = computed(
  () =>
    akDestinations.value.find(
      (destination) => destination.key === selectedAkDestinationKey.value,
    ) ?? null,
)
const selectedEfDestination = computed(
  () =>
    efDestinations.value.find(
      (destination) => destination.key === selectedEfDestinationKey.value,
    ) ?? null,
)
const missingSelection = computed(() =>
  inScopeGames.value.filter((game) =>
    game === 'arknights'
      ? !selectedAk.value || !selectedAkDestination.value
      : !selectedEf.value || !selectedEfDestination.value,
  ),
)
const confirmSelections = computed<ImportSelection[]>(() => {
  const selections: ImportSelection[] = []
  if (scope.arknights && selectedAk.value && selectedAkDestination.value) {
    selections.push({ source: selectedAk.value, destination: selectedAkDestination.value })
  }
  if (scope.endfield && selectedEf.value && selectedEfDestination.value) {
    selections.push({ source: selectedEf.value, destination: selectedEfDestination.value })
  }
  return selections
})
const canConfirm = computed(
  () =>
    !bindingLoading.value &&
    inScopeGames.value.length > 0 &&
    missingSelection.value.length === 0 &&
    confirmSelections.value.length > 0,
)

const credentialErrorMessage = computed(() => {
  if (credentialError.value) return credentialError.value.message
  return ''
})

const bindingErrorMessage = computed(() => bindingError.value?.message ?? '')

async function confirmImport(): Promise<void> {
  if (!canConfirm.value || !credential.value) return
  step.value = 3
  await importerState.run(credential.value, confirmSelections.value)
}

function returnToSelection() {
  for (const item of results.value) {
    if (item.ok || item.unconfirmed) onSelectSource(item.game, '')
  }
  step.value = 2
}

/** 重新开始时整套状态回到步骤 1（凭证不落盘，直接丢弃） */
function restart(): void {
  resetCredential()
  clearBinding()
  resetImport()
  resetDestinationState()
  step.value = 1
}
</script>

<template>
  <div class="si-page" :class="{ 'si-page-embedded': props.embedded }">
    <SecondaryPageHeader
      v-if="!props.embedded"
      title-id="skland-import-title"
      kicker="SKLAND / DATA SYNC"
      title-a="森空岛数据同步"
      description="一次获取凭证，分别选择森空岛来源与酸橙云写入目标，再按游戏导入数据。"
      visual-top="ONE CREDENTIAL"
      visual-bottom="两个游戏，分别导入"
      visual-icon="mdi-cloud-sync-outline"
      visual-index="03"
    />

    <section v-if="!loggedIn" class="si-login">
      <h2>需要先登录酸橙云账号</h2>
      <p class="si-hint">
        导入会把数据写入你的酸橙云账号，因此必须使用正式登录会话。仅持有 OAuth
        授权流程的临时会话时，也会按未登录处理。
      </p>
      <div class="si-actions">
        <v-btn
          variant="flat"
          color="primary"
          :to="{ name: 'LOGIN', query: { returnTo: route.fullPath } }"
        >
          前往登录
        </v-btn>
      </div>
    </section>

    <template v-else>
      <section v-if="step === 1" aria-labelledby="si-step-credential">
        <CredentialPanel
          :method="method"
          v-model:pair-input="credentialInput"
          v-model:official-input="officialInput"
          :loading="credentialLoading"
          :error-message="credentialErrorMessage"
          :qr-image="qrImage"
          :qr-status="qrStatus"
          @select-method="setMethod"
          @submit-pair="submitPair"
          @submit-official="submitOfficial"
        />
        <ImportGuidePanel :method="method" />
      </section>

      <section v-else-if="step === 2" aria-labelledby="si-step-binding">
        <div class="si-heading">
          <div>
            <p class="si-label">STEP 02 / TARGETS</p>
            <h2 id="si-step-binding" class="si-title">选择数据来源与目标档案</h2>
          </div>
          <v-btn variant="text" @click="restart">重新获取凭证</v-btn>
        </div>

        <BindingSelector
          :ak-targets="akTargets"
          :ef-targets="efTargets"
          :selected-ak-key="selectedAkKey"
          :selected-ef-key="selectedEfKey"
          :ak-destinations="akDestinations"
          :ef-destinations="efDestinations"
          :selected-ak-destination-key="selectedAkDestinationKey"
          :selected-ef-destination-key="selectedEfDestinationKey"
          :loading="bindingLoading"
          :error-message="bindingErrorMessage"
          :accounts-loading="props.accountsLoading"
          :accounts-error="props.accountsError"
          @select-source="onSelectSource"
          @select-destination="onSelectDestination"
        />

        <div class="si-actions">
          <v-btn variant="flat" color="primary" :disabled="!canConfirm" @click="confirmImport">
            确认导入
          </v-btn>
          <span v-if="missingSelection.length" class="si-hint">
            仍有 {{ missingSelection.length }} 个游戏缺少数据来源或目标档案。
          </span>
        </div>
      </section>

      <section v-else aria-labelledby="si-step-result">
        <div class="si-heading">
          <div>
            <p class="si-label">STEP 03 / RESULT</p>
            <h2 id="si-step-result" class="si-title">导入结果</h2>
          </div>
        </div>

        <p v-if="running" role="status"><v-progress-circular indeterminate size="18" /> 正在导入…</p>
        <p v-else-if="sessionError" role="alert">{{ sessionError }} <RouterLink to="/login">登录</RouterLink></p>
        <ImportResults v-else :results="results" @restart="restart" />
        <v-btn v-if="!running && results.some(item => !item.ok)" variant="text" prepend-icon="mdi-arrow-left" @click="returnToSelection">返回选择</v-btn>
      </section>

      <ImportCommonQuestions />

      <footer class="si-hint">
        <RouterLink to="/gamedata/arknights">游戏数据·明日方舟</RouterLink>
        ·
        <RouterLink to="/gamedata/endfield">游戏数据·终末地</RouterLink>
      </footer>
    </template>
  </div>
</template>
