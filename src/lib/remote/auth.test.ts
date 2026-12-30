import { describe, expect, it } from 'vitest'
import { RpcError, type RemoteBackend } from './client'
import {
  adminResetMember,
  adminSetInviteCode,
  changeSecret,
  currentProfile,
  signIn,
  signUp,
  roster,
  inviteCode,
  type RemoteProfile,
} from './auth'

// ── 서버 흉내 ───────────────────────────────────────────
//
// 0003_identity.sql 이 하는 일 중 **클라이언트가 의존하는 부분만** 흉내낸다.
// 정책과 잠금의 진짜 검증은 supabase/tests 가 Postgres 위에서 한다. 여기서
// 확인하는 것은 "앱이 그 RPC 를 올바른 순서와 인자로 부르는가"다.

interface Row {
  profile: RemoteProfile
  salt: string
  secret: string
  failed: number
  locked: boolean
}

function fakeServer(opts: { inviteCode?: string } = {}) {
  const rows = new Map<string, Row>()
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  let session: string | null = null
  let bound: string | null = null // 지금 세션이 가리키는 login_id

  const be: RemoteBackend = {
    async ensureSession() {
      if (!session) session = `anon-${rows.size}-${Math.random()}`
    },
    async authUserId() {
      return session
    },
    async signOut() {
      session = null
      bound = null
    },
    async list<T>(table: string, columns: string): Promise<T[]> {
      calls.push({ fn: `list:${table}`, args: { columns } })
      // 컬럼 권한 흉내 — 비밀 칸을 달라고 하면 통째로 거부된다
      if (/secret_hash|secret_salt|reset_hash|\*/.test(columns)) {
        throw new RpcError('permission denied for table profile', '42501')
      }
      if (table === 'study_group') return [{ signup_code: opts.inviteCode ?? null }] as T[]
      if (table === 'profile') {
        if (!bound) throw new RpcError('permission denied', '42501')
        return [...rows.values()].map((r) => r.profile) as T[]
      }
      return [] as T[]
    },
    async rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
      calls.push({ fn, args })
      const id = String(args.p_login_id ?? '')

      switch (fn) {
        case 'profile_of':
          return (bound ? rows.get(bound)!.profile : null) as T

        case 'auth_salt':
          // 없는 아이디에도 늘 같은 값을 준다 — 존재 여부를 흘리지 않는다
          return (rows.get(id)?.salt ?? `absent:${id}`) as T

        case 'sign_up': {
          if (opts.inviteCode && args.p_code !== opts.inviteCode) {
            throw new RpcError('초대 코드가 맞지 않아요', 'P0002')
          }
          if (rows.has(id)) throw new RpcError('이미 쓰고 있는 아이디예요', '23505')
          const profile: RemoteProfile = {
            id: `p-${id}`,
            group_id: 'g1',
            login_id: id,
            display_name: String(args.p_display_name),
            level: null,
            is_admin: rows.size === 0,
            joined_at: '2026-01-01T00:00:00Z',
            last_seen_at: null,
          }
          rows.set(id, {
            profile,
            salt: String(args.p_salt),
            secret: String(args.p_secret),
            failed: 0,
            locked: false,
          })
          bound = id
          return profile as T
        }

        case 'sign_in': {
          const row = rows.get(id)
          if (!row) return { ok: false, reason: 'bad_credentials' } as T
          if (row.locked) return { ok: false, reason: 'locked', retry_after: 300 } as T
          if (!row.secret) return { ok: false, reason: 'needs_reset' } as T
          if (row.secret !== args.p_secret) {
            row.failed += 1
            if (row.failed >= 5) row.locked = true
            return { ok: false, reason: 'bad_credentials' } as T
          }
          row.failed = 0
          bound = id // ★ 신분증을 이 신분에 묶는다
          return { ok: true, profile: row.profile } as T
        }

        case 'change_secret': {
          const row = rows.get(bound!)!
          if (row.secret !== args.p_old) throw new RpcError('지금 비밀번호가 맞지 않아요', '28P01')
          row.salt = String(args.p_salt)
          row.secret = String(args.p_secret)
          return row.profile as T
        }

        case 'admin_reset_member': {
          const row = [...rows.values()].find((r) => r.profile.id === args.p_profile)
          if (!bound || !rows.get(bound)!.profile.is_admin) {
            throw new RpcError('방장만 할 수 있어요', '42501')
          }
          row!.secret = ''
          return 'ABCD2345' as T
        }

        case 'admin_set_invite_code':
          if (!bound || !rows.get(bound)!.profile.is_admin) {
            throw new RpcError('방장만 할 수 있어요', '42501')
          }
          return (args.p_code ?? null) as T

        default:
          throw new RpcError(`알 수 없는 함수: ${fn}`)
      }
    },
  }

  // 새 폰 = 익명 계정이 새로 생긴다. 그 계정은 아직 아무 신분도 가리키지 않는다
  // (서버는 auth_user_id 로 찾으므로). 둘 다 비워야 실제와 같아진다.
  const newDevice = () => {
    session = null
    bound = null
  }

  return { be, calls, rows, newDevice }
}

