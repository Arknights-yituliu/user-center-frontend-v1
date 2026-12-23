<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import SecondaryPageHeader from '../components/SecondaryPageHeader.vue'
import GameArchiveLogin from '../components/GameArchiveLogin.vue'
import OAuthGrants from './account/oauth-grants.vue'
import '../assets/css/game-archives.css'
import { getTclToken } from '../api/user-center/request'
import {
  endfieldAccessHint,
  issuePat,
  listPats,
  matchesGamePat,
  resetPat,
  revokePat,
  type PatPayload,
  type PatIssueVO,
  type PatVO,
} from '../api/user-center/pat-api'
import { listAkAccounts, type AkAccountVO } from '../api/user-center/ak-account-api'
import { listEfAccounts, type EfAccount } from '../api/user-center/ef-account-api'
import arknightsIcon from '../assets/ak.webp'
import endfieldIcon from '../assets/ef.webp'
import { createMessage } from '../utils/message'
import { copyText } from '../utils/copy-text'
import { maskTokenMiddle } from '../utils/token-display'
import { targetKey } from '../types/skland-import'

type CommonTokenScope = 'read' | 'write'

/** 游戏项目：只保留与令牌相关的静态配置（名称 + 各档 scope 标识） */
type CommonProject = {
  id: string
  name: string
  /** 各档签发的 scope 标识：读 / 写 */
  scopeCodes: Record<CommonTokenScope, string>
}

/** 一条已签发的 PAT，归到某个游戏账号卡片下（由后端 PAT 列表派生，不在前端伪造） */
type CommonTokenConnection = {
  /** PAT 记录主键，撤销按它定位 */
  id: number
  scope: CommonTokenScope
  /** 令牌明文（后端全链路明文，列表可回看） */
  token: string
  /** 签发时填写的自定义名称 */
  name: string
  /** 该档对应的后端 OAuth scope 标识 */
  scopeCode: string
  /** 该令牌实际携带的权限范围（逗号分隔，可能包含多条 scope） */
  scopes: string
  /** 剩余有效期（秒），小于等于 0 即已过期 */
  expiresInSeconds: number
}

/** 一张存档卡片：一个游戏账号 + 它名下的读 / 写令牌 */
type CommonAccount = {
  /** 稳定键：项目 + 账号标识 */
  id: string
  project: CommonProject
  icon: string
  title: string
  subtitle: string
  nickName?: string
  channelName?: string
  /** PAT payload 绑定的游戏账号 UID，用来把后端令牌认领回卡片 */
  gameUid: string
  /** 终末地服务器 ID，与角色 UID 一起定位账号 */
  serverId?: string
  /** 账号来源 */
  source: string
  tokenConnections: CommonTokenConnection[]
}

/** 通用数据的授权粒度只有读、写两档 */
const commonTokenScopes: CommonTokenScope[] = ['read', 'write']

const commonTokenMeta: Record<CommonTokenScope, { label: string; buttonLabel: string }> = {
  read: {
    label: '读token',
    buttonLabel: '生成读token',
  },
  write: {
    label: '写token',
    buttonLabel: '生成写token',
  },
}

/** 默认有效期 180 天 */
const DEFAULT_TOKEN_EXPIRY = 180 * 86400

/** 两个游戏项目的静态配置：令牌按 payload 绑到具体账号，这里只保留名称与 scope 映射 */
const commonDataProjects: CommonProject[] = [
  {
    id: 'arknights',
    name: '明日方舟',
    scopeCodes: { read: 'arknights-data.read', write: 'arknights-data.write' },
  },
  {
    id: 'endfield',
    name: '明日方舟：终末地',
    scopeCodes: { read: 'endfield-data.read', write: 'endfield-data.write' },
  },
]

/** 当前展开明文的令牌：按记录 id 定位，避免同一档多条记录（含过期）互相影响 */
const visibleTokenId = ref<number | null>(null)
const isLoggedIn = ref(Boolean(getTclToken()))
const tokenStatus = ref<'loading' | 'ready' | 'failed'>('loading')
const accountsLoading = ref(true)
const accountErrors = ref<string[]>([])
const notice = ref('')
const pending = ref<{
  action: '重置' | '撤销'
  account: CommonAccount
  connection: CommonTokenConnection
} | null>(null)
const busy = ref(false)
const canManage = computed(() => isLoggedIn.value && tokenStatus.value === 'ready' && !busy.value)
/** 仅显示未过期令牌，默认开启；关闭后连过期记录一起展示 */
const onlyUnexpired = ref(true)

/** 后端 PAT 原始列表：卡片上的令牌全部由它派生，不在前端伪造 */
const pats = ref<PatVO[]>([])
const revokeTarget = ref<PatVO | null>(null)
/** 账号本身（不含令牌），由两个游戏账号接口拉取 */
const accountBases = ref<CommonAccount[]>([])

/** 按游戏和账号匹配令牌，读令牌还需符合游戏数据接口的定位条件。 */
const accountCards = computed<CommonAccount[]>(() =>
  accountBases.value.map((account) => ({
    ...account,
    tokenConnections: toConnections(account, pats.value),
  })),
)

const otherPats = computed(() => {
  const displayed = new Set(accountCards.value.flatMap(a => a.tokenConnections.map(c => c.id)))
  return pats.value.filter(p => !displayed.has(p.id) && (!onlyUnexpired.value || p.expiresInSeconds > 0))
})

