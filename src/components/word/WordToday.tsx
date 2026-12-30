import { useState } from 'react'
import type { Member } from '../../lib/auth'
import { canManageAssignments } from '../../lib/auth'
import { today } from '../../lib/storage'
import { dropItemId, streakOf, todayDrop, type DropWord } from '../../lib/study'
import type { AppState } from '../../lib/storage'
import CheckInPanel from '../feed/CheckInPanel'
import MateFeed from '../feed/MateFeed'
import LearnScreen from './LearnScreen'

interface Props {
  viewer: { id: string; admin: boolean; name: string }
  members: Member[]
  state: AppState
  refresh: () => void
  toast: (m: string) => void
  onEditDrop: () => void
  onQuiz: (words: DropWord[]) => void
}

function DateHead({ streak, done, total }: { streak: number; done: number; total: number }) {
  const d = new Date()
  const WEEK = ['일', '월', '화', '수', '목', '금', '토']
  return (
    <div className="datehead">
      <span className="dnum">{d.getDate()}</span>
      <span className="dmeta">
        <b>
          {d.getMonth() + 1}월 {WEEK[d.getDay()]}요일
        </b>
        <span>{streak > 0 ? `${streak}일째 쓰는 중` : '오늘 시작해요'}</span>
      </span>
      <span className="dright">
        <span className="dots" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={`dot ${i < done ? 'done' : ''}`} />
          ))}
        </span>
        <span className="count-chip">
          {done}/{total}
        </span>
      </span>
    </div>
  )
}

/** 단어 스터디 — 오늘 탭 */
export default function WordToday({ viewer, members, state, refresh, toast, onEditDrop, onQuiz }: Props) {
  const drop = todayDrop()
  const [learning, setLearning] = useState(false)

  if (!drop) {
    return (
      <div className="view pad">
        <div className="empty-day">
          <p className="empty-head">오늘 단어가 아직 안 올라왔어요</p>
          <p className="empty-sub">방장이 올리면 여기 바로 뜹니다.</p>
          {canManageAssignments(viewer) ? (
            <button type="button" className="btn primary big" onClick={onEditDrop}>
              오늘 단어 올리기
            </button>
          ) : (
            <p className="hint">방장이라면 오른쪽 위 프로필에서 방장 모드를 켜 주세요.</p>
          )}
        </div>
      </div>
    )
  }

  const doneCount = drop.words.filter((w) => (state.srs[dropItemId(w)]?.level ?? 0) > 0).length

  if (learning) {
    return (
      <LearnScreen
        words={drop.words}
        onExit={() => {
          setLearning(false)
          refresh()
        }}
      />
    )
  }

  return (
    <div className="view pad">
      <DateHead streak={streakOf(viewer.id)} done={doneCount} total={drop.words.length} />

      <div className="row-between">
        <h2 className="sub-h">{drop.title ?? `오늘 받은 단어 ${drop.words.length}개`}</h2>
        {canManageAssignments(viewer) && (
          <button type="button" className="linkish small" onClick={onEditDrop}>
            고치기
          </button>
        )}
      </div>

      <ul className="wlist">
        {drop.words.map((w) => {
          const lvl = state.srs[dropItemId(w)]?.level ?? 0
          return (
            <li key={w.id}>
              <button type="button" className={`wcard ${lvl > 0 ? 'done' : ''}`} onClick={() => setLearning(true)}>
                <span className="hz">{w.text}</span>
                <span className="mid">
                  <span className="py">{w.reading}</span>
                  <span className="ko">{w.meaning}</span>
                </span>
                {w.level && <span className="lvl">{w.level}</span>}
                <span className={`ring ${lvl > 0 ? 'done' : ''}`}>
                  {lvl > 0 && (
                    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                      <path d="M2 6.3 4.6 8.9 10 3.2" stroke="#fff" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <button type="button" className="btn primary big" onClick={() => setLearning(true)}>
        {doneCount >= drop.words.length ? '다시 한 바퀴 돌기' : `${drop.words.length}개 외우러 가기`}
      </button>
      <button type="button" className="btn ghost wide" onClick={() => onQuiz(drop.words)}>
        오늘 단어로 퀴즈
      </button>

      <CheckInPanel
        memberId={viewer.id}
        memberName={viewer.name}
        kind="word"
        refId={today()}
        what={`단어 ${drop.words.length}개`}
        onChange={refresh}
        toast={toast}
      />
      <MateFeed viewer={viewer} members={members} kind="word" refId={today()} onChange={refresh} toast={toast} />
    </div>
  )
}
