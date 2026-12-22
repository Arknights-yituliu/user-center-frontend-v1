<script setup lang="ts">
import { ref } from 'vue'
import { copyText } from '../utils/copy-text'

type Mode = 'read' | 'write'
defineProps<{
  busy: boolean
  noteLimit: number
  result?: { uid: string; tokens: { mode: Mode; token?: string }[] }
}>()
const emit = defineEmits<{ submit: [note: string, modes: Mode[]]; close: [] }>()
const note = ref('')
const modes = ref<Mode[]>(['read'])
const labels = { read: '只读 Token', write: '只写 Token' }
const visible = ref<Partial<Record<Mode, boolean>>>({})
const feedback = ref('')

async function copy(mode: Mode, token: string) {
  try {
    await copyText(token)
    feedback.value = `${labels[mode]} 已复制`
  } catch {
    visible.value[mode] = true
    feedback.value = '复制失败，请手动复制。'
  }
}
</script>

<template>
  <v-dialog :model-value="true" :persistent="busy" max-width="440" aria-labelledby="archive-title"
    @update:model-value="!$event && !busy && emit('close')">
    <v-card v-if="!result" rounded="4">
      <v-card-title id="archive-title">创建游戏档案</v-card-title>
      <form @submit.prevent="!busy && emit('submit', note, [...modes])">
        <v-card-text>
          <v-text-field v-model="note" label="档案备注（选填）" :maxlength="noteLimit"
            variant="outlined" density="compact" :disabled="busy" hide-details />
          <fieldset class="mt-5 border-0">
            <legend>签发 Token</legend>
            <div class="d-flex flex-wrap ga-3">
              <v-checkbox v-for="(label, mode) in labels" :key="mode" v-model="modes"
                :label="label" :value="mode" color="primary" density="compact" hide-details :disabled="busy" />
            </div>
          </fieldset>
        </v-card-text>
        <v-card-actions class="justify-end">
          <v-btn type="button" :disabled="busy" @click="emit('close')">取消</v-btn>
          <v-btn type="submit" color="primary" variant="flat" :loading="busy">创建档案</v-btn>
        </v-card-actions>
      </form>
    </v-card>
    <v-card v-else rounded="4">
      <v-card-title id="archive-title">档案创建成功</v-card-title>
      <v-card-text>
        <p class="text-medium-emphasis">UID {{ result.uid }}</p>
        <div v-for="{ mode, token } in result.tokens" :key="mode" class="mt-4">
          <div class="d-flex align-center">
            <strong>{{ labels[mode] }}</strong>
            <v-spacer />
            <template v-if="token">
              <v-btn size="small" variant="text" :aria-label="(visible[mode] ? '隐藏' : '显示') + labels[mode]"
                :icon="visible[mode] ? 'mdi-eye-off-outline' : 'mdi-eye-outline'" @click="visible[mode] = !visible[mode]" />
              <v-btn size="small" variant="text" color="primary" prepend-icon="mdi-content-copy"
                :aria-label="'复制' + labels[mode]" @click="copy(mode, token)">复制</v-btn>
            </template>
          </div>
          <code v-if="token">{{ visible[mode] ? token : `•••••••• ${token.length > 8 ? token.slice(-6) : ''}` }}</code>
          <p v-else role="alert">未能确认签发结果，请在该档案的 Token 区核对。</p>
        </div>
        <p v-if="result.tokens.some(item => item.token)" class="mt-5 text-medium-emphasis">将对应的 Token 复制到第三方工具中，即可同步游戏数据。</p>
        <p role="status">{{ feedback }}</p>
      </v-card-text>
      <v-card-actions><v-btn color="primary" @click="emit('close')">完成</v-btn></v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
code { overflow-wrap: anywhere; user-select: all; }
</style>
