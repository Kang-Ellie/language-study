import { useState } from 'react'
import type { StudyItem } from '../../types'
import type { WeekItem } from '../../lib/weekly'
import { shakyOf } from '../../lib/weekly'
import { speak, ttsAvailable, zhVoiceMissing } from '../../lib/speak'

interface Props {
  items: WeekItem[]
  onQuiz: (ids: string[]) => void
  onWrite: (words: string[]) => void
  toast: (m: string) => void
}

const WHY_LABEL: Record<WeekItem['why'], string> = {
  wrong: '틀렸던',
  written: '써 본',
  done: '봤던',
}

type Step = 'idle' | 'written' | 'audio'

/**
 * 단계를 화면 밖에 둔다.
 *
 * 퀴즈는 오늘 탭을 통째로 덮어서, 돌아오면 이 컴포넌트가 새로 만들어진다 —
 * useState 에 담긴 단계는 그때 사라진다. 그러면 `퀴즈 → 쓰기 → 오디오`가
 * 한 흐름이 아니라 "퀴즈 한 번"으로 끝난다. 탭을 완전히 닫으면 지워지도록
 * sessionStorage 를 쓴다 (localStorage 면 다음 주말까지 남는다).
 */
const STEP_KEY = 'language-study-wr-step'

function loadStep(): Step {
  try {
    const v = sessionStorage.getItem(STEP_KEY)
    return v === 'written' || v === 'audio' ? v : 'idle'
  } catch {
    return 'idle'
  }
}

function saveStep(s: Step) {
  try {
    if (s === 'idle') sessionStorage.removeItem(STEP_KEY)
    else sessionStorage.setItem(STEP_KEY, s)
  } catch {
    /* 사파리 시크릿 모드에서는 막힌다. 그때는 단계가 안 이어질 뿐이다 */
  }
}

/**
 * 주말에 뜨는 한 주 복습 카드.
 *
 * `퀴즈 → 헷갈린 단어 쓰기 → 오디오 복습` 을 한 흐름으로 잇는다. 셋을
 * 따로 두면 퀴즈만 하고 끝난다 — 다음 걸 누르려면 화면을 되돌아 나와야
 * 하고, 그 한 번의 되돌아감이 나머지 둘을 통째로 날린다.
 *
 * 평일에는 안 보인다. 매일 보이면 "오늘 치"와 섞여서 뭐가 오늘 할 일인지
 * 흐려진다.
 */
export default function WeekReview({ items, onQuiz, onWrite, toast }: Props) {
  const [step, setStepRaw] = useState<Step>(loadStep)
  const setStep = (s: Step) => {
    saveStep(s)
    setStepRaw(s)
  }
  const [at, setAt] = useState(0)
  const shaky = shakyOf(items)

  function say(w: StudyItem) {
    if (zhVoiceMissing()) {
      toast('이 기기에 중국어 음성이 없어요')
      return
    }
    speak(w.text)
  }

  if (items.length === 0) return null

  return (
    <section className="card week-review">
      <div className="card-head">
        <h2>이번 주 복습 {items.length}개</h2>
        <span className="count-chip">주말</span>
      </div>

      {step === 'idle' && (
        <>
          <p className="hint">월요일부터 본 단어를 한 번에 모았어요.</p>
          <ul className="wr-list">
            {items.slice(0, 6).map((w) => (
              <li key={w.item.id}>
                <span className={`wr-why w-${w.why}`}>{WHY_LABEL[w.why]}</span>
                <b>{w.item.text}</b>
                <span className="wr-mean">{w.item.meaning}</span>
              </li>
            ))}
            {items.length > 6 && <li className="wr-more">외 {items.length - 6}개</li>}
          </ul>
          <button
            type="button"
            className="btn primary wide"
            onClick={() => {
              onQuiz(items.map((w) => w.item.id))
              // 퀴즈가 끝나고 돌아오면 다음 단계가 기다리고 있다
              setStep('written')
            }}
          >
            복습 시작 — 퀴즈부터
          </button>
        </>
      )}

      {step === 'written' && (
        <>
          <p className="hint">
            {shaky.length > 0
              ? `헷갈렸던 ${shaky.length}개를 손으로 써 볼까요?`
              : '이번 주엔 헷갈린 단어가 없었어요.'}
          </p>
          <div className="wr-steps">
            {shaky.length > 0 && (
              <button
                type="button"
                className="btn primary wide"
                onClick={() => onWrite(shaky.map((i) => i.text))}
              >
                쓰기 연습 {shaky.length}개
              </button>
            )}
            <button type="button" className="btn ghost wide" onClick={() => setStep('audio')}>
              {shaky.length > 0 ? '건너뛰고 오디오 복습' : '오디오 복습으로'}
            </button>
          </div>
        </>
      )}

      {step === 'audio' && (
        <>
          <p className="hint">
            소리로 한 번 더. {at + 1}/{items.length}
          </p>
          <div className="wr-audio">
            <b className="wr-hanzi">{items[at]?.item.text}</b>
            <span className="wr-reading">{items[at]?.item.reading}</span>
            <span className="wr-mean">{items[at]?.item.meaning}</span>
          </div>
          <div className="wr-steps">
            {ttsAvailable() && (
              <button
                type="button"
                className="btn primary wide"
                onClick={() => items[at] && say(items[at].item)}
              >
                소리 듣기
              </button>
            )}
            <button
              type="button"
              className="btn ghost wide"
              onClick={() => {
                if (at + 1 >= items.length) {
                  setStep('idle')
                  setAt(0)
                  toast('이번 주 복습 끝!')
                } else setAt((i) => i + 1)
              }}
            >
              {at + 1 >= items.length ? '복습 마치기' : '다음'}
            </button>
          </div>
        </>
      )}

      {step !== 'idle' && (
        <button type="button" className="linkish small" onClick={() => setStep('idle')}>
          접기
        </button>
      )}
    </section>
  )
}
