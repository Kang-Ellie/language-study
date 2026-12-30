// ─────────────────────────────────────────────────────────
// 서버 로그인. 0003_identity.sql 의 RPC 를 그대로 감싼다.
//
// 흐름이 두 단계인 이유:
//
//   1. 익명 로그인    "이 세션에 신분증 한 장"  ← Supabase Auth 가 한다
//   2. sign_in RPC    "그 신분증을 누구에게 묶을까"  ← 우리가 한다
//
// 기록·녹음은 profile.id 에 매달려 있고 신분증은 갈아끼우는 자리라, 기기를
// 바꾸거나 나중에 카카오를 붙여도 2번만 다시 하면 된다.
//
// 평문 PIN 은 네트워크로 나가지 않는다. crypto.ts 가 PBKDF2 로 늘린 값만 보낸다.
// ─────────────────────────────────────────────────────────

import { hashSecret, newSalt, normalizeLoginId } from '../crypto'
import { RpcError, type RemoteBackend } from './client'

export interface RemoteProfile {
  id: string
  group_id: string
  login_id: string
  display_name: string
  level: string | null
  is_admin: boolean
  joined_at: string
  last_seen_at: string | null
}

/**
 * 실패 사유. `message` 는 서버가 준 한국어를 그대로 쓴다 —
 * 같은 문구를 양쪽에 두면 한쪽만 고치는 날이 온다.
 */
export interface Failure {
  ok: false
  reason: 'bad_credentials' | 'locked' | 'needs_reset' | 'denied' | 'taken' | 'invalid' | 'error'
  message: string
  /** locked 일 때 몇 초 뒤에 다시 되는지 */
  retryAfter?: number
}

export type Ok<T> = { ok: true } & T
export type Result<T> = Ok<T> | Failure

function fail(reason: Failure['reason'], message: string, retryAfter?: number): Failure {
  return { ok: false, reason, message, ...(retryAfter === undefined ? {} : { retryAfter }) }
}

/** SQLSTATE 를 화면이 분기할 수 있는 사유로 옮긴다 */
function reasonOf(code?: string): Failure['reason'] {
  switch (code) {
    case '28P01':
      return 'bad_credentials'
    case '42501':
      return 'denied'
    case '23505':
      return 'taken'
    case '22023':
      return 'invalid'
    default:
      return 'error'
  }
}

/**
 * 브라우저가 내는 네트워크 오류는 영어다 ("Failed to fetch", "NetworkError…").
 * 그대로 띄우면 셋 중 누구도 무슨 뜻인지 모른다. 무엇을 해야 하는지로 바꾼다.
 */
function networkMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e)
  if (/failed to fetch|networkerror|load failed|fetch failed|timeout/i.test(raw)) {
    return '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.'
  }
  return raw || '잠시 뒤에 다시 해 주세요.'
}

async function guard<T>(run: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await run()
  } catch (e) {
    if (e instanceof RpcError) return fail(reasonOf(e.code), networkMessage(e))
    return fail('error', networkMessage(e))
  }
}

// ── 지금 누구인가 ───────────────────────────────────────

/** 앱이 열릴 때 한 번. 명단 밖이면 null */
export async function currentProfile(be: RemoteBackend): Promise<RemoteProfile | null> {
  await be.ensureSession()
  return await be.rpc<RemoteProfile | null>('profile_of')
}

// ── 가입 ────────────────────────────────────────────────

export interface SignUpInput {
  inviteCode: string
  loginId: string
  displayName: string
  secret: string
}

export async function signUp(be: RemoteBackend, input: SignUpInput): Promise<Result<{ profile: RemoteProfile }>> {
  return guard(async () => {
    await be.ensureSession()
    const salt = newSalt()
    const profile = await be.rpc<RemoteProfile>('sign_up', {
      p_code: input.inviteCode.trim(),
      p_login_id: normalizeLoginId(input.loginId),
      p_display_name: input.displayName.trim(),
      p_salt: salt,
      p_secret: await hashSecret(input.secret, salt),
    })
    return { ok: true, profile }
  })
}

// ── 재진입 ──────────────────────────────────────────────

interface SignInPayload {
  ok: boolean
  reason?: 'bad_credentials' | 'locked' | 'needs_reset'
  retry_after?: number
  profile?: RemoteProfile
}

/**
 * 기기가 바뀌었어도 아이디와 PIN 이 맞으면 신분을 되찾는다.
 *
 * salt 를 먼저 받아 오는 이유: 서버에 저장된 값은 PBKDF2(PIN, 그 사람의 salt) 의
 * 해시다. 같은 salt 로 늘려야 같은 값이 나온다. salt 는 비밀이 아니라서 로그인
 * 전에 공개로 받아도 된다 — 없는 아이디에도 그럴듯한 값이 와서, 이 호출로
 * 누가 가입했는지 세어 볼 수는 없다.
 */
