import type { AkDataSource } from '../../types/skland-import'
import { getTclToken, tclRequest, type TclResponse } from './request'

/**
 * 用户游戏数据管理接口（/user/ak-accounts）
 *
 * 面向已登录用户本人，查看与维护自己名下的游戏账号与干员数据；
 * 用户身份取自会话，不能通过请求参数指定或覆盖。
 * 与 OAuth 版（/oauth2/ak-accounts）业务逻辑一致，但无需 scope，登录即可调用。
 */

/** 已绑定的游戏账号（GET /user/ak-accounts） */
export interface AkAccountVO {
  /** 游戏账号 UID */
  akUid: string
  /** 角色昵称；未同步时可能为空 */
  nickName?: string | null
  /** 渠道名称；未同步时可能为空 */
  channelName?: string | null
  /** 数据来源，个人存档的 akUid 为完整存档 UID */
  source: AkDataSource
  /** 游戏档案备注 */
  note?: string | null
  /** 是否为用户设置的默认数据来源 */
  defaultFlag?: boolean
  /** 绑定关系创建时间（首次导入该账号数据时） */
  createTime: string
  /** 该账号干员数据最近一次导入时间 */
  updateTime: string
}

/** 干员记录（读取返回，数值字段恒为数字不返回 null） */
export interface AkOperatorVO {
  /** 稳定干员编码，业务关联请使用该字段 */
  id: string
  /** 数据库自增行 ID，仅供排查 */
  recordId: number
  /** 是否招募：0 否，1 是；兼容旧接口未提供时按已招募处理 */
  owned?: number
  /** 干员星级，0 表示未提供 */
  rarity: number
  /** 干员等级 */
  level: number
  /** 精英化阶段 */
  evolvePhase: number
  /** 基础技能等级 */
  mainSkillLevel: number
  /** 技能 1 等级或状态 */
  skill1: number
  /** 技能 2 等级或状态 */
  skill2: number
  /** 技能 3 等级或状态 */
  skill3: number
  /** 模组 X 数值 */
  equipX: number
  /** 模组 Y 数值 */
  equipY: number
  /** 模组 D 数值 */
  equipD: number
  /** 模组 A 数值 */
  equipA: number
  /** 模组 B 数值 */
  equipB: number
  /** 潜能等级（不是星级） */
  potentialRank: number
}

/** 某游戏账号的干员数据（GET /user/ak-accounts/operators） */
export interface AkOperatorListVO {
  /** 游戏账号 UID */
  akUid: string
  /** 干员记录列表，无数据时为空数组 */
  items: AkOperatorVO[]
}

/**
 * 上传的干员记录（POST /user/ak-accounts/operators/save）
 * 数值字段可省略、传 null 或空字符串，服务端统一按 0 落库（不表示沿用旧值）
 */
export interface AkOperatorSaveItem {
  /** 稳定干员编码，1-64 位可见 ASCII 字符；同一请求内不可重复 */
  id: string
  /** 是否持有：0 否 1 是；手动版缺省按 0 处理 */
  owned?: number | null | ''
  /** 干员星级，0~6 */
  rarity?: number | null | ''
  /** 干员等级，0~65535 */
  level?: number | null | ''
  /** 精英化阶段，0~255 */
  evolvePhase?: number | null | ''
  /** 基础技能等级，0~255 */
  mainSkillLevel?: number | null | ''
  /** 技能 1 等级或状态，0~255 */
  skill1?: number | null | ''
  /** 技能 2 等级或状态，0~255 */
  skill2?: number | null | ''
  /** 技能 3 等级或状态，0~255 */
  skill3?: number | null | ''
  /** 模组 X 数值，0~255 */
  equipX?: number | null | ''
  /** 模组 Y 数值，0~255 */
  equipY?: number | null | ''
  /** 模组 D 数值，0~255 */
  equipD?: number | null | ''
  /** 模组 A 数值，0~255 */
  equipA?: number | null | ''
  /** 模组 B 数值，0~255 */
  equipB?: number | null | ''
  /** 潜能等级，0~255 */
  potentialRank?: number | null | ''
}

/** 已拥有的皮肤，gainTs 为获得时间（Unix 秒），0 表示未知。 */
export interface AkSkinSaveItem {
  skinId: string
  gainTs: number
}

/** 保存请求体（POST /user/ak-accounts/operators/save） */
export interface AkSklandOperatorSaveParams {
  source: 'skland'
  playerInfo: {
    /** 目标游戏账号 UID，不超过 32 位可见 ASCII 字符；当前用户首次上传即建立绑定关系 */
    akUid: string
    /** 森空岛绑定项渠道名称，省略时沿用已有值 */
    channelName?: string
    /** 森空岛绑定项渠道标识，省略时沿用已有值 */
    channelMasterId?: string
    /** 森空岛绑定项角色昵称，省略时沿用已有值 */
    nickName?: string
  }
  /** 干员数组，不能为空 */
  operators: AkOperatorSaveItem[]
  /** 非空时全量同步该账号的皮肤集合。 */
  skins?: AkSkinSaveItem[]
  /** 筛选后的角色快照，序列化为 JSON 字符串。 */
  playerData?: string
}

interface AkCustomOperatorSaveParams {
  /** 目标个人存档在账号列表中返回的来源。 */
  source: AkDataSource
  subaccountInfo: { subaccountUid: string }
  operators: (AkOperatorSaveItem & { owned: number })[]
}