// ── 테스트 ──────────────────────────────────────────────

describe('가입과 재진입', () => {
  it('가입한 PIN 으로 바로 로그인된다 (salt 왕복)', async () => {
    const s = fakeServer()
    const up = await signUp(s.be, {
      inviteCode: 'STUDY3',
      loginId: 'sujin',
      displayName: '수진',
      secret: '1234',
    })
    expect(up.ok).toBe(true)

    const inRes = await signIn(s.be, 'sujin', '1234')
    expect(inRes.ok).toBe(true)
    if (inRes.ok) expect(inRes.profile.login_id).toBe('sujin')
  })

  it('★ 기기를 바꿔도 같은 아이디·PIN 으로 신분을 되찾는다', async () => {
    const s = fakeServer()
    await signUp(s.be, { inviteCode: 'x', loginId: 'sujin', displayName: '수진', secret: '1234' })
    const before = await currentProfile(s.be)

    s.newDevice() // 새 폰 — 익명 세션이 새로 생긴다
    expect(await currentProfile(s.be)).toBeNull()

    const again = await signIn(s.be, 'sujin', '1234')
    expect(again.ok).toBe(true)
    if (again.ok) expect(again.profile.id).toBe(before!.id) // 같은 신분
  })

  it('아이디는 대소문자를 가리지 않는다', async () => {
    const s = fakeServer()
    await signUp(s.be, { inviteCode: 'x', loginId: 'SuJin', displayName: '수진', secret: '1234' })
    expect((await signIn(s.be, 'SUJIN', '1234')).ok).toBe(true)
  })

  it('틀린 PIN 은 거절한다', async () => {
    const s = fakeServer()
    await signUp(s.be, { inviteCode: 'x', loginId: 'sujin', displayName: '수진', secret: '1234' })
    const r = await signIn(s.be, 'sujin', '9999')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('bad_credentials')
  })

  it('없는 아이디도 틀린 PIN 과 같은 답을 준다', async () => {
    const s = fakeServer()
    const r = await signIn(s.be, 'nobody', '1234')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('bad_credentials')
  })

  it('초대 코드가 틀리면 가입이 막힌다', async () => {
    const s = fakeServer({ inviteCode: 'STUDY3' })
    const r = await signUp(s.be, { inviteCode: 'NOPE', loginId: 'x1', displayName: '난입', secret: '1234' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).toContain('초대 코드')
  })

  it('이미 쓰는 아이디는 taken 으로 돌아온다', async () => {
    const s = fakeServer()
    await signUp(s.be, { inviteCode: 'x', loginId: 'sujin', displayName: '수진', secret: '1234' })
    const r = await signUp(s.be, { inviteCode: 'x', loginId: 'sujin', displayName: '수진2', secret: '5678' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('taken')
  })
})

describe('비밀은 기기를 떠나지 않는다', () => {
  it('★ 평문 PIN 이 어떤 RPC 인자에도 들어가지 않는다', async () => {
    const s = fakeServer()
    const pin = '8317'
    await signUp(s.be, { inviteCode: 'x', loginId: 'sujin', displayName: '수진', secret: pin })
    s.newDevice()
    await signIn(s.be, 'sujin', pin)
    await signIn(s.be, 'sujin', '0000')

    const sent = JSON.stringify(s.calls)
    expect(sent).not.toContain(pin)
    expect(sent).not.toContain('0000')
    // 늘린 값은 당연히 들어 있다 — 그게 보낼 것이다
    expect(s.rows.get('sujin')!.secret.length).toBeGreaterThan(20)
  })

  it('같은 PIN 이라도 사람이 다르면 저장값이 다르다 (salt 가 다르므로)', async () => {
    const s = fakeServer()
    await signUp(s.be, { inviteCode: 'x', loginId: 'aaa', displayName: 'A', secret: '1234' })
    await signUp(s.be, { inviteCode: 'x', loginId: 'bbb', displayName: 'B', secret: '1234' })
    expect(s.rows.get('aaa')!.secret).not.toBe(s.rows.get('bbb')!.secret)
  })
})

describe('잠금과 초기화', () => {
  it('5회 틀리면 locked 와 남은 시간을 돌려준다', async () => {
    const s = fakeServer()
    await signUp(s.be, { inviteCode: 'x', loginId: 'sujin', displayName: '수진', secret: '1234' })
    for (let i = 0; i < 5; i++) await signIn(s.be, 'sujin', '0000')

    const r = await signIn(s.be, 'sujin', '1234') // 맞는 PIN 인데도
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.reason).toBe('locked')
      expect(r.retryAfter).toBe(300)
      expect(r.message).toContain('300초')
    }
  })

  it('방장이 초기화하면 needs_reset 이 된다', async () => {
    const s = fakeServer()
    // 첫 가입자가 방장이 된다
    await signUp(s.be, { inviteCode: 'x', loginId: 'ellie', displayName: '엘리', secret: '1111' })
    await signUp(s.be, { inviteCode: 'x', loginId: 'sujin', displayName: '수진', secret: '1234' })
    await signIn(s.be, 'ellie', '1111')

    const reset = await adminResetMember(s.be, 'p-sujin')
    expect(reset.ok).toBe(true)
    if (reset.ok) expect(reset.code).toHaveLength(8)

    const r = await signIn(s.be, 'sujin', '1234')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('needs_reset')
  })

  it('멤버가 방장 기능을 부르면 denied 로 돌아온다', async () => {
    const s = fakeServer()
    await signUp(s.be, { inviteCode: 'x', loginId: 'ellie', displayName: '엘리', secret: '1111' })
    await signUp(s.be, { inviteCode: 'x', loginId: 'sujin', displayName: '수진', secret: '1234' })
    await signIn(s.be, 'sujin', '1234') // 방장 아님

    const r = await adminSetInviteCode(s.be, 'HACKED')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('denied')
  })

  it('비밀번호를 바꾸면 옛 것은 막히고 새 것이 통한다', async () => {
    const s = fakeServer()
    await signUp(s.be, { inviteCode: 'x', loginId: 'sujin', displayName: '수진', secret: '1234' })
    expect((await changeSecret(s.be, '1234', '5678')).ok).toBe(true)

    s.newDevice()
    expect((await signIn(s.be, 'sujin', '1234')).ok).toBe(false)
    expect((await signIn(s.be, 'sujin', '5678')).ok).toBe(true)
  })

  it('지금 비밀번호가 틀리면 못 바꾼다', async () => {
    const s = fakeServer()
    await signUp(s.be, { inviteCode: 'x', loginId: 'sujin', displayName: '수진', secret: '1234' })
    const r = await changeSecret(s.be, '0000', '5678')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('bad_credentials')
  })
})

describe('서버가 죽어도 앱은 안 죽는다', () => {
  it('네트워크 예외는 결과로 돌아온다 (throw 하지 않는다)', async () => {
    const be: RemoteBackend = {
      async ensureSession() {
        throw new Error('네트워크 연결 없음')
      },
      async authUserId() {
        return null
      },
      async rpc<T>(): Promise<T> {
        throw new Error('unreachable')
      },
      async list<T>(): Promise<T[]> {
        throw new Error('unreachable')
      },
      async signOut() {},
    }
    const r = await signIn(be, 'sujin', '1234')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).toContain('네트워크 연결 없음')
  })
})