async function revokeOtherPat() {
  const record = revokeTarget.value
  if (!record || !canManage.value || !Number.isSafeInteger(record.id) || !otherPats.value.includes(record)) return
  busy.value = true
  visibleTokenId.value = null
  notice.value = ''
  try {
    await revokePat(record.id)
  } catch {
    notice.value = '无法确认撤销结果，请核对 PAT 列表。'
  } finally {
    await loadPats()
    revokeTarget.value = null
    busy.value = false
  }
  if (tokenStatus.value === 'ready' && !pats.value.some(p => p.id === record.id && p.expiresInSeconds > 0)) {
    notice.value = ''
    createMessage({ text: 'PAT 已撤销', type: 'success' })
  } else {
    notice.value = '无法确认撤销结果，请核对 PAT 列表。'
    createMessage({ text: notice.value, type: 'warning' })
  }
}

const groups = computed(() =>
  commonDataProjects.map((project) => ({
    ...project,
    icon: project.id === 'arknights' ? arknightsIcon : endfieldIcon,
    accounts: accountCards.value.filter((account) => account.project.id === project.id),
  })),
)

/** 同角色不同服务器、不同游戏的相同 UID 均不能混用令牌。 */
function matchesPatAccount(
  pat: PatIssueVO,
  account: CommonAccount,
  scope: CommonTokenScope,
): boolean {
  return matchesGamePat(pat, account.project.scopeCodes[scope], buildPayload(account))
}

/** 把同一账号名下的令牌摊平成读 / 写两档（一条令牌只挂一档，避免重复展示） */
function toConnections(account: CommonAccount, records: PatVO[]): CommonTokenConnection[] {
  const connections: CommonTokenConnection[] = []
  const seen = new Set<number>()
  for (const scope of commonTokenScopes) {
    const scopeCode = account.project.scopeCodes[scope]
    const matched = records.filter(
      (record) =>
        !seen.has(record.id) &&
        matchesPatAccount(record, account, scope),
    )
    const ordered = [
      ...matched.filter((record) => record.expiresInSeconds > 0),
      ...matched.filter((record) => record.expiresInSeconds <= 0),
    ]
    for (const record of ordered) {
      seen.add(record.id)
      connections.push({
        id: record.id,
        scope,
        token: record.token,
        name: record.name,
        scopeCode,
        scopes: record.scope,
        expiresInSeconds: record.expiresInSeconds,
      })
    }
  }
  return connections
}

/** 取某档当前仍有效的令牌（已过期的视为没有，可重新生成） */
function findActiveConnection(
  account: CommonAccount,
  scope: CommonTokenScope,
): CommonTokenConnection | undefined {
  return account.tokenConnections.find(
    (connection) => connection.scope === scope && connection.expiresInSeconds > 0,
  )
}

/** 某档是否已有仍有效的令牌 */
function hasCommonToken(account: CommonAccount, scope: CommonTokenScope): boolean {
  return Boolean(findActiveConnection(account, scope))
}

/** 按筛选条件返回要展示的令牌列表（默认只显示未过期的） */
function visibleConnections(account: CommonAccount): CommonTokenConnection[] {
  return onlyUnexpired.value
    ? account.tokenConnections.filter((connection) => connection.expiresInSeconds > 0)
    : account.tokenConnections
}

