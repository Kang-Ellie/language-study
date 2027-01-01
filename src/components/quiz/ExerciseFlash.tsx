import { useEffect, useRef, useState } from 'react'
import type { AudioScope } from '../../lib/audio'
import { play } from '../../lib/speak'

interface Props {
  prompt: string
  answer: string
  answerReading?: string
  audio?: string
  speakText?: string
  /** 같은 단어가 쓰인 예문. 없으면 토글이 안 뜬다 */
  exampleText?: string
  exampleReading?: string
  exampleMeaning?: string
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
  exampleText,
  exampleReading,
  exampleMeaning,
  scope,
  onSelf,
}: Props) {
  const [open, setOpen] = useState(false)
  /**
   * 단어로 연습할지 문장으로 연습할지.
   *
   * 단어가 입에 붙으면 문장으로 넘어간다 — 단어만 외우면 막상 말할 때
   * 안 나온다. 기본은 단어다. 처음부터 문장을 내밀면 3초 안에 아무것도
   * 못 한다.
   */
  const [asSentence, setAsSentence] = useState(false)
  const hasEx = !!exampleText
  const [left, setLeft] = useState(SECS)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  // 카드가 바뀌면 다시 앞면부터
  useEffect(() => {
    setOpen(false)
    // 다음 단어는 단어부터. 앞 단어에서 예문을 켰다고 새 단어를 문장으로
    // 들이밀면, 아직 뜻도 모르는 단어의 문장을 3초 안에 말하게 된다
    setAsSentence(false)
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

  // 문장 모드면 보여 줄 것과 답이 통째로 바뀐다
  const frontText = asSentence && exampleMeaning ? exampleMeaning : prompt
  const backText = asSentence && exampleText ? exampleText : answer
  const backReading = asSentence ? exampleReading : answerReading
  const sayText = asSentence && exampleText ? exampleText : (speakText ?? answer)
  // 예문에는 선생님 녹음이 없다 — 단어 녹음을 문장에 붙여 틀면 다른 소리가 난다
  const sayFile = asSentence ? undefined : audio

  const toggle = hasEx && (
    <div className="flash-mode" role="group" aria-label="연습 단위">
      <button
        type="button"
        aria-pressed={!asSentence}
        className={asSentence ? '' : 'on'}
        onClick={() => setAsSentence(false)}
      >
        단어
      </button>
      <button
        type="button"
        aria-pressed={asSentence}
        className={asSentence ? 'on' : ''}
        onClick={() => setAsSentence(true)}
      >
        예문
      </button>
    </div>
  )

  if (!open) {
    return (
      <div className="flash front">
        {toggle}
        <p className="flash-prompt">{frontText}</p>
        <div className="flash-timer" aria-live="off">
          <span className="flash-num">{left}</span>
          <span className="flash-ring" style={{ '--p': `${(left / SECS) * 100}%` } as React.CSSProperties} />
        </div>
        <p className="hint">{asSentence ? '문장째 말해 보세요' : '소리 내서 말해 보세요'}</p>
        <button type="button" className="btn ghost wide nowrap" onClick={reveal}>
          바로 확인하기
        </button>
      </div>
    )
  }

  return (
    <div className="flash back">
      {toggle}
      <p className="flash-mean">{frontText}</p>
      {backReading && <p className="flash-reading">{backReading}</p>}
      <p className={`flash-hanzi ${asSentence ? 'as-sentence' : ''}`}>{backText}</p>
      <button
        type="button"
        className="chip"
        onClick={() => void play(scope, sayFile, sayText)}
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
