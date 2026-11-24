<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import SecondaryPageHeader from '../components/SecondaryPageHeader.vue'
import CredentialPanel from '../components/skland-import/CredentialPanel.vue'
import ImportGuidePanel from '../components/skland-import/ImportGuidePanel.vue'
import ImportCommonQuestions from '../components/skland-import/ImportCommonQuestions.vue'
import BindingSelector from '../components/skland-import/BindingSelector.vue'
import ImportProgress from '../components/skland-import/ImportProgress.vue'
import ImportErrorFooter from '../components/skland-import/ImportErrorFooter.vue'
import { useSklandCredential } from '../composables/useSklandCredential'
import { useSklandBinding } from '../composables/useSklandBinding'
import { useSklandImport } from '../composables/useSklandImport'
import { getTclToken } from '../api/user-center/request'
import arknightsIcon from '../assets/ak.webp'
import endfieldIcon from '../assets/ef.webp'
import type { AkAccountVO } from '../api/user-center/ak-account-api'
import type { EfAccount } from '../api/user-center/ef-account-api'
import type {
  AkImportDestination,
  AkTarget,
  EfImportDestination,
  EfTarget,
  GameDataImportTarget,
  GameScope,
  ImportDestination,
  ImportSelection,
  SklandTarget,
} from '../types/skland-import'
import '../assets/css/skland-import.scss'

/**
 * 森空岛数据同步内容（/gamedata-import?tab=skland）
 *
 * 一次凭证 → 一次绑定列表 → 勾选游戏与账号 → 分别拉取上传。
 * 只做导入：不含手动编辑与草稿上传，失败不重试，错误只汇总到页面底部。
 */

const props = withDefaults(
  defineProps<{
    embedded?: boolean
    target?: GameDataImportTarget | null
    akAccounts?: AkAccountVO[]
    efAccounts?: EfAccount[]
    accountsLoading?: boolean
    accountsError?: string
  }>(),
  {
    embedded: false,
    target: null,
    akAccounts: () => [],
    efAccounts: () => [],
    accountsLoading: false,
    accountsError: '',
  },
)

const route = useRoute()

const GAMES: GameScope[] = ['arknights', 'endfield']
const SKIP_DESTINATION_KEY = 'skip'

const loggedIn = ref(Boolean(getTclToken()))
const step = ref<1 | 2 | 3>(1)
const selectedAkDestinationKey = ref(SKIP_DESTINATION_KEY)
const selectedEfDestinationKey = ref(SKIP_DESTINATION_KEY)
const akDestinationTouched = ref(false)
const efDestinationTouched = ref(false)
const syntheticLinkSourceKey = ref('')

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
  ensureTarget,
} = bindingState

/* ---------- 执行导入 ---------- */

const importerState = useSklandImport()
const {
  scope,
  running,
  results,
  errors,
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

const targetSummary = computed(() => {
  const target = props.target
  if (!target) return ''
  return target.game === 'arknights'
    ? `明日方舟 · ${target.source === 'manual' ? '手动数据' : '森空岛'} · UID ${target.akUid}`
    : `终末地 · roleId ${target.roleId} · serverId ${target.serverId}`
})

const targetIcon = computed(() => {
  if (props.target?.game === 'arknights') return arknightsIcon
  if (props.target?.game === 'endfield') return endfieldIcon
  return ''
})

function akDestinationKey(source: 'skland' | 'manual', akUid: string): string {
  return `existing:arknights:${source}:${akUid}`
}

function efDestinationKey(roleId: string, serverId: string): string {
  return `existing:endfield:${serverId}:${roleId}`
}

function akDestinationFromAccount(account: AkAccountVO): AkImportDestination {
  const source = account.source ?? 'skland'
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
    key: efDestinationKey(account.roleId, account.serverId),
    kind: 'existing',
    roleId: account.roleId,
    serverId: account.serverId,
    serverType: '',
    serverName: '',
    nickname: '',
  }
}

function linkedAkDestination(): AkImportDestination | null {
  const target = props.target
  if (!target || target.game !== 'arknights') return null
  return {
    game: 'arknights',
    key: `linked:arknights:${target.source}:${target.akUid}`,
    kind: 'existing',
    source: target.source,
    akUid: target.akUid,
    nickname: '',
    serverName: '',
    channelMasterId: '',
  }
}

function linkedEfDestination(): EfImportDestination | null {
  const target = props.target
  if (!target || target.game !== 'endfield') return null
  return {
    game: 'endfield',
    key: `linked:endfield:${target.serverId}:${target.roleId}`,
    kind: 'existing',
    roleId: target.roleId,
    serverId: target.serverId,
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
  const linked = linkedAkDestination()
  if (
    linked &&
    !destinations.some(
      (destination) => destination.source === linked.source && destination.akUid === linked.akUid,
    )
  ) {
    destinations.push(linked)
  }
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
  const destinations = props.efAccounts.map(efDestinationFromAccount)
  const linked = linkedEfDestination()
  if (
    linked &&
    !destinations.some(
      (destination) =>
        destination.roleId === linked.roleId && destination.serverId === linked.serverId,
    )
  ) {
    destinations.push(linked)
  }
  const source = selectedEf.value
  if (source) {
    destinations.push({
      game: 'endfield',
      key: `new:${source.key}`,
      kind: 'new',
      roleId: source.roleId,
      serverId: source.serverId,
      serverType: source.serverType,
      serverName: source.serverName,
      nickname: source.nickname,
    })
  }
  return uniqueDestinations(destinations)
})

