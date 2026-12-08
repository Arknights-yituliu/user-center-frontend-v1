<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import {
  deleteOAuthClient,
  listOAuthClients,
  listOAuthClientScopes,
  registerOAuthClient,
  rotateOAuthClientSecret,
  setOAuthClientStatus,
  updateOAuthClient,
  type OAuthClientAuthMethod,
  type OAuthClientVO,
  type OAuthScopeVO,
} from '../../api/user-center/oauth-client-api'
import { copyText } from '../../utils/copy-text'
import ConsoleState from '../components/ConsoleState.vue'
import { useAction, useLoad } from '../state'

const route = useRoute()
const tabs = [
  { key: 'clients', text: '客户端管理' },
  { key: 'web', text: 'Web 授权' },
  { key: 'server', text: '服务端授权' },
  { key: 'config', text: '用户配置' },
  { key: 'updates', text: '更新与兼容' },
]
const tab = computed(() => tabs.find((item) => item.key === route.query.tab)?.key ?? 'clients')
const clients = useLoad<OAuthClientVO[]>([], async () => (await listOAuthClients()).data ?? [])
const scopes = useLoad<OAuthScopeVO[]>([], async () => (await listOAuthClientScopes()).data ?? [])
const { busy, error, notice, run } = useAction()
const filter = ref('')
const secret = ref('')
const editor = ref<'create' | OAuthClientVO | null>(null)
const confirm = ref<{ mode: 'delete' | 'rotate' | 'disable'; client: OAuthClientVO } | null>(null)
const rows = computed(() =>
  clients.data.value.filter((item) =>
    `${item.clientName} ${item.clientId}`.toLowerCase().includes(filter.value.trim().toLowerCase()),
  ),
)
const form = ref(emptyForm())
const unavailableScopes = computed(() =>
  !scopes.data.value.length
    ? []
    : form.value.scopes.filter((code) => !scopes.data.value.some((scope) => scope.code === code)),
)
const enableRefresh = computed(() =>
  editor.value && editor.value !== 'create'
    ? editor.value.grantTypes.includes('refresh_token')
    : form.value.refresh,
)

function emptyForm() {
  return {
    name: '',
    redirects: '',
    scopes: [] as string[],
    method: 'none' as OAuthClientAuthMethod,
    origin: '',
    accessTtl: '',
    refreshTtl: '',
    refresh: true,
    rotateRefresh: false,
  }
}

function handleInitialLoad(): void {
  if (!clients.data.value.length && !clients.loading.value && !clients.error.value)
    void clients.load()
  if (!scopes.data.value.length && !scopes.loading.value && !scopes.error.value) void scopes.load()
}

watch(
  tab,
  (active) => {
    if (active === 'clients') handleInitialLoad()
  },
  { immediate: true },
)

function edit(client: OAuthClientVO | 'create'): void {
  editor.value = client
  secret.value = ''
  error.value = ''
  notice.value = ''
  form.value =
    client === 'create'
      ? emptyForm()
      : {
          ...emptyForm(),
          name: client.clientName,
          redirects: client.redirectUris.join('\n'),
          scopes: client.scopes.filter((scope) => scope !== 'user.email'),
          method: client.authMethod,
          origin: client.websiteOrigin ?? '',
          rotateRefresh: client.rotateRefreshToken,
        }
}

