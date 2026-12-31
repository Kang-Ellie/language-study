// ─────────────────────────────────────────────────────────
// 1층: 스터디 방. 2층: 책.
//
// 둘을 나누는 이유는 수명이 다르기 때문이다. 책 한 권은 한 번 만들어 두면 여러
// 방이 몇 년을 돌려 쓴다. 방은 사람이 모였다 흩어지는 단위라 자주 생기고 자주
// 조용해진다. 한 덩어리로 묶어 두면 새 방을 열 때마다 본문과 녹음을 다시
// 올려야 하고, 방을 지우면 콘텐츠까지 같이 사라진다.
//
//   방(Room)        사람 · 권한 · 출석 · 랭킹 · 메모가 여기 매달린다
//   책(Unit)        본문 · 단어 · 선생님 녹음. 공용 라이브러리이고 방에 속하지 않는다
//   room.bookIds    방이 "이 책들을 쓴다"고 가리키는 것뿐이다
//
// 그래서 방을 지워도 책은 남고, 같은 책을 두 방이 동시에 써도 서로의 출석과
// 메모는 섞이지 않는다.
// ─────────────────────────────────────────────────────────

export type Role = 'owner' | 'editor' | 'member'

export interface Room {
  id: string
  name: string
  /** 이 방이 라이브러리에서 가져다 쓰는 책들 */
  bookIds: string[]
  /**
   * 멤버도 본문·단어를 올릴 수 있는가. 끄면 운영진 이상만 올린다.
   * 방장만 바꿀 수 있다 — 멤버가 스스로 켤 수 있으면 토글의 의미가 없다.
   */
  membersCanPost: boolean
  createdAt: string
}

export interface Membership {
  roomId: string
  memberId: string
  role: Role
  joinedAt: string
}

export const ROOMS_KEY = 'language-study-rooms-v1'
export const MEMBERSHIPS_KEY = 'language-study-memberships-v1'
export const CURRENT_ROOM_KEY = 'language-study-current-room-v1'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null')
    return raw === null ? fallback : (raw as T)
  } catch {
    return fallback
  }
}
function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value))
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

// ── 방 ──────────────────────────────────────────────────

export function loadRooms(): Room[] {
  const list = read<Room[]>(ROOMS_KEY, [])
  if (!Array.isArray(list)) return []
  return list
    .filter((r) => r && typeof r.id === 'string' && typeof r.name === 'string')
    .map((r) => ({ ...r, bookIds: Array.isArray(r.bookIds) ? r.bookIds : [], membersCanPost: !!r.membersCanPost }))
}

export function saveRoom(room: Room) {
  write(ROOMS_KEY, [...loadRooms().filter((r) => r.id !== room.id), room])
}

export function roomOf(roomId: string): Room | null {
  return loadRooms().find((r) => r.id === roomId) ?? null
}

/** 방을 지워도 책은 라이브러리에 남는다 — 방이 가리키던 것을 놓을 뿐이다 */
export function deleteRoom(roomId: string) {
  write(ROOMS_KEY, loadRooms().filter((r) => r.id !== roomId))
  write(MEMBERSHIPS_KEY, loadMemberships().filter((m) => m.roomId !== roomId))
  if (currentRoomId() === roomId) setCurrentRoom(loadRooms()[0]?.id ?? null)
}

export function newRoom(name: string, ownerId: string, bookIds: string[] = []): Room {
  const room: Room = {
    id: uid('room'),
    name: name.trim() || '새 스터디 방',
    bookIds,
    membersCanPost: false,
    createdAt: new Date().toISOString(),
  }
  saveRoom(room)
  setRole(room.id, ownerId, 'owner')
  return room
}

/** 방이 쓰는 책을 더하거나 뺀다. 책 자체는 건드리지 않는다. */
export function setRoomBooks(roomId: string, bookIds: string[]) {
  const room = roomOf(roomId)
  if (!room) return
  saveRoom({ ...room, bookIds: [...new Set(bookIds)] })
}

export function setMembersCanPost(roomId: string, on: boolean) {
  const room = roomOf(roomId)
  if (!room) return
  saveRoom({ ...room, membersCanPost: on })
}

// ── 지금 보고 있는 방 ───────────────────────────────────

export function currentRoomId(): string | null {
  const id = localStorage.getItem(CURRENT_ROOM_KEY)
  // 지워진 방을 가리키고 있을 수 있다. 그대로 두면 빈 화면이 뜬다.
  return id && loadRooms().some((r) => r.id === id) ? id : null
}

export function setCurrentRoom(roomId: string | null) {
  if (roomId) localStorage.setItem(CURRENT_ROOM_KEY, roomId)
  else localStorage.removeItem(CURRENT_ROOM_KEY)
}

