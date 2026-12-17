/**
 * TCL 业务接口封装（登录、注册、资料、邮箱、OAuth 授权）
 *
 * 会话存取与统一请求封装（tclRequest）见 ./request，本文件只保留业务接口。
 */
import { clearTclSession, getTclToken, tclRequest, type TclResponse } from './request'

/** 登录/注册成功后返回的会话数据（LoginVO） */
export interface TclSessionVO {
  token: string
  uid: string | number
}

/** 用户资料（GET /user/profile） */
export interface TclProfileVO {
  uid: number
  email: string | null
  nickname: string
  avatar: string | null
  status: number
  registerTime: string
  lastLoginTime: string
}

/** 密码登录参数（accountType=password，邮箱与用户名二选一） */
export interface TclLoginByPasswordParams {
  accountType: 'password'
  /** 账号为邮箱时传 email，为用户名时传 userName */
  email?: string
  userName?: string
  password: string
}

/** 邮箱验证码登录参数（accountType=email，免密登录） */
export interface TclLoginByEmailParams {
  accountType: 'email'
  email: string
  verificationCode: string
}

/** 登录参数（POST /auth/login） */
export type TclLoginParams = (TclLoginByPasswordParams | TclLoginByEmailParams) & {
  oauthTemporary?: boolean
}

/** 普通登录与 OAuth 登录使用相同的账号识别规则。 */
export function loginParams(form: {
  accountType: string
  account: string
  password: string
  email: string
  verificationCode: string
}): TclLoginParams {
  if (form.accountType === 'email') {
    return { accountType: 'email', email: form.email, verificationCode: form.verificationCode }
  }
  return {
    accountType: 'password',
    password: form.password,
    ...(form.account.includes('@') ? { email: form.account } : { userName: form.account }),
  }
}

/** 注册参数（POST /auth/register，仅账号密码方式） */
export interface TclRegisterParams {
  oauthTemporary?: boolean
  registerType: 'password'
  userName: string
  email: string
  verificationCode: string
  password: string
  nickname?: string
}

/** OAuth 一次性票据（POST /oauth2/ticket） */
export interface TclTicketVO {
  ticket: string
  requires_consent: boolean
}

export interface OAuthAuthorizationParams {
  response_type: 'code'
  client_id: string
  redirect_uri: string
  scope?: string
  state?: string
  code_challenge?: string
  code_challenge_method?: string
}

/**
 * TCL 登出：
 * 1. 调用 TCL POST /auth/logout 使服务端会话 token 立即失效（文档 3.7 节）
 * 2. 无论成功与否都清除本地 TCL 会话（token 可能已过期/被踢，本地必须清）
 */
export async function logoutTclSession(): Promise<void> {
  const token = getTclToken()
  if (!token) return
  try {
    await tclRequest({ method: 'POST', url: '/auth/logout', token, silent: true })
  } catch {
    // 登出失败（如 token 已失效）不阻断本地清除
  } finally {
    if (token === getTclToken()) clearTclSession()
  }
}

/**
 * 登录（TCL POST /auth/login，无需登录态）
 * 密码登录传 email 或 userName；邮箱登录传 email + verificationCode
 * @param params 登录参数
 * @returns 登录会话（token + uid）
 */
export function login(params: TclLoginParams): Promise<TclResponse<TclSessionVO>> {
  return tclRequest<TclSessionVO>({
    method: 'POST',
    url: '/auth/login',
    data: params,
    auth: false,
  })
}

/**
 * 注册（TCL POST /auth/register，无需登录态，注册即自动登录）
 * @param params 注册参数
 * @returns 登录会话（token + uid）
 */
export function register(params: TclRegisterParams): Promise<TclResponse<TclSessionVO>> {
  return tclRequest<TclSessionVO>({
    method: 'POST',
    url: '/auth/register',
    data: params,
    auth: false,
  })
}

/** 仅为选定会话和当前授权请求签发一次性票据。 */
export function getOAuthTicket(
  token: string,
  data: OAuthAuthorizationParams,
): Promise<TclResponse<TclTicketVO>> {
  return tclRequest<TclTicketVO>({ method: 'POST', url: '/oauth2/ticket', token, data })
}