describe('오류 문구', () => {
  it('브라우저의 영어 네트워크 오류를 한국어로 바꾼다', async () => {
    const be: RemoteBackend = {
      async ensureSession() {
        throw new TypeError('Failed to fetch')
      },
      async authUserId() {
        return null
      },
      async rpc<T>(): Promise<T> {
        throw new Error('unreachable')
      },
      async list<T>(): Promise<T[]> {
        throw new Error('unreachable')
      },
      async signOut() {},
    }
    const r = await signIn(be, 'sujin', '1234')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.message).not.toContain('Failed to fetch')
      expect(r.message).toContain('인터넷 연결')
    }
  })

  it('서버가 보낸 한국어 메시지는 그대로 쓴다', async () => {
    const s = fakeServer({ inviteCode: 'STUDY3' })
    const r = await signUp(s.be, { inviteCode: 'NOPE', loginId: 'x1', displayName: 'A', secret: '1234' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).toBe('초대 코드가 맞지 않아요')
  })
})

describe('명단', () => {
  it('서버에서 셋 다 읽어 온다 — 방장이 먼저, 그다음 가입 순', async () => {
    const s = fakeServer()
    await signUp(s.be, { inviteCode: 'x', loginId: 'ellie', displayName: '엘리', secret: '1111' })
    await signUp(s.be, { inviteCode: 'x', loginId: 'sujin', displayName: '수진', secret: '2222' })
    await signUp(s.be, { inviteCode: 'x', loginId: 'mina', displayName: '민아', secret: '3333' })

    const r = await roster(s.be)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.members.map((m) => m.login_id)).toEqual(['ellie', 'sujin', 'mina'])
      expect(r.members[0].is_admin).toBe(true)
    }
  })

  it('★ 비밀 칸은 아예 달라고 하지 않는다', async () => {
    const s = fakeServer()
    await signUp(s.be, { inviteCode: 'x', loginId: 'ellie', displayName: '엘리', secret: '1111' })
    const r = await roster(s.be)
    expect(r.ok).toBe(true) // 비밀 칸을 요청했다면 가짜 서버가 42501 로 거부했을 것이다

    const asked = s.calls.filter((c) => c.fn === 'list:profile')
    expect(asked).toHaveLength(1)
    expect(String(asked[0].args.columns)).not.toMatch(/secret|reset_hash|\*/)
  })

  it('지금 초대 코드를 읽는다', async () => {
    const s = fakeServer({ inviteCode: 'STUDY3' })
    const r = await inviteCode(s.be)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.code).toBe('STUDY3')
  })

  it('가입이 닫혀 있으면 null', async () => {
    const s = fakeServer()
    const r = await inviteCode(s.be)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.code).toBeNull()
  })
})