/** 拆分逗号分隔的 scope 字符串 */
function splitScopes(scope: string): string[] {
  return scope
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

/** scope 标识 → 中文说明（与后端「可选权限」目录一致，未收录的标识原样展示） */
const scopeLabels: Record<string, string> = {
  'user.read': '用户信息（读）',
  'user.profile': '用户资料（读写）',
  'config.read': '用户配置（读）',
  'config.write': '用户配置（写）',
  'gama-data.read': '全部游戏数据（读）',
  'gama-data.write': '全部游戏数据（写）',
  'arknights-data.read': '明日方舟数据（读）',
  'arknights-data.write': '明日方舟数据（写）',
  'endfield-data.read': '终末地数据（读）',
  'endfield-data.write': '终末地数据（写）',
  all: '全部权限',
}

/** 把令牌携带的 scope 串转成可读文案 */
function scopeLabel(scope: string): string {
  return splitScopes(scope)
    .map((code) => scopeLabels[code] || code)
    .join('、')
}

/**
 * 组装账号卡片（不含令牌）：令牌由 PAT 列表反查，这里只负责「有哪些账号」
 *
 * 个人存档的 akUid 即完整存档 UID，也是令牌绑定的 game_uid。
 */
function buildAccounts(akAccounts: AkAccountVO[], efAccounts: EfAccount[]): CommonAccount[] {
  const arknightsProject = commonDataProjects.find((project) => project.id === 'arknights')
  const endfieldProject = commonDataProjects.find((project) => project.id === 'endfield')
  if (!arknightsProject || !endfieldProject) return []

  return [
    ...akAccounts.map((account) => {
      const source = account.source
      return {
        id: `arknights:${source}:${account.akUid}`,
        project: arknightsProject,
        icon: arknightsIcon,
        title: account.akUid,
        nickName: account.nickName?.trim(),
        channelName: account.channelName?.trim(),
        subtitle: source === 'skland' ? '森空岛数据同步' : '个人存档',
        gameUid: account.akUid,
        source,
        tokenConnections: [],
      }
    }),
    ...efAccounts.map((account) => ({
      id: targetKey('endfield', [account.serverId, account.roleId]),
      project: endfieldProject,
      icon: endfieldIcon,
      title: account.roleId,
      subtitle: `服务器 ${account.serverId || '未指定'}`,
      gameUid: account.roleId,
      serverId: account.serverId,
      source: 'skland' as const,
      tokenConnections: [],
    })),
  ]
}

async function loadAccounts(): Promise<void> {
  if (!isLoggedIn.value) return
  accountsLoading.value = true
  try {
    const [ak, ef] = await Promise.allSettled([listAkAccounts(), listEfAccounts()])
    if ([ak, ef].some(result => result.status === 'rejected' &&
      [80001, 80002].includes(result.reason?.code)) && accountBases.value.length) return
    const akList = ak.status === 'fulfilled' ? ak.value.data : null
    const efList = ef.status === 'fulfilled' ? ef.value : null
    accountErrors.value = []
    if (!Array.isArray(akList)) accountErrors.value.push('arknights')
    if (!Array.isArray(efList)) accountErrors.value.push('endfield')
    accountBases.value = buildAccounts(
      Array.isArray(akList) ? akList : [],
      Array.isArray(efList) ? efList : [],
    )
  } finally {
    accountsLoading.value = false
  }
}

/** 拉取我的 PAT 列表，卡片上的令牌由 computed 按 payload 归位 */
async function loadPats(): Promise<void> {
  if (!isLoggedIn.value) return
  tokenStatus.value = 'loading'
  try {
    const response = await listPats()
    if (!Array.isArray(response.data)) throw new Error('Token 列表格式异常')
    pats.value = response.data
    tokenStatus.value = 'ready'
  } catch {
    tokenStatus.value = 'failed'
  }
}

/** 令牌名称要能区分账号，且后端限制 50 字符 */
function tokenName(account: CommonAccount, scope: CommonTokenScope): string {
  const label = `${account.project.name}-${account.title}-${commonTokenMeta[scope].label}`
  return label.length > 50 ? label.slice(0, 50) : label
}

/** 签发时沿用账号来源，终末地同时写入服务器 ID。 */
function buildPayload(account: CommonAccount): PatPayload {
  return {
    game_uid: account.gameUid,
    game_name: account.project.name,
    ...(account.project.id === 'endfield' ? { server_id: account.serverId || '' } : {}),
    source: account.source,
  }
}

async function generateCommonToken(account: CommonAccount, scope: CommonTokenScope): Promise<void> {
  if (!canManage.value || hasCommonToken(account, scope)) return
  busy.value = true
  notice.value = ''
  try {
    const response = await issuePat({
      expiresIn: DEFAULT_TOKEN_EXPIRY,
      name: tokenName(account, scope),
      scope: account.project.scopeCodes[scope],
      payload: buildPayload(account),
    })
    await loadPats()
    visibleTokenId.value = response.data?.id ?? null
    createMessage({
      text: `${account.title}${commonTokenMeta[scope].label}已生成`,
      type: 'success',
    })
  } catch {
    // 业务错误（scope 超范围、payload 不合法等）由 tclRequest 统一提示
  } finally {
    busy.value = false
  }
}

function requestAction(
  action: '重置' | '撤销',
  account: CommonAccount,
  connection: CommonTokenConnection,
) {
  if (!canManage.value) return
  if (action === '重置' && connection.scopes.trim() !== connection.scopeCode) {
    createMessage({ text: '通用或多权限 Token 暂不支持快捷重置，原 Token 未变更', type: 'warning' })
    return
  }
  pending.value = { action, account, connection }
}

async function confirmAction() {
  if (!canManage.value || !pending.value) return
  const { action, connection, account } = pending.value
  const original = pats.value.find((record) => record.id === connection.id)
  pending.value = null
  if (
    !original ||
    !Number.isSafeInteger(original.id) ||
    original.scope !== connection.scopes ||
    !matchesPatAccount(original, account, connection.scope)
  )
    return
  busy.value = true
  notice.value = ''
  let replacement: number | undefined
  try {
    if (action === '重置') {
      if (original.scope.trim() !== connection.scopeCode || original.expiresInSeconds <= 0) return
      const { data } = await resetPat(original.id)
      if (
        !Number.isSafeInteger(data?.id) ||
        pats.value.some((p) => p.id === data.id) ||
        !data.token ||
        data.token === original.token ||
        data.scope?.trim() !== original.scope.trim() ||
        !matchesPatAccount(data, account, connection.scope)
      ) {
        notice.value = '重置响应异常，请核对刷新后的 Token 列表。'
        await loadPats()
        return
      }
      replacement = data.id
    } else {
      await revokePat(original.id)
    }
    visibleTokenId.value = replacement ?? null
    await loadPats()
    if (
      tokenStatus.value !== 'ready' ||
      pats.value.some((p) => p.id === original.id && p.expiresInSeconds > 0)
    ) {
      notice.value = '无法确认原 Token 已失效，请刷新列表核对。'
      return
    }
    if (
      replacement !== undefined &&
      !pats.value.some((p) => p.id === replacement && p.expiresInSeconds > 0)
    ) {
      notice.value = '列表中未找到有效的新 Token，请刷新核对。'
      return
    }
    createMessage({ text: `Token 已${action}`, type: 'success' })
  } catch (error) {
    visibleTokenId.value = null
    if (action === '重置') {
      notice.value = (error as { code?: number })?.code === 90019
        ? '原 Token 已失效或不可重置，请核对列表。'
        : '未能确认重置结果，请先核对 Token 列表，避免重复操作。'
    } else {
      notice.value = '无法确认 Token 是否已撤销，请核对列表。'
    }
    await loadPats()
  } finally {
    busy.value = false
  }
}

/** 复制令牌明文 */
async function copyCommonToken(connection: { token: string }): Promise<void> {
  try {
    await copyText(connection.token)
    createMessage({
      text: 'Token 已复制',
      type: 'success',
    })
  } catch {
    createMessage({ text: '复制失败，请显示 Token 后手动复制。', type: 'warning' })
  }
}

/** 脱敏展示令牌：保留头部与尾部便于辨认 */
function maskedCommonToken(connection: CommonTokenConnection): string {
  return maskTokenMiddle(connection.token)
}

/** 剩余有效期文案：超过 1 年一律显示「长期」 */
function remainingText(seconds: number): string {
  if (seconds <= 0) return '已过期'
  if (seconds > 365 * 86400) return '长期'
  if (seconds >= 86400) return `剩余 ${Math.floor(seconds / 86400)} 天`
  if (seconds >= 3600) return `剩余 ${Math.floor(seconds / 3600)} 小时`
  return `剩余 ${Math.max(1, Math.floor(seconds / 60))} 分钟`
}

/** 切换某条令牌明文的显示 / 隐藏 */
function toggleTokenVisibility(connection: { id: number }): void {
  visibleTokenId.value = isTokenVisible(connection) ? null : connection.id
}

/** 是否展示某条令牌的明文 */
function isTokenVisible(connection: { id: number }): boolean {
  return visibleTokenId.value === connection.id
}

function projectNameStyle(name: string): Record<string, string> {
  return { '--project-name-length': String(Array.from(name).length) }
}

onMounted(() => {
  void loadAccounts()
  void loadPats()
})
</script>

<template>
  <main class="projects-page">
    <SecondaryPageHeader
      title-id="projects-title"
      kicker="PROJECTS"
      title-a="Token/授权管理"
      description="管理各个工具对数据的访问"
    >
      <template #visual>
        <div class="projects-header-texture" aria-hidden="true">
          <span class="projects-texture-route projects-texture-route-primary"></span>
          <span class="projects-texture-route projects-texture-route-secondary"></span>
          <span class="projects-texture-route projects-texture-route-cross"></span>
          <span class="projects-texture-node projects-texture-node-origin"></span>
          <span class="projects-texture-node projects-texture-node-oauth"></span>
          <span class="projects-texture-node projects-texture-node-token"></span>
          <span class="projects-texture-node projects-texture-node-cache"></span>
        </div>
      </template>
    </SecondaryPageHeader>

    <GameArchiveLogin v-if="!isLoggedIn">登录后管理 Token</GameArchiveLogin>
    <template v-else>
      <div class="project-section-title-row">
        <label class="token-filter">
          <input v-model="onlyUnexpired" type="checkbox" />
          仅显示未过期
        </label>
        <a class="project-visit-button" href="#grants">已授权应用</a>
        <a class="project-visit-button" href="#other-pats">其他 PAT</a>
        <RouterLink class="project-visit-button" to="/projects/pat">
          <v-icon icon="mdi-key-plus" size="16" />签发 PAT
          <v-icon icon="mdi-arrow-top-right" size="16" />
        </RouterLink>
      </div>
      <p class="mt-2 text-body-2">同一档案的相同单项权限目前共用签发名额。</p>
      <v-alert v-if="notice" class="mt-4" type="warning" variant="tonal">{{ notice }}</v-alert>
      <div v-if="tokenStatus === 'failed'" class="content-empty" role="alert">
        Token 列表加载失败
        <button class="secondary-button" :disabled="busy" @click="loadPats">重新加载</button>
      </div>
      <div v-if="accountsLoading" class="content-empty">正在加载档案…</div>
      <template v-else>
        <section
          v-for="group in groups"
          :key="group.id"
          class="project-section"
          :aria-label="group.name"
        >
          <div class="project-section-title-row">
            <img :src="group.icon" width="28" height="28" alt="" />
            <h2 class="project-section-title">{{ group.name }}</h2>
            <small v-if="!accountErrors.includes(group.id)"
              >{{ group.accounts.length }} 份档案</small
            >
            <RouterLink
              v-if="group.accounts.length"
              class="project-visit-button"
              :to="`/gamedata/${group.id}`"
              >管理游戏数据</RouterLink
            >
          </div>
          <p v-if="group.id === 'endfield' && group.accounts.length" class="mt-2">
            {{ endfieldAccessHint('endfield-data.read,endfield-data.write', true) }}
          </p>
          <div v-if="accountErrors.includes(group.id)" class="content-empty">
            档案加载失败，请刷新页面
          </div>
          <div v-else-if="!group.accounts.length" class="content-empty archive-empty">
            <span>暂无档案</span>
            <RouterLink class="project-visit-button" :to="`/gamedata/${group.id}`"
              >管理游戏数据</RouterLink
            >
            <RouterLink class="project-visit-button" to="/gamedata-import">数据导入</RouterLink>
          </div>
          <div v-else class="project-grid">
            <article
              v-for="account in group.accounts"
              :key="account.id"
              class="project-card project-card-token project-card-common"
              :class="{ 'project-card-arknights': account.project.id === 'arknights' }"
            >
              <div class="project-sidebar">
                <div class="project-info">
                  <div class="project-identity">
                    <div class="project-game">
                      <div class="project-icon">
                        <img
                          class="project-icon-image"
                          :src="account.icon"
                          alt=""
                          width="56"
                          height="56"
                          aria-hidden="true"
                        />
                      </div>
                      <span v-if="account.project.id === 'arknights'">{{
                        account.project.name
                      }}</span>
                    </div>
                    <div
                      v-if="account.project.id === 'arknights'"
                      class="arknights-account-heading"
                    >
                      <h2>
                        UID {{ account.title
                        }}<template v-if="account.channelName">
                          · {{ account.channelName }}</template
                        >
                      </h2>
                      <span>{{ account.nickName || 'no data' }}</span>
                      <span>{{ account.subtitle }}</span>
                    </div>
                    <div
                      v-else
                      class="project-identity-copy"
                      :style="projectNameStyle(account.title)"
                    >
                      <p>{{ account.project.name }} · UID</p>
                      <h2>{{ account.title }}</h2>
                      <span class="project-identity-subtitle">{{ account.subtitle }}</span>
                    </div>
                  </div>
                </div>

                <div class="project-actions">
                  <div class="common-token-group">
                    <button
                      v-for="scope in commonTokenScopes"
                      v-show="!hasCommonToken(account, scope)"
                      :key="scope"
                      class="primary-button"
                      type="button"
                      :disabled="!canManage"
                      @click="generateCommonToken(account, scope)"
                    >
                      <v-icon icon="mdi-key-plus" size="16"></v-icon>
                      {{ commonTokenMeta[scope].buttonLabel }}
                    </button>
                  </div>
                </div>
              </div>

              <div class="project-content">
                <div v-if="tokenStatus === 'loading'" class="content-empty">
                  <span>正在加载…</span>
                </div>
                <div v-else-if="tokenStatus === 'failed'" class="content-empty">
                  <span>Token 列表不可用</span>
                </div>
                <div v-else-if="!visibleConnections(account).length" class="content-empty">
                  <span v-if="account.tokenConnections.length">
                    暂无未过期的 Token（已隐藏过期记录）
                  </span>
                  <span v-else>暂无已生成的 Token</span>
                </div>
                <div v-else class="content-list">
                  <div
                    v-for="connection in visibleConnections(account)"
                    :key="connection.id"
                    class="content-item content-item-token"
                    :class="{ 'content-item-expired': connection.expiresInSeconds <= 0 }"
                  >
                    <div class="content-item-main">
                      <v-icon
                        class="content-item-icon"
                        :icon="
                          connection.expiresInSeconds > 0
                            ? 'mdi-key-chain-variant'
                            : 'mdi-key-outline'
                        "
                        size="18"
                      ></v-icon>
                      <div class="content-item-copy">
                        <span class="content-item-name" :title="connection.name">
                          {{ connection.name || commonTokenMeta[connection.scope].label }}
                        </span>
                        <span class="content-item-meta" :title="connection.scopes">
                          {{ scopeLabel(connection.scopes) }} ·
                          {{ remainingText(connection.expiresInSeconds) }}
                        </span>
                        <code>
                          {{
                            isTokenVisible(connection)
                              ? connection.token
                              : maskedCommonToken(connection)
                          }}
                        </code>
                      </div>
                    </div>
                    <div class="content-item-actions">
                      <button
                        class="icon-button"
                        type="button"
                        :aria-label="isTokenVisible(connection) ? '隐藏 Token' : '显示 Token'"
                        :title="isTokenVisible(connection) ? '隐藏 Token' : '显示 Token'"
                        @click="toggleTokenVisibility(connection)"
                      >
                        <v-icon
                          :icon="
                            isTokenVisible(connection) ? 'mdi-eye-off-outline' : 'mdi-eye-outline'
                          "
                          size="16"
                        ></v-icon>
                      </button>
                      <button
                        v-if="connection.expiresInSeconds > 0"
                        class="icon-button"
                        type="button"
                        aria-label="复制 Token"
                        title="复制 Token"
                        @click="copyCommonToken(connection)"
                      >
                        <v-icon icon="mdi-content-copy" size="16"></v-icon>
                      </button>
                      <button
                        v-if="connection.expiresInSeconds > 0"
                        class="icon-button"
                        type="button"
                        aria-label="重置 Token"
                        title="重置 Token"
                        :disabled="!canManage"
                        @click="requestAction('重置', account, connection)"
                      >
                        <v-icon icon="mdi-autorenew" size="16"></v-icon>
                      </button>
                      <button
                        class="icon-button icon-button-danger"
                        type="button"
                        aria-label="撤销 Token"
                        title="撤销 Token"
                        :disabled="!canManage"
                        @click="requestAction('撤销', account, connection)"
                      >
                        <v-icon icon="mdi-key-remove" size="16"></v-icon>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>
        </section>
      </template>
      <section id="grants" class="management-section">
        <h2>已授权应用</h2>
        <OAuthGrants embedded />
      </section>
      <section id="other-pats" class="management-section">
        <h2>{{ accountErrors.length ? '未归入档案的 PAT' : '其他 PAT' }}</h2>
        <p v-if="accountsLoading || tokenStatus === 'loading'" role="status">正在读取…</p>
        <p v-else-if="tokenStatus === 'failed'" role="alert">PAT 列表加载失败</p>
        <template v-else>
          <p v-if="accountErrors.length">部分档案未加载，对应 Token 暂列于此。</p>
          <p v-if="!otherPats.length" class="content-empty">{{ onlyUnexpired ? '暂无其他有效 PAT' : '暂无其他 PAT' }}</p>
          <article v-for="pat in otherPats" :key="pat.id" class="pat-row">
            <div>
              <strong>{{ pat.name || '未命名 PAT' }}</strong> · #{{ pat.id }}
              <p>{{ scopeLabel(pat.scope) }} · {{ remainingText(pat.expiresInSeconds) }}</p>
              <p v-if="pat.payload?.game_uid">{{ pat.payload.game_name }} UID {{ pat.payload.game_uid }}<span v-if="pat.payload.server_id"> · 服务器 {{ pat.payload.server_id }}</span></p>
              <code v-if="pat.token">{{ isTokenVisible(pat) ? pat.token : maskTokenMiddle(pat.token) }}</code>
            </div>
            <div class="content-item-actions">
              <button v-if="pat.token" class="icon-button" :aria-label="`${isTokenVisible(pat) ? '隐藏' : '显示'} PAT #${pat.id}`" :title="isTokenVisible(pat) ? '隐藏 PAT' : '显示 PAT'" @click="toggleTokenVisibility(pat)">
                <v-icon :icon="isTokenVisible(pat) ? 'mdi-eye-off-outline' : 'mdi-eye-outline'" size="17" />
              </button>
              <button v-if="pat.token && pat.expiresInSeconds > 0" class="icon-button" title="复制 PAT" :aria-label="`复制 PAT #${pat.id}`" @click="copyCommonToken(pat)"><v-icon icon="mdi-content-copy" size="16" /></button>
              <button v-if="pat.expiresInSeconds > 0" class="icon-button icon-button-danger" title="撤销 PAT" :aria-label="`撤销 PAT #${pat.id}`" :disabled="!canManage" @click="revokeTarget = pat"><v-icon icon="mdi-key-remove" size="16" /></button>
            </div>
          </article>
        </template>
      </section>
      <v-dialog :model-value="!!revokeTarget" :persistent="busy" max-width="460" @update:model-value="!busy && (revokeTarget = null)">
        <v-card v-if="revokeTarget" class="token-confirm">
          <v-card-title>撤销 PAT？</v-card-title>
          <v-card-text>
            <p>{{ revokeTarget.name }} · #{{ revokeTarget.id }}</p>
            <p>{{ scopeLabel(revokeTarget.scope) }}</p>
            <p class="mt-4">所有使用此 PAT 的工具都将失去访问权限。此操作无法撤回。</p>
          </v-card-text>
          <v-card-actions>
            <v-btn :disabled="busy" @click="revokeTarget = null">取消</v-btn>
            <v-btn color="error" :loading="busy" @click="revokeOtherPat">确认撤销</v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
      <v-dialog :model-value="!!pending" max-width="460" @update:model-value="pending = null">
        <v-card v-if="pending" class="token-confirm">
          <v-card-title>{{ pending.action }} Token？</v-card-title>
          <v-card-text>
            <p>
              {{ pending.account.project.name }} · UID {{ pending.account.gameUid }} ·
              {{ pending.account.subtitle }}
            </p>
            <p>{{ pending.connection.name }} · {{ maskedCommonToken(pending.connection) }}</p>
            <p>权限：{{ scopeLabel(pending.connection.scopes) }}</p>
            <p v-if="pending.action === '重置'" class="mt-4">
              新 Token 从重置时起沿用原签发时长。重置成功后原 Token 立即失效，请同步更新使用它的工具。
            </p>
            <p v-else class="mt-4">
              撤销后，所有使用此 Token 的工具将失去上述权限。此操作无法撤回。
            </p>
          </v-card-text>
          <v-card-actions>
            <v-btn @click="pending = null">取消</v-btn>
            <v-btn color="error" :disabled="!canManage" @click="confirmAction"
              >确认{{ pending.action }}</v-btn
            >
          </v-card-actions>
        </v-card>
      </v-dialog>
    </template>
  </main>
</template>

<style scoped>
.management-section { margin-top: 40px; scroll-margin-top: 90px; }
.management-section h2 { font-size: 21px; margin-bottom: 16px; }
.pat-row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; align-items: center; padding: 16px; border-top: 1px solid var(--site-line); background: var(--site-surface); overflow-wrap: anywhere; }
.pat-row > div:first-child { min-width: 0; flex: 1 1 320px; }
.pat-row p, .pat-row code { font-size: 13px; color: var(--site-muted); }
@media (max-width: 820px) {
  .projects-page :deep(.secondary-page-header-visual) { display: none; }
  .projects-page :deep(.secondary-page-header h1) { font-size: 30px; }
  .projects-page .project-section-title-row { margin-top: 24px; gap: 10px; }
  .projects-page .project-section-title-row > .project-visit-button { margin-left: 0; }
}
.token-confirm {
  overflow-wrap: anywhere;
}
.archive-empty {
  flex-wrap: wrap;
}
.project-section-title-row > .project-visit-button:first-of-type {
  margin-left: auto;
}
.projects-page {
  width: min(1120px, calc(100% - 64px));
  margin: 0 auto;
  padding: 30px 0 90px;
}