/**
 * 获取当前登录用户资料（TCL GET /user/profile，文档 3.3 节）
 */
export function getUserProfile(silent = false): Promise<TclResponse<TclProfileVO>> {
  return tclRequest<TclProfileVO>({ method: 'GET', url: '/user/profile', silent })
}

/**
 * 发送邮箱验证码（TCL POST /auth/send-code，文档 3.0 节）
 * 限流：同一邮箱跨用途共用 60 秒发送间隔，验证码有效期 5 分钟
 * @param email 目标邮箱
 * @param usage 用途标识：register=注册、login=登录、email=邮箱管理。找回密码走独立的重置接口。
 */
export function sendEmailCode(
  email: string,
  usage: 'register' | 'login' | 'email',
): Promise<TclResponse> {
  return tclRequest({
    method: 'POST',
    url: '/auth/send-code',
    data: { email, usage },
    auth: false,
  })
}

/**
 * 发送重设密码验证码（TCL POST /auth/reset-code，文档 3.5.1 节），验证码发到账号绑定的邮箱
 * @param account 邮箱或用户名
 */
export function sendResetCode(account: string): Promise<TclResponse> {
  return tclRequest({
    method: 'POST',
    url: '/auth/reset-code',
    data: { account },
    auth: false,
  })
}

/**
 * 忘记密码：提交新密码（TCL POST /auth/reset-password，文档 3.5.2 节）
 * 成功后服务端踢出该账号全部会话
 * @param account 邮箱或用户名（与发送验证码时一致）
 * @param code 收到的验证码
 * @param newPassword 新密码（6-32 位，仅数字、字母、@、下划线）
 */
export function resetPassword(
  account: string,
  code: string,
  newPassword: string,
): Promise<TclResponse> {
  return tclRequest({
    method: 'POST',
    url: '/auth/reset-password',
    data: { account, code, newPassword },
    auth: false,
  }).then(async (response) => {
    // 重置可能针对另一个账号。只根据当前会话的服务端校验结果决定是否失效。
    if (getTclToken()) await getUserProfile(true).catch(() => undefined)
    return response
  })
}

/**
 * 修改个人资料（昵称/头像）（TCL POST /user/profile/update，需登录）
 * 昵称最长 20 字符、头像地址最长 512；仅传需要修改的字段
 * @param data 修改参数 { nickname?, avatar? }
 */
export function updateProfile(data: { nickname?: string; avatar?: string }): Promise<TclResponse> {
  return tclRequest({
    method: 'POST',
    url: '/user/profile/update',
    data,
  })
}

/**
 * 绑定邮箱（TCL POST /user/email/bind，文档 3.6.1 节，需登录，仅无邮箱账号可绑）
 * @param email 新邮箱（全局唯一）
 * @param code 发到该邮箱的验证码（先调 sendEmailCode，usage=email）
 */
export function bindEmail(email: string, code: string): Promise<TclResponse> {
  return tclRequest({
    method: 'POST',
    url: '/user/email/bind',
    data: { email, code },
  })
}

/**
 * 发送换绑邮箱验证码（TCL POST /user/email/send-change-code，需登录，无参数）
 * 验证码由服务端发到当前绑定邮箱（前端只持有脱敏邮箱，无需也不能传邮箱）
 * 绑定邮箱发码仍走 sendEmailCode（usage=email）
 */
export function sendChangeEmailCode(): Promise<TclResponse> {
  return tclRequest({
    method: 'POST',
    url: '/user/email/send-change-code',
  })
}

/**
 * 换绑邮箱（TCL POST /user/email/change，需登录，验证旧邮箱与新邮箱）
 * 旧邮箱由服务端以当前绑定为准，前端无需（也不应）回传，只需旧邮箱验证码
 * @param oldCode 发到旧邮箱（当前绑定邮箱）的验证码（先调 sendChangeEmailCode）
 * @param newEmail 新邮箱（全局唯一）
 * @param newCode 发到新邮箱的验证码（先调 sendEmailCode，usage=email）
 */
export function changeEmail(
  oldCode: string,
  newEmail: string,
  newCode: string,
): Promise<TclResponse> {
  return tclRequest({
    method: 'POST',
    url: '/user/email/change',
    data: { oldCode, newEmail, newCode },
  })
}

