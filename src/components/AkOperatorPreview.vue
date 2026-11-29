<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import {
  getAkOperators,
  saveAkOperators,
  type AkOperatorVO,
} from '../api/user-center/ak-account-api'
import type { ArknightsImportTarget } from '../types/skland-import'
import { toOperatorSaveItem } from '../utils/operator-roster'
import { mergeAccountOperators, mergeMaaOperators, type MaaOperator } from '../utils/maa-operbox'
import {
  getEquipIconUrl,
  getOperatorAvatarStyle,
  getOperatorAvatarUrl,
  getSkillIconUrl,
} from '../utils/arknights-resource'
import {
  EMPTY_OPERATOR_STATIC_DATA,
  getOperatorDisplayName,
  getOperatorEntry,
  getOperatorProfessionText,
  loadOperatorStaticData,
} from '../utils/operator-table'
import { createMessage } from '../utils/message'

const props = defineProps<{
  baseline?: ArknightsImportTarget
  target?: ArknightsImportTarget
  destination?: ArknightsImportTarget
  imported: MaaOperator[] | null
}>()
const emit = defineEmits<{ uploading: [value: boolean] }>()
const uploading = ref(false)
const baselineOperators = shallowRef<AkOperatorVO[]>([])
const additionalOperators = shallowRef<AkOperatorVO[]>([])
const staticData = shallowRef(EMPTY_OPERATOR_STATIC_DATA)
const staticDataLoading = ref(true)
const status = ref<'loading' | 'ready' | 'error'>('loading')
const page = ref(1)
const pageSize = 50
const accountOperators = computed(() =>
  mergeAccountOperators(baselineOperators.value, additionalOperators.value),
)
const preview = computed(() =>
  props.imported
    ? mergeMaaOperators(accountOperators.value, props.imported, staticData.value)
    : { operators: accountOperators.value, unmatched: [] },
)
const pageCount = computed(() => Math.ceil(preview.value.operators.length / pageSize))
const canUpload = computed(() =>
  Boolean(
    props.destination &&
    props.imported &&
    preview.value.operators.length &&
    status.value === 'ready' &&
    !staticDataLoading.value &&
    !uploading.value,
  ),
)
watch(
  () => props.imported,
  () => {
    page.value = 1
  },
)
watch(pageCount, (count) => {
  page.value = Math.min(page.value, Math.max(1, count))
})

const statFields = [
  ['owned', '招募状态'],
  ['rarity', '星级'],
  ['level', '等级'],
  ['evolvePhase', '精英'],
  ['potentialRank', '潜能'],
  ['mainSkillLevel', '通用技能'],
] as const
const skillFields = ['skill1', 'skill2', 'skill3'] as const
const moduleSlots = ['X', 'Y', 'D', 'A', 'B'] as const

function statValue(row: AkOperatorVO, field: (typeof statFields)[number][0]) {
  if (field === 'owned') return row.owned === 0 ? '未招募' : '已招募'
  if (field === 'potentialRank') return row.owned === 0 ? 0 : row.potentialRank + 1
  if (field === 'rarity')
    return row.rarity || getOperatorEntry(staticData.value, row.id)?.rarity || '—'
  return row[field]
}

const rows = computed(() =>
  preview.value.operators
    .slice((page.value - 1) * pageSize, page.value * pageSize)
    .map((operator) => {
      const entry = getOperatorEntry(staticData.value, operator.id)
      const skills = skillFields.flatMap((field, index) => {
        const skill = entry?.skills?.[index]
        const level = operator[field]
        if (!skill && !level) return []
        return [
          {
            key: field,
            label: `S${index + 1}`,
            name: skill?.skillName || `技能 ${index + 1}`,
            icon: getSkillIconUrl(skill?.skillIcon || ''),
            level,
          },
        ]
      })
      const modules = moduleSlots.flatMap((slot) => {
        const field = `equip${slot}` as const
        const equip = entry?.equip?.find((item) => item.typeName2 === slot)
        const level = operator[field]
        if (!equip && !level) return []
        return [
          {
            key: field,
            label: equip ? `${equip.typeName1}-${slot}` : slot,
            name: equip?.uniEquipName || `模组 ${slot}`,
            icon: getEquipIconUrl(equip?.typeIcon || ''),
            level,
          },
        ]
      })
      return {
        operator,
        name: getOperatorDisplayName(staticData.value, operator.id),
        profession: getOperatorProfessionText(staticData.value, operator.id),
        rarity: operator.rarity || entry?.rarity,
        stats: statFields.map(([field]) => ({ field, value: statValue(operator, field) })),
        upgrades: [
          { kind: 'skill', items: skills },
          { kind: 'mod', items: modules },
        ],
      }
    }),
)

