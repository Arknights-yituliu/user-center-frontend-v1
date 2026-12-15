<script setup>
import {onMounted, ref} from "vue";
import '../../assets/css/account/login.v2.scss'
import {createMessage} from "../../utils/message";
import {useRoute, useRouter} from "vue-router";
import {getTclToken, setTclSession} from "../../api/user-center/request";
import {getOAuthTicket, login, sendEmailCode} from "../../api/user-center/user-api";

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
const codeCountdown = ref(0)

const router = useRouter()
const route = useRoute()

/** OAuth 授权回跳地址：authorize 未登录时会 302 到本页并携带 ?redirect=<authorize完整地址>，登录成功后换取一次性票据并回跳继续授权 */
const oauthRedirect = ref("")
/** 普通站内登录成功后的回跳地址，由登录守卫通过 ?returnTo= 传入 */
const returnTo = ref("")

/**
 * 登录成功后若处于 OAuth 授权回跳流程：
 * 1. 用刚登录的会话 token 调 POST /oauth2/ticket 换取一次性票据
 * 2. 携带 tcl_ticket 回跳 authorize（跨站票据方案，不依赖 Cookie，登录页与 TCL 不同域名也可用）
 */
async function redirectIfOAuth() {
    if (!oauthRedirect.value || !getTclToken()) {
        return
    }
    try {
        const resp = await getOAuthTicket()
        const ticket = resp.data && resp.data.ticket
        if (!ticket) {
            createMessage({text: "换取登录票据失败：响应中无 ticket", type: "error"})
            return
        }
        // 携带 tcl_ticket 回跳原 authorize 地址；replace 避免票据残留浏览器历史
        const target = new URL(oauthRedirect.value)
        // 清除旧参数，避免新旧票据值冲突
        target.searchParams.delete("uc_ticket")
        target.searchParams.set("tcl_ticket", ticket)
        createMessage({text: "登录成功，已换取票据，正在回跳授权页…", type: "success"})
        window.location.replace(target.toString())
    } catch {
        // 错误提示已在 tclRequest 内部统一弹出
    }
}

onMounted(() => {
    // 解析 OAuth 授权回跳参数（authorize 未登录时 302 带 ?redirect=<authorize地址> 跳到本页）
    oauthRedirect.value = new URLSearchParams(window.location.search).get("redirect") || ""
    const candidate = new URLSearchParams(window.location.search).get("returnTo") || ""
    // 只接受站内绝对路径，避免把登录页变成外部跳转入口
    returnTo.value = candidate.startsWith("/") && !candidate.startsWith("//") ? candidate : ""
    // 已有本地 TCL 会话且处于 OAuth 回跳流程：直接用现有会话换票回跳，无需再次手动登录
    if (oauthRedirect.value && getTclToken()) {
        redirectIfOAuth()
    }
})

/** 跳转注册页：处于 OAuth 回跳流程时携带 redirect，供注册成功后回跳授权 */
/** 跳转注册页与找回密码页：继续携带当前回跳上下文 */
function buildAuthQuery() {
  const query = {}
  if (oauthRedirect.value) {
    query.redirect = oauthRedirect.value
  }
  if (returnTo.value) {
    query.returnTo = returnTo.value
  }
  return query
}

function toRegister() {
  router.push({name: 'REGISTER', query: buildAuthQuery()})
}

/** 跳转忘记密码页 */
function toRetrieve() {
  router.push({name: "RETRIEVE", query: buildAuthQuery()})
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
    const email = inputContent.value.email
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
        // 发送成功后开始 60s 倒计时
        codeCountdown.value = 60
        const timer = setInterval(() => {
            codeCountdown.value--
            if (codeCountdown.value <= 0) {
                clearInterval(timer)
            }
        }, 1000)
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

    if (oauthRedirect.value) {
        redirectIfOAuth()
        return
    }
    if (route.name === 'ACCOUNT_HOME' || route.path === '/account/home') {
        createMessage({type: 'success', text: '登录成功'})
        // 站内会话（OAUTH_TOKEN）由 /account/home 解析 OAuth 回调 ?token= 时建立，此处无需处理
        setTimeout(() => {
            window.location.reload()
        }, 600)
        return
    }
    createMessage({type: 'success', text: returnTo.value ? '登录成功，正在返回原页面' : '登录成功，即将转跳到首页'})
    setTimeout(() => {
        window.location.href = returnTo.value || '/'
    }, 1500)
}

/**
 * 登录：按当前 tab 调 TCL /auth/login
 * - 密码登录：accountType=password，账号含 @ 视为邮箱否则视为用户名（兼容迁移用户）
 * - 邮箱登录：accountType=email，用验证码免密登录
 */