.projects-header {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-rows: auto 1fr;
  align-items: stretch;
  gap: 20px;
  min-height: clamp(280px, 34vh, 360px);
  padding: 32px 66px 36px;
  border-left: 12px solid var(--site-accent);
  background: var(--site-surface);
  box-shadow: 10px 10px 0 var(--site-pink);
}

.projects-header-top {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  min-width: 0;
}

.projects-header-copy {
  position: relative;
  z-index: 1;
  align-self: center;
}

.projects-header-texture {
  --projects-texture-grid-size: 26px;
  --projects-texture-grid-color: rgb(25 118 197 / 0.08);
  --projects-texture-line-color: rgb(25 118 197 / 0.3);
  --projects-texture-highlight-color: rgb(239 120 168 / 0.52);
  --projects-texture-node-color: var(--site-accent);
  --projects-texture-flow-duration: 6s;
  --projects-texture-scan-duration: 8s;
  position: absolute;
  z-index: 0;
  inset: 0 0 0 auto;
  width: 100%;
  overflow: hidden;
  pointer-events: none;
}

.projects-header-texture::before {
  position: absolute;
  inset: 12px 0;
  background:
    repeating-linear-gradient(
      90deg,
      transparent 0 calc(var(--projects-texture-grid-size) - 1px),
      var(--projects-texture-grid-color) calc(var(--projects-texture-grid-size) - 1px)
        var(--projects-texture-grid-size)
    ),
    repeating-linear-gradient(
      0deg,
      transparent 0 calc(var(--projects-texture-grid-size) - 1px),
      var(--projects-texture-grid-color) calc(var(--projects-texture-grid-size) - 1px)
        var(--projects-texture-grid-size)
    );
  -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 36%, #000 100%);
  mask-image: linear-gradient(90deg, transparent 0%, #000 36%, #000 100%);
  content: '';
}

.projects-header-texture::after {
  position: absolute;
  top: 12px;
  bottom: 12px;
  left: 18%;
  width: 1px;
  background: var(--projects-texture-highlight-color);
  content: '';
  animation: projects-texture-scan var(--projects-texture-scan-duration) ease-in-out infinite;
  opacity: 0;
}

.projects-texture-route {
  position: absolute;
  height: 3px;
  margin-top: -1px;
  overflow: hidden;
  transform-origin: left center;
  background: var(--projects-texture-line-color);
}

.projects-texture-route::after {
  position: absolute;
  top: -1px;
  left: 0;
  width: 38px;
  height: 3px;
  background: rgb(25 118 197 / 0.72);
  box-shadow: 0 0 6px rgb(25 118 197 / 0.28);
  content: '';
  animation: projects-texture-flow var(--projects-texture-flow-duration) linear infinite;
}

.projects-texture-route-primary {
  top: 64%;
  left: 12%;
  width: 74%;
  transform: rotate(-22deg);
}

.projects-texture-route-secondary {
  top: 31%;
  left: 27%;
  width: 65%;
  transform: rotate(24deg);
  background: var(--projects-texture-highlight-color);
}

.projects-texture-route-secondary::after {
  background: var(--projects-texture-highlight-color);
  box-shadow: 0 0 6px rgb(239 120 168 / 0.28);
  animation-delay: -1.2s;
}

.projects-texture-route-cross {
  top: 64%;
  left: 28%;
  width: 49%;
}

.projects-texture-route-cross::after {
  animation-delay: -2.2s;
}

.projects-texture-node {
  --projects-texture-node-pulse: rgb(25 118 197 / 0.1);
  position: absolute;
  width: 8px;
  height: 8px;
  border: 1px solid var(--projects-texture-node-color);
  background: var(--site-surface);
  animation: projects-texture-node-pulse var(--projects-texture-flow-duration) ease-in-out infinite;
}

.projects-texture-node-origin {
  top: 63%;
  left: 11%;
}

.projects-texture-node-oauth {
  --projects-texture-node-pulse: rgb(239 120 168 / 0.12);
  top: 27%;
  left: 87%;
  border-color: var(--projects-texture-highlight-color);
  animation-delay: -0.9s;
}

.projects-texture-node-token {
  --projects-texture-node-pulse: rgb(239 120 168 / 0.12);
  top: 72%;
  left: 76%;
  border-color: var(--site-pink);
  animation-delay: -1.7s;
}

.projects-texture-node-cache {
  --projects-texture-node-pulse: rgb(54 191 200 / 0.12);
  top: 62%;
  left: 51%;
  border-color: var(--site-green);
  animation-delay: -2.4s;
}

@keyframes projects-texture-flow {
  0% {
    opacity: 0;
    transform: translateX(-42px);
  }

  14%,
  84% {
    opacity: 0.95;
  }

  100% {
    opacity: 0;
    transform: translateX(calc(100% + 42px));
  }
}

@keyframes projects-texture-scan {
  0%,
  12% {
    left: 18%;
    opacity: 0;
  }

  28%,
  72% {
    opacity: 0.24;
  }

  88%,
  100% {
    left: 84%;
    opacity: 0;
  }
}

@keyframes projects-texture-node-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 0 transparent;
    transform: scale(1);
  }

  48% {
    box-shadow: 0 0 0 3px var(--projects-texture-node-pulse);
    transform: scale(1.06);
  }

  62% {
    box-shadow: 0 0 0 0 transparent;
    transform: scale(1);
  }
}

