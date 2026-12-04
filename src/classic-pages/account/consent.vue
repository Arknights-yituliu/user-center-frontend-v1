<script setup lang="ts">
import { useOAuthConsent } from '../../composables/useOAuthConsent'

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
</script>

<template>
  <div class="consent-page">
    <!-- 渐变背景层 -->
    <div class="consent-bg"></div>

    <v-card class="consent-card m-a" max-width="480" width="100%">
      <!-- 标题区 -->
      <div class="consent-header">
        <div class="consent-title">授权确认</div>
        <div class="consent-sub" v-if="consentInfo">「{{ consentInfo.clientName }}」申请访问你的一图流账号</div>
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

            <div class="m-0-4">授权后将允许该网站（可自行增减）</div>
            <p v-if="defaultGrantsAll" class="mx-4 mt-2 text-caption">
              默认授予全部权限。调整后按实际勾选授权。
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
                <v-list-item-title>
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

            <div class="m-0-4">授权后跳转</div>
            <v-text-field
                :model-value="consentInfo.redirectUri"
                readonly
                variant="outlined"
                density="compact"
                hide-details="auto"
                class="m-4"
            ></v-text-field>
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
  position: relative;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

/* 渐变背景层 */
.consent-bg {
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.9) 0%, rgb(var(--v-theme-primary) / 0.08) 100%);
  z-index: 0;
}

[data-theme="dark"] .consent-bg {
  background: linear-gradient(135deg, rgba(30, 41, 59, 0.95) 0%, rgba(15, 23, 42, 0.95) 100%);
}

.consent-card {
  position: relative;
  z-index: 1;
  border-radius: 4px;
  overflow: hidden;
}

/* 标题区 */
.consent-header {
  padding: 28px 24px 20px;
  text-align: center;
}

.consent-title {
  font-size: 22px;
  font-weight: 600;
  margin-bottom: 6px;
}

.consent-sub {
  font-size: 13px;
  opacity: 0.6;
}

/* 权限列表间距 */
.consent-list {
  border-radius: 8px;
}

/* 确认按钮（上下排列） */
.consent-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin: 16px 0;
}

.consent-btn {
  width: 220px;
  border-radius: 4px;
}

/* 底部安全提示 */
.consent-tip {
  font-size: 12px;
  opacity: 0.5;
  text-align: center;
  margin: 0 8px 8px;
}
</style>
