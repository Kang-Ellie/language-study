import { useEffect, useState } from 'react'
import { isValidSecret } from '../../lib/crypto'
import type { RemoteBackend } from '../../lib/remote/client'
import {
  adminResetMember,
  adminSetInviteCode,
  changeSecret,
  inviteCode as readInviteCode,
  roster,
  signOut as remoteSignOut,
  type RemoteProfile,
} from '../../lib/remote/auth'
import { adoptRoster } from '../../lib/remote/mirror'
import { signOut as localSignOut } from '../../lib/auth'

interface Props {
  backend: RemoteBackend
  viewer: { id: string; admin: boolean; name: string }
  role?: 'owner' | 'editor' | 'member' | null
  onAdmin: (on: boolean) => void
  onSignOut: () => void
  toast: (m: string) => void
}

/**
 * 서버용 프로필 · 방장 화면.
 *
 * 로컬판과 다른 점이 셋 있다.
 *
 *  1. 방장 비밀번호가 없다. 방장은 서버의 `profile.is_admin` 이 정한다. 여기 토글은
 *     그저 "방장 버튼을 숨겨 두고 멤버처럼 보기"일 뿐이라 비밀번호를 묻지 않는다.
 *     (로컬판은 끄면 다시 켤 방법이 없어서 갇혔다.)
 *  2. 명단을 서버에서 읽는다. 캐시에는 이 기기에서 로그인한 사람만 있다.
 *  3. 초기화는 새 PIN 을 방장이 정해 주는 게 아니라, **일회용 코드**를 받아
 *     당사자에게 알려 주고 본인이 새로 정하게 한다. 방장이 남의 비밀번호를
 *     알고 있을 이유가 없다.
 */
