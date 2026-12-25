<script setup>
import { useCodeCountdown } from '../../composables/useCodeCountdown'
import {ref} from "vue";
import '../../assets/css/account/login.v2.scss'
import '../../assets/css/account/login.v2.phone.scss'
import {createMessage} from "../../utils/message";
import {useRoute, useRouter} from "vue-router";
import {setTclSession} from "../../api/user-center/request";
import {register, sendEmailCode} from "../../api/user-center/user-api";
import {parseOAuthFlow, continueOAuth, localReturnTo} from "../../composables/useOAuthLogin";

/** 注册表单：用户名、密码、确认密码、邮箱、邮箱验证码均为必填，昵称选填 */
const inputContent = ref({
    userName: '',
    password: '',
    confirmPassword: '',
    email: '',
    verificationCode: '',
    nickname: '',
})

/** 注册 / 发送验证码 加载状态 */
const registerLoading = ref(false)
const sendCodeLoading = ref(false)

/** 发送验证码倒计时（秒） */
const {codeCountdown, sent} = useCodeCountdown(
    () => inputContent.value.email,
    () => { inputContent.value.verificationCode = '' },
)

const router = useRouter()
const route = useRoute()

const flow = parseOAuthFlow(route.query)
const returnTo = localReturnTo(route.query.returnTo)

function toLogin() {
    router.push({name: 'LOGIN', query: route.query})
}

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
 * 发送注册邮箱验证码（TCL POST /auth/send-code，usage=register），成功后 60s 倒计时
 */
async function sendVerificationCode() {
    if (sendCodeLoading.value || codeCountdown.value) return
    const email = inputContent.value.email.trim()
    if (!checkField(email, "邮箱")) {
        return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        createMessage({text: "邮箱格式不正确", type: "warning"})
        return
    }
    sendCodeLoading.value = true
    try {
        await sendEmailCode(email, "register")
        createMessage({text: "验证码发送成功", type: "success"})
        sent(email)
    } catch {
        // 错误提示已在 tclRequest 内部统一弹出
    } finally {
        sendCodeLoading.value = false
    }
}

/**
 * 注册：调用 TCL POST /auth/register（注册即自动登录）
 * 仅有账号密码一种注册方式：用户名、邮箱、邮箱验证码、密码必填，昵称选填
 */
async function toRegister() {
    if (registerLoading.value) return
    const form = {...inputContent.value}
    form.userName = form.userName.trim()
    form.email = form.email.trim()

    if (!checkField(form.userName, "用户名")) {
        return
    }
    if (!/^[A-Za-z0-9_]{3,20}$/.test(form.userName)) {
        createMessage({text: "用户名仅支持字母、数字、下划线，长度 3-20 位", type: "warning"})
        return
    }

    if (!checkField(form.email, "邮箱")) {
        return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
        createMessage({text: "邮箱格式不正确", type: "warning"})
        return
    }

    if (!/^\d{6}$/.test(form.verificationCode)) {
        createMessage({text: '请输入 6 位邮箱验证码', type: 'warning'})
        return
    }

    if (!checkField(form.password, "密码") || !checkPassword(form.password)) {
        return
    }
    if (form.confirmPassword !== form.password) {
        createMessage({text: "两次密码输入不一致", type: "warning"})
        return
    }

    // 昵称选填：填写时校验长度并提交
    const nickname = form.nickname.trim()
    if (nickname.length > 20) {
        createMessage({text: "昵称长度不能超过 20 个字符", type: "warning"})
        return
    }

    registerLoading.value = true
    try {
        const {data} = await register({
            registerType: 'password',
            userName: form.userName,
            email: form.email,
            password: form.password,
            verificationCode: form.verificationCode,
            nickname: nickname || undefined,
            ...(flow && {oauthTemporary: true}),
        })
        if (flow) {
            await continueOAuth(flow, data?.token, true, router)
            return
        }
        setTclSession(data.token, data.uid)
        createMessage({type: 'success', text: returnTo ? '注册成功，正在返回原页面' : '注册成功，正在前往首页'})
        await router.push(returnTo || '/')
    } catch {
        // 错误提示已在 tclRequest 内部统一弹出
    } finally {
        registerLoading.value = false
    }
}
</script>

