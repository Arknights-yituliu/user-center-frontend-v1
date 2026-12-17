<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import {
  deleteAkProfile,
  allocateAkProfile,
  getAkOperators,
  listAkAccounts,
  saveAkOperators,
  updateAkAccountNote,
  type AkAccountVO,
  type AkOperatorVO,
} from '../../api/user-center/ak-account-api'
import {
  loadEfProfileData,
  listEfAccounts,
  type EfAccount,
  type EfPlayerData,
} from '../../api/user-center/ef-account-api'
import { getTclToken } from '../../api/user-center/request'
import type { GameScope } from '../../types/skland-import'
import {
  EMPTY_OPERATOR_STATIC_DATA,
  getOperatorDisplayName,
  loadOperatorStaticData,
} from '../../utils/operator-table'
import {
  defaultOperatorRecord,
  toOperatorSaveItem,
  type RosterRow,
} from '../../utils/operator-roster'
import EndfieldProfileDialog from '../../components/EndfieldProfileDialog.vue'
import OperatorRosterTable from '../../components/OperatorRosterTable.vue'
import ConsoleState from '../components/ConsoleState.vue'
import { akKey, akLabel, efKey } from '../game'
import { useAction, useLoad } from '../state'

const props = defineProps<{ game: GameScope }>()
const route = useRoute()
const arknights = props.game === 'arknights'
const signedIn = Boolean(getTclToken())
const activeKey = ref('')
const query = ref('')
const ownership = ref('all')
const page = ref(1)
const pageSize = 15
const note = ref('')
const deletePending = ref(false)
const editable = ref<AkOperatorVO | null>(null)
const operatorIdInput = ref<HTMLInputElement | null>(null)
const potential = computed({
  get: () => (editable.value?.potentialRank ?? 0) + 1,
  set: (value: number) => {
    if (editable.value) editable.value.potentialRank = value - 1
  },
})
const staticData = ref(EMPTY_OPERATOR_STATIC_DATA)
const { busy, error: actionError, notice, run } = useAction()

type Archive =
  | { key: string; game: 'arknights'; data: AkAccountVO }
  | { key: string; game: 'endfield'; data: EfAccount }
const archives = useLoad<Archive[]>([], async () =>
  arknights
    ? ((await listAkAccounts()).data ?? []).map((data) => ({
        game: 'arknights',
        key: akKey(data),
        data,
      }))
    : (await listEfAccounts()).map((data) => ({ game: 'endfield', key: efKey(data), data })),
)
const selected = computed(() =>
  archives.data.value.find((archive) => archive.key === activeKey.value),
)
const details = useLoad<AkOperatorVO[] | EfPlayerData | null>(null, async () => {
  const archive = selected.value
  if (!archive) return null
  return archive.game === 'arknights'
    ? ((await getAkOperators(archive.data.akUid, archive.data.source)).data?.items ?? [])
    : loadEfProfileData(archive.data)
})
const operators = computed(() => (Array.isArray(details.data.value) ? details.data.value : []))
const card = computed(() =>
  Array.isArray(details.data.value) ? undefined : details.data.value?.playerData,
)
const name = (id: string) => getOperatorDisplayName(staticData.value, id)
const filtered = computed(() =>
  operators.value.filter((row) => {
    const term = query.value.trim().toLowerCase()
    const owned = row.owned !== 0
    return (
      `${name(row.id)} ${row.id}`.toLowerCase().includes(term) &&
      (ownership.value === 'all' || owned === (ownership.value === 'owned'))
    )
  }),
)
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize)))
const visible = computed<RosterRow[]>(() =>
  filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize).map((row) => ({
    ...row,
    owned: row.owned === 0 ? 0 : 1,
    manual: false,
    dirty: false,
  })),
)
const importTo = computed(() => {
  const archive = selected.value
  if (archive?.game === 'arknights')
    return {
      path: '/console/gamedata-import',
      query: {
        sklandGame: 'arknights',
        sklandAkUid: archive.data.akUid,
        sklandAkSource: archive.data.source,
      },
    }
  if (archive?.game === 'endfield')
    return {
      path: '/console/gamedata-import',
      query: {
        sklandGame: 'endfield',
        sklandRoleId: archive.data.roleId,
        sklandServerId: archive.data.serverId,
      },
    }
  return { path: '/console/gamedata-import' }
})

