<script setup lang="ts">
import { useOAuthConsent } from '../../composables/useOAuthConsent'
import { computed } from 'vue'

const {
  consentInfo,
  loading,
  submitting,
  errorMsg,
  submitError,
  selectedScopes,
  selectableScopes,
  defaultGrantsAll,
  grantedCodes,
  onlyOneSelected,
  isSelected,
  toggleScope,
  submit,
  cancel,
} = useOAuthConsent()
const redirectHost = computed(() => {
  try { return new URL(consentInfo.value?.redirectUri ?? '').host }
  catch { return '' }
})
</script>

<template>
  <div class="consent-page">
    <v-card class="consent-card m-a" max-width="480" width="100%">
      <!-- 标题区 -->
      <div class="consent-header">
        <p class="consent-kicker">SECURE CONNECTION</p>
        <div class="consent-title">授权确认</div>
        <div class="consent-sub" v-if="consentInfo">「{{ consentInfo.clientName }}」申请访问你的酸橙云账号</div>
      </div>

      <v-card-text>
        <!-- 加载中 -->
        <div v-if="loading" class="flex justify-center pa-8">
          <v-progress-circular indeterminate color="primary"></v-progress-circular>
        </div>

        <!-- 错误（确认单无效/已过期） -->
        <div v-else-if="errorMsg" class="text-center pa-4">
          <p class="mb-4">{{ errorMsg }}</p>
          <v-btn color="primary" variant="tonal" @click="cancel()">返回</v-btn>
        </div>

        <!-- 确认信息 -->
        <template v-else-if="consentInfo">
          <div class="m-4">
            <div class="m-0-4">第三方网站</div>
            <v-text-field
                :model-value="consentInfo.clientName"
                readonly
                variant="outlined"
                density="compact"
                hide-details="auto"
                class="m-4"
            ></v-text-field>

            <div class="m-0-4">申请的权限（已选 {{ selectedScopes.size }} / {{ selectableScopes.length }}）</div>
            <p v-if="defaultGrantsAll" class="mx-4 mt-2 text-caption">
              默认勾选该应用申请的全部权限。
            </p>
            <v-list class="m-4 consent-list" density="compact" variant="outlined">
              <v-list-item
                  v-for="scope in selectableScopes"
                  :key="scope.code"
                  @click="toggleScope(scope.code)"
              >
                <template v-slot:prepend>
                  <v-checkbox-btn
                      :model-value="isSelected(scope.code)"
                      :disabled="submitting || (isSelected(scope.code) && onlyOneSelected)"
                      color="primary"
                      class="mr-1"
                      @click.stop="toggleScope(scope.code)"
                  ></v-checkbox-btn>
                </template>
                <v-list-item-title class="text-wrap">
                  {{ scope.desc }}
                  <v-chip
                      v-if="grantedCodes.has(scope.code)"
                      size="x-small"
                      variant="tonal"
                      color="primary"
                      class="ml-2"
                  >已授权</v-chip>
                </v-list-item-title>
                <v-list-item-subtitle>{{ scope.code }}</v-list-item-subtitle>
              </v-list-item>
            </v-list>

            <div class="mx-4 text-break">授权后跳转至 <strong>{{ redirectHost || '应用回调地址' }}</strong></div>
            <p class="mx-4 text-caption text-break">{{ consentInfo.redirectUri }}</p>
          </div>

          <!-- 拒绝 / 同意 按钮（上下排列，同意授权为主操作） -->
          <v-alert v-if="submitError" type="error" variant="tonal" class="mb-3">
            {{ submitError }}
          </v-alert>
          <div class="consent-actions">
            <v-btn
                variant="tonal"
                size="large"
                class="consent-btn"
                :disabled="submitting"
                @click="submit(false)"
            >拒绝</v-btn>
            <v-btn
                color="primary"
                variant="flat"
                size="large"
                class="consent-btn"
                :loading="submitting"
                :disabled="submitting || selectedScopes.size === 0"
                @click="submit(true)"
            >同意授权</v-btn>
          </div>

          <div class="consent-tip">
            同意后将跳转回第三方网站。如需彻底收回该应用的全部权限，请前往「我的授权应用」撤销授权。
          </div>
        </template>
      </v-card-text>
    </v-card>
  </div>
</template>

<style scoped>
.consent-page {
  min-height: calc(100vh - 79px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 56px 24px 80px;
}

.consent-card {
  border: 1px solid var(--site-ink) !important;
  border-radius: 0 !important;
  background: var(--site-surface) !important;
  box-shadow: 14px 14px 0 var(--site-accent) !important;
  overflow: hidden;
}

/* 标题区 */
.consent-header {
  padding: 34px 34px 26px;
  border-bottom: 1px solid var(--site-line);
  text-align: left;
}

.consent-kicker {
  margin: 0 0 10px;
  color: var(--site-accent);
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.16em;
}

.consent-title {
  color: var(--site-ink);
  font-size: 30px;
  font-weight: 700;
  letter-spacing: -0.05em;
}

.consent-sub {
  margin-top: 8px;
  color: var(--site-muted);
  font-size: 13px;
  line-height: 1.6;
}

.consent-card :deep(.v-card-text) {
  padding: 28px 34px 34px;
}

.consent-card :deep(.v-field) {
  border-radius: 0;
  background: transparent;
}

.consent-card :deep(.v-label),
.consent-card .m-0-4 {
  color: var(--site-muted);
  font-size: 12px;
  font-weight: 650;
}

/* 权限列表间距 */
.consent-list {
  border: 1px solid var(--site-line) !important;
  border-radius: 0 !important;
  background: transparent !important;
}

/* 确认按钮 */
.consent-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin: 16px 0;
}

.consent-btn {
  min-width: 120px;
  border-radius: 0;
}

/* 底部安全提示 */
.consent-tip {
  font-size: 12px;
  color: var(--site-muted);
  text-align: center;
  margin: 0 8px 8px;
}

@media (max-width: 520px) {
  .consent-page {
    padding: 42px 16px 60px;
  }

  .consent-header,
  .consent-card :deep(.v-card-text) {
    padding-right: 22px;
    padding-left: 22px;
  }

  .consent-card {
    box-shadow: 8px 8px 0 var(--site-accent) !important;
  }

  .consent-actions {
    flex-direction: column-reverse;
  }

  .consent-btn {
    width: 100%;
  }
}
</style>
