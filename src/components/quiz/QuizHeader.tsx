interface Props {
  /** 0~100 */
  progress: number
  hearts?: number
  onExit: () => void
}

/** 진행바 · 남은 기회 · 나가기 */
export default function QuizHeader({ progress, hearts, onExit }: Props) {
  return (
    <header className="lesson-top">
      <button className="quit" onClick={onExit} aria-label="퀴즈 그만두기">
        <svg width="15" height="15" viewBox="0 0 15 15" aria-hidden="true">
          <path d="M3.5 3.5l8 8M11.5 3.5l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
      <div className="progress">
        <div className="progress-fill" style={{ width: `${progress}%` }} />
      </div>
      {hearts !== undefined && (
        <span className="hearts" aria-label={`남은 기회 ${hearts}개`}>
          <svg width="14" height="13" viewBox="0 0 15 14" aria-hidden="true">
            <path
              d="M7.5 12.6S1.3 8.9 1.3 4.9A3.3 3.3 0 0 1 7.5 3.2a3.3 3.3 0 0 1 6.2 1.7c0 4-6.2 7.7-6.2 7.7Z"
              fill="currentColor"
            />
          </svg>
          {hearts}
        </span>
      )}
    </header>
  )
}