const badgeBase = `${import.meta.env.BASE_URL}image/survey/`

async function readAccount(account?: ArknightsImportTarget): Promise<AkOperatorVO[]> {
  if (!account) return []
  const { source, akUid } = account
  const response = await getAkOperators(akUid, source)
  return response.data?.items ?? []
}

async function loadOperators(): Promise<void> {
  status.value = 'loading'
  try {
    const [baseline, additional] = await Promise.all([
      readAccount(props.baseline),
      readAccount(props.target),
    ])
    baselineOperators.value = baseline
    additionalOperators.value = additional
    status.value = 'ready'
  } catch {
    status.value = 'error'
  }
}

async function uploadOperators(): Promise<void> {
  const destination = props.destination
  if (!destination || !canUpload.value) return
  const operators = preview.value.operators.map(toOperatorSaveItem)
  uploading.value = true
  emit('uploading', true)
  try {
    const { data } = await (destination.source === 'skland'
      ? saveAkOperators({ source: 'skland', playerInfo: { akUid: destination.akUid }, operators })
      : saveAkOperators({
          source: 'custom',
          subaccountInfo: { subaccountUid: destination.akUid },
          operators,
        }))
    const { createdCount, updatedCount, unchangedCount } = data
    createMessage({
      text: `已上传到存档 ${destination.akUid}，新增 ${createdCount}、更新 ${updatedCount}、未变化 ${unchangedCount}`,
      type: 'success',
    })
    await loadOperators()
  } catch {
    // 请求层展示服务端错误，保留预览以便重试。
  } finally {
    uploading.value = false
    emit('uploading', false)
  }
}

void loadOperators()
void loadOperatorStaticData().then((data) => {
  staticData.value = data
  staticDataLoading.value = false
})
</script>

<template>
  <section class="operator-preview" aria-labelledby="preview-roster-heading">
    <header class="preview-heading">
      <h3 id="preview-roster-heading">上传预览</h3>
      <span v-if="status === 'ready'">共 {{ preview.operators.length }} 名干员</span>
      <span v-if="baseline">默认存档 UID {{ baseline.akUid }}</span>
      <span v-if="destination">上传到存档 UID {{ destination.akUid }}</span>
      <v-btn
        class="preview-upload"
        color="primary"
        variant="flat"
        :disabled="!canUpload"
        :loading="uploading"
        @click="uploadOperators"
      >
        上传到所选存档
      </v-btn>
    </header>

    <p v-if="status === 'loading'" role="status">正在读取干员数据…</p>
    <div v-else-if="status === 'error'" role="alert">
      干员数据读取失败。
      <v-btn size="small" variant="text" @click="loadOperators">重试</v-btn>
    </div>
    <template v-else>
      <p v-if="preview.unmatched.length" role="status">
        以下技能或模组未匹配到槽位，已保留原练度：{{ preview.unmatched.join('、') }}
      </p>
      <p v-if="!preview.operators.length" class="preview-empty">暂无干员记录。</p>
      <template v-else>
        <div class="preview-scroll">
          <table aria-label="干员练度上传预览">
            <thead>
              <tr>
                <th scope="col">干员</th>
                <th v-for="[field, label] in statFields" :key="field" scope="col">{{ label }}</th>
                <th scope="col">技能专精</th>
                <th scope="col">模组等级</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.operator.id">
                <th scope="row">
                  <div class="preview-identity">
                    <img
                      class="operator-avatar-img operator-avatar-img--bordered"
                      alt=""
                      loading="lazy"
                      :src="getOperatorAvatarUrl(row.operator.id)"
                      :style="
                        getOperatorAvatarStyle({
                          size: 40,
                          mobileSize: 32,
                          rarity: row.rarity,
                          bordered: true,
                        })
                      "
                    />
                    <span :title="row.operator.id">
                      {{ row.name }}
                      <small class="preview-profession">{{ row.profession }}</small>
                    </span>
                  </div>
                </th>
                <td v-for="stat in row.stats" :key="stat.field">{{ stat.value }}</td>
                <td v-for="group in row.upgrades" :key="group.kind">
                  <div v-if="group.items.length" class="preview-icons">
                    <span
                      v-for="item in group.items"
                      :key="item.key"
                      class="preview-icon"
                      :class="{ 'is-module': group.kind === 'mod' }"
                      role="img"
                      :aria-label="`${item.name} · ${item.level} 级`"
                      :title="`${item.name} · ${item.level} 级`"
                    >
                      <img
                        v-if="item.icon"
                        :src="item.icon"
                        loading="lazy"
                        alt=""
                        class="upgrade-image"
                      />
                      <small v-if="group.kind === 'mod' || !item.icon">{{ item.label }}</small>
                      <img
                        v-if="item.level > 0"
                        class="rank-badge"
                        alt=""
                        :src="`${badgeBase}${group.kind}-rank-${item.level}-v1.svg`"
                      />
                    </span>
                  </div>
                  <span v-else>—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <nav v-if="pageCount > 1" class="preview-pages" aria-label="干员表格分页">
          <v-btn size="small" variant="text" :disabled="page === 1" @click="page--">上一页</v-btn>
          <span>第 {{ page }} / {{ pageCount }} 页</span>
          <v-btn size="small" variant="text" :disabled="page === pageCount" @click="page++"
            >下一页</v-btn
          >
        </nav>
      </template>
    </template>
  </section>
