import { useEffect, useRef, useState } from 'react'
import type { AudioScope } from '../../lib/audio'
import { play } from '../../lib/speak'

interface Props {
  prompt: string
  answer: string
  answerReading?: string
  audio?: string
  speakText?: string
  scope: AudioScope
  /** 본인이 고른 결과 — 떠올랐나, 아닌가 */
  onSelf: (gotIt: boolean) => void
}

const SECS = 3

/**
 * 3초 말하기.
 *
 *   앞면  한글 뜻만. 3초 센다
 *   뒷면  한자·병음·소리. 떠올랐는지 본인이 고른다
 *
 * 3초를 두는 이유: 시간을 안 주면 한참 들여다보다가 "알 것 같다" 로 넘어간다.
 * 실제로 말할 때 3초는 이미 긴 시간이고, 그 안에 안 나오면 아직 모르는 것이다.
 * 다 기다리기 전에 떠올랐으면 눌러서 바로 넘길 수 있다.
 *
 * 기계가 채점하지 않는다. 말한 걸 들을 방법도 없지만, 능동 인출은 "떠올랐나"
 * 가 전부라 그건 본인만 안다.
 */
export default function ExerciseFlash({
  prompt,
  answer,
  answerReading,
  audio,
  speakText,
  scope,
  onSelf,
}: Props) {
  const [open, setOpen] = useState(false)
  const [left, setLeft] = useState(SECS)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  // 카드가 바뀌면 다시 앞면부터
  useEffect(() => {
    setOpen(false)
    setLeft(SECS)
    const end = Date.now() + SECS * 1000
    if (timer.current) clearInterval(timer.current)
    timer.current = setInterval(() => {
      const rest = end - Date.now()
      if (rest <= 0) {
        if (timer.current) clearInterval(timer.current)
        setLeft(0)
        setOpen(true)
      } else setLeft(Math.ceil(rest / 1000))
    }, 100)
    return () => {
      if (timer.current) clearInterval(timer.current)
    }
  }, [prompt, answer])

  function reveal() {
    if (timer.current) clearInterval(timer.current)
    setLeft(0)
    setOpen(true)
  }

  if (!open) {
    return (
      <div className="flash front">
        <p className="flash-prompt">{prompt}</p>
        <div className="flash-timer" aria-live="off">
          <span className="flash-num">{left}</span>
          <span className="flash-ring" style={{ '--p': `${(left / SECS) * 100}%` } as React.CSSProperties} />
        </div>
        <p className="hint">소리 내서 말해 보세요</p>
        <button type="button" className="btn ghost wide nowrap" onClick={reveal}>
          바로 확인하기
        </button>
      </div>
    )
  }

  return (
    <div className="flash back">
      <p className="flash-mean">{prompt}</p>
      {answerReading && <p className="flash-reading">{answerReading}</p>}
      <p className="flash-hanzi">{answer}</p>
      <button
        type="button"
        className="chip"
        onClick={() => void play(scope, audio, speakText ?? answer)}
      >
        소리 듣기
      </button>
      <div className="flash-self">
        <button type="button" className="btn ghost nowrap" onClick={() => onSelf(false)}>
          못 떠올렸어요
        </button>
        <button type="button" className="btn primary nowrap" onClick={() => onSelf(true)}>
          말했어요
        </button>
      </div>
    </div>
  )
}
