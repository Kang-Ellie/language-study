import { useEffect, useState } from 'react'
import type { StudyItem } from '../../types'
import { speak, ttsAvailable, zhVoiceMissing } from '../../lib/speak'

interface Props {
  words: StudyItem[]
  /** 못 떠올린 단어들. 오늘 목록 위로 합류시킨다 */
  onDone: (shaky: string[]) => void
  toast: (m: string) => void
}

const SECS = 3

/**
 * 어제 단어 1분 체크.
 *
 * 어제 본 열 개를 오늘 다시 열 개 다 풀게 하면 아는 단어까지 스무 개를
 * 매일 돌게 된다. 그래서 여기서는 **거르기만** 한다 — 말한 것은 그냥
 * 지나가고, 못 떠올린 것만 오늘 목록에 합류한다.
 *
 * 3초를 세는 이유: 떠올릴 시간은 주되 사전을 뒤질 시간은 주지 않는다.
 * 입에서 바로 안 나오면 그건 아직 모르는 것이다.
 *
 * 타이머가 끝나면 답을 펼치기만 하고 넘기지는 않는다. 자동으로 넘어가면
 * "아 맞다" 하는 순간이 화면 밖으로 지나가 버린다.
 */
export default function MinuteCheck({ words, onDone, toast }: Props) {
  const [started, setStarted] = useState(false)
  const [at, setAt] = useState(0)
  const [shown, setShown] = useState(false)
  const [left, setLeft] = useState(SECS)
  const [shaky, setShaky] = useState<string[]>([])

  const word = words[at]

  // 카운트다운은 단어마다 새로 돈다. at 이 바뀌면 React 가 이전 것을
  // 정리해 주므로, 타이머 두 개가 같이 도는 일이 없다.
  useEffect(() => {
    if (!started || shown) return
    setLeft(SECS)
    let n = SECS
    const iv = window.setInterval(() => {
      n -= 1
      setLeft(n)
      if (n <= 0) {
        window.clearInterval(iv)
        setShown(true)
      }
    }, 1000)
    return () => window.clearInterval(iv)
    // shown 을 넣으면 '바로 확인하기' 를 눌렀을 때도 다시 돌아서,
    // 펼쳐 둔 답 위로 타이머가 또 뜬다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, at])

  function answer(gotIt: boolean) {
    const next = gotIt ? shaky : [...shaky, word.id]
    setShaky(next)
    if (at + 1 >= words.length) {
      onDone(next)
      return
    }
    setShown(false)
    setAt(at + 1)
  }

  function say(text: string) {
    if (zhVoiceMissing()) {
      toast('이 기기에 중국어 음성이 없어요')
      return
    }
    speak(text)
  }

  if (!started) {
    return (
      <section className="card minute-check">
        <div className="card-head">
          <h2>어제 단어 {words.length}개 · 1분 체크</h2>
        </div>
        <p className="hint">3초 안에 떠오르면 넘어가고, 막히는 것만 오늘 목록에 올려 드려요.</p>
        <button type="button" className="btn primary wide" onClick={() => setStarted(true)}>
          1분 체크 시작
        </button>
        <button type="button" className="linkish small" onClick={() => onDone([])}>
          오늘은 건너뛰기
        </button>
      </section>
    )
  }

  return (
    <section className="card minute-check on">
      <div className="card-head">
        <h2>어제 단어 1분 체크</h2>
        <span className="count-chip">
          {at + 1}/{words.length}
        </span>
      </div>

      <div className="mc-face">
        <span className="mc-prompt">{word.meaning}</span>
        {shown ? (
          <>
            <b className="mc-hanzi">{word.text}</b>
            {word.reading && <span className="mc-reading">{word.reading}</span>}
            {ttsAvailable() && (
              <button type="button" className="chip tiny" onClick={() => say(word.text)}>
                소리 듣기
              </button>
            )}
          </>
        ) : (
          <span className="mc-timer" aria-live="polite">
            {left}
          </span>
        )}
      </div>

      {shown ? (
        <div className="mc-answer">
          <button type="button" className="btn ghost" onClick={() => answer(false)}>
            못 떠올렸어요
          </button>
          <button type="button" className="btn primary" onClick={() => answer(true)}>
            말했어요
          </button>
        </div>
      ) : (
        <button type="button" className="btn ghost wide" onClick={() => setShown(true)}>
          바로 확인하기
        </button>
      )}
    </section>
  )
}