export default function RemoteAdminPanel({ backend, viewer, role, onAdmin, onSignOut, toast }: Props) {
  const [members, setMembers] = useState<RemoteProfile[] | null>(null)
  const [code, setCode] = useState<string | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [issued, setIssued] = useState<{ name: string; code: string } | null>(null)
  const [newCode, setNewCode] = useState('')
  const [pwOld, setPwOld] = useState('')
  const [pwNew, setPwNew] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      const [r, c] = await Promise.all([roster(backend), readInviteCode(backend)])
      if (!alive) return
      if (r.ok) {
        setMembers(r.members)
        adoptRoster(r.members) // 캐시도 같이 맞춰 둔다
      } else setLoadErr(r.message)
      if (c.ok) setCode(c.code)
    })()
    return () => {
      alive = false
    }
  }, [backend])

  async function doReset(m: RemoteProfile) {
    setBusy(true)
    const r = await adminResetMember(backend, m.id)
    setBusy(false)
    if (!r.ok) {
      toast(r.message)
      return
    }
    setIssued({ name: m.display_name, code: r.code })
  }

  async function doSetCode(next: string | null) {
    setBusy(true)
    const r = await adminSetInviteCode(backend, next)
    setBusy(false)
    if (!r.ok) {
      toast(r.message)
      return
    }
    setCode(r.code)
    setNewCode('')
    toast(next ? '초대 코드를 바꿨어요' : '가입을 닫았어요')
  }

  async function doChangePw() {
    setBusy(true)
    const r = await changeSecret(backend, pwOld, pwNew)
    setBusy(false)
    setPwOld('')
    setPwNew('')
    toast(r.ok ? '비밀번호를 바꿨어요' : r.message)
  }

  async function doSignOut() {
    await remoteSignOut(backend)
    localSignOut()
    onSignOut()
  }

  return (
    <div className="view pad">
      <div className="page-head">
        <p className="eyebrow">{viewer.admin ? '방장' : '멤버'}</p>
        <h1>{viewer.name}</h1>
      </div>

      {/* ── 방장 모드 ── 멤버에게는 숨긴다 */}
      {role !== 'member' && (
      <section className="card">
        <div className="card-head">
          <h2>방장 모드</h2>
          {viewer.admin && <span className="done-tag">켜짐</span>}
        </div>
        {viewer.admin ? (
          <>
            <p className="hint">단어 등록·수정·삭제와 멤버 초기화를 쓸 수 있어요.</p>
            <button
              type="button"
              className="btn ghost wide"
              onClick={() => {
                onAdmin(false)
                toast('멤버 화면으로 봐요')
              }}
            >
              멤버처럼 보기
            </button>
          </>
        ) : members?.some((m) => m.id === viewer.id && m.is_admin) ? (
          <>
            <p className="hint">지금은 멤버 화면으로 보고 있어요.</p>
            <button type="button" className="btn primary wide" onClick={() => onAdmin(true)}>
              방장 모드로 돌아가기
            </button>
          </>
        ) : (
          <p className="hint">방장만 단어를 올릴 수 있어요. 방장에게 말해 주세요.</p>
        )}
      </section>
      )}

      {/* ── 멤버 ── */}
      <section className="card">
        <div className="card-head">
          <h2>멤버</h2>
          {members && <span className="count-chip">{members.length}명</span>}
        </div>

        {!members && !loadErr && <p className="hint">불러오는 중…</p>}
        {loadErr && <p className="field-error">{loadErr}</p>}

        {members?.map((m) => (
          <div className="member-row" key={m.id}>
            <span className="ava" aria-hidden="true">
              {m.display_name.slice(0, 1)}
            </span>
            <span className="member-name">
              {m.display_name}
              {m.is_admin && <span className="who-tag">방장</span>}
              <small className="member-id">{m.login_id}</small>
            </span>
            {viewer.admin && m.id !== viewer.id && (
              <button type="button" className="linkish small" disabled={busy} onClick={() => doReset(m)}>
                초기화
              </button>
            )}
          </div>
        ))}

        {issued && (
          <div className="code-box">
            <p className="hint">
              {/* 조사 앞에 공백이 들어가지 않게 이름과 '에게' 를 한 노드 안에 둔다 */}
              <strong>{issued.name}에게</strong> 이 코드를 알려 주세요. 한 번만 쓸 수 있고 한 시간 뒤
              사라져요. 본인이 새 비밀번호를 정하게 됩니다.
            </p>
            <div className="code-row">
              <code className="code-chip">{issued.code}</code>
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  void navigator.clipboard?.writeText(issued.code)
                  toast('코드를 복사했어요')
                }}
              >
                복사
              </button>
            </div>
            <button type="button" className="linkish small" onClick={() => setIssued(null)}>
              닫기
            </button>
          </div>
        )}
      </section>

      {/* ── 초대 코드 ── */}
      {viewer.admin && (
        <section className="card">
          <div className="card-head">
            <h2>초대 코드</h2>
            <span className={code ? 'done-tag' : 'count-chip'}>{code ? '열림' : '닫힘'}</span>
          </div>
          <p className="hint">
            {code ? (
              <>
                지금 코드는 <code className="code-chip inline">{code}</code> 예요. 셋 다 들어왔으면
                닫아 두세요.
              </>
            ) : (
              '지금은 새로 가입할 수 없어요.'
            )}
          </p>
          <div className="write-box tight">
            <label className="sr-only" htmlFor="newcode">
              새 초대 코드
            </label>
            <input
              id="newcode"
              type="text"
              autoCapitalize="characters"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="새 코드"
            />
            <button
              type="button"
              className="btn primary"
              disabled={!newCode.trim() || busy}
              onClick={() => doSetCode(newCode.trim())}
            >
              바꾸기
            </button>
          </div>
          {code && (
            <button type="button" className="btn ghost wide" disabled={busy} onClick={() => doSetCode(null)}>
              가입 닫기
            </button>
          )}
        </section>
      )}

      {/* ── 내 비밀번호 ── */}
      <section className="card">
        <div className="card-head">
          <h2>내 비밀번호</h2>
        </div>
        <label className="field">
          <span>지금 비밀번호</span>
          <input type="password" autoComplete="current-password" value={pwOld} onChange={(e) => setPwOld(e.target.value)} />
        </label>
        <label className="field">
          <span>새 비밀번호</span>
          <input type="password" autoComplete="new-password" value={pwNew} onChange={(e) => setPwNew(e.target.value)} />
        </label>
        <button
          type="button"
          className="btn primary wide"
          disabled={!pwOld || !isValidSecret(pwNew) || busy}
          onClick={doChangePw}
        >
          바꾸기
        </button>
      </section>

      <button type="button" className="btn ghost wide" onClick={doSignOut}>
        로그아웃
      </button>
      <p className="hint center small">
        비밀번호는 안전하게 암호화돼 저장돼요. 기기를 바꿔도 아이디와 비밀번호로 기록과
        녹음을 되찾을 수 있어요.
      </p>
    </div>
  )
}
