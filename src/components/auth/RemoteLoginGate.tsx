import { useState } from 'react'
import { isValidLoginId, isValidSecret, normalizeLoginId } from '../../lib/crypto'
import type { RemoteBackend } from '../../lib/remote/client'
import { redeemReset, signIn, signUp } from '../../lib/remote/auth'
import { adoptProfile } from '../../lib/remote/mirror'

interface Props {
  backend: RemoteBackend
  onDone: () => void
}

type Mode = 'in' | 'up' | 'reset'

const TITLE: Record<Mode, string> = {
  in: '아이디와 비밀번호를 넣어 주세요.',
  up: '초대 코드를 받아 오셨나요? 쓸 아이디를 정해 주세요.',
  reset: '방장에게 받은 코드로 비밀번호를 다시 정해요.',
}

/**
 * 서버 로그인 화면. 초대 코드(최초 1회) + 아이디 + 표시 이름 + 비밀번호.
 *
 * 아이디와 표시 이름을 나누는 이유: 사람이 늘면 동명이인이 생긴다. 화면에 뜨는
 * 이름은 겹쳐도 되고, 구분은 아이디가 한다. 나중에 카카오를 붙여도 신분은
 * 그대로 남는다.
 */
export default function RemoteLoginGate({ backend, onDone }: Props) {
  const [mode, setMode] = useState<Mode>('in')
  const [code, setCode] = useState('')
  const [loginId, setLoginId] = useState('')
  const [name, setName] = useState('')
  const [secret, setSecret] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const idOk = isValidLoginId(normalizeLoginId(loginId))
  const secretOk = isValidSecret(secret)
  const ready =
    !busy &&
    secretOk &&
    (mode === 'in'
      ? idOk
      : mode === 'up'
        ? idOk && !!name.trim() && !!code.trim()
        : idOk && code.trim().length >= 4)

  async function go() {
    if (!ready) return
    setBusy(true)
    setErr('')

    const r =
      mode === 'in'
        ? await signIn(backend, loginId, secret)
        : mode === 'up'
          ? await signUp(backend, {
              inviteCode: code,
              loginId,
              displayName: name,
              secret,
            })
          : await redeemReset(backend, loginId, code, secret)

    setBusy(false)
    if (!r.ok) {
      setErr(r.message)
      // 방장이 초기화한 사람은 코드를 넣어야 한다 — 바로 그 화면으로 보낸다
      if (r.reason === 'needs_reset') setMode('reset')
      return
    }
    adoptProfile(r.profile)
    onDone()
  }

  function switchTo(next: Mode) {
    setMode(next)
    setErr('')
    setCode('')
  }

  return (
    <div className="gate">
      <div className="gate-box">
        <span className="seal" aria-hidden="true">
          今
        </span>
        <h1 className="gate-title">오늘의 단어 노트</h1>
        <p className="gate-sub">{TITLE[mode]}</p>

        {mode !== 'in' && (
          <label className="field">
            <span>{mode === 'up' ? '초대 코드' : '초기화 코드'}</span>
            <input
              type="text"
              autoCapitalize="characters"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={mode === 'up' ? '방장에게 받은 코드' : '여덟 자리'}
            />
          </label>
        )}

        <label className="field">
          <span>아이디</span>
          <input
            type="text"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            placeholder="sujin"
          />
          {loginId && !idOk && (
            <small className="field-hint">영문 소문자·숫자로 3자 이상. 이메일을 써도 돼요.</small>
          )}
        </label>

        {mode === 'up' && (
          <label className="field">
            <span>표시 이름</span>
            <input
              type="text"
              autoComplete="nickname"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="수진"
            />
            <small className="field-hint">화면에 뜨는 이름이에요. 겹쳐도 괜찮아요.</small>
          </label>
        )}

        <label className="field">
          <span>{mode === 'in' ? '비밀번호' : '새 비밀번호'}</span>
          <input
            type="password"
            inputMode="numeric"
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder="숫자 네 자리 이상"
            onKeyDown={(e) => e.key === 'Enter' && go()}
          />
        </label>

        {err && <p className="field-error">{err}</p>}

        <button type="button" className="btn primary big" disabled={!ready} onClick={go}>
          {busy ? '확인하는 중…' : mode === 'in' ? '들어가기' : mode === 'up' ? '시작하기' : '비밀번호 바꾸기'}
        </button>

        <div className="gate-links">
          {mode !== 'in' && (
            <button type="button" className="linkish" onClick={() => switchTo('in')}>
              이미 멤버예요
            </button>
          )}
          {mode !== 'up' && (
            <button type="button" className="linkish" onClick={() => switchTo('up')}>
              초대 코드로 처음 들어와요
            </button>
          )}
          {mode !== 'reset' && (
            <button type="button" className="linkish" onClick={() => switchTo('reset')}>
              비밀번호를 잊었어요
            </button>
          )}
        </div>

        <p className="gate-note">
          비밀번호는 이 기기에서 한 번 늘린 뒤 보내요. 서버에도 해시로만 남습니다.
          기기를 바꿔도 아이디와 비밀번호로 기록과 녹음을 되찾을 수 있어요.
        </p>
      </div>
    </div>
  )
}
