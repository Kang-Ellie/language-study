import type { Status } from './types'

interface Props {
  status: Status
  /** 짝 맞추기·3초 말하기는 확인 버튼이 없다 */
  selfChecking: boolean
  /**
   * 스스로 채점할 때 아래에 뜨는 안내.
   *
   * 문제 종류마다 다르다 — 짝 맞추기는 손으로 짝을 맞추고, 3초 말하기는
   * 입으로 말한다. 한 문장으로 뭉뚱그리면 둘 중 하나는 거짓말이 된다.
   */
  selfHint?: string
  canCheck: boolean
  /** 오타 한 글자로 맞은 경우 — 정답을 보여준다 */
  nearMiss: boolean
  answerText: string
  onCheck: () => void
  onNext: () => void
}

/** 하단 확인 / 정·오답 피드백 바 */
export default function FeedbackBar({
  status,
  selfChecking,
  selfHint = '모든 짝을 맞추면 다음으로 넘어가요',
  canCheck,
  nearMiss,
  answerText,
  onCheck,
  onNext,
}: Props) {
  if (status === 'answering') {
    return (
      <footer className="lesson-footer answering">
        {selfChecking ? (
          <div className="feedback-hint">{selfHint}</div>
        ) : (
          <button className="btn primary big" disabled={!canCheck} onClick={onCheck}>확인</button>
        )}
      </footer>
    )
  }

  return (
    <footer className={`lesson-footer ${status}`}>
      <div className="feedback">
        <div className="feedback-text">
          {status === 'correct' ? (
            nearMiss ? (
              <span>거의 맞았어요 — 정답은 <b>{answerText}</b></span>
            ) : (
              <span>맞았어요</span>
            )
          ) : (
            <span>정답은 <b>{answerText}</b></span>
          )}
        </div>
        {/* 맞으면 세이지, 틀리면 인주 — 바 배경색과 같은 편에 선다 */}
        <button className={`btn big ${status === 'correct' ? 'sage' : 'primary'}`} onClick={onNext} autoFocus>
          계속
        </button>
      </div>
    </footer>
  )
}
