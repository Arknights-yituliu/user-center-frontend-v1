import { getTclToken, tclRequest, type TclResponse } from './request'
import { TCL_CLIENT_ID } from './client-id'

/**
 * 个人访问令牌（PAT）
 *
 * 对应后端《PAT接口文档》第 5 节「用户自助管理面」：
 * - `POST /user/pat`：用当前登录会话签发一枚 PAT（明文形如 `tlc_pat_<64位hex>`）
 * - `GET  /user/pat/list`：查询我签发的全部 PAT（含已过期记录）
 * - `POST /user/pat/reset`：按 id 原子重置，沿用原签发时长
 * - `POST /user/pat/revoke`：按 id 撤销一条
 * - `POST /user/pat/revoke-all`：撤销本人名下全部 PAT
 *
 * 与旧的「自定义有效期 access_token」链路（`/user/oauth/custom-tokens/**`，2026-11-19 已删除）相比：
 * - 签发出来的是 PAT 而不是 access_token，只能用 `/pat/**` 消费，`/oauth2/**` 不认；
 * - 可用 `payload.game_uid` 指定读取账号或存档，终末地另用 `server_id` 指定服务器；
 *   签发后不可修改（改账号或服务器只能撤销重签）；
 * - 撤销按记录 `id` 定位，不再按明文。
 *
 * 请求体统一用蛇形字段（`expires_in` / `client_id` / `game_uid`），与后端 `@JsonProperty`
 * 声明一致；后端也接受驼峰别名，这里只发一种形态避免歧义。
 */

/**
 * PAT 绑定的自定义结构（`PatPayload`）
 *
 * 后端支持下列四个字段，未定义的键在反序列化时被静默忽略：
 * - `game_uid`：明日方舟预设读取目标或终末地角色 roleId，新令牌读取终末地玩家数据时必填；
 * - `server_id`：终末地服务器 ID，省略或空白按空串精确定位，不能自动切换其它服务器；
 * - `game_name`：仅随签发与列表透传，不参与取数；
 * - `source`：明日方舟读取时，带前缀的令牌仅在 source 为 skland 时读取森空岛，其他值或省略时读取个人存档。
 */
export interface PatPayload {
  /** 明日方舟账号 UID / 终末地角色 roleId */
  game_uid?: string | null
  /** 终末地服务器 ID，缺省按空串定位；明日方舟接口忽略 */
  server_id?: string | null
  /** 游戏名称，仅透传展示 */
  game_name?: string | null
  /** 明日方舟读取来源，签发时使用账号列表返回的 source */
  source?: string | null
}

/** 签发 PAT 的响应（`PatIssueVO`） */
export interface PatIssueVO {
  /** 记录主键，撤销按它定位 */
  id: number
  /** 令牌明文，形如 tlc_pat_<64位hex>，共 72 字符 */
  token: string
  /** 令牌前 12 位，仅用于辨认 */
  tokenPrefix: string
  /** 签发时填写的用途名称 */
  name: string
  /** 个人令牌固定 this_land_cloud */
  clientId: string
  /** 本次令牌携带的权限范围，逗号分隔 */
  scope: string
  /** 签发时指定的有效期（秒） */
  expiresIn: number
  /** 到期时间 */
  expireTime: string
  /** 绑定的游戏账号；未传 payload 时为 null 并省略该字段 */
  payload?: PatPayload | null
  /** 签发时间 */
  createdAt: string
}

/** PAT 列表项（`PatVO`），比签发响应多出使用时间与剩余有效期 */
export interface PatVO extends PatIssueVO {
  /** 最近一次使用时间，阶段一恒为 null */
  lastUsedAt?: string | null
  /** 剩余有效期（秒），小于等于 0 即已过期 */
  expiresInSeconds: number
}

/** 本应用同一档案的单项权限共用名额，忽略名称、签发入口与展示用游戏名。 */
export function matchesGamePat(pat: PatIssueVO, scope: string, target: PatPayload): boolean {
  const uid = target.game_uid?.trim()
  if (
    pat.clientId !== TCL_CLIENT_ID ||
    pat.scope !== scope ||
    !uid ||
    pat.payload?.game_uid?.trim() !== uid
  )
    return false
  switch (scope) {
    case 'endfield-data.read':
    case 'endfield-data.write':
      return (pat.payload.server_id?.trim() ?? '') === (target.server_id?.trim() ?? '')
    case 'arknights-data.read':
    case 'arknights-data.write':
      // 无前缀的旧 PAT 使用默认账号，不能作为某个账号的专属读取令牌。
      return (
        (scope !== 'arknights-data.read' || pat.token?.startsWith('tlc_pat_') === true) &&
        (pat.payload.source === 'skland') === (target.source === 'skland')
      )
    default:
      return false
  }
}