onMounted(() => {
  if (signedIn) void archives.load()
  if (signedIn && arknights)
    void loadOperatorStaticData()
      .then((value) => {
        staticData.value = value
      })
      .catch(() => {})
})
watch(archives.data, (items) => {
  if (!items.some((item) => item.key === activeKey.value)) activeKey.value = items[0]?.key ?? ''
})
watch(activeKey, () => {
  details.clear()
  if (activeKey.value) void details.load()
  note.value = selected.value?.game === 'arknights' ? (selected.value.data.note ?? '') : ''
  deletePending.value = false
  editable.value = null
  page.value = 1
})
watch([query, ownership], () => {
  page.value = 1
})
watch(pageCount, (count) => {
  page.value = Math.min(page.value, count)
})

const profileDialog = ref<InstanceType<typeof EndfieldProfileDialog>>()

function saveEfNote(target: EfAccount, note: string | null) {
  archives.data.value = archives.data.value.map(item =>
    item.game === 'endfield' && item.key === efKey(target)
      ? { ...item, data: { ...item.data, note } }
      : item,
  )
}

async function afterEfDelete(target: EfAccount) {
  archives.data.value = archives.data.value.filter(item => item.key !== efKey(target))
  await archives.load()
}

function archiveLabel(archive: Archive): string {
  return archive.game === 'arknights'
    ? `${akLabel(archive.data)} · ${archive.data.channelName || archive.data.source}`
    : `${archive.data.note || archive.data.nickName || '终末地角色'} · ${archive.data.roleId} · 服务器 ${archive.data.serverId}`
}

function addArchive(): void {
  void run(async () => {
    const created = await allocateAkProfile(archives.load)
    await archives.load()
    const target = archives.data.value.find(
      (item) =>
        item.game === 'arknights' &&
        item.data.akUid === created.subaccountUid &&
        item.data.source === created.source,
    )
    if (!target) throw new Error('档案已创建，请刷新列表核对。')
    activeKey.value = target.key
    notice.value = '已创建个人存档。'
  })
}

function saveNote(): void {
  const archive = selected.value
  if (archive?.game !== 'arknights') return
  void run(async () => {
    const value = note.value.trim()
    const { data } = await updateAkAccountNote(archive.data.akUid, archive.data.source, value)
    archives.data.value = archives.data.value.map((item) =>
      item.key === archive.key && item.game === 'arknights'
        ? { ...item, data: { ...item.data, note: data?.note ?? value } }
        : item,
    )
    notice.value = '备注已更新。'
  })
}

function removeArchive(): void {
  const archive = selected.value
  if (archive?.game !== 'arknights') return
  void run(async () => {
    await deleteAkProfile(archive.data.akUid, archive.data.source)
    archives.data.value = archives.data.value.filter((item) => item.key !== archive.key)
    notice.value = '档案已删除。'
  })
}

async function openOperatorEditor(operator?: RosterRow): Promise<void> {
  editable.value = operator ? { ...operator } : { ...defaultOperatorRecord(''), owned: 1 }
  await nextTick()
  operatorIdInput.value?.focus()
}

function saveOperator(): void {
  const archive = selected.value
  const row = editable.value
  if (archive?.game !== 'arknights' || archive.data.source === 'skland' || !row) return
  void run(async () => {
    const id = row.id.trim()
    if (!/^[!-~]{1,64}$/.test(id)) throw new Error('请输入有效的干员编码。')
    const previous = operators.value.find((item) => item.id === id)
    const record = {
      ...(previous ?? row),
      id,
      owned: row.owned,
      rarity: row.rarity,
      level: row.level,
      evolvePhase: row.evolvePhase,
      potentialRank: row.potentialRank,
    }
    await saveAkOperators({
      source: archive.data.source,
      subaccountInfo: { subaccountUid: archive.data.akUid },
      operators: [toOperatorSaveItem(record)],
    })
    editable.value = null
    await details.load()
    notice.value = '干员数据已保存。'
  })
}
</script>

