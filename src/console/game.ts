import {
  createAkProfile,
  listAkAccounts,
  type AkAccountVO,
} from '../api/user-center/ak-account-api'
import type { EfAccount } from '../api/user-center/ef-account-api'
import { getTclUid } from '../api/user-center/request'
import { targetKey } from '../types/skland-import'

export const akKey = (account: AkAccountVO) =>
  targetKey('arknights', [account.source, account.akUid])
export const efKey = (account: EfAccount) =>
  targetKey('endfield', [account.roleId, account.serverId])

export function akLabel(account: AkAccountVO): string {
  return account.note || account.nickName || account.akUid
}

export async function createConsoleProfile() {
  const owner = getTclUid()
  if (!owner) throw new Error('会话缺少账号 UID，请重新登录。')
  const { data } = await listAkAccounts()
  const used = new Set((data ?? []).map((account) => account.akUid))
  const uid = Array.from({ length: 10 }, (_, index) => `${owner}_${index}`).find(
    (candidate) => candidate.length <= 32 && !used.has(candidate),
  )
  if (!uid) throw new Error('个人存档已达上限。')
  const { data: profile } = await createAkProfile(uid)
  if (!profile?.subaccountUid || !profile.source) throw new Error('服务端未返回新建存档。')
  return profile
}