const linkedTargetKey = computed(() => {
  const target = props.target
  if (!target) return ''
  if (target.game === 'arknights') {
    return (
      akDestinations.value.find(
        (destination) => destination.source === target.source && destination.akUid === target.akUid,
      )?.key ?? ''
    )
  }
  return (
    efDestinations.value.find(
      (destination) =>
        destination.roleId === target.roleId && destination.serverId === target.serverId,
    )?.key ?? ''
  )
})

function destinationMatchesSource(
  source: SklandTarget | null,
  destination: ImportDestination,
): boolean {
  if (!source || source.game !== destination.game) return false
  if (source.game === 'arknights' && destination.game === 'arknights') {
    return source.akUid === destination.akUid && destination.source === 'skland'
  }
  if (source.game === 'endfield' && destination.game === 'endfield') {
    return source.roleId === destination.roleId && source.serverId === destination.serverId
  }
  return false
}

function recommendedDestinationKey(
  game: GameScope,
  destinations: ImportDestination[],
  source: SklandTarget | null,
): string {
  if (!source) return SKIP_DESTINATION_KEY
  if (props.target?.game === game && linkedTargetKey.value) return linkedTargetKey.value

  const matching = destinations.filter((destination) =>
    destinationMatchesSource(source, destination),
  )
  return (
    matching.find(
      (destination) =>
        destination.kind === 'existing' &&
        destination.game === 'arknights' &&
        destination.source === 'skland',
    )?.key ??
    matching.find((destination) => destination.kind === 'existing')?.key ??
    matching.find((destination) => destination.kind === 'new')?.key ??
    SKIP_DESTINATION_KEY
  )
}

function syncDestinationSelection(game: GameScope): void {
  const selectedKey = game === 'arknights' ? selectedAkDestinationKey : selectedEfDestinationKey
  const touched = game === 'arknights' ? akDestinationTouched : efDestinationTouched
  const destinations = game === 'arknights' ? akDestinations.value : efDestinations.value
  const source = game === 'arknights' ? selectedAk.value : selectedEf.value
  const valid =
    selectedKey.value === SKIP_DESTINATION_KEY ||
    destinations.some((item) => item.key === selectedKey.value)
  if (touched.value && valid) return
  selectedKey.value = recommendedDestinationKey(game, destinations, source)
}

function onSelectSource(game: GameScope, key: string): void {
  selectTarget(game, key)
  syncDestinationSelection(game)
}

function onSelectDestination(game: GameScope, key: string): void {
  const source = game === 'arknights' ? selectedAk.value : selectedEf.value
  if (key !== SKIP_DESTINATION_KEY && !source) return

  if (game === 'arknights') {
    selectedAkDestinationKey.value = key
    akDestinationTouched.value = true
  } else {
    selectedEfDestinationKey.value = key
    efDestinationTouched.value = true
  }
  toggleScope(game, key !== SKIP_DESTINATION_KEY && Boolean(source))
}

function resetDestinationState(): void {
  selectedAkDestinationKey.value = SKIP_DESTINATION_KEY
  selectedEfDestinationKey.value = SKIP_DESTINATION_KEY
  akDestinationTouched.value = false
  efDestinationTouched.value = false
  syntheticLinkSourceKey.value = ''
}

/** 链接目标只做预选；来源列表仍以森空岛绑定为准，另一游戏不受影响。 */
watch(
  [
    akTargets,
    efTargets,
    () => bindingLoading.value,
    () => Boolean(credential.value),
    () => props.target,
  ],
  () => {
    if (!credential.value || bindingLoading.value || !props.target) return
    const target = props.target
    if (target.game === 'arknights') {
      if (target.source === 'manual') {
        syntheticLinkSourceKey.value = ''
        return
      }
      const found = akTargets.value.find((item) => item.akUid === target.akUid)
      const source =
        found ??
        ({
          game: 'arknights',
          key: `arknights:${target.akUid}`,
          akUid: target.akUid,
          nickname: '',
          serverName: '',
          channelMasterId: '',
          isDefault: false,
        } satisfies AkTarget)
      if (found && syntheticLinkSourceKey.value !== found.key) syntheticLinkSourceKey.value = ''
      if (!found && syntheticLinkSourceKey.value !== source.key) {
        syntheticLinkSourceKey.value = source.key
        ensureTarget(source)
      }
      selectTarget('arknights', source.key)
      return
    }

    const found = efTargets.value.find(
      (item) => item.roleId === target.roleId && item.serverId === target.serverId,
    )
    const source =
      found ??
      ({
        game: 'endfield',
        key: `endfield:${target.serverId}:${target.roleId}`,
        roleId: target.roleId,
        serverId: target.serverId,
        nickname: '',
        serverType: '',
        serverName: '',
        isDefault: false,
      } satisfies EfTarget)
    if (found && syntheticLinkSourceKey.value !== found.key) syntheticLinkSourceKey.value = ''
    if (!found && syntheticLinkSourceKey.value !== source.key) {
      syntheticLinkSourceKey.value = source.key
      ensureTarget(source)
    }
    selectTarget('endfield', source.key)
  },
  { immediate: true },
)

