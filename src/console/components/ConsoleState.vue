<script setup lang="ts">
defineProps<{ loading?: boolean; error?: string; empty?: string }>()
</script>

<template>
  <div v-if="loading" class="cc-state" role="status">正在加载…</div>
  <div v-else-if="error" class="cc-state" role="alert">
    <p>{{ error }}</p>
    <slot name="retry" />
  </div>
  <div v-else-if="empty" class="cc-state">
    <v-icon icon="mdi-folder-open-outline" size="27" aria-hidden="true" />
    <p>{{ empty }}</p>
    <slot name="empty" />
  </div>
  <slot v-else />
</template>