</template>

<style scoped>
.operator-preview {
  min-width: 0;
  container-type: inline-size;
  color: var(--site-ink);
}
.preview-heading,
.preview-identity,
.preview-icons,
.preview-pages {
  display: flex;
  align-items: center;
  gap: 8px;
}
.preview-heading {
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.preview-heading h3 {
  font-size: 16px;
}
.preview-upload {
  margin-inline-start: auto;
}
.preview-heading span,
.preview-profession,
.preview-pages,
.preview-empty {
  color: var(--site-muted);
  font-size: 12px;
}
.preview-empty {
  padding: 20px 0;
}
.preview-scroll {
  max-width: 100%;
  overflow-x: auto;
  overscroll-behavior-x: contain;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
th,
td {
  padding: 7px clamp(5px, 0.8cqi, 12px);
  border-bottom: 1px solid var(--site-line);
  text-align: center;
}
thead th {
  background: var(--site-accent-soft);
  color: var(--site-muted);
  font-size: 12px;
}
th:first-child {
  text-align: left;
}
.preview-profession {
  display: block;
  font-weight: 400;
}
.preview-icons {
  justify-content: center;
  gap: 4px;
}
.preview-icon {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: clamp(27px, 3.5cqi, 40px);
  aspect-ratio: 1;
  border: 1px solid var(--site-line);
  border-radius: 4px;
  background: var(--site-paper);
}
.upgrade-image {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: inherit;
}
.is-module .upgrade-image {
  position: absolute;
  top: 3%;
  width: 62%;
  height: 62%;
  filter: drop-shadow(1px 1px 1px #555);
}
.preview-icon small {
  font-size: clamp(7px, 0.9cqi, 10px);
}
.is-module small {
  position: absolute;
  bottom: 1%;
  line-height: 1.3;
}
.rank-badge {
  position: absolute;
  left: -2px;
  top: -2px;
  width: 43%;
  height: 43%;
}
.preview-pages {
  justify-content: flex-end;
  margin-top: 10px;
}
@container (max-width: 640px) {
  th:first-child {
    position: sticky;
    left: 0;
    z-index: 1;
    background: var(--site-surface);
  }
  .preview-identity {
    gap: 5px;
  }
  .preview-identity > span {
    max-width: 24cqi;
    white-space: normal;
    overflow-wrap: anywhere;
  }
}
</style>