.projects-header h1 {
  max-width: 660px;
  margin: 0;
  color: var(--site-ink);
  font-size: clamp(42px, 5.5vw, 70px);
  font-weight: 650;
  letter-spacing: -0.06em;
  line-height: 1;
}

.projects-header h1 em {
  color: var(--site-accent);
  font-style: normal;
}

.projects-intro {
  max-width: 500px;
  margin: 20px 0 0;
  color: var(--site-muted);
  font-size: 15px;
  line-height: 1.8;
}

.projects-breadcrumb {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  font-size: 14px;
  font-weight: 750;
  line-height: 1.4;
}

.projects-breadcrumb a {
  color: var(--site-accent);
}

.projects-breadcrumb span {
  color: var(--site-muted);
}

.projects-breadcrumb span[aria-current='page'] {
  color: var(--site-ink);
}

.projects-breadcrumb a:focus-visible {
  outline: 2px solid var(--site-accent);
  outline-offset: 4px;
}

.projects-breadcrumb a:hover,
.projects-breadcrumb a:focus-visible {
  color: var(--site-accent);
}

.project-section-title {
  margin: 0;
  color: var(--site-ink);
  font-size: 24px;
  font-weight: 700;
  line-height: 1.2;
}

.project-section-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 40px;
}

.project-section + .project-section {
  margin-top: 40px;
}

