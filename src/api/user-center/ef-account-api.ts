import type { EndfieldCardDetail } from '../skland-endfield-api'
import type { PatVO } from './pat-api'
import { getTclToken, tclRequest } from './request'

export interface EfAccount {
  nickName?: string | null
  serverName?: string | null
  note?: string | null
  playerDataImported?: boolean
  roleId: string
  serverId: string
  source: string
  createTime: string | null
  updateTime: string
}

export interface EfPlayerData {
  roleId: string
  serverId: string
  playerData: EndfieldCardDetail
  updateTime: string
}

type EfIdentity = Pick<EfAccount, 'roleId' | 'serverId'>

function completeIdentity(target: EfIdentity) {
  return (
    typeof target?.roleId === 'string' &&
    !!target.roleId.trim() &&
    typeof target.serverId === 'string' &&
    !!target.serverId.trim()
  )
}

function requireIdentity(target: EfIdentity) {
  if (!completeIdentity(target)) throw new Error('角色和服务器信息不完整。')
}

function checkIdentity(target: EfIdentity, result: EfIdentity) {
  if (result?.roleId !== target.roleId || result.serverId !== target.serverId) {
    throw new Error('返回的角色或服务器与所选档案不一致，请刷新后核对。')
  }
}

export function isEfProfilePat(pat: PatVO, target: EfIdentity): boolean {
  return (
    (pat.scope === 'endfield-data.read' || pat.scope === 'endfield-data.write') &&
    pat.payload?.game_uid?.trim() === target.roleId &&
    pat.payload?.server_id?.trim() === target.serverId
  )
}

// 明确使用正式会话，与 OAuth 授权流程的临时会话隔离。
export async function listEfAccounts(silent = false): Promise<EfAccount[]> {
  const response = await tclRequest<EfAccount[]>({
    url: '/user/ef-accounts',
    silent,
    token: getTclToken(),
  })
  if (!Array.isArray(response.data)) throw new Error('游戏档案读取失败')
  return response.data.filter(completeIdentity)
}

export async function getEfPlayerData(
  roleId: string,
  serverId: string,
): Promise<EfPlayerData | null> {
  requireIdentity({ roleId, serverId })
  const query = new URLSearchParams({ roleId, serverId })
  const response = await tclRequest<EfPlayerData | null>({
    url: `/user/ef-accounts/player-data?${query}`,
    token: getTclToken(),
  })
  if (response.data) checkIdentity({ roleId, serverId }, response.data)
  return response.data ?? null
}

/** 首次导入自动建立绑定，再次导入整份更新玩家数据。 */
export async function saveEfPlayerData(
  data: {
    roleId: string
    serverId: string
    serverType: string
    serverName: string
    nickName: string
    playerData: EndfieldCardDetail
  },
  silent = false,
): Promise<Omit<EfPlayerData, 'playerData'>> {
  requireIdentity(data)
  for (const identity of [data.playerData, data.playerData.base]) {
    if (!identity) continue
    for (const key of ['roleId', 'serverId'] as const) {
      if (identity[key] != null && String(identity[key]) !== data[key]) {
        throw new Error('玩家数据中的角色或服务器与目标档案不一致。')
      }
    }
  }
  const response = await tclRequest<Omit<EfPlayerData, 'playerData'>>({
    method: 'POST',
    url: '/user/ef-accounts/player-data/save',
    silent,
    data,
    token: getTclToken(),
  })
  checkIdentity(data, response.data)
  return response.data
}

/** 寻访绑定也能维护备注和删除。旧版列表没有导入标记时保留原有读取行为。 */
export async function loadEfProfileData(target: EfAccount): Promise<EfPlayerData | null> {
  if (target.playerDataImported === false) return null
  return getEfPlayerData(target.roleId, target.serverId)
}

export async function updateEfNote({ roleId, serverId }: EfIdentity, note: string) {
  requireIdentity({ roleId, serverId })
  if (Array.from(note).length > 255) throw new Error('备注最多 255 个字符。')
  const { data } = await tclRequest<EfIdentity & { note: string | null }>({
    method: 'POST',
    url: '/user/ef-accounts/note/update',
    data: { roleId, serverId, note },
    token: getTclToken(),
  })
  checkIdentity({ roleId, serverId }, data)
  return data.note
}

export async function deleteEfProfile({ roleId, serverId }: EfIdentity) {
  requireIdentity({ roleId, serverId })
  const query = new URLSearchParams({ roleId, serverId })
  await tclRequest<void>({
    method: 'DELETE',
    url: '/user/ef-accounts/profiles?' + query,
    token: getTclToken(),
  })
}