export async function signIn(
  be: RemoteBackend,
  loginId: string,
  secret: string
): Promise<Result<{ profile: RemoteProfile }>> {
  return guard(async () => {
    await be.ensureSession()
    const id = normalizeLoginId(loginId)
    const salt = await be.rpc<string>('auth_salt', { p_login_id: id })
    const res = await be.rpc<SignInPayload>('sign_in', {
      p_login_id: id,
      p_secret: await hashSecret(secret, salt),
    })

    if (res?.ok && res.profile) return { ok: true, profile: res.profile }
    if (res?.reason === 'locked') {
      const secs = res.retry_after ?? 300
      return fail('locked', `너무 여러 번 틀렸어요. ${secs}초 뒤에 다시 해 주세요.`, secs)
    }
    if (res?.reason === 'needs_reset') {
      return fail('needs_reset', '방장이 초기화했어요. 받은 코드로 비밀번호를 다시 정해 주세요.')
    }
    return fail('bad_credentials', '아이디 또는 비밀번호가 맞지 않아요.')
  })
}

export async function signOut(be: RemoteBackend): Promise<void> {
  await be.signOut()
}

// ── 비밀번호 ────────────────────────────────────────────

export async function changeSecret(
  be: RemoteBackend,
  oldSecret: string,
  newSecret: string
): Promise<Result<{ profile: RemoteProfile }>> {
  return guard(async () => {
    const me = await be.rpc<RemoteProfile | null>('profile_of')
    if (!me) return fail('denied', '로그인이 필요해요.')
    // 지금 비밀번호는 **지금 salt** 로, 새 비밀번호는 **새 salt** 로 늘린다.
    const oldSalt = await be.rpc<string>('auth_salt', { p_login_id: me.login_id })
    const salt = newSalt()
    const profile = await be.rpc<RemoteProfile>('change_secret', {
      p_old: await hashSecret(oldSecret, oldSalt),
      p_salt: salt,
      p_secret: await hashSecret(newSecret, salt),
    })
    return { ok: true, profile }
  })
}

/** 방장에게 받은 1회용 코드로 비밀번호를 다시 정한다 */
export async function redeemReset(
  be: RemoteBackend,
  loginId: string,
  code: string,
  newSecret: string
): Promise<Result<{ profile: RemoteProfile }>> {
  return guard(async () => {
    await be.ensureSession()
    const salt = newSalt()
    const profile = await be.rpc<RemoteProfile>('redeem_reset', {
      p_login_id: normalizeLoginId(loginId),
      p_code: code.trim().toUpperCase(),
      p_salt: salt,
      p_secret: await hashSecret(newSecret, salt),
    })
    return { ok: true, profile }
  })
}

// ── 방장 ────────────────────────────────────────────────

/** 멤버 초기화. 돌아오는 1회용 코드를 그 사람에게 전해 준다. 기록은 지우지 않는다 */
export async function adminResetMember(be: RemoteBackend, profileId: string): Promise<Result<{ code: string }>> {
  return guard(async () => {
    const code = await be.rpc<string>('admin_reset_member', { p_profile: profileId })
    return { ok: true, code }
  })
}

/** 초대 코드 변경. null 이면 가입이 닫힌다 */
export async function adminSetInviteCode(
  be: RemoteBackend,
  code: string | null
): Promise<Result<{ code: string | null }>> {
  return guard(async () => {
    const saved = await be.rpc<string | null>('admin_set_invite_code', { p_code: code })
    return { ok: true, code: saved }
  })
}

export async function adminSetAdmin(
  be: RemoteBackend,
  profileId: string,
  isAdmin: boolean
): Promise<Result<{ profile: RemoteProfile }>> {
  return guard(async () => {
    const profile = await be.rpc<RemoteProfile>('admin_set_admin', {
      p_profile: profileId,
      p_is_admin: isAdmin,
    })
    return { ok: true, profile }
  })
}

// ── 명단 ────────────────────────────────────────────────

/** profile 에서 읽어도 되는 칸. 비밀 칸은 컬럼 권한으로 막혀 있다 */
const ROSTER_COLUMNS = 'id, login_id, display_name, level, is_admin, joined_at, last_seen_at'

/**
 * 같은 방 사람들. RLS 가 같은 방만 보여 준다.
 *
 * 로컬 캐시가 아니라 서버에서 읽는 이유: 캐시에는 **이 기기에서 로그인한 사람만**
 * 들어 있다. 방장 화면에서 그걸 명단이라고 보여 주면 혼자만 나온다.
 */
export async function roster(be: RemoteBackend): Promise<Result<{ members: RemoteProfile[] }>> {
  return guard(async () => {
    await be.ensureSession()
    const rows = await be.list<RemoteProfile>('profile', ROSTER_COLUMNS)
    const members = [...rows].sort((a, b) => {
      if (a.is_admin !== b.is_admin) return a.is_admin ? -1 : 1
      return a.joined_at.localeCompare(b.joined_at)
    })
    return { ok: true as const, members }
  })
}

/** 지금 받고 있는 초대 코드. 가입이 닫혀 있으면 null */
export async function inviteCode(be: RemoteBackend): Promise<Result<{ code: string | null }>> {
  return guard(async () => {
    await be.ensureSession()
    const rows = await be.list<{ signup_code: string | null }>('study_group', 'signup_code')
    return { ok: true as const, code: rows[0]?.signup_code ?? null }
  })
}