async function toLogin() {
    const form = inputContent.value
    if (form.accountType === 'password') {
        if (!checkField(form.account, "账号") || !checkField(form.password, "密码")) {
            return
        }
    } else {
        if (!checkField(form.email, "邮箱") || !checkField(form.verificationCode, "验证码")) {
            return
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
            createMessage({text: "邮箱格式不正确", type: "warning"})
            return
        }
    }

    loginLoading.value = true
    try {
        // 密码登录：邮箱与用户名二选一；邮箱验证码登录：email + verificationCode
        const payload = {accountType: form.accountType}
        if (form.accountType === 'password') {
            if (form.account.includes("@")) {
                payload.email = form.account
            } else {
                payload.userName = form.account
            }
            payload.password = form.password
        } else {
            payload.email = form.email
            payload.verificationCode = form.verificationCode
        }
        const resp = await login(payload)
        handleLoginSuccess(resp.data || {})
    } catch {
        // 错误提示已在 tclRequest 内部统一弹出
    } finally {
        loginLoading.value = false
    }
}
</script>

<template>
  <div class="auth-page">
    <v-card class="login-card m-a" max-width="440" width="100%">
      <!-- 标题区 -->
      <div class="login-header">
        <div class="login-title">登录酸橙云账号</div>
      </div>

      <v-tabs v-model="inputContent.accountType" bg-color="primary" grow>
        <v-tab value="password">密码登录</v-tab>
        <v-tab value="email">邮箱验证码登录</v-tab>
      </v-tabs>

      <v-card-text>
        <v-tabs-window v-model="inputContent.accountType">
          <!-- 密码登录 -->
          <v-tabs-window-item value="password">
            <div class="m-0-4">账号（邮箱或用户名）</div>
            <v-text-field
                density="compact"
                v-model="inputContent.account"
                placeholder="绑定邮箱或用户名"
                color="primary"
                variant="outlined"
                class="m-4"
                @keyup.enter="toLogin"
            ></v-text-field>

            <div class="m-0-4">密码</div>
            <v-text-field
                density="compact"
                color="primary"
                v-model="inputContent.password"
                variant="outlined"
                type="password"
                placeholder="请输入登录密码"
                hide-details="auto"
                class="m-4"
                @keyup.enter="toLogin"
            ></v-text-field>
          </v-tabs-window-item>

          <!-- 邮箱验证码登录 -->
          <v-tabs-window-item value="email">
            <div class="m-0-4">邮箱</div>
            <v-text-field
                v-model="inputContent.email"
                color="primary"
                density="compact"
                variant="outlined"
                placeholder="请输入邮箱"
                class="m-4"
                @keyup.enter="toLogin"
            ></v-text-field>

            <div class="m-0-4">验证码</div>
            <!-- 6 位验证码分格输入，输完自动触发登录（不设 color，避免 OTP 格子背景被染成主色） -->
            <v-otp-input
                v-model="inputContent.verificationCode"
                length="6"
                type="number"
                density="compact"
                variant="outlined"
                class="m-4"
                @finish="toLogin"
            ></v-otp-input>

            <!-- 获取验证码按钮放在验证码输入框下方，上间距收紧 -->
            <div class="flex justify-center mt-1 mb-4">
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

        <div class="flex justify-center">
          <v-btn text="忘记密码？" variant="text" color="primary" @click="toRetrieve()"></v-btn>
          <v-btn text="没有账号，去注册" color="primary" variant="text" @click="toRegister()"></v-btn>
        </div>

        <v-card title="第一次来？" color="primary" variant="tonal" class="m-12-4 account-note">
          <v-card-text>
            <p>
              这是用于一图流相关服务的账号，不是鹰角网络通行证或明日方舟游戏账号。还没有账号的话，可以直接注册一个。
            </p>
            <p>
              如果你已经绑定邮箱，也可以直接使用邮箱作为账号登录。
            </p>
          </v-card-text>
        </v-card>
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
  padding: 64px 42px;
}

.login-card {
  border: 1px solid var(--site-ink) !important;
  border-radius: 0 !important;
  background: var(--site-surface) !important;
  box-shadow: 14px 14px 0 var(--site-accent) !important;
  overflow: hidden;
}

.login-header {
  padding: 34px 34px 26px;
  text-align: left;
}

.login-title {
  margin-bottom: 8px;
  color: var(--site-ink);
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.04em;
}

.login-card :deep(.v-tabs) {
  border-top: 1px solid var(--site-line);
  border-bottom: 1px solid var(--site-line);
}

.login-card :deep(.v-tab) {
  min-height: 48px;
  color: rgb(255 255 255 / 0.72);
  font-size: 12px;
  font-weight: 700;
}

.login-card :deep(.v-tab--selected) {
  color: #fff;
}

.login-card :deep(.v-card-text) {
  padding: 28px 34px 34px;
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
  border: 1px solid var(--site-line) !important;
  border-radius: 0 !important;
  background: var(--site-accent-soft) !important;
}

.account-note :deep(.v-card-title) {
  padding: 16px 18px 0;
  color: var(--site-ink);
  font-size: 13px;
  font-weight: 750;
}

.account-note :deep(.v-card-text) {
  padding: 10px 18px 16px;
  color: var(--site-ink);
  font-size: 12px;
  line-height: 1.7;
}

.account-note p + p {
  margin-top: 8px;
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
</style>
