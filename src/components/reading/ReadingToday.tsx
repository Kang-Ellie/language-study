import { useState } from 'react'
import { canManageAssignments, type Member } from '../../lib/auth'
import { today } from '../../lib/storage'
import { assignOf, loadReadingBooks, streakOf, type CheckIn, type ReadingBook } from '../../lib/study'
import CheckInPanel from '../feed/CheckInPanel'
import MateFeed from '../feed/MateFeed'
import { StoredAudio, StoredImage } from '../media/StoredAudio'
import { speak, ttsAvailable } from '../../lib/speak'
import type { WeekAssign } from '../../lib/remote/assigns'
import WeekCard from './WeekCard'

interface Props {
  viewer: { id: string; admin: boolean; name: string }
  members: Member[]
  bookId: string
  onBook: (id: string) => void
  refresh: () => void
  toast: (m: string) => void
  onEditAssign: () => void
  /** 본문이 없을 때 멤버가 갈 곳 */
  onGoWords: () => void
  /** 서버에서 받은 이번 주 과제. 없으면 예전처럼 날짜별 로컬 과제를 본다 */
  weekAssign?: WeekAssign | null
  /** 이 책을 올릴 수 있는 사람인가 (담당자 또는 방장) */
  canUploadWeek?: boolean
  onWeekUpload?: () => void
  nameOf?: (id: string) => string
  /** 서버에서 받은 남들의 인증 */
  remoteCheckIns?: CheckIn[]
}

/** 책 읽기 스터디 — 오늘 탭 */
export default function ReadingToday({
  viewer,
  members,
  bookId,
  onBook,
  refresh,
  toast,
  onEditAssign,
  onGoWords,
  weekAssign,
  canUploadWeek = false,
  onWeekUpload,
  nameOf,
  remoteCheckIns,
}: Props) {
  const books = loadReadingBooks()
  const book: ReadingBook = books.find((b) => b.id === bookId) ?? books[0]
  const assign = assignOf(today(), book.id)
  const [showReading, setShowReading] = useState(false)
  const [showTrans, setShowTrans] = useState(false)

  return (
    <div className="view pad">
      {/* 책 두 권을 칩으로 — 어느 스터디를 보고 있는지가 늘 보여야 한다 */}
      <div className="bookchips" role="tablist" aria-label="책">
        {books.map((b, i) => (
          <button
            key={b.id}
            role="tab"
            aria-selected={b.id === book.id}
            className="bookchip"
            onClick={() => onBook(b.id)}
          >
            <span className="chip-no">{String(i + 1).padStart(2, '0')}</span>
            {b.title}
          </button>
        ))}
      </div>

      {weekAssign ? (
        /* 서버에 이번 주 과제가 있으면 그게 본문이다. 셋이 같은 걸 본다 */
        <>
          <WeekCard
            assign={weekAssign}
            byName={weekAssign.createdBy && nameOf ? nameOf(weekAssign.createdBy) : undefined}
            canEdit={canUploadWeek}
            onEdit={() => onWeekUpload?.()}
            toast={toast}
          />
          <CheckInPanel
            memberId={viewer.id}
            memberName={viewer.name}
            kind="reading"
            refId={weekAssign.id}
            what={weekAssign.chapter || '이번 주 범위'}
            refAudio={weekAssign.teacherAudio}
            refText={weekAssign.passage}
            onChange={refresh}
            toast={toast}
          />
          <MateFeed
            viewer={viewer}
            members={members}
            kind="reading"
            refId={weekAssign.id}
            onChange={refresh}
            toast={toast}
            remote={remoteCheckIns}
          />
        </>
      ) : !assign ? (
        /* 빈 화면에서 할 일을 하나는 주어야 한다. 올릴 수 있는 사람에게는
           올리는 길을, 나머지에게는 지금 할 수 있는 공부를. 예전에는
           "방장이라면 방장 모드를 켜 주세요" 라고만 적어 두었는데, 멤버에게는
           할 수도 없는 일을 시키는 말이라 막다른 길이었다 */
        <div className="empty-day">
          <p className="empty-head">오늘 본문이 아직 안 올라왔어요</p>
          <p className="empty-sub">{book.subtitle}</p>
          {canUploadWeek && onWeekUpload ? (
            /* 담당자에게는 한 주치를 한 번에 올리는 길을 준다 — 실제 운영이
               날마다가 아니라 월요일에 한 번이다 */
            <button type="button" className="btn primary big" onClick={onWeekUpload}>
              이번 주 올리기
            </button>
          ) : canManageAssignments(viewer) ? (
            <button type="button" className="btn primary big" onClick={onEditAssign}>
              본문 올리기
            </button>
          ) : (
            <>
              <button type="button" className="btn primary big" onClick={onGoWords}>
                오늘 단어 먼저 공부하기
              </button>
              <p className="hint">본문이 올라오면 여기 바로 떠요.</p>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="datehead tight">
            <span className="dnum">{new Date().getDate()}</span>
            <span className="dmeta">
              <b>
                {assign.chapter}
                {assign.page ? ` · p.${assign.page}` : ''}
              </b>
              <span>{streakOf(viewer.id) > 0 ? `${streakOf(viewer.id)}일째 쓰는 중` : '오늘 시작해요'}</span>
            </span>
            {canManageAssignments(viewer) && (
              <button type="button" className="linkish small" onClick={onEditAssign}>
                고치기
              </button>
            )}
          </div>

          {/* 선생님 녹음이 1순위, 기계 발음이 2순위. 본문 바로 위에 고정 */}
          {(assign.teacherAudio || (assign.text && ttsAvailable())) && (
            <section className="card teach">
              {assign.teacherAudio ? (
                <>
                  <StoredAudio file={assign.teacherAudio} full label="선생님 낭독" />
                  {assign.text && ttsAvailable() && (
                    <div className="tier-sub">
                      <button type="button" className="chip" onClick={() => speak(assign.text ?? '')}>
                        기계 발음
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <button type="button" className="btn ghost wide" onClick={() => speak(assign.text ?? '')}>
                    기계 발음으로 듣기
                  </button>
                  <p className="hint">선생님 녹음이 올라오면 그쪽이 먼저 떠요.</p>
                </>
              )}
            </section>
          )}

          <section className="card">
            <div className="card-head">
              <h2>오늘 본문</h2>
              <div className="toggles">
                <button type="button" className="chip" aria-pressed={showReading} onClick={() => setShowReading((v) => !v)} disabled={!assign.reading}>
                  병음
                </button>
                <button type="button" className="chip" aria-pressed={showTrans} onClick={() => setShowTrans((v) => !v)} disabled={!assign.translation}>
                  해석
                </button>
              </div>
            </div>
            {assign.text && <p className="passage">{assign.text}</p>}
            {showReading && assign.reading && <p className="passage-reading">{assign.reading}</p>}
            {showTrans && assign.translation && <p className="passage-trans">{assign.translation}</p>}
            {assign.imageFiles.length > 0 && (
              <div className="shots wide">
                {assign.imageFiles.map((f) => (
                  <div className="shot" key={f}>
                    <StoredImage file={f} alt="교재 사진" />
                  </div>
                ))}
              </div>
            )}
          </section>

          <CheckInPanel
            memberId={viewer.id}
            memberName={viewer.name}
            kind="reading"
            refId={assign.id}
            what={`${book.title} ${assign.chapter}${assign.page ? ` p.${assign.page}` : ''}`}
            onChange={refresh}
            toast={toast}
          />
          <MateFeed viewer={viewer} members={members} kind="reading" refId={assign.id} onChange={refresh} toast={toast} />
        </>
      )}
    </div>
  )
}