<template>
  <div class="auth-page">
    <v-card class="login-card m-a" max-width="440" width="100%">
      <div class="login-header">
        <div class="auth-brand"><img src="/logo.svg" alt="" width="28" height="28" /><span>酸橙云</span></div>
        <h1 class="login-title">创建酸橙云账号</h1>
        <div v-if="flow" class="login-sub">注册后继续第三方授权。</div>
      </div>
      <div class="auth-divider"></div>

      <v-card-text>
        <label class="m-0-4" for="register-username">用户名</label>
        <v-text-field density="compact" id="register-username" v-model="inputContent.userName"
          placeholder="3-20 位，仅字母、数字、下划线" autocomplete="username" color="primary"
          variant="outlined" class="m-4"></v-text-field>

        <label class="m-0-4" for="register-email">邮箱</label>
        <v-text-field density="compact" id="register-email" v-model="inputContent.email"
          variant="outlined" placeholder="用于验证身份与找回密码" autocomplete="email" color="primary"
          class="m-4"></v-text-field>

        <label class="m-0-4" for="register-code">邮箱验证码</label>
        <div class="code-row">
          <v-otp-input v-model="inputContent.verificationCode" id="register-code" aria-label="邮箱验证码"
            length="6" type="number" density="compact" variant="outlined" autocomplete="one-time-code"
            class="code-input"></v-otp-input>
          <v-btn color="primary" variant="text" :loading="sendCodeLoading" :disabled="codeCountdown > 0"
            @click="sendVerificationCode">{{ codeCountdown > 0 ? `${codeCountdown}s 后重发` : '获取验证码' }}</v-btn>
        </div>

        <label class="m-0-4" for="register-password">密码</label>
        <v-text-field density="compact" id="register-password" color="primary" v-model="inputContent.password"
          variant="outlined" type="password" placeholder="6-32 位，仅数字、字母、@、下划线"
          autocomplete="new-password" hide-details="auto" class="m-4"></v-text-field>

        <label class="m-0-4" for="register-confirm-password">确认密码</label>
        <v-text-field density="compact" id="register-confirm-password" color="primary"
          v-model="inputContent.confirmPassword" variant="outlined" type="password" placeholder="再次输入密码"
          autocomplete="new-password" hide-details="auto" class="m-4"></v-text-field>

        <div class="flex justify-center m-4">
          <v-btn @click="toRegister" text="创建账号" color="primary" variant="flat" size="large"
            class="login-btn" :loading="registerLoading"></v-btn>
        </div>
        <div class="auth-links">已有账号？<v-btn text="登录" variant="text" color="primary" @click="toLogin"></v-btn></div>
        <p class="account-note">邮箱用于接收验证码和找回密码。</p>
      </v-card-text>
    </v-card>
  </div>
</template>

<style scoped>
.auth-page { display:flex; justify-content:center; align-items:center; max-width:620px; min-height:calc(100vh - 79px); margin:0 auto; padding:40px 42px 52px; }
.login-card { border:1px solid var(--site-ink) !important; border-radius:0 !important; background:var(--site-surface) !important; box-shadow:14px 14px 0 var(--site-accent) !important; overflow:hidden; }
.login-header { padding:24px 34px 18px; text-align:left; }
.auth-brand { display:flex; align-items:center; gap:8px; margin-bottom:14px; color:var(--site-muted); font-size:13px; font-weight:700; }
.auth-brand img { display:block; }
.login-title { margin:0 0 8px; color:var(--site-ink); font-size:28px; font-weight:700; }
.login-sub { max-width:330px; color:var(--site-muted); font-size:13px; line-height:1.65; }
.auth-divider { border-top:1px solid var(--site-line); }
.auth-links { display:flex; justify-content:center; align-items:center; gap:2px; color:var(--site-muted); font-size:13px; }
.auth-links .v-btn { min-width:0; padding:0 4px; border-radius:0; }
.login-card :deep(.v-card-text) { padding:18px 34px 28px; }
.login-card :deep(.v-field) { border-radius:0; background:transparent; }
.login-card :deep(.v-label), .login-card .m-0-4 { color:var(--site-muted); font-size:12px; font-weight:650; }
.login-btn { width:100%; border-radius:0; }
.code-row { display:flex; align-items:center; gap:8px; margin:0 0 16px; }
.code-input { flex:1; min-width:0; }
.code-row :deep(.v-btn) { flex:none; padding:0 4px; }
.account-note { margin:16px 4px 0; color:var(--site-muted); font-size:12px; line-height:1.7; }
@media (max-width:800px) { .auth-page { min-height:0; padding:42px 24px 56px; } .login-header { padding:22px 22px 16px; } .login-card :deep(.v-card-text) { padding:8px 22px 24px; } }
@media (max-width:480px) { .auth-page { padding-right:16px; padding-left:16px; } .login-title { font-size:24px; } .login-card { box-shadow:8px 8px 0 var(--site-accent) !important; } .code-row { display:block; } .code-row :deep(.v-btn) { margin:4px 0 12px; padding:0; } }
</style>
