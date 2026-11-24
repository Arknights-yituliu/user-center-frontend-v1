<script setup lang="ts">
import { computed } from 'vue'
import arknightsIcon from '../../assets/ak.webp'
import endfieldIcon from '../../assets/ef.webp'
import {
  targetUidText,
  type AkImportDestination,
  type AkTarget,
  type EfImportDestination,
  type EfTarget,
  type GameScope,
  type ImportDestination,
  type SklandTarget,
} from '../../types/skland-import'

const SKIP_DESTINATION_KEY = 'skip'

const props = defineProps<{
  akTargets: AkTarget[]
  efTargets: EfTarget[]
  selectedAkKey: string
  selectedEfKey: string
  akDestinations: AkImportDestination[]
  efDestinations: EfImportDestination[]
  selectedAkDestinationKey: string
  selectedEfDestinationKey: string
  loading: boolean
  errorMessage: string
  accountsLoading: boolean
  accountsError: string
  linkedTargetKey: string
}>()

const emit = defineEmits<{
  selectSource: [game: GameScope, key: string]
  selectDestination: [game: GameScope, key: string]
}>()

const columns = computed(() => [
  {
    game: 'arknights' as const,
    title: '明日方舟',
    icon: arknightsIcon,
    unit: '游戏 UID',
    targets: props.akTargets as Array<AkTarget | EfTarget>,
    selectedSourceKey: props.selectedAkKey,
    destinations: props.akDestinations as ImportDestination[],
    selectedDestinationKey: props.selectedAkDestinationKey,
  },
  {
    game: 'endfield' as const,
    title: '终末地',
    icon: endfieldIcon,
    unit: '角色 roleId',
    targets: props.efTargets as Array<AkTarget | EfTarget>,
    selectedSourceKey: props.selectedEfKey,
    destinations: props.efDestinations as ImportDestination[],
    selectedDestinationKey: props.selectedEfDestinationKey,
  },
])

function sourceFor(column: (typeof columns.value)[number]): SklandTarget | null {
  return column.targets.find((target) => target.key === column.selectedSourceKey) ?? null
}

function destinationTitle(destination: ImportDestination): string {
  if (destination.kind === 'new') return '新建子账号'
  if (destination.game === 'arknights') return destination.nickname || destination.akUid
  return destination.nickname || destination.roleId
}

function destinationMeta(destination: ImportDestination): string {
  if (destination.game === 'arknights') {
    const source = destination.source === 'manual' ? '手动数据' : '森空岛'
    return `${destination.akUid} · ${destination.serverName || source}`
  }
  return `roleId ${destination.roleId} · serverId ${destination.serverId || '默认'}`
}

function isMatching(source: SklandTarget | null, destination: ImportDestination): boolean {
  if (!source || source.game !== destination.game) return false
  if (source.game === 'arknights' && destination.game === 'arknights') {
    return source.akUid === destination.akUid && destination.source === 'skland'
  }
  if (source.game === 'endfield' && destination.game === 'endfield') {
    return source.roleId === destination.roleId && source.serverId === destination.serverId
  }
  return false
}

function recommendedDestination(column: (typeof columns.value)[number]): ImportDestination | null {
  const source = sourceFor(column)
  if (!source) return null

  const matching = column.destinations.filter((destination) => isMatching(source, destination))
  return (
    matching.find(
      (destination) =>
        destination.kind === 'existing' &&
        destination.game === 'arknights' &&
        destination.source === 'skland',
    ) ??
    matching.find((destination) => destination.kind === 'existing') ??
    matching.find((destination) => destination.kind === 'new') ??
    null
  )
}

function isRecommended(
  column: (typeof columns.value)[number],
  destination: ImportDestination,
): boolean {
  if (props.linkedTargetKey === destination.key) return true
  return recommendedDestination(column)?.key === destination.key
}

function destinationBadge(
  column: (typeof columns.value)[number],
  destination: ImportDestination,
): string {
  if (props.linkedTargetKey === destination.key) return '当前指定'
  if (isRecommended(column, destination)) return '推荐'
  if (isMatching(sourceFor(column), destination)) return '身份匹配'
  return '身份不同'
}

function destinationIsMismatched(
  column: (typeof columns.value)[number],
  destination: ImportDestination,
): boolean {
  return Boolean(sourceFor(column) && !isMatching(sourceFor(column), destination))
}
</script>

