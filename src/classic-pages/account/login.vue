<script setup lang="ts">
import {ref} from "vue";
import '../../assets/css/account/login.v2.scss'
import {createMessage} from "../../utils/message";
import {useRoute, useRouter} from "vue-router";
import {login, loginParams, sendEmailCode, type TclSessionVO} from "../../api/user-center/user-api";
import {setTclSession} from "../../api/user-center/request";
import {localReturnTo} from "../../composables/useOAuthLogin";

defineOptions({name: 'ClassicLoginPage'})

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

const returnTo = localReturnTo(route.query.returnTo)
const query = returnTo ? {returnTo} : {}

function toRegister() {
    router.push({name: 'REGISTER', query})
}

function toRetrieve() {
    router.push({name: 'RETRIEVE', query})
}

/** 基础非空校验 */
function checkField(value: string, label: string) {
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
function handleLoginSuccess(data: TclSessionVO) {
    setTclSession(data.token, data.uid)
    if (route.name === 'ACCOUNT_HOME' || route.path === '/account/home') {
        createMessage({type: 'success', text: '登录成功'})
        // 站内会话（OAUTH_TOKEN）由 /account/home 解析 OAuth 回调 ?token= 时建立，此处无需处理
        setTimeout(() => {
            window.location.reload()
        }, 600)
        return
    }
    createMessage({type: 'success', text: '登录成功，即将转跳到首页'})
    setTimeout(() => {
        window.location.href = returnTo || '/classic/'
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
        const resp = await login(loginParams(form))
        handleLoginSuccess(resp.data)
    } catch {
        // 错误提示已在 tclRequest 内部统一弹出
    } finally {
        loginLoading.value = false
    }
}
</script>

<template>
  <div class="login-page">
    <!-- 渐变背景层 -->
    <div class="login-bg"></div>

    <v-card class="login-card m-a" max-width="440" width="100%">
      <!-- 标题区 -->
      <div class="login-header">
        <div class="login-title">酸橙云账号登录</div>
        <div class="login-sub">使用统一用户中心（UserCenter）账号登录</div>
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

        <v-card title="账号须知" color="primary" variant="tonal" class="m-12-4">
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
    </v-card>
  </div>
</template>

<style scoped>
.login-page {
    position: relative;
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
}

/* 渐变背景层 */
.login-bg {
    position: absolute;
    inset: 0;
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.9) 0%, rgb(var(--v-theme-primary) / 0.08) 100%);
    z-index: 0;
}

[data-theme="dark"] .login-bg {
    background: linear-gradient(135deg, rgba(30, 41, 59, 0.95) 0%, rgba(15, 23, 42, 0.95) 100%);
}

.login-card {
    position: relative;
    z-index: 1;
    border-radius: 4px;
    overflow: hidden;
}

/* 登录方式 tab：选中为白色，未选中为灰白色，便于在主题色背景上区分 */
.login-card :deep(.v-tab) {
    color: rgb(255 255 255 / 0.72);
    font-weight: 700;
}

.login-card :deep(.v-tab--selected) {
    color: #fff;
}

/* 标题区 */
.login-header {
    padding: 28px 24px 20px;
    text-align: center;
}

.login-title {
    font-size: 22px;
    font-weight: 600;
    margin-bottom: 6px;
}

.login-sub {
    font-size: 13px;
    opacity: 0.6;
}

/* 登录按钮 */
.login-btn {
    width: 200px;
    border-radius: 8px;
}
</style>