// ── 멤버십 ──────────────────────────────────────────────

export function loadMemberships(): Membership[] {
  const list = read<Membership[]>(MEMBERSHIPS_KEY, [])
  return Array.isArray(list) ? list.filter((m) => m && m.roomId && m.memberId) : []
}

export function setRole(roomId: string, memberId: string, role: Role) {
  const list = loadMemberships().filter((m) => !(m.roomId === roomId && m.memberId === memberId))
  list.push({ roomId, memberId, role, joinedAt: new Date().toISOString() })
  write(MEMBERSHIPS_KEY, list)
}

export function removeMember(roomId: string, memberId: string) {
  write(MEMBERSHIPS_KEY, loadMemberships().filter((m) => !(m.roomId === roomId && m.memberId === memberId)))
}

/** 이 방에서 이 사람의 역할. 방에 없으면 null — "멤버"가 아니라 "없음"이다 */
export function roleOf(roomId: string, memberId: string): Role | null {
  return loadMemberships().find((m) => m.roomId === roomId && m.memberId === memberId)?.role ?? null
}

export function membersOf(roomId: string): Membership[] {
  const rank: Record<Role, number> = { owner: 0, editor: 1, member: 2 }
  return loadMemberships()
    .filter((m) => m.roomId === roomId)
    .sort((a, b) => rank[a.role] - rank[b.role] || a.joinedAt.localeCompare(b.joinedAt))
}

export function roomsOf(memberId: string): Room[] {
  const mine = new Set(loadMemberships().filter((m) => m.memberId === memberId).map((m) => m.roomId))
  return loadRooms().filter((r) => mine.has(r.id))
}

/**
 * 쓸 방이 하나는 있게 한다. 앱을 처음 열었을 때와, 방을 전부 지웠을 때.
 *
 * 이미 방이 있는데 내가 어디에도 안 들어 있으면 **첫 방에 멤버로 넣는다**.
 * 이 기기에 멤버가 여럿 있다는 건 같은 스터디를 같이 쓰고 있다는 뜻이라,
 * 각자 자기 방을 따로 만들면 서로 안 보이게 된다. (서버가 붙으면 방 목록도
 * 서버가 주므로 이 길은 쓰이지 않는다)
 */
export function ensureRoom(memberId: string, bookIds: string[], name = '우리 스터디'): Room {
  const mine = roomsOf(memberId)
  if (mine.length === 0) {
    const all = loadRooms()
    if (all.length > 0) {
      setRole(all[0].id, memberId, 'member')
      setCurrentRoom(all[0].id)
      return all[0]
    }
    const made = newRoom(name, memberId, bookIds)
    setCurrentRoom(made.id)
    return made
  }
  const cur = currentRoomId()
  const chosen = mine.find((r) => r.id === cur) ?? mine[0]
  if (chosen.id !== cur) setCurrentRoom(chosen.id)
  return chosen
}

// ── 권한 ────────────────────────────────────────────────
//
// 세 단계다. 위가 아래를 포함한다.
//
//   owner   방 설정 · 초대 코드 · 역할 변경 · 삭제
//   editor  본문 · 단어 · 선생님 녹음 등록과 수정
//   member  학습 · 개인 필기 · 퀴즈
//
// 화면은 이 함수들만 부르고 role 을 직접 비교하지 않는다. 한 군데서 정해야
// "여기선 되는데 저기선 안 되는" 일이 생기지 않는다.

/** 방 설정 · 역할 변경 · 방 삭제 */
export function canManageRoom(role: Role | null): boolean {
  return role === 'owner'
}

/** 본문 · 단어 · 선생님 녹음 올리기. 토글이 켜져 있으면 멤버도 할 수 있다. */
export function canEditContent(role: Role | null, room: Room | null): boolean {
  if (role === 'owner' || role === 'editor') return true
  return role === 'member' && !!room?.membersCanPost
}

/** 학습 · 개인 필기 · 퀴즈 — 방에 속해 있기만 하면 된다 */
export function canStudy(role: Role | null): boolean {
  return role !== null
}

/**
 * 남의 글·녹음을 지울 수 있는가. 본인이거나 방장이면.
 * 운영진은 콘텐츠를 올리지만 남의 인증을 지우지는 못한다 — 그건 사람에 대한 권한이다.
 */
export function canDeletePost(role: Role | null, viewerId: string, ownerId: string): boolean {
  return viewerId === ownerId || role === 'owner'
}

export const ROLE_LABEL: Record<Role, string> = {
  owner: '방장',
  editor: '운영진',
  member: '멤버',
}
