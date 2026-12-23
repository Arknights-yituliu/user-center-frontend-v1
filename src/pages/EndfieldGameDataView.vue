<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import GameDataHeader from '../components/GameDataHeader.vue'
import GameArchiveCard from '../components/GameArchiveCard.vue'
import GameArchiveLogin from '../components/GameArchiveLogin.vue'
import GameArchiveTokens from '../components/GameArchiveTokens.vue'
import EndfieldProfileDialog from '../components/EndfieldProfileDialog.vue'
import EndfieldCardDetail from '../components/EndfieldCardDetail.vue'
import {
  listEfAccounts,
  loadEfProfileData,
  isEfProfilePat,
  type EfAccount,
  type EfPlayerData,
} from '../api/user-center/ef-account-api'
import { issuePat, listPats, matchesGamePat, type PatVO } from '../api/user-center/pat-api'
import { getTclToken } from '../api/user-center/request'
import { createMessage } from '../utils/message'
import sklandIcon from '../assets/skland.webp'
import '../assets/css/game-archives.css'

const loggedIn = ref(Boolean(getTclToken()))
const accounts = ref<EfAccount[]>([])
const selected = ref<EfAccount>()
const route = useRoute()
const router = useRouter()
const archiveQuery = computed(() => route.query)
const profileDialog = ref<InstanceType<typeof EndfieldProfileDialog>>()
const detail = ref<EfPlayerData | null>(null)
const names = ref(new Map<string, string>())
const loading = ref(false),
  failed = ref(false),
  loadingDetail = ref(false),
  detailFailed = ref(false)
const pats = ref<PatVO[]>([])
const patStatus = ref<'loading' | 'ready' | 'error'>('loading')
type Mode = 'read' | 'write'
const generating = ref<Mode | null>(null)
const sklandImport = { path: '/gamedata-import', query: { sklandGame: 'endfield' } }
const sklandUpdate = computed(() => ({
  path: sklandImport.path,
  query: {
    ...sklandImport.query,
    sklandRoleId: selected.value?.roleId,
    sklandServerId: selected.value?.serverId,
  },
}))
function key(a: Pick<EfAccount, 'roleId' | 'serverId'>) {
  return JSON.stringify([a.serverId ?? '', a.roleId])
}
function pending() {
  createMessage({ text: '功能开发中', type: 'info', duration: 2000 })
}
function saveNote(target: EfAccount, note: string | null) {
  const account = accounts.value.find((a) => key(a) === key(target))
  if (account) account.note = note
}

async function afterDelete(target: EfAccount) {
  const removed = key(target)
  accounts.value = accounts.value.filter((a) => key(a) !== removed)
  names.value.delete(removed)
  pats.value = pats.value.filter((p) => !isEfProfilePat(p, target))
  if (selected.value && key(selected.value) === removed) selected.value = undefined
  const query = archiveQuery.value
  if (query.roleId === target.roleId && query.serverId === target.serverId) {
    void router.replace({
      query: { ...query, roleId: undefined, serverId: undefined },
      hash: route.hash,
    })
  }
  await Promise.all([loadAccounts(), loadPats()])
  selected.value ??= accounts.value[0]
}

