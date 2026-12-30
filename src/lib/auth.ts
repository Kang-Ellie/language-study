// ─────────────────────────────────────────────────────────
// 멤버 로그인 (이름 + 4자리 PIN) 과 방장 모드.
//
// ⚠️ 지금 이 앱에는 서버가 없다. 그래서 이 파일은 **보안 경계가 아니다.**
//    브라우저 개발자 도구를 열면 누구나 localStorage 를 고쳐 방장이 될 수 있다.
//    여기서 하는 일은 "셋 중 누구세요"를 묻고 남의 녹음을 실수로 지우지 않게 막는 것뿐이다.
//
//    그래도 PIN 평문은 절대 저장하지 않는다. PBKDF2(SHA-256, 20만 회)로 해시만 남긴다 —
//    기기를 같이 쓰다 저장소를 들여다봐도 PIN 자체는 드러나지 않게.
//
//    진짜 권한 검사는 Supabase RLS 가 올라갈 때 생긴다. 그때 바꿀 것은 이 파일 하나다:
//    아래 AuthAdapter 인터페이스를 Supabase 구현으로 갈아 끼우면 화면 코드는 그대로다.
// ─────────────────────────────────────────────────────────

export interface Member {
  id: string
  name: string
  /** PBKDF2 솔트 (base64) */
  salt: string
  /** PBKDF2 해시 (base64). 평문 PIN 은 어디에도 저장하지 않는다 */
  pinHash: string
  isAdmin: boolean
  joinedAt: string
}

export interface Session {
  memberId: string
  /** 방장 비밀번호까지 통과했는가. 로그아웃하면 꺼진다 */
  admin: boolean
  at: string
}

export const MEMBERS_KEY = 'language-study-members-v1'
export const SESSION_KEY = 'language-study-session-v1'
export const ADMIN_KEY = 'language-study-admin-v1'

const ITERATIONS = 200_000

// ── 해시 ────────────────────────────────────────────────

function b64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

export function newSalt(): string {
  const a = new Uint8Array(16)
  crypto.getRandomValues(a)
  return b64(a.buffer)
}

function saltBytes(salt: string): Uint8Array {
  const bin = atob(salt)
  const a = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i)
  return a
}

/** PIN/비밀번호 → PBKDF2 해시. 평문은 여기서만 잠깐 존재하고 밖으로 나가지 않는다. */
export async function hashSecret(secret: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes(salt) as BufferSource, iterations: ITERATIONS, hash: 'SHA-256' },
    key,
    256
  )
  return b64(bits)
}

/** 길이가 같을 때 내용 비교 — 타이밍 차이를 줄인다 */
function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin)
}

// ── 저장 ────────────────────────────────────────────────

export function loadMembers(): Member[] {
  try {
    const raw = JSON.parse(localStorage.getItem(MEMBERS_KEY) || '[]')
    if (!Array.isArray(raw)) return []
    return raw.filter((m): m is Member => !!m && typeof m.id === 'string' && typeof m.name === 'string')
  } catch {
    return []
  }
}

export function saveMembers(list: Member[]) {
  localStorage.setItem(MEMBERS_KEY, JSON.stringify(list))
}

export function loadSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')
    if (!s || typeof s.memberId !== 'string') return null
    // 멤버가 지워졌으면 세션도 무효
    if (!loadMembers().some((m) => m.id === s.memberId)) return null
    return { memberId: s.memberId, admin: !!s.admin, at: s.at ?? '' }
  } catch {
    return null
  }
}

export function saveSession(s: Session | null) {
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s))
  else localStorage.removeItem(SESSION_KEY)
}

// ── 방장 비밀번호 ────────────────────────────────────────

interface AdminSecret {
  salt: string
  hash: string
}

function loadAdminSecret(): AdminSecret | null {
  try {
    const a = JSON.parse(localStorage.getItem(ADMIN_KEY) || 'null')
    return a && typeof a.salt === 'string' && typeof a.hash === 'string' ? a : null
  } catch {
    return null
  }
}

export function adminPasswordSet(): boolean {
  return loadAdminSecret() !== null
}

/** 방장 비밀번호를 처음 정하거나 바꾼다 */
export async function setAdminPassword(pw: string): Promise<void> {
  const salt = newSalt()
  localStorage.setItem(ADMIN_KEY, JSON.stringify({ salt, hash: await hashSecret(pw, salt) }))
}

export async function checkAdminPassword(pw: string): Promise<boolean> {
  const a = loadAdminSecret()
  if (!a) return false
  return sameSecret(await hashSecret(pw, a.salt), a.hash)
}

// ── 멤버 ────────────────────────────────────────────────

export type JoinResult =
  | { ok: true; member: Member }
  | { ok: false; reason: 'bad-pin' | 'name-taken' | 'no-such-member' | 'wrong-pin' | 'bad-name' }

/** 처음 들어오는 사람 — 이름과 PIN 을 새로 만든다 */
export async function createMember(name: string, pin: string, isAdmin = false): Promise<JoinResult> {
  const trimmed = name.trim()
  if (!trimmed) return { ok: false, reason: 'bad-name' }
  if (!isValidPin(pin)) return { ok: false, reason: 'bad-pin' }
  const list = loadMembers()
  if (list.some((m) => m.name === trimmed)) return { ok: false, reason: 'name-taken' }
  const salt = newSalt()
  const member: Member = {
    id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: trimmed,
    salt,
    pinHash: await hashSecret(pin, salt),
    isAdmin,
    joinedAt: new Date().toISOString(),
  }
  saveMembers([...list, member])
  return { ok: true, member }
}

export async function signIn(memberId: string, pin: string): Promise<JoinResult> {
  const member = loadMembers().find((m) => m.id === memberId)
  if (!member) return { ok: false, reason: 'no-such-member' }
  if (!isValidPin(pin)) return { ok: false, reason: 'bad-pin' }
  const hash = await hashSecret(pin, member.salt)
  if (!sameSecret(hash, member.pinHash)) return { ok: false, reason: 'wrong-pin' }
  saveSession({ memberId: member.id, admin: false, at: new Date().toISOString() })
  return { ok: true, member }
}

export function signOut() {
  saveSession(null)
}

/** 방장이 멤버 PIN 을 새로 발급한다 (잊어버린 사람용) */
export async function resetMemberPin(memberId: string, newPin: string): Promise<boolean> {
  if (!isValidPin(newPin)) return false
  const list = loadMembers()
  const i = list.findIndex((m) => m.id === memberId)
  if (i < 0) return false
  const salt = newSalt()
  list[i] = { ...list[i], salt, pinHash: await hashSecret(newPin, salt) }
  saveMembers(list)
  return true
}

export function currentMember(): Member | null {
  const s = loadSession()
  if (!s) return null
  return loadMembers().find((m) => m.id === s.memberId) ?? null
}

// ── 권한 ────────────────────────────────────────────────

/**
 * 지울 수 있는 사람은 **본인 또는 방장**뿐.
 * 화면에서 버튼을 숨기는 것과 별개로, 지우기를 실행하는 쪽에서 한 번 더 부른다.
 */
export function canDelete(viewer: { id: string; admin: boolean } | null, ownerId: string): boolean {
  if (!viewer) return false
  return viewer.admin || viewer.id === ownerId
}

/** 과제 등록·수정·삭제는 방장만 */
export function canManageAssignments(viewer: { admin: boolean } | null): boolean {
  return !!viewer?.admin
}
