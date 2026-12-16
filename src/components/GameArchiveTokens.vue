<script setup lang="ts">
import { endfieldAccessHint, type PatVO } from '../api/user-center/pat-api'
import { copyText } from '../utils/copy-text'
import { maskTokenMiddle } from '../utils/token-display'
defineProps<{
  endfield?: boolean
  patStatus: 'loading' | 'ready' | 'error'
  activeReadToken?: PatVO
  activeWriteToken?: PatVO
  generatingGameDataToken: 'read' | 'write' | null
}>()
const emit = defineEmits<{ retry: []; generate: [scope: 'read' | 'write'] }>()
/** 与 /projects 页面保持一致，只展示 Token 首尾，复制时使用完整值。 */
function maskedGameDataToken(record?: PatVO): string {
  return maskTokenMiddle(record?.token || '')
}

async function copyGameDataToken(record: PatVO | undefined): Promise<void> {
  if (!record) return
  try {
    await copyText(record.token)
  } catch {
    return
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
      <div class="operator-account-token-action">
        <div class="operator-account-token-heading">
          <span>只读 Token</span>
          <button
            v-if="activeReadToken"
            class="operator-account-copy-button"
            type="button"
            aria-label="复制只读 Token"
            @click="copyGameDataToken(activeReadToken)"
          >
            <v-icon icon="mdi-content-copy" size="15" aria-hidden="true"></v-icon>
          </button>
          <button
            v-else
            class="operator-account-action"
            type="button"
            :disabled="!!generatingGameDataToken"
            aria-label="生成只读 Token"
            @click="emit('generate', 'read')"
          >
            <v-progress-circular
              v-if="generatingGameDataToken === 'read'"
              indeterminate
              size="14"
              width="2"
            />
            {{ generatingGameDataToken === 'read' ? '生成中…' : '生成 Token' }}
          </button>
        </div>
        <code v-if="activeReadToken">{{ maskedGameDataToken(activeReadToken) }}</code>
        <small v-if="endfield">{{ endfieldAccessHint('endfield-data.read', true) }}</small>
      </div>
      <div class="operator-account-token-action">
        <div class="operator-account-token-heading">
          <span>只写 Token</span>
          <button
            v-if="activeWriteToken"
            class="operator-account-copy-button"
            type="button"
            aria-label="复制只写 Token"
            @click="copyGameDataToken(activeWriteToken)"
          >
            <v-icon icon="mdi-content-copy" size="15" aria-hidden="true"></v-icon>
          </button>
          <button
            v-else
            class="operator-account-action"
            type="button"
            :disabled="!!generatingGameDataToken"
            aria-label="生成只写 Token"
            @click="emit('generate', 'write')"
          >
            <v-progress-circular
              v-if="generatingGameDataToken === 'write'"
              indeterminate
              size="14"
              width="2"
            />
            {{ generatingGameDataToken === 'write' ? '生成中…' : '生成 Token' }}
          </button>
        </div>
        <code v-if="activeWriteToken">{{ maskedGameDataToken(activeWriteToken) }}</code>
        <small v-if="endfield">{{ endfieldAccessHint('endfield-data.write', true) }}</small>
      </div>
    </template>
    <RouterLink class="operator-account-action operator-account-action-link" to="/projects">
      前往 Token/授权管理
    </RouterLink>
  </div>
</template>
