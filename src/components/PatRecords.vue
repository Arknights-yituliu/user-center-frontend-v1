<script setup lang="ts">
import type { PatIssueVO } from '../api/user-center/pat-api'
import { maskTokenMiddle } from '../utils/token-display'

defineProps<{ records: PatIssueVO[]; busy: boolean }>()
defineEmits<{ copy: [pat: PatIssueVO]; revoke: [pat: PatIssueVO] }>()
</script>

<template>
  <div v-if="records.length" class="pat-records">
    <p>匹配的有效 PAT · {{ records.length }}</p>
    <ul>
      <li v-for="pat in records" :key="pat.id">
        <div>
          <strong>{{ pat.name || '未命名 PAT' }} · #{{ pat.id }}</strong>
          <code v-if="pat.token">{{ maskTokenMiddle(pat.token) }}</code>
        </div>
        <v-btn v-if="pat.token" icon="mdi-content-copy" variant="text" size="small"
          title="复制 PAT" :aria-label="`复制 PAT #${pat.id}`" @click="$emit('copy', pat)" />
        <v-btn icon="mdi-key-remove" variant="text" color="error" size="small" :disabled="busy"
          title="撤销 PAT" :aria-label="`撤销 PAT #${pat.id}`" @click="$emit('revoke', pat)" />
      </li>
    </ul>
  </div>
</template>

<style scoped>
.pat-records { font-size: 13px; overflow-wrap: anywhere; }
p, code { color: var(--site-muted); }
code { display: block; }
ul { list-style: none; padding: 0; }
li { display: flex; align-items: center; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--site-line); }
li > div { flex: 1; min-width: 0; }
</style>
