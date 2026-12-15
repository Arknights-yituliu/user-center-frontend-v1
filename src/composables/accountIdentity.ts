import { shallowRef } from 'vue'
import { getTclToken, getTclUid } from '../api/user-center/request'
import { getUserProfile, type TclProfileVO } from '../api/user-center/user-api'

export const accountIdentity = shallowRef<Pick<TclProfileVO, 'nickname' | 'avatar'> | null>(null)

export async function loadAccountProfile() {
  const token = getTclToken()
  const response = await getUserProfile()
  const data = response.data
  const uid = getTclUid()
  if (token && token === getTclToken() && data && (!uid || String(data.uid) === uid)) {
    accountIdentity.value = { nickname: data.nickname, avatar: data.avatar }
  }
  return response
}

export function syncNickname(uid: number, nickname: string) {
  if (accountIdentity.value && (!getTclUid() || String(uid) === getTclUid())) {
    accountIdentity.value = { ...accountIdentity.value, nickname }
  }
}
