<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { listAkAccounts, type AkAccountVO } from '../../api/user-center/ak-account-api'
import { useSklandBinding } from '../../composables/useSklandBinding'
import { useSklandCredential, type CredentialMethod } from '../../composables/useSklandCredential'
import { useSklandImport } from '../../composables/useSklandImport'
import { gameLabel, type ImportSelection, type SklandTarget } from '../../types/skland-import'
import { akKey, akLabel } from '../game'
import { queryValue, useLoad } from '../state'

const route = useRoute()
const binding = useSklandBinding()
const { akTargets, efTargets, selectedAkKey, selectedEfKey } = binding
const credential = useSklandCredential({
  onReady: (value) => {
    void binding.load(value)
  },
  onExpired: binding.clear,
})
const { method, credentialInput, officialInput, qrImage } = credential
const importer = useSklandImport()
const { scope, running, results, sessionError } = importer
if (route.query.sklandGame === 'arknights') scope.endfield = false
if (route.query.sklandGame === 'endfield') scope.arknights = false
const destinationKey = ref('')
const methods: { value: CredentialMethod; label: string }[] = [
  { value: 'credential', label: '凭证对' },
  { value: 'official', label: '官网 Token' },
  { value: 'qr', label: '森空岛扫码' },
]
const accounts = useLoad<AkAccountVO[]>([], async () =>
  ((await listAkAccounts()).data ?? []).filter((account) => account.source !== 'skland'),
)
const selectedCount = computed(
  () => binding.selectedTargets().filter((target) => scope[target.game]).length,
)
onMounted(() => {
  void accounts.load()
})
watch(accounts.data, (items) => {
  const match = items.find(
    (item) =>
      item.akUid === queryValue(route.query.sklandAkUid) &&
      item.source === route.query.sklandAkSource,
  )
  if (match) destinationKey.value = akKey(match)
})
watch([akTargets, efTargets], ([ak, ef]) => {
  const game = route.query.sklandGame
  if (game === 'endfield')
    selectedEfKey.value =
      ef.find(
        (target) =>
          target.roleId === route.query.sklandRoleId &&
          target.serverId === route.query.sklandServerId,
      )?.key ?? selectedEfKey.value
  if (game === 'arknights' && route.query.sklandAkSource === 'skland')
    selectedAkKey.value =
      ak.find((target) => target.akUid === route.query.sklandAkUid)?.key ?? selectedAkKey.value
})

function switchMethod(next: CredentialMethod): void {
  if (next === method.value) return
  credential.setMethod(next)
  binding.clear()
  importer.reset()
}

function submit(): void {
  const value = credential.credential.value
  if (!value) return
  const destination = accounts.data.value.find((account) => akKey(account) === destinationKey.value)
  const targets = binding.selectedTargets().map<SklandTarget | ImportSelection>((source) => {
    if (!destination || source.game !== 'arknights') return source
    return {
      source,
      destination: {
        game: 'arknights',
        key: akKey(destination),
        kind: 'existing',
        source: destination.source,
        akUid: destination.akUid,
        nickname: destination.nickName ?? '',
        serverName: destination.channelName ?? '',
        channelMasterId: '',
      },
    }
  })
  void importer.run(value, targets)
}
</script>

<template>
  <div class="cc-card-body cc-form">
    <p class="cc-muted">连接森空岛，选择角色并同步到酸橙云。</p>
    <div class="cc-toolbar" aria-label="森空岛登录方式">
      <button
        v-for="item in methods"
        :key="item.value"
        class="cc-btn"
        :class="{ 'cc-primary': item.value === method }"
        :aria-pressed="item.value === method"
        :disabled="running"
        @click="switchMethod(item.value)"
      >
        {{ item.label }}
      </button>
    </div>
    <form
      v-if="method !== 'qr'"
      class="cc-form"
      @submit.prevent="
        method === 'credential' ? credential.submitPair() : credential.submitOfficial()
      "
    >
      <label v-if="method === 'credential'" class="cc-field"
        ><span>森空岛 cred,token</span
        ><input v-model="credentialInput" type="password" required autocomplete="off"
      /></label>
      <label v-else class="cc-field"
        ><span>森空岛官网 Token</span
        ><input v-model="officialInput" type="password" required autocomplete="off"
      /></label>
      <div>
        <button
          class="cc-btn cc-primary"
          :disabled="credential.loading.value || running"
          type="submit"
        >
          读取绑定角色
        </button>
      </div>
    </form>
    <div v-else>
      <button
        class="cc-btn cc-primary"
        :disabled="credential.qrLoading.value || running"
        @click="credential.startQr"
      >
        获取二维码
      </button>
      <p class="cc-muted">{{ credential.qrStatus.value }}</p>
      <img v-if="qrImage" :src="qrImage" alt="森空岛登录二维码" width="180" height="180" />
    </div>
    <p v-if="credential.error.value" role="alert">{{ credential.error.value.message }}</p>
    <p v-if="binding.loading.value" role="status">正在读取绑定角色…</p>
    <p v-else-if="binding.error.value" role="alert">{{ binding.error.value.message }}</p>
    <template v-else-if="credential.credential.value">
      <div class="cc-checks">
        <label
          ><input v-model="scope.arknights" type="checkbox" :disabled="running" />明日方舟</label
        ><label><input v-model="scope.endfield" type="checkbox" :disabled="running" />终末地</label>
      </div>
      <label v-if="scope.arknights" class="cc-field"
        ><span>明日方舟角色</span
        ><select v-model="selectedAkKey" :disabled="running">
          <option value="">{{ akTargets.length ? '选择角色' : '没有绑定角色' }}</option>
          <option v-for="target in akTargets" :key="target.key" :value="target.key">
            {{ target.nickname || target.akUid }} · {{ target.serverName || target.akUid }}
          </option>
        </select></label
      >
      <label v-if="scope.arknights && selectedAkKey" class="cc-field"
        ><span>明日方舟保存位置</span
        ><select v-model="destinationKey" :disabled="running">
          <option value="">该森空岛角色对应的云端档案</option>
          <option
            v-for="account in accounts.data.value"
            :key="akKey(account)"
            :value="akKey(account)"
          >
            {{ akLabel(account) }} · 个人存档
          </option>
        </select></label
      >
      <label v-if="scope.endfield" class="cc-field"
        ><span>终末地角色</span
        ><select v-model="selectedEfKey" :disabled="running">
          <option value="">{{ efTargets.length ? '选择角色' : '没有绑定角色' }}</option>
          <option v-for="target in efTargets" :key="target.key" :value="target.key">
            {{ target.nickname || target.roleId }} · {{ target.serverName || target.serverId }}
          </option>
        </select></label
      >
      <div>
        <button class="cc-btn cc-primary" :disabled="!selectedCount || running" @click="submit">
          {{ running ? '正在导入…' : '确认导入' }}
        </button>
      </div>
    </template>
    <p v-if="sessionError" role="alert">{{ sessionError }}</p>
    <ul v-if="results.length" class="cc-list">
      <li v-for="item in results" :key="item.game" :role="item.ok ? 'status' : 'alert'">
        {{ gameLabel(item.game) }} ·
        {{ item.summary || item.error?.message || (item.ok ? '已导入' : '导入失败') }}
        <RouterLink v-if="item.ok" class="cc-link" :to="'/console/gamedata/' + item.game"
          >查看档案</RouterLink
        >
      </li>
    </ul>
  </div>
</template>
