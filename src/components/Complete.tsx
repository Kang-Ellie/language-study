import { useEffect } from 'react'
import type { LessonResult } from '../types'
import type { AppState } from '../lib/storage'
import { playFanfare } from '../lib/audio'

export default function Complete({
  result,
  state,
  onContinue,
}: {
  result: LessonResult
  state: AppState
  onContinue: () => void
}) {
  useEffect(() => {
    if (state.soundOn) playFanfare()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const accuracy = result.total > 0 ? Math.round((result.correctFirstTry / result.total) * 100) : 100
  const goalDone = state.xpToday >= state.dailyGoal

  return (
    <div className="view complete">
      <div className="page-head center">
        <p className="eyebrow">{result.isReview ? '복습' : '퀴즈'}</p>
        <h1>{accuracy === 100 ? '다 맞았어요' : '끝났어요'}</h1>
      </div>
      <div className="result-cards">
        <div className="result-card">
          <div className="result-label">정확도</div>
          <div className="result-value">{accuracy}%</div>
        </div>
        <div className="result-card">
          <div className="result-label">푼 문제</div>
          <div className="result-value">{result.total}</div>
        </div>
        <div className="result-card">
          <div className="result-label">연속</div>
          <div className="result-value">{state.streak}일</div>
        </div>
      </div>
      {result.isReview && <p className="complete-note">기회가 가득 회복됐어요.</p>}
      {goalDone && (
        <p className="complete-note">
          오늘 목표를 채웠어요 · {state.xpToday}/{state.dailyGoal}
        </p>
      )}
      <button className="btn primary big" onClick={onContinue} autoFocus>
        계속
      </button>
    </div>
  )
}
