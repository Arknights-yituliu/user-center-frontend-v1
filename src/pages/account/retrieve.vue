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
    if (resetLoading.value) return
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
        <div class="auth-brand"><img src="/logo.svg" alt="" width="28" height="28" /><span>酸橙云</span></div>
        <h1 class="tool-title">找回密码</h1>
        <div class="tool-sub">重置后，该账号会在所有设备上退出登录。</div>
      </div>

      <v-card-text>
        <div v-if="currentStepper === 'sendCode'" class="recovery-step">
          <div class="step-caption">输入账号，我们会向绑定邮箱发送验证码。</div>
          <label class="m-0-4" for="retrieve-account">账号（邮箱或用户名）</label>
          <v-text-field v-model="inputContent.account" id="retrieve-account" color="primary" density="compact"
            variant="outlined" placeholder="请输入注册时的邮箱或用户名" autocomplete="username" class="m-4"></v-text-field>

          <label class="m-0-4" for="retrieve-code">邮箱验证码</label>
          <div class="code-row">
            <v-otp-input v-model="inputContent.code" id="retrieve-code" aria-label="邮箱验证码" length="6"
              type="number" density="compact" variant="outlined" autocomplete="one-time-code" class="code-input"></v-otp-input>
            <v-btn color="primary" variant="text" :loading="sendCodeLoading" :disabled="codeCountdown > 0"
              @click="toSendCode">{{ codeCountdown > 0 ? `${codeCountdown}s 后重发` : '获取验证码' }}</v-btn>
          </div>

          <div class="flex justify-center m-4">
            <v-btn color="primary" variant="flat" text="下一步" size="large" class="step-btn"
              :disabled="sendCodeLoading" @click="nextStep"></v-btn>
          </div>
        </div>

        <div v-else-if="currentStepper === 'resetPassword'" class="recovery-step">
          <v-btn class="back-step" variant="text" prepend-icon="mdi-arrow-left" :disabled="resetLoading"
            @click="currentStepper = 'sendCode'">返回上一步</v-btn>
          <div class="step-caption">设置一个新的登录密码。</div>
          <label class="m-0-4" for="retrieve-password">新密码</label>
          <v-text-field density="compact" color="primary" v-model="inputContent.password" id="retrieve-password"
            variant="outlined" type="password" placeholder="6-32 位，仅数字、字母、@、下划线"
            autocomplete="new-password" hide-details="auto" class="m-4"></v-text-field>

          <label class="m-0-4" for="retrieve-confirm-password">确认新密码</label>
          <v-text-field density="compact" color="primary" v-model="inputContent.confirmPassword"
            id="retrieve-confirm-password" variant="outlined" type="password" placeholder="再次输入密码"
            autocomplete="new-password" hide-details="auto" class="m-4"></v-text-field>

          <div class="flex justify-center m-4">
            <v-btn color="primary" variant="flat" text="确认重置" size="large" class="step-btn"
              :loading="resetLoading" @click="toResetPassword"></v-btn>
          </div>
        </div>

        <div v-else class="success-state">
          <v-icon icon="mdi-check-circle-outline" size="40" color="primary"></v-icon>
          <h2>密码已重置</h2>
          <p>所有旧会话已退出，请使用新密码重新登录。</p>
          <div class="flex justify-center m-4">
            <v-btn color="primary" variant="flat" text="返回登录" size="large" class="step-btn" @click="backToLogin"></v-btn>
          </div>
        </div>

        <p v-if="currentStepper === 'sendCode'" class="tool-note">验证码发送至绑定邮箱，5 分钟内有效。</p>
        <v-btn v-if="currentStepper !== 'resetSuccessful'" variant="text" color="primary"
          :disabled="resetLoading" @click="backToLogin">返回登录</v-btn>
      </v-card-text>
    </v-card>
  </div>
</template>

<style scoped>
.tool-page { display:flex; justify-content:center; align-items:center; min-height:calc(100vh - 79px); padding:40px 24px 52px; }
.tool-panel { width:100%; max-width:520px; border:1px solid var(--site-ink) !important; border-radius:0 !important; background:var(--site-surface) !important; box-shadow:14px 14px 0 var(--site-accent) !important; overflow:hidden; }
.tool-header { padding:24px 34px 18px; border-bottom:1px solid var(--site-line); }
.auth-brand { display:flex; align-items:center; gap:8px; margin-bottom:14px; color:var(--site-muted); font-size:13px; font-weight:700; }
.auth-brand img { display:block; }
.tool-title { margin:0 0 8px; color:var(--site-ink); font-size:28px; font-weight:700; }
.tool-sub { color:var(--site-muted); font-size:13px; line-height:1.6; }
.tool-panel :deep(.v-card-text) { padding:18px 34px 28px; }
.tool-panel :deep(.v-field) { border-radius:0; background:transparent; }
.tool-panel .v-input, .tool-panel .m-0-4 { max-width:100%; margin-right:auto; margin-left:auto; }
.tool-panel .m-0-4 { color:var(--site-muted); font-size:12px; font-weight:650; }
.tool-panel .step-btn { width:100%; border-radius:0; }
.code-row { display:flex; align-items:center; gap:8px; margin:0 0 16px; }
.code-input { flex:1; min-width:0; }
.code-row :deep(.v-btn) { flex:none; padding:0 4px; }
.step-caption { margin:0 0 16px; color:var(--site-muted); font-size:13px; line-height:1.6; }
.tool-note { margin:10px 0; color:var(--site-muted); font-size:12px; line-height:1.6; }
.tool-panel :deep(.v-stepper-header) { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); margin:0 -34px 18px; border-bottom:1px solid var(--site-line); box-shadow:none; }
.tool-panel :deep(.v-stepper-header .v-divider) { display:none; }
.tool-panel :deep(.v-stepper-header .v-stepper-item) { min-width:0; width:100%; padding:12px 0; color:var(--site-muted); font-size:12px; }
.tool-panel :deep(.v-stepper-item--selected) { color:var(--site-ink); }
.tool-panel :deep(.v-stepper-item__avatar) { background:transparent; color:currentColor; font-size:12px; }
.success-state { padding:18px 0 10px; text-align:center; }
.success-state h2 { margin:12px 0 6px; color:var(--site-ink); font-size:22px; }
.success-state p { margin:0; color:var(--site-muted); font-size:13px; line-height:1.6; }
.back-step { margin-bottom:10px; padding-left:0; }
@media (max-width:520px) { .tool-page { min-height:0; padding:28px 16px 44px; } .tool-header { padding:22px 22px 16px; } .tool-panel :deep(.v-card-text) { padding:8px 22px 24px; } .tool-panel :deep(.v-stepper-header) { margin-right:-22px; margin-left:-22px; } .tool-panel { box-shadow:8px 8px 0 var(--site-accent) !important; } .code-row { display:block; } .code-row :deep(.v-btn) { margin:4px 0 12px; padding:0; } }
</style>
