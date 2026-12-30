import { useState } from 'react'
import { backend } from '../../lib/remote/client'
import RemoteLoginGate from './RemoteLoginGate'
import {
  adminPasswordSet,
  createMember,
  loadMembers,
  loadSession,
  saveSession,
  setAdminPassword,
  signIn,
  type Member,
} from '../../lib/auth'

interface Props {
  onDone: () => void
}

const REASON: Record<string, string> = {
  'bad-pin': 'PIN 은 숫자 네 자리예요.',
  'bad-name': '이름을 적어 주세요.',
  'name-taken': '같은 이름이 이미 있어요.',
  'wrong-pin': 'PIN 이 맞지 않아요.',
  'no-such-member': '그 멤버를 찾을 수 없어요.',
}

/**
 * 서버가 붙어 있으면 서버 로그인으로, 아니면 이 기기 안에서.
 *
 * 분기를 컴포넌트 바깥이 아니라 여기서 하는 이유: 부르는 쪽(App)은 "로그인
 * 화면"만 알면 되고, 서버가 있는지 없는지는 알 필요가 없다.
 */
export default function LoginGate({ onDone }: Props) {
  if (backend) return <RemoteLoginGate backend={backend} onDone={onDone} />
  return <LocalLoginGate onDone={onDone} />
}

/**
 * 서버가 없을 때. 이름 + 4자리 PIN, 이 기기 안에서만.
 *
 * 멤버가 하나도 없으면 첫 사람이 방장이 된다 — 방장 비밀번호도 여기서 같이 정한다.
 * 비밀번호는 PBKDF2 해시로만 남는다 (lib/auth.ts).
 */
function LocalLoginGate({ onDone }: Props) {
  const members = loadMembers()
  const first = members.length === 0
  const [mode, setMode] = useState<'pick' | 'new'>(first ? 'new' : 'pick')
  const [who, setWho] = useState<Member | null>(null)
  const [name, setName] = useState('')
  const [pin, setPin] = useState('')
  const [adminPw, setAdminPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function doSignIn(member: Member) {
    if (busy) return
    setBusy(true)
    setErr('')
    const r = await signIn(member.id, pin)
    setBusy(false)
    if (r.ok) onDone()
    else setErr(REASON[r.reason] ?? '다시 해 주세요.')
  }

  async function doCreate() {
    if (busy) return
    setBusy(true)
    setErr('')
    const r = await createMember(name, pin, first)
    if (!r.ok) {
      setBusy(false)
      setErr(REASON[r.reason] ?? '다시 해 주세요.')
      return
    }
    // 첫 사람이면 방장 비밀번호도 같이 정한다
    if (first) {
      if (adminPw.trim().length < 4) {
        setBusy(false)
        setErr('방장 비밀번호는 네 글자 이상으로 해 주세요.')
        return
      }
      await setAdminPassword(adminPw)
    }
    await signIn(r.member.id, pin)
    // 첫 사람은 방금 방장 비밀번호를 직접 정했다 — 바로 프로필로 보내 다시 묻지 않는다
    if (first) {
      const s = loadSession()
      if (s) saveSession({ ...s, admin: true })
    }
    setBusy(false)
    onDone()
  }

  return (
    <div className="gate">
      <div className="gate-box">
        <span className="seal" aria-hidden="true">
          今
        </span>
        <h1 className="gate-title">오늘의 단어 노트</h1>
        <p className="gate-sub">
          {first ? '첫 멤버예요. 이름과 PIN 을 정해 주세요.' : '이름을 고르고 PIN 네 자리를 넣어 주세요.'}
        </p>

        {mode === 'pick' && (
          <>
            <div className="gate-who">
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="who-chip"
                  aria-pressed={who?.id === m.id}
                  onClick={() => {
                    setWho(m)
                    setErr('')
                  }}
                >
                  <span className="who-ini">{m.name.slice(0, 1)}</span>
                  {m.name}
                  {m.isAdmin && <span className="who-tag">방장</span>}
                </button>
              ))}
            </div>
            <label className="field">
              <span>PIN 네 자리</span>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
              />
            </label>
            {err && <p className="field-error">{err}</p>}
            <button
              type="button"
              className="btn primary big"
              disabled={!who || pin.length !== 4 || busy}
              onClick={() => who && doSignIn(who)}
            >
              들어가기
            </button>
            <button type="button" className="linkish" onClick={() => { setMode('new'); setErr('') }}>
              처음 왔어요
            </button>
          </>
        )}

        {mode === 'new' && (
          <>
            <label className="field">
              <span>이름</span>
              <input
                type="text"
                autoComplete="nickname"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="수진"
              />
            </label>
            <label className="field">
              <span>PIN 네 자리</span>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
              />
            </label>
            {first && (
              <label className="field">
                <span>방장 비밀번호</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={adminPw}
                  onChange={(e) => setAdminPw(e.target.value)}
                  placeholder="과제를 올릴 때 쓰는 비밀번호"
                />
              </label>
            )}
            {err && <p className="field-error">{err}</p>}
            <button
              type="button"
              className="btn primary big"
              disabled={!name.trim() || pin.length !== 4 || busy}
              onClick={doCreate}
            >
              시작하기
            </button>
            {!first && (
              <button type="button" className="linkish" onClick={() => { setMode('pick'); setErr('') }}>
                이미 멤버예요
              </button>
            )}
          </>
        )}

        <p className="gate-note">
          PIN 은 이 기기에 해시로만 저장돼요. 같이 쓰는 서버가 생기면 그쪽으로 옮깁니다.
          {!first && !adminPasswordSet() && ' (방장 비밀번호가 아직 없어요)'}
        </p>
      </div>
    </div>
  )
}
