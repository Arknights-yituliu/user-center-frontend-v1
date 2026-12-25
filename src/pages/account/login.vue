<script setup>
import { useCodeCountdown } from '../../composables/useCodeCountdown'
import {ref} from "vue";
import '../../assets/css/account/login.v2.scss'
import {createMessage} from "../../utils/message";
import {useRoute, useRouter} from "vue-router";
import {setTclSession} from "../../api/user-center/request";
import {login, loginParams, sendEmailCode} from "../../api/user-center/user-api";
import {localReturnTo} from "../../composables/useOAuthLogin";

/** 登录表单：accountType=password 时用 账号(邮箱或用户名)+密码；accountType=email 时用 邮箱+验证码 */
const inputContent = ref({
    accountType: 'password',
    account: '',
    password: '',
    email: '',
    verificationCode: '',
})

/** 登录 / 发送验证码 的加载状态 */
const loginLoading = ref(false)
const sendCodeLoading = ref(false)

/** 发送验证码倒计时（秒） */
const {codeCountdown, sent} = useCodeCountdown(
    () => inputContent.value.email,
    () => { inputContent.value.verificationCode = '' },
)

const router = useRouter()
const route = useRoute()

const returnTo = localReturnTo(route.query.returnTo)
const query = returnTo ? {returnTo} : {}

function toRegister() {
    router.push({name: 'REGISTER', query})
}

function toRetrieve() {
    router.push({name: 'RETRIEVE', query})
}

/** 基础非空校验 */
function checkField(value, label) {
    if (!value) {
        createMessage({text: `${label}不能为空`, type: "warning"})
        return false
    }
    return true
}

/**
 * 发送登录邮箱验证码（TCL POST /auth/send-code，usage=login），成功后 60s 倒计时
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
        await sendEmailCode(email, "login")
        createMessage({text: "验证码发送成功", type: "success"})
        sent(email)
    } catch {
        // 错误提示已在 tclRequest 内部统一弹出
    } finally {
        sendCodeLoading.value = false
    }
}

/**
 * 登录成功后的统一处理：保存 TCL 会话并跳转
 * @param {{token:string, uid:string|number}} data TCL 登录返回的 LoginVO
 */
function handleLoginSuccess(data) {
    setTclSession(data.token, data.uid)
    if (route.name === 'ACCOUNT_HOME' || route.path === '/account/home') {
        createMessage({type: 'success', text: '登录成功'})
        // 站内会话（OAUTH_TOKEN）由 /account/home 解析 OAuth 回调 ?token= 时建立，此处无需处理
        setTimeout(() => {
            window.location.reload()
        }, 600)
        return
    }
    createMessage({type: 'success', text: returnTo ? '登录成功，正在返回原页面' : '登录成功，即将跳转到首页'})
    setTimeout(() => {
        window.location.href = returnTo || '/'
    }, 1500)
}

/**
 * 登录：按当前 tab 调 TCL /auth/login
 * - 密码登录：accountType=password，账号含 @ 视为邮箱否则视为用户名（兼容迁移用户）
 * - 邮箱登录：accountType=email，用验证码免密登录
 */
async function toLogin() {
    if (loginLoading.value) return
    const form = {...inputContent.value}
    form.account = form.account.trim()
    form.email = form.email.trim()
    if (form.accountType === 'password') {
        if (!checkField(form.account, "账号") || !checkField(form.password, "密码")) {
            return
        }
    } else {
        if (!checkField(form.email, "邮箱")) return
        if (!/^\d{6}$/.test(form.verificationCode)) {
            createMessage({text: '请输入 6 位邮箱验证码', type: 'warning'})
            return
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
            createMessage({text: "邮箱格式不正确", type: "warning"})
            return
        }
    }

    loginLoading.value = true
    try {
        const resp = await login(loginParams(form))
        handleLoginSuccess(resp.data)
    } catch {
        loginLoading.value = false
    }
}
</script>