<template>
  <section class="cc-card">
    <header class="cc-card-head">
      <h2>游戏档案</h2>
      <div v-if="signedIn" class="cc-toolbar">
        <RouterLink class="cc-btn cc-primary" :to="importTo">
          <v-icon icon="mdi-database-import-outline" size="17" aria-hidden="true" />
          {{ selected ? '导入或更新数据' : '导入数据' }}
        </RouterLink>
        <button
          v-if="arknights"
          class="cc-btn"
          :disabled="busy || archives.loading.value"
          @click="addArchive"
        >
          <v-icon icon="mdi-plus" size="17" aria-hidden="true" />创建个人存档
        </button>
        <button
          class="cc-btn archive-refresh"
          aria-label="刷新档案"
          title="刷新档案"
          :disabled="busy || archives.loading.value"
          @click="archives.load"
        >
          <v-icon icon="mdi-refresh" size="17" aria-hidden="true" />
          <span class="archive-refresh-label">刷新</span>
        </button>
      </div>
    </header>
    <ConsoleState
      :loading="archives.loading.value"
      :error="archives.error.value"
      :empty="
        !signedIn
          ? '登录后可查看云端游戏档案。'
          : archives.data.value.length === 0
            ? '当前没有游戏档案。'
            : undefined
      "
    >
      <template #empty
        ><RouterLink
          v-if="!signedIn"
          class="cc-btn cc-primary"
          :to="{ name: 'CONSOLE_LOGIN', query: { returnTo: route.fullPath } }"
          >登录</RouterLink
        ></template
      >
      <template #retry><button class="cc-btn" @click="archives.load">重新加载</button></template>
      <div class="cc-card-body archive-summary">
        <label class="cc-field"
          ><span>当前档案</span
          ><select v-model="activeKey" :disabled="busy">
            <option v-for="archive in archives.data.value" :key="archive.key" :value="archive.key">
              {{ archiveLabel(archive) }}
            </option>
          </select></label
        >
        <dl v-if="selected" class="cc-dl">
          <dt>来源</dt>
          <dd>{{ selected.data.source }}</dd>
          <dt>更新时间</dt>
          <dd>{{ selected.data.updateTime || '—' }}</dd>
        </dl>
        <template v-if="selected?.game === 'arknights'">
          <form class="cc-toolbar" @submit.prevent="saveNote">
            <input
              v-model="note"
              aria-label="档案备注"
              maxlength="128"
              placeholder="档案备注"
            /><button
              class="cc-btn"
              type="submit"
              :disabled="busy || note.trim() === (selected.data.note || '')"
            >
              保存备注</button
            ><button
              v-if="!deletePending"
              class="cc-btn cc-danger"
              type="button"
              :disabled="busy"
              @click="deletePending = true"
            >
              删除档案
            </button>
          </form>
          <div v-if="deletePending" class="cc-toolbar">
            <strong>删除「{{ akLabel(selected.data) }}」？</strong
            ><button class="cc-btn cc-danger" :disabled="busy" @click="removeArchive">
              确认删除</button
            ><button class="cc-btn" :disabled="busy" @click="deletePending = false">取消</button>
          </div>
        </template>
        <template v-else-if="selected?.game === 'endfield'">
          <p class="text-break">个人备注：{{ selected.data.note || '暂无' }}</p>
          <div class="cc-toolbar">
            <button class="cc-btn" @click="profileDialog?.open('note', selected.data)">
              {{ selected.data.note ? '编辑备注' : '添加备注' }}
            </button>
            <button class="cc-btn cc-danger" @click="profileDialog?.open('delete', selected.data)">
              删除游戏档案
            </button>
          </div>
        </template>
      </div>
    </ConsoleState>
    <EndfieldProfileDialog ref="profileDialog" @saved="saveEfNote" @deleted="afterEfDelete" />
    <div v-if="actionError || notice" class="cc-card-body">
      <p v-if="actionError" role="alert">{{ actionError }}</p>
      <p v-else role="status">{{ notice }}</p>
    </div>
  </section>

  <section v-if="selected" class="cc-card">
    <header class="cc-card-head">
      <h2>{{ arknights ? '干员数据' : '角色数据' }}</h2>
      <div v-if="arknights" class="cc-toolbar">
        <input
          v-model="query"
          type="search"
          aria-label="搜索干员"
          placeholder="搜索干员或编码"
        /><select v-model="ownership" aria-label="持有状态">
          <option value="all">全部状态</option>
          <option value="owned">已招募</option>
          <option value="unowned">未招募</option></select
        ><button
          v-if="selected.game === 'arknights' && selected.data.source !== 'skland'"
          class="cc-btn"
          :disabled="busy || details.loading.value"
          @click="openOperatorEditor()"
        >
          <v-icon icon="mdi-plus" size="17" aria-hidden="true" />
          添加干员
        </button>
      </div>
    </header>
    <form v-if="editable" class="cc-card-body cc-form" @submit.prevent="saveOperator">
      <label class="cc-field"
        ><span>干员编码</span
        ><input ref="operatorIdInput" v-model="editable.id" required maxlength="64"
      /></label>
      <div class="cc-toolbar">
        <label class="cc-field"
          ><span>是否招募</span
          ><select v-model.number="editable.owned">
            <option :value="1">已招募</option>
            <option :value="0">未招募</option>
          </select></label
        >
        <label
          v-for="field in [
            { label: '星级', key: 'rarity', min: 0, max: 6 },
            { label: '等级', key: 'level', min: 0, max: 90 },
            { label: '精英化', key: 'evolvePhase', min: 0, max: 2 },
          ] as const"
          :key="field.key"
          class="cc-field"
          ><span>{{ field.label }}</span
          ><input
            v-model.number="editable[field.key]"
            type="number"
            required
            :min="field.min"
            :max="field.max"
        /></label>
        <label class="cc-field">
          <span>潜能</span>
          <input v-model.number="potential" type="number" required min="1" max="6" />
        </label>
      </div>
      <div class="cc-toolbar">
        <button class="cc-btn cc-primary" type="submit" :disabled="busy">保存</button
        ><button class="cc-btn" type="button" :disabled="busy" @click="editable = null">
          取消
        </button>
      </div>
    </form>
    <ConsoleState
      :loading="details.loading.value"
      :error="details.error.value"
      :empty="
        arknights
          ? filtered.length
            ? undefined
            : '没有符合条件的干员数据。'
          : card
            ? undefined
            : '当前档案没有角色数据。'
      "
    >
      <template #retry><button class="cc-btn" @click="details.load">重新加载</button></template>
      <template v-if="arknights">
        <OperatorRosterTable class="console-roster" :rows="visible" :operator-static="staticData">
          <template
            v-if="selected.game === 'arknights' && selected.data.source !== 'skland'"
            #operator-actions="{ operator }"
          >
            <button
              class="cc-btn cc-btn-icon roster-edit"
              type="button"
              :aria-label="`编辑 ${name(operator.id)}`"
              title="编辑干员"
              :disabled="busy"
              @click="openOperatorEditor(operator)"
            >
              <v-icon icon="mdi-pencil-outline" size="15" aria-hidden="true" />
            </button>
          </template>
        </OperatorRosterTable>
        <div class="cc-card-body cc-toolbar">
          <span>共 {{ filtered.length }} 条 · {{ page }} / {{ pageCount }}</span
          ><button class="cc-btn" :disabled="page === 1" @click="page--">
            <v-icon icon="mdi-chevron-left" size="16" aria-hidden="true" />上一页</button
          ><button class="cc-btn" :disabled="page >= pageCount" @click="page++">
            下一页<v-icon icon="mdi-chevron-right" size="16" aria-hidden="true" />
          </button>
        </div>
      </template>
      <template v-else-if="card">
        <div class="cc-card-body">
          <dl class="cc-dl">
            <dt>角色</dt>
            <dd>{{ card.base?.name || card.base?.roleId || '—' }}</dd>
            <dt>等级</dt>
            <dd>{{ card.base?.level ?? '—' }}</dd>
            <dt>活跃度</dt>
            <dd>
              {{ card.dailyMission?.dailyActivation ?? '—' }} /
              {{ card.dailyMission?.maxDailyActivation ?? '—' }}
            </dd>
          </dl>
        </div>
        <div v-if="card.chars?.length" class="cc-table-wrap">
          <table class="cc-table">
            <thead>
              <tr>
                <th>角色</th>
                <th>等级</th>
                <th>潜能</th>
                <th>装备武器</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(character, index) in card.chars" :key="character.charData?.id ?? index">
                <td>
                  {{
                    character.charData?.name ||
                    character.charData?.charName ||
                    character.charData?.id ||
                    '—'
                  }}
                </td>
                <td>{{ character.level ?? '—' }}</td>
                <td>{{ character.potentialLevel ?? '—' }}</td>
                <td>
                  {{
                    character.weapon?.weaponData?.name ||
                    character.weapon?.weaponData?.weaponName ||
                    '—'
                  }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <details class="cc-card-body">
          <summary>查看完整角色数据</summary>
          <pre class="cc-code">{{ JSON.stringify(card, null, 2) }}</pre>
        </details>
      </template>
    </ConsoleState>
  </section>
</template>

<style scoped>
.archive-summary {
  display: grid;
  gap: 14px;
}
.archive-summary > .cc-field {
  max-width: 440px;
}
.cc-form .cc-toolbar input[type='number'] {
  max-width: 95px;
}
.console-roster {
  --site-ink: var(--cc-ink);
  --site-muted: var(--cc-muted);
  --site-line: var(--cc-line);
  --site-paper: #f3f7fe;
  --site-surface: var(--cc-white);
  --roster-header-background: #f0f5fb;
  --roster-row-hover: #f7faff;
}
.console-roster :deep(:disabled:not(.roster-edit)) {
  opacity: 1;
}
.console-roster .roster-edit {
  flex: none;
}
@media (max-width: 520px) {
  .archive-refresh {
    width: 34px;
    padding: 0;
  }
  .archive-refresh-label {
    display: none;
  }
}
</style>
