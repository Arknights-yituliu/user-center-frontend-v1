<script setup>
import { useCodeCountdown } from '../../composables/useCodeCountdown'
import {ref} from "vue";
import {createMessage} from "../../utils/message";
import {useRouter, useRoute} from "vue-router";
import {sendResetCode, resetPassword} from "../../api/user-center/user-api";

/** 当前步骤：sendCode=账号验证 resetPassword=设置新密码 resetSuccessful=完成 */
const currentStepper = ref("sendCode")

/** 表单：account=邮箱或用户名 code=验证码 password/confirmPassword=新密码 */
const inputContent = ref({
    account: '',
    code: '',
    password: '',
    confirmPassword: '',
})

/** 加载状态 */
const resetLoading = ref(false)
const sendCodeLoading = ref(false)

/** 发送验证码倒计时（秒） */
const {codeCountdown, sent} = useCodeCountdown(
    () => inputContent.value.account,
    () => { inputContent.value.code = '' },
)

const router = useRouter()
const route = useRoute()

/** 基础非空校验 */
function checkField(value, label) {
    if (!value) {
        createMessage({text: `${label}不能为空`, type: "warning"})
        return false
    }
    return true
}

/** 校验密码规则（与 TCL 一致：6-32 位，数字、字母、@、下划线） */
function checkPassword(password) {
    if (!/^[A-Za-z0-9@_]{6,32}$/.test(password)) {
        createMessage({text: "密码需为 6-32 位，仅允许数字、字母、@、下划线", type: "warning"})
        return false
    }
    return true
}

/**
 * 发送重设密码验证码（TCL POST /auth/reset-code），验证码发到账号绑定的邮箱
 * 账号不存在和未绑定邮箱统一提示账号不存在。
 */
async function toSendCode() {
    if (sendCodeLoading.value || codeCountdown.value) return
    const account = inputContent.value.account.trim()
    if (!checkField(account, "账号")) {
        return
    }
    sendCodeLoading.value = true
    try {
        await sendResetCode(account)
        createMessage({text: "验证码已发送到该账号绑定的邮箱", type: "success"})
        sent(account)
    } catch {
        // 错误提示已在 tclRequest 内部统一弹出
    } finally {
        sendCodeLoading.value = false
    }
}

/**
 * 提交新密码（TCL POST /auth/reset-password），成功后踢出该账号全部会话
 */
function nextStep() {
    const form = inputContent.value
    if (!checkField(form.account.trim(), '账号')) return
    if (!/^\d{6}$/.test(form.code)) {
        createMessage({text: '请输入 6 位邮箱验证码', type: 'warning'})
        return
    }
    currentStepper.value = 'resetPassword'
}

async function toResetPassword() {
    const form = inputContent.value
    if (!checkField(form.account, "账号")) {
        return
    }
    if (!checkField(form.code, "验证码")) {
        return
    }
    if (!checkField(form.password, "新密码") || !checkPassword(form.password)) {
        return
    }
    if (form.confirmPassword !== form.password) {
        createMessage({text: "两次密码输入不一致", type: "warning"})
        return
    }
    resetLoading.value = true
    try {
        await resetPassword(form.account.trim(), form.code, form.password)
        currentStepper.value = "resetSuccessful"
    } catch {
        // 错误提示已在 tclRequest 内部统一弹出
    } finally {
        resetLoading.value = false
    }
}

/** 完成重置后跳转登录页（重置会踢出全部会话，需重新登录） */
function backToLogin() {
    router.push({name: "LOGIN", query: route.query})
}
</script>

