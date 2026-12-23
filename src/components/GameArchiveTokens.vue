<script setup lang="ts">
import { endfieldAccessHint, type PatVO } from '../api/user-center/pat-api'
import { copyText } from '../utils/copy-text'
import { computed, ref, watch } from 'vue'
import { createMessage } from '../utils/message'
const props = defineProps<{
  endfield?: boolean
  patStatus: 'loading' | 'ready' | 'error'
  activeReadToken?: PatVO
  activeWriteToken?: PatVO
  generatingGameDataToken: 'read' | 'write' | null
}>()
const emit = defineEmits<{ retry: []; generate: [scope: 'read' | 'write'] }>()
const visible = ref<PatVO>()
const rows = computed(() => [
  { mode: 'read', label: '只读 Token', record: props.activeReadToken },
  { mode: 'write', label: '只写 Token', record: props.activeWriteToken },
] as const)
watch(() => [props.activeReadToken, props.activeWriteToken], () => { visible.value = undefined })

async function copyGameDataToken(record: PatVO | undefined): Promise<void> {
  if (!record) return
  try {
    await copyText(record.token)
    createMessage({ text: 'Token 已复制', type: 'success' })
  } catch {
    createMessage({ text: '复制失败，请显示 Token 后手动复制。', type: 'warning' })
  }
}
</script>
<template>
  <div class="operator-account-action-group">
    <div v-if="patStatus === 'loading'" class="operator-account-token-heading" role="status">
      <v-progress-circular indeterminate size="16" width="2" color="primary" />
      正在读取 Token…
    </div>
    <div v-else-if="patStatus === 'error'" class="operator-account-token-heading" role="alert">
      Token 读取失败
      <button
        class="operator-account-action operator-account-action-link"
        type="button"
        @click="emit('retry')"
      >
        <v-icon icon="mdi-refresh" size="15" />重试
      </button>
    </div>
    <template v-else>
      <div v-for="{ mode, label, record } in rows" :key="mode" class="operator-account-token-action">
        <div class="operator-account-token-heading">
          <span>{{ label }}</span>
          <div v-if="record?.token" class="token-tools">
            <button class="operator-account-copy-button" type="button"
              :aria-label="(visible === record ? '隐藏' : '显示') + label"
              :title="visible === record ? '隐藏' : '显示'"
              @click="visible = visible === record ? undefined : record">
              <v-icon :icon="visible === record ? 'mdi-eye-off-outline' : 'mdi-eye-outline'" size="17" />
            </button>
            <button class="operator-account-copy-button" type="button" :aria-label="'复制' + label"
              title="复制" @click="copyGameDataToken(record)">
              <v-icon icon="mdi-content-copy" size="16" />
            </button>
          </div>
          <button v-else class="operator-account-action" type="button" :disabled="!!generatingGameDataToken"
            :aria-label="'生成' + label" @click="emit('generate', mode)">
            {{ generatingGameDataToken === mode ? '生成中…' : '生成 Token' }}
          </button>
        </div>
        <code v-if="record?.token" class="user-select-all">{{ visible === record ? record.token : '•••••••• ' + (record.token.length > 8 ? record.token.slice(-6) : '') }}</code>
        <small v-if="endfield">{{ endfieldAccessHint('endfield-data.' + mode, true) }}</small>
      </div>
    </template>
    <RouterLink class="operator-account-action operator-account-action-link" to="/projects">
      前往 Token/授权管理
    </RouterLink>
  </div>
</template>
<style scoped>
.token-tools { display: flex; grid-column: 2; grid-row: 1 / 3; }
</style>