/** 权限覆盖范围仅用于提示，档案名额要求精确的单项权限。 */
export function endfieldAccessHint(scope: string, hasDefault = false): string {
  const codes = scope.split(',').map((code) => code.trim())
  const allows = (mode: string) =>
    codes.includes('all') ||
    codes.includes('gama-data.' + mode) ||
    codes.includes('endfield-data.' + mode)
  const read = hasDefault
    ? '终末地读取默认使用所选角色，也可指定本人已导入的其他角色和服务器。'
    : '终末地可指定本人已导入的角色和服务器读取，未指定时默认读取最近保存的玩家数据。'
  return [
    allows('read') ? read : '',
    allows('write') ? '终末地写入的角色和服务器由上传内容决定，不限于所选档案。' : '',
  ].join('')
}

/** 签发 PAT 的参数 */
export interface IssuePatParams {
  /** 用途名称，去空白后 1~50 字符 */
  name: string
  /** 有效期（秒），必须大于 0 */
  expiresIn: number
  /** 必填，至少一个系统可自助签发的权限标识，多个用英文逗号分隔 */
  scope: string
  /** 目标客户端，PAT 只支持个人令牌，留空或传平台客户端 */
  clientId?: string
  /** 可选读取目标，终末地玩家数据读取须按实际绑定填写 game_uid 和 server_id */
  payload?: PatPayload
}

export interface PatScopeOption {
  code: string
  desc: string
}

/** 后端允许用户自行签发的权限，不含管理员专用权限。 */
export function listPatScopes(): Promise<TclResponse<PatScopeOption[]>> {
  return tclRequest<PatScopeOption[]>({ url: '/open/oauth/scopes', auth: false })
}

/**
 * 用当前登录会话签发一枚 PAT（POST /user/pat）
 * 不消费、不轮转任何凭证；签发后明文可随时在列表里回看
 * @param params 签发参数
 */
export function issuePat(params: IssuePatParams): Promise<TclResponse<PatIssueVO>> {
  const body: Record<string, unknown> = {
    name: params.name,
    expires_in: params.expiresIn,
    scope: params.scope,
    client_id: params.clientId || TCL_CLIENT_ID,
  }
  if (params.payload) body.payload = params.payload
  return tclRequest<PatIssueVO>({
    method: 'POST',
    url: '/user/pat',
    data: body,
    token: getTclToken(),
  })
}

/**
 * 查询我的 PAT 列表（GET /user/pat/list）
 * 按签发时间倒序，包含已过期记录；过期与否看 expiresInSeconds
 */
export function listPats(): Promise<TclResponse<PatVO[]>> {
  return tclRequest<PatVO[]>({
    method: 'GET',
    url: '/user/pat/list',
    token: getTclToken(),
  })
}

/** 由服务端在同一事务内替换原记录，保留原应用、权限、档案和签发时长。 */
export function resetPat(id: number): Promise<TclResponse<PatIssueVO>> {
  return tclRequest<PatIssueVO>({
    method: 'POST',
    url: '/user/pat/reset',
    data: { id },
    token: getTclToken(),
  })
}

/**
 * 按 id 撤销一条 PAT（POST /user/pat/revoke）
 * 幂等：id 不存在或不属于本人时返回成功但不删任何行
 * @param id 列表项自带的主键
 */
export function revokePat(id: number): Promise<TclResponse<null>> {
  return tclRequest<null>({
    method: 'POST',
    url: '/user/pat/revoke',
    data: { id },
    token: getTclToken(),
  })
}

/**
 * 撤销本人名下全部 PAT（POST /user/pat/revoke-all）
 * 无请求体；账号侧安全事件（改密、删除应用）不会联动，只能主动调用
 */
export function revokeAllPats(): Promise<TclResponse<null>> {
  return tclRequest<null>({
    method: 'POST',
    url: '/user/pat/revoke-all',
  })
}