.project-grid {
  display: grid;
  gap: 16px;
  padding-top: 16px;
}

.project-card {
  display: grid;
  grid-template-columns: minmax(250px, 0.78fr) minmax(0, 1.22fr);
  min-height: 240px;
  border: 1px solid var(--site-line);
  border-left: 5px solid var(--site-accent);
  border-radius: 8px;
  background: var(--site-surface);
  color: var(--site-ink);
  overflow: hidden;
}

.project-card-token {
  border-left-color: var(--site-pink);
}

.project-sidebar {
  display: grid;
  grid-template-rows: 96px minmax(0, 1fr);
  height: 240px;
  min-width: 0;
  border-right: 1px solid var(--site-line);
}

.project-info {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  height: 96px;
  min-width: 0;
  padding: 20px 22px;
}

.project-actions {
  min-width: 0;
  padding: 14px 22px;
}

.project-content {
  min-width: 0;
  padding: 22px 27px;
}

.project-actions {
  display: grid;
  align-content: start;
  gap: 6px;
  border-top: 1px solid var(--site-line);
}

.common-token-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.common-token-group .primary-button {
  white-space: nowrap;
}

.project-identity {
  display: flex;
  align-items: flex-start;
  flex: 1;
  gap: 15px;
  min-width: 0;
}