const linkedCloudTargetMissing = computed(() => {
  const target = props.target
  if (!target || props.accountsLoading || props.accountsError) return false
  if (target.game === 'arknights') {
    return !props.akAccounts.some(
      (account) => (account.source ?? 'skland') === target.source && account.akUid === target.akUid,
    )
  }
  return !props.efAccounts.some(
    (account) => account.roleId === target.roleId && account.serverId === target.serverId,
  )
})

const linkedTargetSourceMismatch = computed(() => {
  const target = props.target
  if (!target || !linkedTargetKey.value) return false
  if (target.game === 'arknights' && target.source === 'manual') return true
  const source = target.game === 'arknights' ? selectedAk.value : selectedEf.value
  const destination =
    target.game === 'arknights' ? selectedAkDestination.value : selectedEfDestination.value
  return Boolean(source && destination && !destinationMatchesSource(source, destination))
})

const targetWarning = computed(() => {
  const target = props.target
  if (!target || !credential.value || bindingLoading.value) return ''
  if (target.game === 'arknights' && target.source === 'manual') {
    return '当前链接的是明日方舟手动数据账号；森空岛来源仍需单独选择，数据会尝试写入该手动账号。'
  }
  if (syntheticLinkSourceKey.value) {
    return '当前指定的来源账号未出现在本次森空岛绑定列表中，仍可继续；如果森空岛无法读取该账号，结果会在下一步显示。'
  }
  if (linkedCloudTargetMissing.value) {
    return '当前指定的酸橙云目标不在已读取的子账号列表中，仍可继续尝试写入该身份。'
  }
  if (linkedTargetSourceMismatch.value) {
    return '当前森空岛来源与酸橙云写入目标身份不同，这是允许的写入选择，请确认目标账号后继续。'
  }
  return ''
})

watch(
  [akDestinations, efDestinations, selectedAk, selectedEf, () => props.target],
  () => {
    syncDestinationSelection('arknights')
    syncDestinationSelection('endfield')
  },
  { immediate: true },
)

watch(
  [selectedAkDestinationKey, selectedEfDestinationKey, selectedAk, selectedEf],
  () => {
    toggleScope(
      'arknights',
      selectedAkDestinationKey.value !== SKIP_DESTINATION_KEY && Boolean(selectedAk.value),
    )
    toggleScope(
      'endfield',
      selectedEfDestinationKey.value !== SKIP_DESTINATION_KEY && Boolean(selectedEf.value),
    )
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
            <h2 id="si-step-binding" class="si-title">选择来源与写入目标。</h2>
            <p v-if="targetSummary" class="si-target-context">
              <img v-if="targetIcon" :src="targetIcon" alt="" aria-hidden="true" />
              <span>当前指定目标：{{ targetSummary }}</span>
            </p>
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
          :linked-target-key="linkedTargetKey"
          @select-source="onSelectSource"
          @select-destination="onSelectDestination"
        />

        <p v-if="targetWarning" class="si-warning" role="status">{{ targetWarning }}</p>

        <div class="si-actions">
          <v-btn variant="flat" color="primary" :disabled="!canConfirm" @click="confirmImport">
            确认导入
          </v-btn>
          <span v-if="missingSelection.length" class="si-hint">
            仍有 {{ missingSelection.length }} 个游戏缺少可用的来源或写入目标。
          </span>
        </div>
      </section>

      <section v-else aria-labelledby="si-step-result">
        <div class="si-heading">
          <div>
            <p class="si-label">STEP 03 / RESULT</p>
            <h2 id="si-step-result" class="si-title">导入结果。</h2>
          </div>
          <v-btn v-if="!running" variant="text" @click="restart">重新发起导入</v-btn>
        </div>

        <ImportProgress :running="running" :results="results" />
      </section>

      <ImportCommonQuestions />

      <ImportErrorFooter :errors="errors" :session-error="sessionError" />

      <footer class="si-hint">
        <RouterLink to="/gamedata/arknights">游戏数据·明日方舟</RouterLink>
        ·
        <RouterLink to="/gamedata/endfield">游戏数据·终末地</RouterLink>
      </footer>
    </template>
  </div>
</template>
