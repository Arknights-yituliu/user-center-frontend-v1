<script setup lang="ts">
import { ref } from 'vue'
import { listAkAccounts, type AkAccountVO } from '../api/user-center/ak-account-api'
import { listEfAccounts, type EfAccount } from '../api/user-center/ef-account-api'
import GamePatIssuePanel from '../components/GamePatIssuePanel.vue'
import SecondaryPageHeader from '../components/SecondaryPageHeader.vue'
import '../assets/css/game-archives.css'

const akAccounts = ref<AkAccountVO[]>([])
const efAccounts = ref<EfAccount[]>([])
const loading = ref(true)
const error = ref('')

async function loadAccounts() {
  const [ak, ef] = await Promise.allSettled([listAkAccounts(), listEfAccounts()])
  if (ak.status === 'fulfilled') akAccounts.value = ak.value.data ?? []
  if (ef.status === 'fulfilled') efAccounts.value = ef.value
  if (ak.status === 'rejected' || ef.status === 'rejected') error.value = '部分游戏档案加载失败'
  loading.value = false
}

void loadAccounts()
</script>

<template>
  <main class="common-data-page">
    <SecondaryPageHeader
      title-id="pat-issue-title"
      kicker="PERSONAL ACCESS TOKEN"
      title-a="签发 PAT"
      visual-icon="mdi-key-plus"
    />
    <RouterLink class="d-inline-flex align-center my-5" to="/projects">
      <v-icon icon="mdi-arrow-left" size="18" />返回 Token/授权管理
    </RouterLink>
    <GamePatIssuePanel
      :ak-accounts="akAccounts"
      :ef-accounts="efAccounts"
      :accounts-loading="loading"
      :accounts-error="error"
    />
  </main>
</template>
