<script setup>
import { useCodeCountdown } from '../../composables/useCodeCountdown'
import {ref} from "vue";
import '../../assets/css/account/login.v2.scss'
import {createMessage} from "../../utils/message";
import {useRoute, useRouter} from "vue-router";
import {login, loginParams, sendEmailCode} from "../../api/user-center/user-api";
import {useOAuthLogin, continueOAuth} from "../../composables/useOAuthLogin";

/** 登录表单：accountType=password 时用 账号(邮箱或用户名)+密码；accountType=email 时用 邮箱+验证码 */
const inputContent = ref({
    accountType: 'password',
    account: '',
    password: '',
    email: '',
    verificationCode: '',
})

/** 登录 / 发送验证码 的加载状态 */
const {flow, pendingId, checking, currentAccount, loginLoading, useCurrentAccount} = useOAuthLogin()
const sendCodeLoading = ref(false)
const switching = ref(false)

/** 发送验证码倒计时（秒） */
const {codeCountdown, sent} = useCodeCountdown(
    () => inputContent.value.email,
    () => { inputContent.value.verificationCode = '' },
)

const router = useRouter()

const route = useRoute()

function toRegister() {
    router.push({name: 'REGISTER', query: route.query})
}

function toRetrieve() {
    router.push({name: 'RETRIEVE', query: route.query})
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

async function toLogin() {
    if (!flow || loginLoading.value || checking.value || (currentAccount.value && !switching.value)) return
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
        const resp = await login({...loginParams(form), oauthTemporary: true})
        await continueOAuth(flow, resp.data?.token, true, router)
    } catch {
        // 错误提示已在 tclRequest 内部统一弹出
    } finally {
        loginLoading.value = false
    }
}
</script>

<template>
  <div class="auth-page">
    <section class="auth-intro">
      <div class="auth-intro-top">
        <img src="/logo.svg" alt="" width="40" height="40" />
        <span>一图流 / ACCOUNT</span>
      </div>
      <div class="auth-intro-copy">
        <p class="auth-kicker">SECURE ACCESS</p>
        <h1>确认一下，<br /><em>再继续。</em></h1>
        <p>选择用于第三方应用授权的账号。切换账号不会影响本站的登录状态。</p>
      </div>
      <div class="auth-intro-foot">
        <span>AUTH</span>
        <span>你的账号，由你决定</span>
      </div>
    </section>

    <v-card class="login-card m-a" max-width="440" width="100%">
      <!-- 标题区 -->
      <div class="login-header">
        <div class="login-title">酸橙云账号登录</div>
        <div class="login-sub">{{ pendingId ? '请使用发起授权的账号登录' : '请选择本次授权使用的酸橙云账号' }}</div>
      </div>

      <v-card-text v-if="!flow" role="alert">
        授权链接无效，请返回第三方应用重新发起授权。
      </v-card-text>
      <v-card-text v-else-if="checking" role="status">正在核对当前账号…</v-card-text>
      <v-card-text v-else-if="currentAccount && !switching">
        <div class="text-body-2 mb-2">当前登录账号</div>
        <strong class="text-break">{{ currentAccount.nickname || '酸橙云用户' }}</strong>
        <div class="mb-6">UID {{ currentAccount.uid }}</div>
        <v-btn block color="primary" :loading="loginLoading" @click="useCurrentAccount">使用当前账号继续</v-btn>
        <v-btn block variant="text" class="mt-2" :disabled="loginLoading" @click="switching = true">切换账号</v-btn>
      </v-card-text>
      <template v-else>
        <v-btn v-if="currentAccount" variant="text" prepend-icon="mdi-arrow-left" :disabled="loginLoading" @click="switching = false">返回当前账号</v-btn>
        <p class="mx-6 mb-4 text-body-2">本次登录仅用于授权，不会更改本站登录账号。</p>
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
            <v-btn v-if="!pendingId" text="没有账号，去注册" color="primary" variant="text" @click="toRegister()"></v-btn>
          </div>

          <v-card title="关于这次登录" color="primary" variant="tonal" class="m-12-4 account-note">
            <v-card-text>
              <p>
                使用密码登录时，如果账号绑定了邮箱，也可将邮箱作为账号进行登录。
              </p>
              <p>
                *此账号为酸橙云账号，与鹰角网络通行证(明日方舟游戏账号)无关，仅为保存您的干员练度数据使用
              </p>
              <p>
                *为了您的账号安全，注册时的密码不要与您其他重要账号的密码相同
              </p>
              <p>
                *请妥善保管好您的官网token和森空岛token
              </p>
            </v-card-text>
          </v-card>
        </v-card-text>
      </template>
    </v-card>
  </div>
</template>

<style scoped>
.auth-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(360px, 440px);
  gap: clamp(48px, 9vw, 150px);
  align-items: center;
  max-width: 1180px;
  min-height: calc(100vh - 79px);
  margin: 0 auto;
  padding: 64px 42px;
}

.auth-intro {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 560px;
  padding: 12px 0 0;
}

.auth-intro-top {
  display: flex;
  align-items: center;
  gap: 14px;
  color: var(--site-muted);
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.16em;
}

.auth-intro-top img {
  display: block;
  width: 40px;
  height: 40px;
  padding: 5px;
  border: 1px solid var(--site-ink);
  border-radius: 50%;
  background: var(--site-accent);
  filter: brightness(0) invert(1);
}

.auth-intro-copy {
  margin: auto 0;
  padding: 80px 0;
}

.auth-kicker {
  margin: 0;
  color: var(--site-accent);
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.16em;
}

.auth-intro h1 {
  margin: 20px 0 0;
  color: var(--site-ink);
  font-size: clamp(52px, 7vw, 92px);
  font-weight: 650;
  letter-spacing: -0.065em;
  line-height: 0.92;
}

.auth-intro h1 em {
  color: var(--site-accent);
  font-style: normal;
}

.auth-intro-copy > p:last-child {
  max-width: 390px;
  margin: 28px 0 0;
  color: var(--site-muted);
  font-size: 15px;
  line-height: 1.8;
}

.auth-intro-foot {
  display: flex;
  justify-content: space-between;
  padding-top: 18px;
  border-top: 1px solid var(--site-line);
  color: var(--site-muted);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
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

.login-sub {
  max-width: 330px;
  color: var(--site-muted);
  font-size: 13px;
  line-height: 1.65;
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

@media (max-width: 800px) {
  .auth-page {
    grid-template-columns: 1fr;
    gap: 28px;
    min-height: 0;
    padding: 42px 24px 56px;
  }

  .auth-intro {
    min-height: 0;
  }

  .auth-intro-copy {
    padding: 58px 0 42px;
  }

  .auth-intro h1 {
    font-size: 58px;
  }
}

@media (max-width: 480px) {
  .auth-page {
    padding-right: 16px;
    padding-left: 16px;
  }

  .auth-intro h1 {
    font-size: 48px;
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
