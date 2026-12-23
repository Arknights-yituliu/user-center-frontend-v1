<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  gameLabel,
  stageLabel,
  type GameDataImportTarget,
  type ImportOutcome,
} from '../types/skland-import'
import { createMessage } from '../utils/message'

const props = defineProps<{ results: ImportOutcome[] }>()
defineEmits<{ restart: [] }>()
const succeeded = computed(() => props.results.filter((item) => item.ok).length)
const title = computed(() => {
  if (props.results.some((item) => item.unconfirmed)) return '导入结果待确认'
  if (!succeeded.value) return '导入失败'
  return succeeded.value === props.results.length ? '导入成功' : '部分导入成功'
})

function archiveLink(target: GameDataImportTarget) {
  return target.game === 'arknights'
    ? { path: '/gamedata/arknights', query: { akUid: target.akUid, source: target.source } }
    : { path: '/gamedata/endfield', query: { roleId: target.roleId, serverId: target.serverId } }
}

function showTokenDevelopment(): void {
  createMessage({ text: 'Token 管理功能开发中，请前往 Token/授权管理。', type: 'info', duration: 2000 })
}
</script>

<template>
  <section class="import-results" aria-live="polite" aria-label="导入结果">
    <header>
      <h3>
        {{ title }} <small v-if="results.length > 1">{{ succeeded }}/{{ results.length }}</small>
      </h3>
      <v-btn variant="text" prepend-icon="mdi-refresh" @click="$emit('restart')">继续导入</v-btn>
    </header>
    <article v-for="item in results" :key="item.game">
      <strong>
        <v-icon
          :icon="item.ok ? 'mdi-check-circle-outline' : 'mdi-alert-circle-outline'"
          :color="item.ok ? 'success' : 'warning'"
        />
        {{ gameLabel(item.game) }}
        <template v-if="item.destination">
          <span v-if="item.destination.nickname"> · {{ item.destination.nickname }}</span>
          <template v-if="item.destination.game === 'arknights'">
            · UID {{ item.destination.akUid }} ·
            {{ item.destination.source === 'skland' ? '森空岛' : '个人档案' }}</template
          >
          <template v-else>
            · UID {{ item.destination.roleId }} · 服务器
            {{ item.destination.serverId || '默认' }}</template
          >
        </template>
      </strong>
      <p v-if="item.ok">{{ item.summary }}</p>
      <p v-else-if="item.unconfirmed">请求未收到确认，请查看游戏档案核对数据后再操作。</p>
      <p v-else-if="item.error" role="alert">
        {{ stageLabel(item.error.stage) }}失败：{{ item.error.message
        }}<span v-if="item.error.code != null">（{{ item.error.code }}）</span>
      </p>
      <div v-if="item.destination && (item.ok || item.unconfirmed)" class="actions">
        <v-btn
          :to="archiveLink(item.destination)"
          color="primary"
          variant="flat"
          append-icon="mdi-arrow-top-right"
          >查看游戏档案</v-btn
        >
        <template v-if="item.ok">
          <v-btn
            v-for="mode in ['只读', '只写']"
            :key="mode"
            class="text-none"
            variant="text"
            prepend-icon="mdi-key-outline"
            @click="showTokenDevelopment"
            >{{ mode }} Token</v-btn
          >
        </template>
      </div>
    </article>
  </section>
</template>

<style scoped>
.import-results {
  color: var(--site-ink);
  overflow-wrap: anywhere;
}
header,
.actions {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
header {
  justify-content: space-between;
}
article {
  display: grid;
  gap: 12px;
  padding: 16px 0;
  border-top: 1px solid var(--site-line);
}
p {
  font-size: 14px;
}
.actions a.v-btn {
  color: white !important;
}
@media (max-width: 600px) {
  .actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .actions a {
    grid-column: 1 / -1;
  }
  .actions button {
    padding-inline: 4px;
    letter-spacing: 0;
  }
}
</style>