function validateUrl(value: string, originOnly = false): void {
  let address: URL
  try {
    address = new URL(value)
  } catch {
    throw new Error('请输入有效的 HTTPS 地址。')
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(address.hostname)
  if (address.protocol !== 'https:' && !(local && address.protocol === 'http:'))
    throw new Error('地址须使用 HTTPS；本机调试可用 HTTP。')
  if (
    value.includes(',') ||
    value.includes('#') ||
    address.username ||
    address.password ||
    address.port === '0'
  )
    throw new Error('地址不能包含用户信息、逗号、URL 片段或无效端口。')
  if (originOnly && (value.length > 255 || /[/?#]/.test(value.slice(value.indexOf('://') + 3))))
    throw new Error('网站 Origin 只填写协议、主机和可选端口。')
}

function ttl(value: string, min: number): number | undefined {
  if (!value) return
  const seconds = Number(value)
  if (!Number.isSafeInteger(seconds) || seconds < min)
    throw new Error(`令牌有效期须为至少 ${min} 秒的整数。`)
  return seconds
}

function saveClient(): void {
  const target = editor.value
  if (!target) return
  void run(async () => {
    const { name, redirects, origin, accessTtl, refreshTtl, rotateRefresh, method, refresh } =
      form.value
    const redirectUris = redirects
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean)
    if (
      !redirectUris.length ||
      redirectUris.length > 10 ||
      new Set(redirectUris).size !== redirectUris.length
    )
      throw new Error('请填写 1 至 10 个互不重复的回调地址。')
    redirectUris.forEach((value) => validateUrl(value))
    if (origin.trim()) validateUrl(origin.trim(), true)
    const allowed = scopes.data.value
      .filter((scope) => form.value.scopes.includes(scope.code))
      .map((scope) => scope.code)
    if (!name.trim() || !allowed.length) throw new Error('请填写名称并选择可用权限。')
    if (unavailableScopes.value.length) throw new Error('请先移除已下线的权限。')
    const common = {
      clientName: name.trim(),
      redirectUris,
      scopes: allowed,
      websiteOrigin:
        origin.trim() || (target !== 'create' && target.websiteOrigin ? '' : undefined),
      accessTokenTtl: ttl(accessTtl, 60),
      refreshTokenTtl: enableRefresh.value ? ttl(refreshTtl, 300) : undefined,
      rotateRefreshToken: enableRefresh.value ? rotateRefresh : undefined,
    }
    if (target === 'create') {
      const { data } = await registerOAuthClient({
        ...common,
        authMethod: method,
        grantTypes: refresh ? ['authorization_code', 'refresh_token'] : ['authorization_code'],
      })
      secret.value = data?.clientSecret ?? ''
    } else await updateOAuthClient(target.clientId, common)
    editor.value = null
    await clients.load()
    notice.value = target === 'create' ? '客户端已创建。' : '客户端设置已更新。'
  })
}

function updateStatus(client: OAuthClientVO): void {
  if (client.ownerEnabled) {
    confirm.value = { mode: 'disable', client }
    return
  }
  void run(async () => {
    await setOAuthClientStatus(client.clientId, true)
    await clients.load()
    notice.value = '客户端已启用。'
  })
}

function applyConfirmation(): void {
  const operation = confirm.value
  if (!operation) return
  void run(async () => {
    const id = operation.client.clientId
    secret.value = ''
    if (operation.mode === 'delete') await deleteOAuthClient(id)
    else if (operation.mode === 'disable') await setOAuthClientStatus(id, false)
    else secret.value = (await rotateOAuthClientSecret(id)).data?.clientSecret ?? ''
    confirm.value = null
    await clients.load()
    notice.value = '客户端操作已完成。'
  })
}

function copySecret(): void {
  void run(async () => {
    await copyText(secret.value)
    notice.value = '已复制新密钥。'
  })
}

const confirmationLabel = {
  delete: '删除客户端',
  rotate: '轮换密钥并使旧密钥失效',
  disable: '停用客户端',
}
</script>

<template>
  <section class="cc-card">
    <nav class="cc-tabs" aria-label="开发者中心功能">
      <RouterLink
        v-for="item in tabs"
        :key="item.key"
        :to="{ path: route.path, query: { tab: item.key === 'clients' ? undefined : item.key } }"
        :aria-current-value="item.key === tab ? 'page' : 'false'"
        >{{ item.text }}</RouterLink
      >
    </nav>
    <template v-if="tab === 'clients'">
      <header class="cc-card-head">
        <div class="cc-toolbar">
          <button class="cc-btn cc-primary" :disabled="busy" @click="edit('create')">
            新建客户端</button
          ><button class="cc-btn" :disabled="clients.loading.value || busy" @click="clients.load">
            刷新
          </button>
        </div>
        <input
          v-model="filter"
          type="search"
          placeholder="搜索客户端名称或 ID"
          aria-label="搜索客户端"
        />
      </header>
      <div v-if="confirm || notice || error || secret" class="cc-card-body cc-stack">
        <div v-if="confirm" class="cc-toolbar">
          <strong>{{ confirmationLabel[confirm.mode] }}「{{ confirm.client.clientName }}」？</strong
          ><button class="cc-btn cc-danger" :disabled="busy" @click="applyConfirmation">确认</button
          ><button class="cc-btn" :disabled="busy" @click="confirm = null">取消</button>
        </div>
        <div v-if="secret" class="cc-form">
          <p>请现在复制新密钥，离开后无法再次查看明文。</p>
          <div class="cc-inline">
            <input :value="secret" type="password" readonly aria-label="新客户端密钥" /><button
              class="cc-btn"
              @click="copySecret"
            >
              复制密钥</button
            ><button class="cc-btn" @click="secret = ''">关闭</button>
          </div>
        </div>
        <p v-if="error" role="alert">{{ error }}</p>
        <p v-else-if="notice" role="status">{{ notice }}</p>
      </div>
      <form v-if="editor" class="cc-card-body cc-form editor" @submit.prevent="saveClient">
        <h2>{{ editor === 'create' ? '新建 OAuth 客户端' : '编辑 OAuth 客户端' }}</h2>
        <label class="cc-field"
          ><span>名称</span><input v-model="form.name" maxlength="128" required
        /></label>
        <label class="cc-field"
          ><span>回调地址（每行一个）</span
          ><textarea
            v-model="form.redirects"
            rows="3"
            required
            placeholder="https://your-app.example/callback"
          />
        </label>
        <label class="cc-field"
          ><span>客户端类型</span
          ><select v-model="form.method" :disabled="editor !== 'create'">
            <option value="none">公共客户端</option>
            <option value="client_secret_post">加密客户端</option>
          </select></label
        >
        <label class="cc-field"
          ><span>网站 Origin（选填）</span
          ><input v-model="form.origin" placeholder="https://your-app.example" /><small
            class="cc-muted"
            >登记后由管理员审批 CORS 白名单。</small
          ></label
        >
        <fieldset class="scope-options">
          <legend>授权范围</legend>
          <div class="cc-checks">
            <label v-for="scope in scopes.data.value" :key="scope.code" :title="scope.description"
              ><input v-model="form.scopes" type="checkbox" :value="scope.code" />{{
                scope.name || scope.code
              }}</label
            >
          </div>
          <p v-if="scopes.loading.value" role="status">正在读取权限…</p>
        </fieldset>
        <div v-if="unavailableScopes.length" class="cc-toolbar">
          <p role="alert">已下线的权限：{{ unavailableScopes.join('、') }}</p>
          <button
            type="button"
            class="cc-btn"
            @click="form.scopes = form.scopes.filter((scope) => !unavailableScopes.includes(scope))"
          >
            移除已下线权限
          </button>
        </div>
        <div v-if="scopes.error.value" class="cc-toolbar">
          <p role="alert">{{ scopes.error.value }}</p>
          <button type="button" class="cc-btn" @click="scopes.load">重试</button>
        </div>
        <label class="cc-field"
          ><span>访问令牌有效期（秒，选填）</span
          ><input v-model="form.accessTtl" min="60" type="number" placeholder="使用服务端默认值"
        /></label>
        <label v-if="editor === 'create'" class="cc-inline"
          ><input v-model="form.refresh" type="checkbox" />启用 Refresh Token</label
        >
        <template v-if="enableRefresh">
          <label class="cc-field"
            ><span>刷新令牌有效期（秒，选填）</span
            ><input
              v-model="form.refreshTtl"
              min="300"
              type="number"
              placeholder="使用服务端默认值"
          /></label>
          <label class="cc-inline"
            ><input v-model="form.rotateRefresh" type="checkbox" />刷新时换发 Refresh Token</label
          >
        </template>
        <div class="cc-toolbar">
          <button
            class="cc-btn cc-primary"
            :disabled="busy || !scopes.data.value.length"
            type="submit"
          >
            保存</button
          ><button class="cc-btn" type="button" :disabled="busy" @click="editor = null">
            取消
          </button>
        </div>
      </form>
      <ConsoleState
        :loading="clients.loading.value"
        :error="clients.error.value"
        :empty="rows.length ? undefined : filter ? '没有匹配的客户端。' : '还没有 OAuth 客户端。'"
      >
        <template #retry><button class="cc-btn" @click="clients.load">重新加载</button></template>
        <div class="cc-table-wrap">
          <table class="cc-table">
            <thead>
              <tr>
                <th>名称 / 客户端 ID</th>
                <th>类型</th>
                <th>状态</th>
                <th>回调地址</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in rows" :key="item.clientId">
                <td>
                  <strong>{{ item.clientName }}</strong
                  ><br /><code>{{ item.clientId }}</code>
                </td>
                <td>{{ item.authMethod === 'none' ? '公共' : '加密' }}</td>
                <td>
                  <span class="cc-pill">{{
                    !item.ownerEnabled ? '已停用' : item.adminApproved ? '已启用' : '未审批'
                  }}</span>
                </td>
                <td>{{ item.redirectUris.join('、') }}</td>
                <td>
                  <div class="cc-toolbar">
                    <button class="cc-btn" :disabled="busy" @click="edit(item)">编辑</button
                    ><button class="cc-btn" :disabled="busy" @click="updateStatus(item)">
                      {{ item.ownerEnabled ? '停用' : '启用' }}</button
                    ><button
                      v-if="item.authMethod === 'client_secret_post'"
                      class="cc-btn"
                      :disabled="busy"
                      @click="confirm = { mode: 'rotate', client: item }"
                    >
                      轮换密钥</button
                    ><button
                      class="cc-btn cc-danger"
                      :disabled="busy"
                      @click="confirm = { mode: 'delete', client: item }"
                    >
                      删除
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </ConsoleState>
    </template>
    <div v-else class="cc-card-body developer-doc">
      <template v-if="tab === 'web' || tab === 'server'">
        <h2>{{ tab === 'web' ? '公共 Web 客户端接入' : '服务端加密客户端接入' }}</h2>
        <p>
          {{
            tab === 'web'
              ? '在客户端管理中创建公共客户端，登记页面 Origin 和回调地址。'
              : '创建加密客户端，登记回调地址，并在服务端保存 client_secret。'
          }}
        </p>
        <ol>
          <li>
            生成 <code>state</code> 和 PKCE S256 校验参数，跳转 <code>GET /oauth2/authorize</code>。
          </li>
          <li>
            在回调中校验 <code>state</code>，使用授权码和 <code>code_verifier</code> 调用
            <code>POST /oauth2/token</code
            ><span v-if="tab === 'server'">，同时从服务端提交客户端密钥</span>。
          </li>
          <li>
            使用 Access Token 调用
            <code>GET /oauth2/userinfo</code>。需要退出或解除授权时，按接入流程调用
            <code>POST /oauth2/revoke</code>。
          </li>
        </ol>
      </template>
      <template v-else-if="tab === 'config'"
        ><h2>OAuth 用户配置</h2>
        <p>使用具备相应配置权限的 Access Token 调用用户配置接口。</p>
        <ul>
          <li><code>POST /oauth2/config/save</code> 新建或保存配置</li>
          <li><code>POST /oauth2/config/save-if-match</code> 按版本条件更新</li>
          <li><code>GET /oauth2/config/list</code> 查询配置</li>
          <li><code>POST /oauth2/config/delete</code> 删除配置</li>
          <li><code>GET /oauth2/config/quota</code> 查看配额</li>
        </ul></template
      >
      <template v-else
        ><h2>更新与兼容</h2>
        <p>
          UC 更名为 TCL。若迁移时中断了登录或授权，可从应用重新发起。个人访问令牌通过 PAT
          接口使用，OAuth Access Token 通过 OAuth 接口使用。
        </p></template
      >
    </div>
  </section>
</template>

<style scoped>
.editor {
  border-bottom: 1px solid var(--cc-line);
}
.editor h2,
.developer-doc h2 {
  font-size: 16px;
  margin: 0 0 8px;
}
.scope-options {
  min-width: 0;
  padding: 8px 10px 10px;
  border: 1px solid var(--cc-line);
}
.developer-doc :is(ul, ol) {
  padding-inline-start: 22px;
}
</style>
