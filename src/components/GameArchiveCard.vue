<script setup lang="ts">
import sklandIcon from '../assets/skland.webp'
import { formatDateTime } from '../utils/archive-time'
defineProps<{
  selected: boolean
  uid: string
  titleText: string
  skland: boolean
  server: string
  note?: string | null
  updated: string
}>()
</script>
<template>
  <button
    type="button"
    class="operator-account-card"
    :aria-pressed="selected"
    :class="{ 'operator-account-card-active': selected }"
  >
    <span class="operator-account-card-title-row">
      <span class="operator-account-card-title">{{ titleText }}</span>
      <v-icon
        v-if="selected"
        class="operator-account-check"
        icon="mdi-check-circle"
        size="18"
        aria-hidden="true"
      />
    </span>
    <span class="operator-account-card-subtitle">
      <img v-if="skland" class="operator-account-source-icon" :src="sklandIcon" alt="森空岛来源" />
      <span v-if="server" class="operator-account-channel-badge">
        {{ server }}
      </span>
      <span v-if="note && note.trim() !== titleText">{{ note }}</span>
    </span>
    <span v-if="uid?.trim()" class="operator-account-card-meta">
      <span>UID</span>
      <strong>{{ uid }}</strong>
    </span>
    <span class="operator-account-card-meta">
      <span>更新于</span>
      <strong>{{ formatDateTime(updated) }}</strong>
    </span>
  </button>
</template>
