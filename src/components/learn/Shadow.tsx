import { useCallback, useEffect, useRef, useState } from 'react'
import type { AudioScope } from '../../lib/audio'
import { playUntilEnd } from '../../lib/speak'

interface Props {
  scope: AudioScope
  /** 선생님 녹음 파일명. 없으면 기계 발음으로 */
  file?: string
  text: string
  label?: string
}

type Phase = 'idle' | 'listening' | 'waiting' | 'mine' | 'compare'

/** 따라 말할 시간. 짧은 단어는 2초, 긴 문장은 조금 더 */
function waitMs(text: string): number {
  return Math.min(5000, Math.max(2000, text.length * 400))
}

function pickMime(): string | undefined {
  const cands = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']
  for (const c of cands) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(c)) return c
  }
  return undefined
}

const MIC = (
  <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="5.6" y="1.6" width="4.8" height="8" rx="2.4" stroke="currentColor" strokeWidth="1.5" fill="none" />
    <path d="M3 7.4a5 5 0 0 0 10 0M8 12.4V14.4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
  </svg>
)

/**
 * 듣고 따라 말하기.
 *
 *   1 듣기        원어민(또는 선생님) 소리를 끝까지
 *   2 따라 말하기  2~5초. 이때 내 목소리를 녹음할 수도 있다
 *   3 번갈아 듣기  원어민 → 내 것 → 원어민 … 차이가 들릴 때까지
 *
 * 녹음은 **고르는 것**이지 시키는 게 아니다. 카톡 스터디에서 남이 들을 수도
 * 있는 녹음과 달리 이건 아무 데도 안 올라가고 이 화면을 닫으면 사라진다.
 * 마이크를 안 켜도 1·2단계만으로 섀도잉은 된다 — 소리 내 따라 하는 게 핵심이지
 * 녹음이 핵심이 아니다.
 *
 * 기계가 발음을 채점하지 않는 이유는 쓰기 연습과 같다. 중국어 성조를 점수로
 * 가르는 건 이 앱이 할 수 있는 일이 아니고, 틀렸다고 잘못 말하면 맞게 낸
 * 소리를 고치게 된다. 번갈아 들려주면 귀가 알아서 안다.
 */
export default function Shadow({ scope, file, text, label = '듣고 따라 말하기' }: Props) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [left, setLeft] = useState(0)
  const [mine, setMine] = useState<string | null>(null)
  const [recOn, setRecOn] = useState(false)
  const [denied, setDenied] = useState(false)

  const rec = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const mineAudio = useRef<HTMLAudioElement | null>(null)
  const alive = useRef(true)
  const tick = useRef<ReturnType<typeof setInterval> | null>(null)

  const cleanup = useCallback(() => {
    if (tick.current) clearInterval(tick.current)
    rec.current?.stream.getTracks().forEach((t) => t.stop())
    rec.current = null
    mineAudio.current?.pause()
  }, [])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      cleanup()
    }
  }, [cleanup])

  // 단어가 바뀌면 앞 단어에 대고 녹음한 내 목소리를 들고 있으면 안 된다
  useEffect(() => {
    setPhase('idle')
    setMine((url) => {
      if (url) URL.revokeObjectURL(url)
      return null
    })
  }, [text, file])

  async function startRec(): Promise<MediaRecorder | null> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mime = pickMime()
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      chunks.current = []
      r.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data)
      r.start()
      rec.current = r
      return r
    } catch {
      setDenied(true)
      return null
    }
  }

  function stopRec(): Promise<string | null> {
    const r = rec.current
    if (!r || r.state === 'inactive') return Promise.resolve(null)
    return new Promise((resolve) => {
      r.onstop = () => {
        r.stream.getTracks().forEach((t) => t.stop())
        rec.current = null
        if (chunks.current.length === 0) return resolve(null)
        resolve(URL.createObjectURL(new Blob(chunks.current, { type: r.mimeType })))
      }
      r.stop()
    })
  }

  function playMine(): Promise<void> {
    return new Promise((resolve) => {
      if (!mine) return resolve()
      const a = new Audio(mine)
      mineAudio.current = a
      a.addEventListener('ended', () => resolve(), { once: true })
      a.addEventListener('error', () => resolve(), { once: true })
      void a.play().catch(() => resolve())
    })
  }

  function countdown(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const end = Date.now() + ms
      setLeft(Math.ceil(ms / 1000))
      if (tick.current) clearInterval(tick.current)
      tick.current = setInterval(() => {
        const rest = end - Date.now()
        if (rest <= 0) {
          if (tick.current) clearInterval(tick.current)
          setLeft(0)
          resolve()
        } else setLeft(Math.ceil(rest / 1000))
      }, 100)
    })
  }

  async function run() {
    // 1. 듣기
    setPhase('listening')
    await playUntilEnd(scope, file, text)
    if (!alive.current) return

    // 2. 따라 말하기 (녹음은 선택)
    const r = recOn ? await startRec() : null
    if (!alive.current) return
    setPhase('waiting')
    await countdown(waitMs(text))
    if (!alive.current) return

    if (r) {
      const url = await stopRec()
      if (!alive.current) return
      if (url) {
        setMine((old) => {
          if (old) URL.revokeObjectURL(old)
          return url
        })
        setPhase('mine')
        return
      }
    }
    setPhase('idle')
  }

  async function compare() {
    setPhase('compare')
    for (let i = 0; i < 2; i++) {
      await playUntilEnd(scope, file, text)
      if (!alive.current) return
      await new Promise((r) => setTimeout(r, 350))
      await playMine()
      if (!alive.current) return
      await new Promise((r) => setTimeout(r, 350))
    }
    if (alive.current) setPhase('mine')
  }

  const busy = phase === 'listening' || phase === 'waiting' || phase === 'compare'

  return (
    <div className="shadow">
      <div className="shadow-main">
        <button type="button" className="btn ghost wide nowrap" disabled={busy} onClick={run}>
          {busy ? '…' : `${label} →`}
        </button>
        <button
          type="button"
          className={`chip mic ${recOn ? 'on' : ''}`}
          aria-pressed={recOn}
          disabled={busy}
          onClick={() => setRecOn((v) => !v)}
        >
          {MIC}
          <span>내 목소리</span>
        </button>
      </div>

      {phase === 'listening' && <p className="shadow-state">잘 들어 보세요…</p>}
      {phase === 'waiting' && (
        <p className="shadow-state go">
          따라 말하세요 <b>{left}</b>
          {recOn && !denied && <span className="rec-dot" aria-label="녹음 중" />}
        </p>
      )}
      {phase === 'compare' && <p className="shadow-state">원어민 → 내 발음 번갈아…</p>}

      {denied && <p className="hint">마이크를 쓸 수 없어요. 녹음 없이도 따라 말하기는 됩니다.</p>}

      {mine && phase !== 'compare' && (
        <div className="shadow-mine">
          <button type="button" className="chip" onClick={compare}>
            번갈아 듣기
          </button>
          <button type="button" className="chip" onClick={() => void playMine()}>
            내 발음만
          </button>
          <span className="hint small">이 녹음은 저장되지 않아요.</span>
        </div>
      )}
    </div>
  )
}
