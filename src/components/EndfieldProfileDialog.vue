<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  deleteEfProfile,
  isEfProfilePat,
  updateEfNote,
  type EfAccount,
} from '../api/user-center/ef-account-api'
import { getTclUid } from '../api/user-center/request'
import { listPats, type PatVO } from '../api/user-center/pat-api'
import { createMessage } from '../utils/message'

const emit = defineEmits<{
  saved: [target: EfAccount, note: string | null]
  deleted: [target: EfAccount]
}>()
const target = ref<EfAccount>()
const deleting = ref(false)
const draft = ref('')
const length = computed(() => Array.from(draft.value).length)
const saving = ref(false)
const error = ref('')
const tokens = ref<PatVO[]>([])
const loading = ref(false)
const loadFailed = ref(false)
let revision = 0
const owner = getTclUid()

function open(action: 'note' | 'delete', account: EfAccount) {
  if (saving.value) return
  target.value = account
  draft.value = account.note ?? ''
  deleting.value = action === 'delete'
  error.value = ''
  loadFailed.value = false
  tokens.value = []
  if (deleting.value) void loadTokens()
}

function close() {
  if (saving.value) return
  revision++
  target.value = undefined
  tokens.value = []
  loading.value = false
}

async function loadTokens() {
  const account = target.value
  if (!account) return
  const current = ++revision
  loading.value = true
  loadFailed.value = false
  try {
    const { data } = await listPats()
    if (current === revision) tokens.value = data.filter((pat) => isEfProfilePat(pat, account))
  } catch {
    if (current === revision) loadFailed.value = true
  } finally {
    if (current === revision) loading.value = false
  }
}

async function submit() {
  const account = target.value
  if (!account || saving.value || loading.value || loadFailed.value) return
  if (!deleting.value && length.value > 255) return
  if (!owner || owner !== getTclUid()) {
    error.value = '登录账号已变化，请刷新档案列表后再操作。'
    return
  }
  saving.value = true
  error.value = ''
  try {
    if (deleting.value) {
      await deleteEfProfile(account)
      emit('deleted', account)
      createMessage({ text: '已删除游戏档案', type: 'success' })
    } else {
      const note = await updateEfNote(account, draft.value)
      emit('saved', account, note)
      createMessage({ text: note === null ? '备注已清空' : '备注已保存', type: 'success' })
    }
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '操作未完成，请核对后重试。'
    return
  } finally {
    saving.value = false
  }
  close()
}

defineExpose({ open })
</script>

<template>
  <v-dialog
    :model-value="!!target"
    :persistent="saving"
    max-width="510"
    @update:model-value="close"
  >
    <v-card v-if="target" :title="deleting ? '删除游戏档案' : '档案备注'">
      <v-card-text>
        <p class="text-break">{{ target.nickName || '终末地角色' }} · UID {{ target.roleId }}</p>
        <p class="mb-4">服务器 {{ target.serverName || '' }}（{{ target.serverId }}）</p>
        <template v-if="deleting">
          <p>将删除你在该服的绑定和个人备注。其他用户的绑定和备注不受影响。</p>
          <p v-if="target.serverId === '1'" class="mt-2">
            同时清除你已完成的寻访导入任务。进行中的任务不会取消，完成后可能重新建立绑定。
          </p>
          <p class="mt-2">
            如果你是最后一位绑定用户，还将永久删除该服的共享玩家数据<span
              v-if="target.serverId === '1'"
              >及干员寻访、赠礼和武器寻访明细</span
            >。
          </p>
          <p class="mt-4 font-weight-bold">将撤销所有应用下该档案的单项读写 Token</p>
          <p v-if="loading" role="status">正在核对 Token…</p>
          <div v-else-if="loadFailed" role="alert">
            无法核对 Token。<v-btn variant="text" @click="loadTokens">重新加载</v-btn>
          </div>
          <ul v-else-if="tokens.length" class="pl-5 text-break">
            <li v-for="pat in tokens" :key="pat.id">
              {{ pat.name }}（{{ pat.scope === 'endfield-data.read' ? '只读' : '只写' }}，{{
                pat.clientId
              }}，#{{ pat.id }}）
            </li>
          </ul>
          <p v-else>当前没有匹配的 Token。</p>
          <p class="mt-2">通用和多权限 Token 保留。删除后无法恢复，确认继续吗？</p>
        </template>
        <v-textarea
          v-else
          v-model="draft"
          :disabled="saving"
          autofocus
          rows="3"
          label="个人备注"
          hint="仅自己可见，留空保存即可清除"
          persistent-hint
          :error-messages="length > 255 ? '备注最多 255 个字符' : ''"
        >
          <template #append-inner>{{ length }}/255</template>
        </v-textarea>
        <p v-if="error" role="alert" class="text-error">{{ error }}</p>
      </v-card-text>
      <v-card-actions>
        <v-btn :disabled="saving" @click="close">取消</v-btn>
        <v-btn
          :color="deleting ? 'error' : 'primary'"
          variant="flat"
          :loading="saving"
          :disabled="deleting ? loading || loadFailed : length > 255"
          @click="submit"
          >{{ deleting ? '确认删除' : '保存备注' }}</v-btn
        >
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