<template>
  <div class="si-section">
    <p v-if="errorMessage" class="si-error" role="alert">{{ errorMessage }}</p>

    <div class="si-columns">
      <section
        v-for="column in columns"
        :key="column.game"
        class="si-column"
        :class="{ 'is-unavailable': !loading && !column.targets.length }"
        :aria-label="`${column.title} 导入选择`"
      >
        <div class="si-column-head">
          <div>
            <span class="si-column-title-line">
              <img class="si-column-icon" :src="column.icon" alt="" aria-hidden="true" />
              <strong>{{ column.title }}</strong>
            </span>
            <span>{{ column.targets.length }} 个森空岛来源 · {{ column.unit }}</span>
          </div>
          <span v-if="column.selectedDestinationKey === SKIP_DESTINATION_KEY" class="si-skip-label">
            已跳过
          </span>
        </div>

        <div class="si-selection-layer">
          <div class="si-layer-head">
            <strong>森空岛来源</strong>
            <span v-if="loading">正在读取…</span>
            <span v-else>{{ column.targets.length }} 个账号</span>
          </div>

          <p v-if="loading" class="si-empty">正在读取森空岛绑定账号…</p>
          <p v-else-if="!column.targets.length" class="si-empty">
            未找到该游戏的森空岛来源，无法导入此游戏。
          </p>
          <div v-else class="si-source-list">
            <button
              v-for="target in column.targets"
              :key="target.key"
              type="button"
              class="si-source-option"
              :class="{ 'is-active': column.selectedSourceKey === target.key }"
              :aria-pressed="column.selectedSourceKey === target.key"
              :disabled="loading"
              @click="emit('selectSource', column.game, target.key)"
            >
              <span class="si-source-option-body">
                <span class="si-source-option-name">
                  {{ target.nickname || targetUidText(target) }}
                  <span v-if="target.isDefault" class="si-badge">森空岛默认</span>
                </span>
                <span class="si-source-option-meta">
                  {{ targetUidText(target) }} ·
                  {{ target.serverName || (target.game === 'endfield' ? target.serverId : '默认') }}
                </span>
              </span>
              <span
                v-if="column.selectedSourceKey === target.key"
                class="si-account-check"
                aria-hidden="true"
              >
                <v-icon icon="mdi-check-bold" size="16" />
              </span>
            </button>
          </div>
        </div>

        <div class="si-selection-layer">
          <div class="si-layer-head">
            <strong>酸橙云写入目标</strong>
            <span v-if="accountsLoading">正在核对…</span>
            <span v-else-if="accountsError">状态未知</span>
            <span v-else>选择一个目标</span>
          </div>

          <p v-if="accountsError" class="si-hint">已有子账号状态暂不可用，仍可选择写入身份。</p>
          <div class="si-destination-list">
            <button
              v-for="destination in column.destinations"
              :key="destination.key"
              type="button"
              class="si-destination-option"
              :class="{
                'is-active': column.selectedDestinationKey === destination.key,
                'is-mismatched': destinationIsMismatched(column, destination),
              }"
              :aria-pressed="column.selectedDestinationKey === destination.key"
              :disabled="loading || !sourceFor(column)"
              @click="emit('selectDestination', column.game, destination.key)"
            >
              <span class="si-destination-radio" aria-hidden="true"></span>
              <span class="si-destination-body">
                <span class="si-destination-name">
                  {{ destinationTitle(destination) }}
                  <span class="si-destination-kind">
                    {{ destination.kind === 'new' ? '新建' : '已有' }}
                  </span>
                </span>
                <span class="si-destination-meta">{{ destinationMeta(destination) }}</span>
              </span>
              <span
                class="si-badge si-destination-badge"
                :class="{
                  'si-recommended-badge': isRecommended(column, destination),
                  'si-mismatch-badge': destinationIsMismatched(column, destination),
                }"
              >
                {{ destinationBadge(column, destination) }}
              </span>
            </button>

            <button
              type="button"
              class="si-destination-option si-destination-option-skip"
              :class="{ 'is-active': column.selectedDestinationKey === SKIP_DESTINATION_KEY }"
              :aria-pressed="column.selectedDestinationKey === SKIP_DESTINATION_KEY"
              :disabled="loading"
              @click="emit('selectDestination', column.game, SKIP_DESTINATION_KEY)"
            >
              <span class="si-destination-radio" aria-hidden="true"></span>
              <span class="si-destination-body">
                <span class="si-destination-name">不导入</span>
                <span class="si-destination-meta">跳过该游戏，不读取也不写入数据</span>
              </span>
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