/** OAuth 授权确认单权限条目（GET /oauth2/consent/info） */
export interface ConsentScopeItem {
  /** 权限标识（如 user.read） */
  code: string
  /** 权限中文描述 */
  desc: string
}

/** OAuth 授权确认单信息（GET /oauth2/consent/info） */
export interface ConsentInfoVO {
  /** 发起授权的用户 uid */
  uid: number
  /** 客户端 ID */
  clientId: string
  /** 客户端名称（第三方网站名） */
  clientName: string
  /** 授权回调地址 */
  redirectUri: string
  /** 确认页初始勾选的权限列表 */
  scopes: ConsentScopeItem[]
  /** 当前已授予该应用的权限（来自用户自定义授权范围；从未自定义过则为空数组） */
  grantedScopes: ConsentScopeItem[]
  /** 系统允许用户主动授予的权限 */
  selectableScopes: ConsentScopeItem[]
}

/**
 * 查询 OAuth 授权确认信息（TCL GET /oauth2/consent/info，需登录）
 * 确认页加载时调用：校验登录态并返回客户端名称与申请权限
 * @param pendingId 授权确认单 ID（authorize 302 携带）
 */
export function getConsentInfo(
  pendingId: string,
  token: string,
): Promise<TclResponse<ConsentInfoVO>> {
  return tclRequest<ConsentInfoVO>({
    method: 'GET',
    url: `/oauth2/consent/info?pending_id=${encodeURIComponent(pendingId)}`,
    token,
    silent: true,
  })
}

/**
 * 确认/拒绝 OAuth 授权（TCL POST /oauth2/consent，需登录，确认单一次性消费）
 * 同意则返回带授权码的回跳地址，拒绝则返回 error=access_denied 回跳地址
 * @param pendingId 授权确认单 ID
 * @param approve 是否同意授权
 * @param scopes 调整后的权限标识集合。省略表示沿用初始勾选。
 */
export function confirmConsent(
  pendingId: string,
  approve: boolean,
  token: string,
  scopes?: string[],
): Promise<TclResponse<string>> {
  return tclRequest<string>({
    method: 'POST',
    url: '/oauth2/consent',
    token,
    data: scopes ? { pending_id: pendingId, approve, scopes } : { pending_id: pendingId, approve },
    silent: true,
  })
}

/** 修改密码和注销成功后会话已失效，避免清除其他标签页刚登录的新会话。 */
async function finishAccountAction(url: string, data: Record<string, string>) {
  const token = getTclToken()
  await tclRequest({ method: 'POST', url, data, token })
  if (token !== getTclToken()) return false
  clearTclSession()
  return true
}

export function changePassword(oldPassword: string, newPassword: string) {
  return finishAccountAction('/user/password', { oldPassword, newPassword })
}

export interface LoginDevice {
  sessionId: string
  current: boolean
  clientId?: string | null
  loginTime?: string | null
}

export async function listLoginDevices(): Promise<LoginDevice[]> {
  const { data } = await tclRequest<LoginDevice[]>({ url: '/user/sessions' })
  if (
    !Array.isArray(data) ||
    data.some(
      (item) => !/^sid_[0-9a-f]{64}$/.test(item?.sessionId) || typeof item.current !== 'boolean',
    )
  ) {
    throw new Error('设备列表格式异常，请刷新后重试。')
  }
  return data
    .map(({ sessionId, current, clientId, loginTime }) => ({
      sessionId,
      current,
      clientId,
      loginTime,
    }))
    .sort(
      (a, b) =>
        Number(b.current) - Number(a.current) ||
        (b.loginTime || '').localeCompare(a.loginTime || ''),
    )
}

export async function kickLoginDevice(device: LoginDevice) {
  if (device.current !== false || !/^sid_[0-9a-f]{64}$/.test(device.sessionId)) {
    throw new Error('请选择其他设备。')
  }
  await tclRequest({ method: 'POST', url: `/user/sessions/${device.sessionId}/kick` })
}

export function sendDeleteAccountCode() {
  return tclRequest({ method: 'POST', url: '/user/account/send-delete-code' })
}

export function deleteAccount(code: string) {
  return finishAccountAction('/user/account/delete', { code })
}
