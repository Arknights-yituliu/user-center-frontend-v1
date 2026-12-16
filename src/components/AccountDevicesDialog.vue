<script setup lang="ts">
import { ref, watch } from 'vue'
import { listLoginDevices, kickLoginDevice, type LoginDevice } from '../api/user-center/user-api'
import { TCL_CLIENT_ID } from '../api/user-center/client-id'
import { accountTime } from '../utils/account-display'
import { createMessage } from '../utils/message'

const open = defineModel<boolean>({ required: true })
const devices = ref<LoginDevice[]>([])
const pending = ref<LoginDevice>()
const loading = ref(false)
const failed = ref(false)
const kicking = ref(false)
let request = 0

function app(device: LoginDevice) {
  return device.clientId === TCL_CLIENT_ID ? '酸橙云' : device.clientId || '未知应用'
}

async function refresh() {
  const id = ++request
  failed.value = false
  loading.value = true
  pending.value = undefined
  devices.value = []
  try {
    const data = await listLoginDevices()
    if (id === request) devices.value = data
  } catch {
    if (id === request) failed.value = true
  } finally {
    if (id === request) loading.value = false
  }
}

async function kick() {
  const target = pending.value
  if (kicking.value || !target || target.current) return
  kicking.value = true
  try {
    await kickLoginDevice(target)
    createMessage({ text: '该设备已退出登录', type: 'success' })
  } catch {
    // 请求层已提示错误，仍刷新以核对设备是否已经退出。
  } finally {
    kicking.value = false
    await refresh()
  }
}

watch(open, (visible) => {
  if (visible) void refresh()
  else {
    request++
    pending.value = undefined
    devices.value = []
  }
})
</script>
<template>
  <v-dialog v-model="open" :persistent="kicking" max-width="488" aria-labelledby="devices-title">
    <section class="account-dialog">
      <h2 id="devices-title">登录设备</h2>
      <template v-if="pending">
        <p>确认让 {{ accountTime(pending.loginTime) }} 登录「{{ app(pending) }}」的设备退出吗？</p>
        <footer>
          <button type="button" :disabled="kicking" @click="pending = undefined">取消</button>
          <button type="button" class="confirm" :disabled="kicking" @click="kick">
            {{ kicking ? '正在退出…' : '确认退出' }}
          </button>
        </footer>
      </template>
      <template v-else>
        <p v-if="loading" role="status">正在加载登录设备…</p>
        <p v-else-if="failed" role="alert">无法读取设备列表，请刷新重试。</p>
        <p v-else-if="!devices.length">暂无登录记录</p>
        <ul v-else>
          <li v-for="device in devices" :key="device.sessionId">
            <div>
              <strong>{{ app(device) }}</strong
              ><small>登录于 {{ accountTime(device.loginTime) }}</small>
            </div>
            <span v-if="device.current">当前设备</span>
            <button v-else type="button" @click="pending = device">退出该设备</button>
          </li>
        </ul>
        <footer>
          <button type="button" :disabled="loading" @click="refresh">刷新</button>
          <button type="button" class="confirm" @click="open = false">关闭</button>
        </footer>
      </template>
    </section>
  </v-dialog>
</template>
<style scoped src="../assets/css/account-dialog.css"></style>
<style scoped>
ul {
  padding: 0;
}
li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  border-bottom: 1px solid var(--site-line);
  padding: 12px 0;
}
small {
  display: block;
  margin-top: 4px;
  color: var(--site-muted);
}
p,
strong {
  overflow-wrap: anywhere;
}
li button,
li span {
  flex-shrink: 0;
}
</style>