.project-visit-button {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 5px;
  min-height: 30px;
  padding: 6px 9px;
  border: 1px solid var(--site-line);
  border-radius: 4px;
  background: var(--site-paper);
  color: var(--site-ink);
  cursor: pointer;
  font-size: 11px;
  font-weight: 750;
}

.project-visit-button:hover {
  border-color: var(--site-accent);
  color: var(--site-accent);
}

.project-visit-button:focus-visible {
  outline: 2px solid var(--site-accent);
  outline-offset: 4px;
}

/* 过期筛选：默认勾选「仅显示未过期」 */
.token-filter {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 6px;
  color: var(--site-muted);
  cursor: pointer;
  font-size: 11px;
  font-weight: 750;
  user-select: none;
}

.token-filter input {
  width: 14px;
  height: 14px;
  margin: 0;
  accent-color: var(--site-accent);
  cursor: pointer;
}

.project-icon {
  display: grid;
  width: 56px;
  height: 56px;
  flex-shrink: 0;
  place-items: center;
  overflow: hidden;
  border-radius: 14px;
  background: var(--site-accent-soft);
  color: var(--site-accent);
}

.project-icon-image {
  display: block;
  width: 56px;
  height: 56px;
  object-fit: cover;
}

.project-card-token .project-icon {
  background: #ffe7ef;
  color: #dd5d8c;
}

