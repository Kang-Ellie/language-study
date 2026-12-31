import { useEffect, useRef, useState } from 'react'
import type { AudioScope } from '../../lib/audio'
import { playMp3, stopMp3 } from '../../lib/audio'
import { RATES, speak, stopSpeaking, ttsAvailable } from '../../lib/speak'

interface Props {
  scope: AudioScope
  /** 선생님 녹음 파일명. 없으면 기계 발음만 뜬다 */
  file?: string
  /** 기계 발음으로 읽어 줄 원문 */
  text: string
  label?: string
  /** 구간 반복 버튼을 띄울지 — 본문처럼 긴 소리에만 쓴다 */
  loopable?: boolean
}

const SPEAKER = (
  <svg width="17" height="15" viewBox="0 0 21 19" aria-hidden="true">
    <path d="M2 6.8h3.4L10 2.6v13.8L5.4 12.2H2Z" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinejoin="round" />
    <path d="M13.4 6.4a4.3 4.3 0 0 1 0 6.2M16 3.8a7.9 7.9 0 0 1 0 11.4" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" />
  </svg>
)

/**
 * 선생님 녹음이 1순위, 기계 발음이 2순위.
 *
 * 둘을 **나란히** 두는 이유: 기계 발음은 성조는 맞지만 억양과 끊어 읽기가
 * 교과서적이다. 현지인 녹음이 있으면 그쪽을 먼저 듣고, 느리게 다시 듣고 싶을 때
 * 배속을 쓰면 된다. 녹음이 없을 때만 조용히 기계 발음 하나만 남는다.
 *
 * 배속을 낮춰도 음이 안 내려가게 preservesPitch 를 켠다(lib/audio). 성조 언어라
 * 음이 내려가면 1성이 3성처럼 들린다.
 */
export default function TwoTierAudio({ scope, file, text, label = '선생님 녹음', loopable }: Props) {
  const [rate, setRate] = useState(1)
  const [looping, setLooping] = useState(false)
  const elRef = useRef<HTMLAudioElement | null>(null)
  const tts = ttsAvailable()

  useEffect(() => {
    return () => {
      stopMp3()
      stopSpeaking()
    }
  }, [])

  async function playTeacher() {
    if (!file) return
    const el = await playMp3(scope, file, rate)
    elRef.current = el
    if (el) el.loop = looping
  }

  function toggleLoop() {
    const next = !looping
    setLooping(next)
    if (elRef.current) elRef.current.loop = next
  }

  return (
    <div className="two-tier">
      {file ? (
        <>
          <div className="tier-main">
            <button type="button" className="btn primary tier-play" onClick={playTeacher}>
              {SPEAKER}
              <span>{label}</span>
            </button>
            <div className="rate-pick" role="group" aria-label="배속">
              {RATES.map((r) => (
                <button key={r} type="button" aria-pressed={rate === r} onClick={() => setRate(r)}>
                  {r.toFixed(1)}x
                </button>
              ))}
            </div>
          </div>
          <div className="tier-sub">
            {loopable && (
              <button type="button" className="chip" aria-pressed={looping} onClick={toggleLoop}>
                구간 반복
              </button>
            )}
            {tts && (
              <button type="button" className="chip" onClick={() => speak(text, rate)}>
                기계 발음
              </button>
            )}
          </div>
        </>
      ) : tts ? (
        <div className="tier-main">
          <button type="button" className="btn ghost tier-play" onClick={() => speak(text, rate)}>
            {SPEAKER}
            <span>기계 발음</span>
          </button>
          <div className="rate-pick" role="group" aria-label="배속">
            {RATES.map((r) => (
              <button key={r} type="button" aria-pressed={rate === r} onClick={() => setRate(r)}>
                {r.toFixed(1)}x
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="hint">아직 녹음이 없어요.</p>
      )}
    </div>
  )
}