<template>
  <div class="tool-page">
    <v-card class="tool-panel m-a" width="95%" rounded="4" elevation="0" border>
      <!-- 标题区 -->
      <div class="tool-header">
        <p class="eyebrow">ACCOUNT RECOVERY</p>
        <div class="tool-title">找回密码</div>
        <div class="tool-sub">通过绑定邮箱验证码重置密码。重置后会退出该账号的其他登录会话。</div>
      </div>

      <v-card-text>
        <v-stepper alt-labels v-model="currentStepper" hide-actions>
          <v-stepper-header>
            <v-stepper-item title="账号验证" value="sendCode">
              <template v-slot:icon>1</template>
            </v-stepper-item>

            <v-divider></v-divider>

            <v-stepper-item title="设置新密码" value="resetPassword">
              <template v-slot:icon>2</template>
            </v-stepper-item>

            <v-divider></v-divider>

            <v-stepper-item title="完成" value="resetSuccessful">
              <template v-slot:icon>3</template>
            </v-stepper-item>
          </v-stepper-header>

          <v-stepper-window>
            <!-- 第一步：账号验证 -->
            <v-stepper-window-item value="sendCode">
              <label class="m-0-4" for="retrieve-account">账号（邮箱或用户名）</label>
              <v-text-field
                  v-model="inputContent.account"
                  id="retrieve-account"
                  color="primary"
                  density="compact"
                  variant="outlined"
                  placeholder="请输入注册时的邮箱或用户名"
                  autocomplete="username"
                  class="m-4"
              ></v-text-field>

              <label class="m-0-4" for="retrieve-code">邮箱验证码</label>
              <!-- 6 位验证码分格输入（不设 color，避免 OTP 格子背景被染成主色） -->
              <v-otp-input
                  v-model="inputContent.code"
                  id="retrieve-code"
                  aria-label="邮箱验证码"
                  length="6"
                  type="number"
                  density="compact"
                  variant="outlined"
                  autocomplete="one-time-code"
                  class="m-4"
              ></v-otp-input>

              <!-- 获取验证码按钮放在验证码输入框下方，上间距收紧 -->
              <div class="flex justify-center mt-1 mb-4">
                <v-btn
                    color="primary"
                    variant="text"
                    :loading="sendCodeLoading"
                    :disabled="codeCountdown > 0"
                    @click="toSendCode"
                >{{ codeCountdown > 0 ? `${codeCountdown}s 后重发` : '获取验证码' }}</v-btn>
              </div>

              <div class="flex justify-center m-4">
                <v-btn
                    color="primary"
                    variant="flat"
                    text="下一步"
                    size="large"
                    class="step-btn"
                    :disabled="sendCodeLoading"
                    @click="nextStep"
                ></v-btn>
              </div>
            </v-stepper-window-item>

            <!-- 第二步：设置新密码 -->
            <v-stepper-window-item value="resetPassword">
              <v-btn variant="text" prepend-icon="mdi-arrow-left" :disabled="resetLoading"
                  @click="currentStepper = 'sendCode'">返回账号验证</v-btn>
              <label class="m-0-4" for="retrieve-password">新密码</label>
              <v-text-field
                  density="compact"
                  color="primary"
                  v-model="inputContent.password"
                  id="retrieve-password"
                  variant="outlined"
                  type="password"
                  placeholder="6-32 位，仅数字、字母、@、下划线"
                  autocomplete="new-password"
                  hide-details="auto"
                  class="m-4"
              ></v-text-field>

              <label class="m-0-4" for="retrieve-confirm-password">确认新密码</label>
              <v-text-field
                  density="compact"
                  color="primary"
                  v-model="inputContent.confirmPassword"
                  id="retrieve-confirm-password"
                  variant="outlined"
                  type="password"
                  placeholder="再次输入新密码"
                  autocomplete="new-password"
                  hide-details="auto"
                  class="m-4"
              ></v-text-field>

              <div class="flex justify-center m-4">
                <v-btn
                    color="primary"
                    variant="flat"
                    text="确认重置"
                    size="large"
                    class="step-btn"
                    :loading="resetLoading"
                    @click="toResetPassword"
                ></v-btn>
              </div>
            </v-stepper-window-item>

            <!-- 第三步：完成 -->
            <v-stepper-window-item value="resetSuccessful">
              <v-alert
                  class="m-4"
                  text="密码已重置，账号全部会话已下线，请使用新密码重新登录"
                  title="修改成功"
                  type="success"
                  variant="tonal"
              ></v-alert>
              <div class="flex justify-center m-4">
                <v-btn
                    color="primary"
                    variant="flat"
                    text="返回登录"
                    size="large"
                    class="step-btn"
                    @click="backToLogin"
                ></v-btn>
              </div>
            </v-stepper-window-item>
          </v-stepper-window>
        </v-stepper>

        <v-card title="你需要知道" color="primary" variant="tonal" class="m-12-4 tool-note">
          <v-card-text>
            <p>
              验证码将发送到账号绑定的邮箱，5 分钟内有效、一次性使用。
            </p>
            <p>
              *请使用用户名或已绑定的邮箱找回密码。
            </p>
          </v-card-text>
        </v-card>
      </v-card-text>
    </v-card>
  </div>
</template>

<style scoped>
.tool-page {
  display: flex;
  justify-content: center;
  padding: 70px 24px 90px;
}

.tool-panel {
  max-width: 720px;
  border: 1px solid var(--site-ink) !important;
  border-radius: 0 !important;
  background: var(--site-surface) !important;
  box-shadow: 14px 14px 0 var(--site-accent) !important;
  overflow: hidden;
}

.tool-header {
  padding: 34px 38px 28px;
  border-bottom: 1px solid var(--site-line);
}

.tool-title {
  margin-top: 12px;
  color: var(--site-ink);
  font-size: 32px;
  font-weight: 700;
  letter-spacing: -0.05em;
}

.tool-sub {
  max-width: 480px;
  margin-top: 9px;
  color: var(--site-muted);
  font-size: 14px;
  line-height: 1.7;
}

.tool-panel :deep(.v-card-text) {
  padding: 30px 38px 38px;
}

.tool-panel :deep(.v-field) {
  border-radius: 0;
  background: transparent;
}

.tool-panel .v-input,
.tool-panel .m-0-4 {
  max-width: 520px;
  margin-right: auto;
  margin-left: auto;
}

.tool-panel .m-0-4 {
  color: var(--site-muted);
  font-size: 12px;
  font-weight: 650;
}

.tool-panel .step-btn {
  width: 220px;
  border-radius: 0;
}

.tool-note {
  border: 1px solid var(--site-line) !important;
  border-radius: 0 !important;
  background: var(--site-accent-soft) !important;
}

.tool-note :deep(.v-card-title) {
  padding: 16px 18px 0;
  color: var(--site-ink);
  font-size: 13px;
  font-weight: 750;
}

.tool-note :deep(.v-card-text) {
  padding: 10px 18px 16px;
  color: var(--site-ink);
  font-size: 12px;
  line-height: 1.7;
}

.tool-panel :deep(.v-stepper-header) {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.tool-panel :deep(.v-stepper-header .v-divider) { display: none; }
.tool-panel :deep(.v-stepper-header .v-stepper-item) {
  min-width: 0;
  width: 100%;
  padding: 14px 0;
  font-size: 12px;
}
@media (max-width: 520px) {
  .tool-page {
    padding: 44px 16px 60px;
  }

  .tool-header,
  .tool-panel :deep(.v-card-text) {
    padding-right: 22px;
    padding-left: 22px;
  }

  .tool-panel {
    box-shadow: 8px 8px 0 var(--site-accent) !important;
  }
}
</style>
