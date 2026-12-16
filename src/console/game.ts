import type { AkAccountVO } from '../api/user-center/ak-account-api'
import type { EfAccount } from '../api/user-center/ef-account-api'
import { targetKey } from '../types/skland-import'

export const akKey = (account: AkAccountVO) =>
  targetKey('arknights', [account.source, account.akUid])
export const efKey = (account: EfAccount) =>
  targetKey('endfield', [account.roleId, account.serverId])

export function akLabel(account: AkAccountVO): string {
  return account.note || account.nickName || account.akUid
}
