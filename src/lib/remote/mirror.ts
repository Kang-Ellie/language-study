// ─────────────────────────────────────────────────────────
// 서버가 정본, 로컬은 캐시.
//
// 서버 모드에서도 화면 코드는 지금까지처럼 lib/auth.ts 의 Member/Session 을
// 읽는다. 로그인에 성공하면 서버가 준 프로필을 그 모양으로 베껴 둔다.
//
// 이렇게 하는 이유: 화면 수십 군데가 viewer.id 와 viewer.admin 에 기대고 있다.
// 그 전부를 서버 호출로 바꾸면 비행기 모드에서 앱이 백지가 된다. 캐시를 두면
// 네트워크가 끊겨도 "나는 누구인가"는 안다 — 쓰기만 막히면 된다.
//
// 캐시에는 비밀이 없다. salt·해시 자리는 비워 둔다 — 서버 모드에서 로컬
// 비밀번호 검사는 하지 않는다.
// ─────────────────────────────────────────────────────────

import { loadMembers, saveMembers, saveSession, type Member } from '../auth'
import type { RemoteProfile } from './auth'

export function memberOf(p: RemoteProfile): Member {
  return {
    id: p.id,
    name: p.display_name,
    salt: '',
    pinHash: '',
    isAdmin: p.is_admin,
    joinedAt: p.joined_at,
  }
}

/**
 * 서버 프로필을 로컬 캐시에 반영하고 세션을 연다.
 *
 * 방장 여부는 **서버가 정한다**. 로컬 방장 비밀번호는 서버 모드에서 쓰지 않는다 —
 * 두 군데서 권한을 정하면 둘이 어긋나는 날이 오고, 그때 믿을 쪽은 서버다.
 */
export function adoptProfile(p: RemoteProfile): Member {
  const me = memberOf(p)
  const rest = loadMembers().filter((m) => m.id !== me.id)
  saveMembers([...rest, me])
  saveSession({ memberId: me.id, admin: p.is_admin, at: new Date().toISOString() })
  return me
}

/** 명단 캐시를 서버 목록으로 맞춘다. 서버에 없는 사람은 캐시에서도 지운다 */
export function adoptRoster(list: RemoteProfile[]): Member[] {
  const members = list.map(memberOf)
  saveMembers(members)
  return members
}