<template>
  <div class="auth-page">
    <v-card class="login-card m-a" max-width="440" width="100%">
      <!-- 标题区 -->
      <div class="login-header">
        <div class="auth-brand"><img src="/logo.svg" alt="" width="28" height="28" /><span>酸橙云</span></div>
        <h1 class="login-title">登录酸橙云账号</h1>
      </div>

      <v-tabs v-model="inputContent.accountType" bg-color="primary" grow>
        <v-tab value="password">密码登录</v-tab>
        <v-tab value="email">邮箱验证码登录</v-tab>
      </v-tabs>

      <v-card-text>
        <v-tabs-window v-model="inputContent.accountType">
          <!-- 密码登录 -->
          <v-tabs-window-item value="password">
            <label class="m-0-4" for="login-account">账号（邮箱或用户名）</label>
            <v-text-field
                density="compact"
                id="login-account"
                v-model="inputContent.account"
                placeholder="绑定邮箱或用户名"
                autocomplete="username"
                color="primary"
                variant="outlined"
                class="m-4"
                @keyup.enter="toLogin"
            ></v-text-field>

            <label class="m-0-4" for="login-password">密码</label>
            <v-text-field
                density="compact"
                id="login-password"
                color="primary"
                v-model="inputContent.password"
                variant="outlined"
                type="password"
                placeholder="请输入登录密码"
                autocomplete="current-password"
                hide-details="auto"
                class="m-4"
                @keyup.enter="toLogin"
            ></v-text-field>
          </v-tabs-window-item>

          <!-- 邮箱验证码登录 -->
          <v-tabs-window-item value="email">
            <label class="m-0-4" for="login-email">邮箱</label>
            <v-text-field
                v-model="inputContent.email"
                id="login-email"
                color="primary"
                density="compact"
                variant="outlined"
                placeholder="请输入邮箱"
                autocomplete="email"
                class="m-4"
                @keyup.enter="toLogin"
            ></v-text-field>

            <label class="m-0-4" for="login-code">验证码</label>
            <!-- 6 位验证码分格输入 -->
            <div class="code-row">
              <v-otp-input
                  v-model="inputContent.verificationCode"
                  id="login-code"
                  aria-label="验证码"
                  length="6"
                  type="number"
                  density="compact"
                  variant="outlined"
                  autocomplete="one-time-code"
                  class="code-input"
              ></v-otp-input>
              <v-btn
                  color="primary"
                  variant="text"
                  :loading="sendCodeLoading"
                  :disabled="codeCountdown > 0"
                  @click="sendVerificationCode"
              >{{ codeCountdown > 0 ? `${codeCountdown}s 后重发` : '获取验证码' }}</v-btn>
            </div>
          </v-tabs-window-item>
        </v-tabs-window>

        <div class="flex justify-center m-4">
          <v-btn
              @click="toLogin"
              text="登录"
              color="primary"
              variant="flat"
              size="large"
              class="login-btn"
              :loading="loginLoading"
          ></v-btn>
        </div>

        <div class="auth-links">
          <v-btn text="忘记密码？" variant="text" color="primary" @click="toRetrieve()"></v-btn>
        </div>
        <div class="auth-register-link">
          <v-btn text="没有账号？注册" variant="text" color="primary" @click="toRegister()"></v-btn>
        </div>

        <p class="account-note">请不要使用鹰角网络通行证或游戏账号的密码。</p>
      </v-card-text>
    </v-card>
  </div>
</template>

<style scoped>
.auth-page {
  display: flex;
  justify-content: center;
  align-items: center;
  max-width: 620px;
  min-height: calc(100vh - 79px);
  margin: 0 auto;
  padding: 40px 42px 52px;
}

.login-card {
  border: 1px solid var(--site-ink) !important;
  border-radius: 0 !important;
  background: var(--site-surface) !important;
  box-shadow: 14px 14px 0 var(--site-accent) !important;
  overflow: hidden;
}

.login-header {
  padding: 24px 34px 18px;
  text-align: left;
}

.auth-brand { display:flex; align-items:center; gap:8px; margin-bottom:14px; color:var(--site-muted); font-size:13px; font-weight:700; }
.auth-brand img { display:block; }
.login-title {
  margin-bottom: 8px;
  color: var(--site-ink);
  font-size: 28px;
  font-weight: 700;
  letter-spacing: 0;
}

.login-card :deep(.v-tabs) {
  border-top: 1px solid var(--site-line);
  border-bottom: 1px solid var(--site-line);
  background: transparent !important;
}

.login-card :deep(.v-tab) {
  min-height: 44px;
  color: var(--site-muted);
  font-size: 12px;
  font-weight: 700;
}

.login-card :deep(.v-tab--selected) {
  color: var(--site-ink);
}

.login-card :deep(.v-tab__slider) {
  background: var(--site-accent);
}

.login-card :deep(.v-card-text) {
  padding: 22px 34px 28px;
}

.login-card :deep(.v-field) {
  border-radius: 0;
  background: transparent;
}

.login-card :deep(.v-label),
.login-card .m-0-4 {
  color: var(--site-muted);
  font-size: 12px;
  font-weight: 650;
}

.login-card :deep(.v-field--focused) {
  --v-field-border-opacity: 1;
}

.login-btn {
  width: 100%;
  border-radius: 0;
}

.account-note {
  margin: 16px 4px 0;
  color: var(--site-muted);
  font-size: 12px;
  line-height: 1.7;
}

@media (max-width: 800px) {
  .auth-page {
    min-height: 0;
    padding: 42px 24px 56px;
  }
}

@media (max-width: 480px) {
  .auth-page {
    padding-right: 16px;
    padding-left: 16px;
  }

  .login-header,
  .login-card :deep(.v-card-text) {
    padding-right: 22px;
    padding-left: 22px;
  }

  .login-card {
    box-shadow: 8px 8px 0 var(--site-accent) !important;
  }
}
.auth-links { display:flex; justify-content:center; gap:4px; flex-wrap:wrap; }
.auth-links .v-btn,
.auth-register-link .v-btn { min-width:0; padding:0 6px; border-radius:0; }
.auth-register-link { display:flex; justify-content:center; margin-top:2px; }
.code-row { display:flex; align-items:center; gap:8px; margin:0 0 16px; }
.code-input { flex:1; min-width:0; }
.code-row :deep(.v-btn) { flex:none; padding:0 4px; }
@media (max-width:480px) { .code-row { display:block; } .code-row :deep(.v-btn) { margin:4px 0 12px; padding:0; } }
</style>
