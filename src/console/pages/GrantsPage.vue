<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  listOAuthGrants,
  revokeOAuthGrant,
  type OAuthGrantGroup,
} from '../../api/user-center/oauth-client-api'
import ConsoleState from '../components/ConsoleState.vue'
import { useAction, useLoad } from '../state'

const {
  data: grants,
  error,
  loading,
  load,
} = useLoad<OAuthGrantGroup[]>([], async () => (await listOAuthGrants()).data ?? [])
const { busy, error: actionError, notice, run } = useAction()
const search = ref('')
const selected = ref<OAuthGrantGroup | null>(null)
const rows = computed(() =>
  grants.value.filter((grant) =>
    `${grant.clientName} ${grant.clientId}`
      .toLowerCase()
      .includes(search.value.trim().toLowerCase()),
  ),
)
onMounted(load)

function revoke(): void {
  const grant = selected.value
  if (!grant) return
  void run(async () => {
    await revokeOAuthGrant(grant.clientId)
    selected.value = null
    grants.value = grants.value.filter((item) => item.clientId !== grant.clientId)
    notice.value = `已撤销 ${grant.clientName} 的授权。`
  })
}
</script>

<template>
  <section class="cc-card">
    <header class="cc-card-head">
      <h2>OAuth 应用</h2>
      <div class="cc-toolbar">
        <input
          v-model="search"
          type="search"
          aria-label="搜索应用"
          placeholder="搜索应用名称或 ID"
        /><button class="cc-btn" :disabled="loading || busy" @click="load">刷新</button>
      </div>
    </header>
    <div v-if="selected || notice || actionError" class="cc-card-body">
      <div v-if="selected" class="cc-toolbar">
        <strong>撤销「{{ selected.clientName }}」的全部授权？</strong
        ><button class="cc-btn cc-danger" :disabled="busy" @click="revoke">确认撤销</button
        ><button class="cc-btn" :disabled="busy" @click="selected = null">取消</button>
      </div>
      <p v-if="actionError" role="alert">{{ actionError }}</p>
      <p v-else-if="notice" role="status">{{ notice }}</p>
    </div>
    <ConsoleState
      :loading="loading"
      :error="error"
      :empty="
        rows.length === 0 ? (search ? '没有匹配的应用。' : '当前没有已授权的应用。') : undefined
      "
    >
      <template #retry><button class="cc-btn" @click="load">重新加载</button></template>
      <div class="cc-table-wrap">
        <table class="cc-table">
          <thead>
            <tr>
              <th>应用名称</th>
              <th>客户端 ID</th>
              <th>授权范围</th>
              <th>记录数</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in rows" :key="item.clientId">
              <td>{{ item.clientName }}</td>
              <td>
                <code>{{ item.clientId }}</code>
              </td>
              <td>
                {{
                  [
                    ...new Set(
                      item.grants.flatMap((grant) =>
                        grant.scope.split(',').map((scope) => scope.trim()),
                      ),
                    ),
                  ].join('、') || '—'
                }}
              </td>
              <td>{{ item.grants.length }}</td>
              <td>
                <button class="cc-btn cc-danger" :disabled="busy" @click="selected = item">
                  撤销授权
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </ConsoleState>
  </section>
</template>
