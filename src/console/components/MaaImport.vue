<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import {
  allocateAkProfile,
  getAkOperators,
  listAkAccounts,
  saveAkOperators,
  type AkAccountVO,
} from '../../api/user-center/ak-account-api'
import { mergeMaaOperators, parseMaaOperBox } from '../../utils/maa-operbox'
import { EMPTY_OPERATOR_STATIC_DATA, loadOperatorStaticData } from '../../utils/operator-table'
import { toOperatorSaveItem } from '../../utils/operator-roster'
import { akKey, akLabel } from '../game'
import { errorText, useAction, useLoad } from '../state'

const route = useRoute()
const content = ref('')
const targetKey = ref('')
const fileError = ref('')
const choosingFile = ref(false)
const { busy, error, notice, run } = useAction()
const accounts = useLoad<AkAccountVO[]>([], async () => (await listAkAccounts()).data ?? [])
const pendingArchive = ref<Awaited<ReturnType<typeof allocateAkProfile>>>()
const parsed = computed(() => {
  if (!content.value.trim()) return { rows: [], error: '' }
  try {
    return { rows: parseMaaOperBox(content.value), error: '' }
  } catch (reason) {
    return { rows: [], error: errorText(reason, '不能读取 MAA JSON。') }
  }
})

onMounted(accounts.load)
watch(content, () => {
  pendingArchive.value = undefined
})
watch(accounts.data, (list) => {
  if (targetKey.value && list.some((account) => akKey(account) === targetKey.value)) return
  const specified = list.find(
    (account) => account.akUid === route.query.akUid && account.source === route.query.source,
  )
  if (specified) targetKey.value = akKey(specified)
})

async function readFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  choosingFile.value = true
  fileError.value = ''
  try {
    content.value = await file.text()
  } catch (reason) {
    fileError.value = errorText(reason, '读取文件失败。')
  } finally {
    choosingFile.value = false
    input.value = ''
  }
}

function upload(saveAs: boolean): void {
  void run(async () => {
    const imported = parsed.value.rows
    if (!imported.length) throw new Error('请先导入包含已持有干员的 MAA JSON。')
    let archive = accounts.data.value.find((item) => akKey(item) === targetKey.value)
    if (saveAs) {
      const created = pendingArchive.value ?? (await allocateAkProfile(accounts.load))
      pendingArchive.value = created
      archive = {
        akUid: created.subaccountUid,
        source: created.source,
        createTime: '',
        updateTime: '',
      }
    }
    if (!archive) throw new Error('请选择一个目标档案。')
    const [cloud, metadata] = await Promise.all([
      saveAs
        ? Promise.resolve([])
        : getAkOperators(archive.akUid, archive.source).then((result) => result.data?.items ?? []),
      loadOperatorStaticData().catch(() => EMPTY_OPERATOR_STATIC_DATA),
    ])
    const merged = mergeMaaOperators(cloud, imported, metadata)
    const operators = merged.operators.map(toOperatorSaveItem)
    const { data } = await saveAkOperators(
      archive.source === 'skland'
        ? { source: 'skland', playerInfo: { akUid: archive.akUid }, operators }
        : { source: archive.source, subaccountInfo: { subaccountUid: archive.akUid }, operators },
    )
    pendingArchive.value = undefined
    if (saveAs) {
      await accounts.load()
      targetKey.value = akKey(archive)
    }
    notice.value = `导入完成。新增 ${data?.createdCount ?? 0} 条，更新 ${data?.updatedCount ?? 0} 条。`
    if (merged.unmatched.length) notice.value += ` ${merged.unmatched.length} 项技能或模组未匹配。`
  })
}
</script>

<template>
  <div class="cc-card-body cc-form">
    <p class="cc-muted">上传或粘贴 MAA 导出的干员识别 JSON。合并时保留档案中已有的数据。</p>
    <label class="cc-field"
      ><span>选择 JSON 文件</span
      ><input
        type="file"
        accept=".json,application/json"
        :disabled="busy || choosingFile"
        @change="readFile"
    /></label>
    <label class="cc-field"
      ><span>JSON 内容</span
      ><textarea v-model="content" rows="5" spellcheck="false" :disabled="busy" />
    </label>
    <p v-if="fileError || parsed.error" role="alert">{{ fileError || parsed.error }}</p>
    <p v-else-if="content.trim()" role="status">已识别 {{ parsed.rows.length }} 名已持有干员。</p>
    <label class="cc-field"
      ><span>目标档案</span
      ><select v-model="targetKey" :disabled="busy || accounts.loading.value">
        <option value="">选择现有档案</option>
        <option
          v-for="account in accounts.data.value"
          :key="akKey(account)"
          :value="akKey(account)"
        >
          {{ akLabel(account) }} · {{ account.source }}
        </option>
      </select></label
    >
    <div v-if="accounts.error.value" class="cc-toolbar">
      <p role="alert">{{ accounts.error.value }}</p>
      <button class="cc-btn" @click="accounts.load">重试读取档案</button>
    </div>
    <div class="cc-toolbar">
      <button
        :disabled="busy || choosingFile || !targetKey || !parsed.rows.length"
        class="cc-btn cc-primary"
        @click="upload(false)"
      >
        合并到档案</button
      ><button
        :disabled="busy || choosingFile || !parsed.rows.length"
        class="cc-btn"
        @click="upload(true)"
      >
        另存为个人存档
      </button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="notice" role="status">
      {{ notice }}
      <RouterLink class="cc-link" to="/console/gamedata/arknights">查看档案</RouterLink>
    </p>
  </div>
</template>