export type AkOperatorSaveParams = AkSklandOperatorSaveParams | AkCustomOperatorSaveParams

export interface AkProfileCreateResultVO {
  subaccountUid: string
  /** 建档平台标识 */
  source: string
}

/** 保存结果（POST /user/ak-accounts/operators/save） */
export interface AkOperatorSaveResultVO {
  /** 新增记录数 */
  createdCount: number
  /** 属性实际变化并更新的记录数 */
  updatedCount: number
  /** 与已存数据完全相同、未写库的记录数 */
  unchangedCount: number
}

/** 上传限流信息（保存接口返回 code=30006 时 data 的结构） */
export interface AkUploadLimitVO {
  /** 建议等待秒数 */
  retryAfterSeconds: number
}

/**
 * 查询当前用户已绑定的游戏账号列表（GET /user/ak-accounts，需登录）
 * 默认来源排在首位，其余条目按最近变更时间倒序
 * @returns 已绑定账号列表，无绑定时为空数组
 */
export function listAkAccounts(silent = false): Promise<TclResponse<AkAccountVO[]>> {
  return tclRequest<AkAccountVO[]>({
    method: 'GET',
    url: '/user/ak-accounts',
    silent,
    token: getTclToken(),
  })
}

export interface AkAccountNoteVO {
  akUid: string
  source: AkDataSource
  note: string | null
}

/** 更新指定档案的备注，传入空字符串时清空。 */
export function updateAkAccountNote(
  akUid: string,
  source: AkDataSource,
  note: string,
): Promise<TclResponse<AkAccountNoteVO>> {
  return tclRequest<AkAccountNoteVO>({
    method: 'POST',
    url: '/user/ak-accounts/note/update',
    data: { akUid, source, note },
    token: getTclToken(),
  })
}

/**
 * 读取指定游戏账号或个人存档的全部干员（GET /user/ak-accounts/operators，需登录）
 * 读取前服务端会核对归属，星级筛选由调用方完成
 * @param akUid 当前用户的游戏账号 UID 或完整存档 UID
 * @param source 账号数据来源
 * @returns 该账号的全部干员记录
 */
export function getAkOperators(
  akUid: string,
  source: AkDataSource,
  silent = false,
): Promise<TclResponse<AkOperatorListVO>> {
  return tclRequest<AkOperatorListVO>({
    method: 'GET',
    url: `/user/ak-accounts/operators?akUid=${encodeURIComponent(akUid)}&source=${encodeURIComponent(source)}`,
    silent,
    token: getTclToken(),
  })
}

/** 创建或获取当前用户的个人存档，建档平台使用后端默认值 custom。 */
export function createAkProfile(
  subaccountUid?: string,
  note?: string,
  silent = false,
): Promise<TclResponse<AkProfileCreateResultVO>> {
  return tclRequest<AkProfileCreateResultVO>({
    method: 'POST',
    url: '/user/ak-accounts/profiles',
    data: { ...(subaccountUid !== undefined && { subaccountUid }), ...(note !== undefined && { note }) },
    silent,
    token: getTclToken(),
  })
}

/** 每次调用都会占用一个新位置。响应丢失时只刷新档案，不重发创建请求。 */
export async function allocateAkProfile(refresh: () => Promise<void>, note?: string): Promise<AkProfileCreateResultVO> {
  if (!getTclToken()) throw new Error('请先登录酸橙云账号')
  try {
    const { data } = await createAkProfile(undefined, note, true)
    if (data?.subaccountUid?.trim() && data.source?.trim() && data.source !== 'skland') return data
  } catch (error) {
    const cause = error as { code?: number; msg?: string }
    if (cause?.code === 10003) throw new Error('10 个档案位均已占用，请删除一个档案后再试。')
    if (typeof cause?.code === 'number') throw new Error(cause.msg || '创建档案失败。')
  }
  await refresh().catch(() => undefined)
  throw new Error('未能确认建档结果，请先核对档案列表，避免重复创建。')
}

/** 删除游戏档案及其中的干员数据。目标 UID 和来源取自账号列表。 */
export function deleteAkProfile(akUid: string, source: AkDataSource): Promise<TclResponse<void>> {
  return tclRequest<void>({
    method: 'DELETE',
    url: `/user/ak-accounts/profiles?akUid=${encodeURIComponent(akUid)}&source=${encodeURIComponent(source)}`,
    token: getTclToken(),
  })
}

/**
 * 保存角色信息与干员数据（POST /user/ak-accounts/operators/save，需登录）
 * - 已存在的干员按属性比较后更新，不存在则新增；请求中未出现的干员不会被删除
 * - 同一游戏账号 2 秒内只接受一次保存，命中限流返回 code=30006（等待秒数见 data.retryAfterSeconds）
 * - 保存冲突返回 code=40004，调用方重试整个请求即可
 * @param params 森空岛使用 playerInfo，个人存档使用 subaccountInfo
 * @returns 新增 / 更新 / 未变化 的记录数，三项之和等于本次传入的干员数
 */
export function saveAkOperators(
  params: AkOperatorSaveParams,
  silent = false,
): Promise<TclResponse<AkOperatorSaveResultVO>> {
  return tclRequest<AkOperatorSaveResultVO>({
    method: 'POST',
    url: '/user/ak-accounts/operators/save',
    silent,
    data: params,
    token: getTclToken(),
  })
}