async function loadAccounts() {
  loading.value = true
  failed.value = false
  try {
    accounts.value = await listEfAccounts()
    const current = selected.value
    const { roleId, serverId } = archiveQuery.value
    selected.value =
      (current && accounts.value.find((a) => key(a) === key(current))) ??
      (roleId
        ? accounts.value.find((a) => a.roleId === roleId && a.serverId === serverId)
        : accounts.value[0])
  } catch {
    failed.value = !accounts.value.length
  } finally {
    loading.value = false
  }
}
const reload = ref(0)
watch([selected, reload], async ([account], _, onCleanup) => {
  let stale = false
  onCleanup(() => {
    stale = true
  })
  detailFailed.value = false
  if (!account) {
    loadingDetail.value = false
    detail.value = null
    return
  }
  if (detail.value && key(detail.value) !== key(account)) detail.value = null
  loadingDetail.value = account.playerDataImported !== false
  try {
    const data = await loadEfProfileData(account)
    if (stale) return
    detail.value = data
    const name = data?.playerData?.base?.name?.trim()
    if (name) names.value.set(key(account), name)
  } catch {
    if (!stale && !detail.value) detailFailed.value = true
  } finally {
    if (!stale) loadingDetail.value = false
  }
})
let patRequest = 0
async function loadPats() {
  const request = ++patRequest
  patStatus.value = 'loading'
  try {
    const { data } = await listPats()
    if (request !== patRequest) return
    if (!Array.isArray(data)) throw Error('Token 列表格式错误')
    pats.value = data
    patStatus.value = 'ready'
  } catch {
    if (request === patRequest) patStatus.value = 'error'
  }
}
function activeToken(mode: Mode) {
  const account = selected.value
  if (!account?.roleId) return
  return pats.value.find(
    (p) =>
      p.expiresInSeconds > 0 &&
      matchesGamePat(p, `endfield-data.${mode}`, {
        game_uid: account.roleId,
        server_id: account.serverId,
      }),
  )
}
async function generate(mode: Mode) {
  const account = selected.value
  if (!account?.roleId || generating.value || patStatus.value !== 'ready') return
  if (activeToken(mode)) return
  generating.value = mode
  try {
    await issuePat({
      name: `终末地-${account.roleId}-${account.serverId || '默认'}-${mode === 'read' ? '读' : '写'}token`.slice(
        0,
        50,
      ),
      expiresIn: 180 * 86400,
      scope: `endfield-data.${mode}`,
      payload: { game_uid: account.roleId, server_id: account.serverId ?? '', game_name: '终末地' },
    })
  } catch {
    // 请求层已提示；响应丢失时也要核对签发结果。
  } finally {
    await loadPats()
    generating.value = null
  }
}
if (loggedIn.value) {
  void loadAccounts()
  void loadPats()
}
</script>
<template>
  <main class="common-data-page">
    <GameDataHeader game="endfield" title-id="endfield-game-data-title" />
    <GameArchiveLogin v-if="!loggedIn" />
    <template v-else>
      <section class="operator-editor-section" aria-labelledby="ef-archives">
        <div class="operator-section-heading">
          <h2 id="ef-archives">游戏档案</h2>
          <span v-if="!loading && !failed" class="operator-editor-summary"
            >{{ accounts.length }} 份</span
          >
        </div>
        <p
          v-if="!loading && !failed && archiveQuery.roleId && !selected"
          role="alert"
        >
          未找到刚导入的档案，请核对档案列表。
        </p>
        <div v-if="loading" role="status" class="operator-editor-empty operator-editor-shell">
          <v-progress-circular indeterminate size="24" />正在读取游戏档案…
        </div>
        <div v-else-if="failed" class="operator-editor-empty operator-editor-shell" role="alert">
          游戏档案读取失败<button class="operator-import-button" @click="loadAccounts">重试</button>
        </div>
        <div v-else-if="!accounts.length" class="operator-first-import">
          <RouterLink :to="sklandImport" class="operator-import-button"
            ><img :src="sklandIcon" alt="" width="18" />森空岛导入</RouterLink
          >
          <button class="operator-import-button" @click="pending">
            <v-icon icon="mdi-code-braces" size="18" />JSON 导入
          </button>
          <button class="operator-import-button" @click="pending">
            <v-icon icon="mdi-plus" size="18" />手动创建档案
          </button>
        </div>
        <div v-else class="operator-account-grid">
          <GameArchiveCard
            v-for="a in accounts"
            :key="key(a)"
            :selected="selected === a"
            :uid="a.roleId"
            :title-text="a.nickName?.trim() || names.get(key(a)) || a.roleId"
            :server="a.serverName?.trim() || `服务器 ${a.serverId || '未指定'}`"
            :skland="a.source === 'skland'"
            :note="a.note"
            :updated="a.updateTime"
            @click="selected = a"
          />
          <v-menu location="bottom start" :offset="8" :min-width="0"
            ><template #activator="{ props }"
              ><button
                v-bind="props"
                class="operator-account-card operator-account-card-add"
                aria-label="添加游戏档案"
              >
                <v-icon icon="mdi-plus" size="34" /></button
            ></template>
            <div class="operator-account-import-menu" role="menu">
              <p class="operator-account-import-menu-title">添加游戏档案</p>
              <RouterLink role="menuitem" class="operator-account-import-option" :to="sklandImport"
                >通过森空岛导入</RouterLink
              >
              <button role="menuitem" class="operator-account-import-option" @click="pending">
                通过 JSON 导入</button
              ><button role="menuitem" class="operator-account-import-option" @click="pending">
                手动创建游戏档案
              </button>
            </div></v-menu
          >
        </div>
        <div v-if="selected" class="operator-account-action-bar" aria-label="档案操作">
          <GameArchiveTokens
            endfield
            :pat-status="patStatus"
            :active-read-token="activeToken('read')"
            :active-write-token="activeToken('write')"
            :generating-game-data-token="generating"
            @retry="loadPats"
            @generate="generate"
          />
          <div class="operator-account-action-group operator-account-action-group-stacked">
            <div class="operator-account-action-row">
              <span class="operator-account-action-label">更新数据</span>
              <div class="operator-account-action-options">
                <RouterLink class="operator-import-button" :to="sklandUpdate"
                  ><img :src="sklandIcon" width="18" alt="" />森空岛更新</RouterLink
                >
                <button class="operator-import-button" @click="pending">
                  <v-icon icon="mdi-code-braces" size="18" />JSON 更新
                </button>
              </div>
            </div>
            <div class="operator-account-action-row">
              <span class="operator-account-action-label">档案备注</span>
              <div class="operator-account-action-options">
                <span class="operator-note-text">{{ selected.note }}</span
                ><button
                  class="operator-account-action operator-account-action-link"
                  @click="profileDialog?.open('note', selected)"
                >
                  <v-icon icon="mdi-pencil-outline" size="15" />{{
                    selected.note ? '编辑备注' : '添加备注'
                  }}
                </button>
              </div>
            </div>
            <div class="operator-account-action-row">
              <button
                class="operator-account-action operator-account-action-danger"
                :disabled="!!generating"
                @click="profileDialog?.open('delete', selected)"
              >
                删除游戏档案
              </button>
            </div>
          </div>
        </div>
      </section>
      <div v-if="loadingDetail" class="operator-editor-empty operator-editor-shell" role="status">
        正在读取管理员数据…
      </div>
      <div
        v-else-if="detailFailed"
        class="operator-editor-empty operator-editor-shell"
        role="alert"
      >
        管理员数据读取失败<button class="operator-import-button" @click="reload++">重试</button>
      </div>
      <EndfieldCardDetail
        v-else-if="detail?.playerData"
        :key="key(detail)"
        :detail="detail.playerData"
        @edit="pending"
      />
      <div v-else-if="selected" class="operator-editor-empty operator-editor-shell">
        暂无管理员数据<RouterLink class="operator-import-button" :to="sklandUpdate"
          >森空岛更新</RouterLink
        >
      </div>
    </template>
    <EndfieldProfileDialog ref="profileDialog" @saved="saveNote" @deleted="afterDelete" />
  </main>
</template>