.project-identity-copy {
  flex: 1;
  min-width: 0;
  container-type: inline-size;
}

.project-identity p {
  margin: 0 0 5px;
  color: var(--site-muted);
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.project-identity h2 {
  overflow: hidden;
  margin: 0;
  color: var(--site-ink);
  font-size: clamp(12px, calc(100cqw / var(--project-name-length)), 22px);
  font-weight: 750;
  line-height: 1.2;
  text-overflow: clip;
  white-space: nowrap;
}

.project-identity-subtitle {
  display: block;
  overflow: hidden;
  margin-top: 3px;
  color: var(--site-muted);
  font-size: 10px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-card-arknights .project-sidebar {
  grid-template-rows: auto 1fr;
  height: auto;
}

.project-card-arknights .project-info {
  height: auto;
}

.project-game {
  display: grid;
  flex-shrink: 0;
  justify-items: center;
  gap: 4px;
  font-size: 14px;
  line-height: 1.4;
}

.arknights-account-heading {
  display: grid;
  align-self: center;
  min-width: 0;
  gap: 3px;
  font-size: 14px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.arknights-account-heading h2 {
  font-size: inherit;
  line-height: inherit;
  white-space: normal;
}

.project-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: rgb(234 247 247 / 0.4);
}

.content-list {
  display: grid;
}

.content-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 48px;
  padding: 10px 0;
  border-bottom: 1px solid rgb(169 221 226 / 0.72);
}

.content-item:last-child {
  border-bottom: 0;
}

.content-item > span {
  min-width: 0;
  color: var(--site-ink);
  font-size: 12px;
  font-weight: 700;
}

.content-item-icon {
  flex-shrink: 0;
  color: var(--site-accent);
}

.content-item-token .content-item-icon {
  color: #dd5d8c;
}

/* 过期令牌：整行降饱和，与仍有效的令牌区分 */
.content-item-expired {
  opacity: 0.62;
}

.content-item-expired .content-item-icon,
.content-item-expired .content-item-copy > span,
.content-item-expired .content-item-copy code {
  color: var(--site-muted);
}

.content-item-main {
  display: flex;
  align-items: center;
  flex: 1;
  gap: 10px;
  min-width: 0;
}

.content-item-copy {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.content-item-name {
  overflow: hidden;
  color: var(--site-ink);
  font-size: 12px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.content-item-meta {
  overflow: hidden;
  color: var(--site-muted);
  font-size: 10px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.content-item-copy code {
  overflow: hidden;
  color: var(--site-muted);
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace;
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.content-item-actions {
  display: flex;
  flex-shrink: 0;
  gap: 5px;
  margin-left: auto;
}

.content-empty {
  display: flex;
  align-items: center;
  flex: 1;
  justify-content: center;
  gap: 8px;
  min-height: 100px;
  color: var(--site-muted);
  font-size: 12px;
}

.icon-button-danger {
  color: #d94f5c;
}

.icon-button-danger:hover {
  background: #ffe3e5;
  color: #c73e4b;
}

.primary-button,
.secondary-button,
.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 34px;
  border: 0;
  cursor: pointer;
  font-size: 11px;
  font-weight: 750;
}

.primary-button,
.secondary-button {
  padding: 8px 10px;
}

.primary-button {
  background: var(--site-accent);
  color: var(--site-surface);
}

.secondary-button {
  border: 1px solid var(--site-line);
  background: var(--site-surface);
  color: var(--site-ink);
}

.primary-button:hover,
.secondary-button:hover {
  filter: brightness(0.95);
}

.icon-button {
  width: 30px;
  height: 30px;
  min-height: 30px;
  border-radius: 50%;
  background: var(--site-paper);
  color: var(--site-muted);
}

.icon-button:hover {
  background: var(--site-accent-soft);
  color: var(--site-accent);
}

/* 请求进行中：按钮置灰并禁止重复点击 */
.primary-button:disabled,
.secondary-button:disabled,
.icon-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
  filter: none;
}

@media (max-width: 850px) {
  .projects-page {
    width: min(100% - 48px, 620px);
  }

  .projects-header {
    gap: 34px;
    min-height: 0;
    padding: 34px 28px;
  }

  .projects-header-texture {
    width: 100%;
    opacity: 0.6;
  }

  .project-card {
    grid-template-columns: 1fr;
  }

  .project-sidebar {
    grid-template-rows: 96px minmax(0, 1fr);
    border-right: 0;
  }

  .project-content {
    border-top: 1px solid var(--site-line);
  }
}

@media (max-width: 520px) {
  .projects-page {
    width: calc(100% - 32px);
    padding-top: 36px;
  }

  .projects-header h1 {
    font-size: 50px;
  }

  .projects-header-texture {
    opacity: 0.48;
  }

  .project-info,
  .project-content {
    padding: 20px;
  }

  .project-actions {
    padding: 12px 20px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .projects-header-texture::after,
  .projects-texture-route::after,
  .projects-texture-node {
    animation: none;
  }
}
</style>
