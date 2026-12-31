import { useState } from 'react'
import { backend } from '../../lib/remote/client'
import RemoteAdminPanel from './RemoteAdminPanel'
import { checkAdminPassword, loadMembers, resetMemberPin, signOut, type Member } from '../../lib/auth'

interface Props {
  viewer: { id: string; admin: boolean; name: string }
  /** 지금 방에서의 역할. 멤버면 방장 안내를 아예 띄우지 않는다 */
  role?: 'owner' | 'editor' | 'member' | null
  onAdmin: (on: boolean) => void
  onSignOut: () => void
  toast: (m: string) => void
}

/** 서버가 붙어 있으면 서버 화면으로, 아니면 이 기기 안에서. (LoginGate 와 같은 분기) */
export default function AdminPanel(props: Props) {
  if (backend) return <RemoteAdminPanel backend={backend} {...props} />
  return <LocalAdminPanel {...props} />
}

/** 서버가 없을 때. 방장 모드는 이 기기에 둔 비밀번호로 연다. */
function LocalAdminPanel({ viewer, role, onAdmin, onSignOut, toast }: Props) {
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [resetFor, setResetFor] = useState<Member | null>(null)
  const [newPin, setNewPin] = useState('')
  const members = loadMembers()

  async function unlock() {
    setBusy(true)
    const ok = await checkAdminPassword(pw)
    setBusy(false)
    setPw('')
    if (ok) {
      onAdmin(true)
      toast('방장 모드를 켰어요')
    } else toast('비밀번호가 맞지 않아요')
  }

  async function doReset() {
    if (!resetFor) return
    const ok = await resetMemberPin(resetFor.id, newPin)
    if (!ok) {
      toast('PIN 은 숫자 네 자리예요')
      return
    }
    toast(`${resetFor.name}의 PIN 을 새로 정했어요`)
    setResetFor(null)
    setNewPin('')
  }

  return (
    <div className="view pad">
      <div className="page-head">
        <p className="eyebrow">{viewer.admin ? '방장' : '멤버'}</p>
        <h1>{viewer.name}</h1>
      </div>

      {/* 멤버에게는 통째로 숨긴다. 눌러도 안 되는 버튼은 권한 안내가 아니라
          고장처럼 보인다 */}
      {role !== 'member' && (
      <section className="card">
        <div className="card-head">
          <h2>방장 모드</h2>
          {viewer.admin && <span className="done-tag">켜짐</span>}
        </div>
        {viewer.admin ? (
          <>
            <p className="hint">과제 등록·수정·삭제와 PIN 초기화를 쓸 수 있어요.</p>
            <button
              type="button"
              className="btn ghost wide"
              onClick={() => {
                onAdmin(false)
                toast('방장 모드를 껐어요')
              }}
            >
              방장 모드 끄기
            </button>
          </>
        ) : (
          <>
            <label className="field">
              <span>방장 비밀번호</span>
              <input
                type="password"
                autoComplete="off"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void unlock()}
              />
            </label>
            <button type="button" className="btn primary wide" disabled={!pw || busy} onClick={unlock}>
              방장 모드 켜기
            </button>
          </>
        )}
      </section>
      )}

      {viewer.admin && role !== 'member' && (
        <section className="card">
          <div className="card-head">
            <h2>멤버</h2>
            <span className="count-chip">{members.length}명</span>
          </div>
          {members.map((m) => (
            <div className="member-row" key={m.id}>
              <span className="ava" aria-hidden="true">
                {m.name.slice(0, 1)}
              </span>
              <span className="member-name">
                {m.name}
                {m.isAdmin && <span className="who-tag">방장</span>}
              </span>
              <button type="button" className="linkish small" onClick={() => { setResetFor(m); setNewPin('') }}>
                PIN 초기화
              </button>
            </div>
          ))}
          {resetFor && (
            <div className="write-box tight">
              <label className="sr-only" htmlFor="newpin">
                {resetFor.name}의 새 PIN
              </label>
              <input
                id="newpin"
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                placeholder={`${resetFor.name}의 새 PIN`}
              />
              <button type="button" className="btn primary" onClick={doReset}>
                정하기
              </button>
            </div>
          )}
          {resetFor && <p className="hint">새 PIN 을 {resetFor.name}에게 직접 알려 주세요.</p>}
        </section>
      )}

      <button
        type="button"
        className="btn ghost wide"
        onClick={() => {
          signOut()
          onSignOut()
        }}
      >
        로그아웃
      </button>
      <p className="hint center small">
        비밀번호는 안전하게 암호화돼 저장돼요.
      </p>
    </div>
  )
}
