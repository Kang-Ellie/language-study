import { useState } from 'react'
import { mergeCheckIns } from '../../lib/remote/checkins'
import { canDelete, type Member } from '../../lib/auth'
import {
  checkInsFor,
  deleteCheckIn,
  hasEvidence,
  heartCount,
  reactionsFor,
  setReaction,
  type CheckIn,
  type StudyKind,
} from '../../lib/study'
import { StoredAudio, StoredImage } from '../media/StoredAudio'

interface Props {
  viewer: { id: string; admin: boolean }
  members: Member[]
  kind: StudyKind
  refId: string
  onChange: () => void
  toast: (m: string) => void
  /** 서버에서 받은 남들의 인증. 없으면 이 기기 것만 보인다 */
  remote?: CheckIn[]
}

function nameOf(members: Member[], id: string): string {
  return members.find((m) => m.id === id)?.name ?? '알 수 없음'
}

/**
 * 오늘 함께한 사람.
 *
 * 인증은 **남긴 것에 따라 다르게 보여준다** — 녹음이면 플레이어, 쓰기면 말풍선, 사진이면 사진.
 * '녹음' 배지를 개수만큼 늘어놓지 않고 `녹음 2개` 한 줄로 적는다.
 */
export default function MateFeed({ viewer, members, kind, refId, onChange, toast, remote }: Props) {
  // 서버 것과 이 기기 것을 합친다. 같은 인증이면 로컬이 이긴다 — 내가 방금
  // 올린 건 내 폰에 있고, 서버를 거쳐 돌아오기를 기다릴 이유가 없다
  const all = mergeCheckIns(checkInsFor(kind, refId), remote ?? []).filter(hasEvidence)
  const others = all.filter((c) => c.memberId !== viewer.id)

  if (others.length === 0) {
    return (
      <section className="card">
        <div className="card-head">
          <h2>오늘 함께한 사람</h2>
        </div>
        <p className="empty small">아직 아무도 안 남겼어요. 첫 번째가 되어 보세요.</p>
      </section>
    )
  }

  return (
    <section className="card">
      <div className="card-head">
        <h2>오늘 함께한 사람</h2>
        <span className="count-chip">{others.length}명</span>
      </div>
      {others.map((c) => (
        <MateRow
          key={c.id}
          check={c}
          who={nameOf(members, c.memberId)}
          viewer={viewer}
          onChange={onChange}
          toast={toast}
        />
      ))}
    </section>
  )
}

function MateRow({
  check,
  who,
  viewer,
  onChange,
  toast,
}: {
  check: CheckIn
  who: string
  viewer: { id: string; admin: boolean }
  onChange: () => void
  toast: (m: string) => void
}) {
  const mine = reactionsFor(check.id).find((r) => r.memberId === viewer.id)
  const [comment, setComment] = useState(mine?.comment ?? '')
  const [open, setOpen] = useState(false)
  const hearts = heartCount(check.id)
  const comments = reactionsFor(check.id).filter((r) => r.comment?.trim())

  const n = check.audioFiles.length
  const wrote = !!check.writing?.trim()

  return (
    <article className="mate">
      <span className="ava" aria-hidden="true">
        {who.slice(0, 1)}
      </span>
      <div className="mate-body">
        <div className="mate-top">
          <b>{who}</b>
          {/* 상태 한 줄 — 배지를 개수만큼 늘리지 않는다 */}
          <span className="mate-note">
            {[n > 0 ? `녹음 ${n}개` : '', wrote ? '문장' : '', check.imageFiles.length ? '사진' : '']
              .filter(Boolean)
              .join(' · ')}
          </span>
          {canDelete(viewer, check.memberId) && (
            <button
              type="button"
              className="iconb"
              aria-label={`${who}의 인증 지우기`}
              onClick={() => {
                deleteCheckIn(check.id)
                onChange()
                toast('인증을 지웠어요')
              }}
            >
              <svg width="13" height="13" viewBox="0 0 15 15" aria-hidden="true">
                <path d="M3.5 3.5l8 8M11.5 3.5l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>

        {/* 녹음이면 플레이어 */}
        {check.audioFiles.map((f, i) => (
          <StoredAudio key={f} file={f} compact label={n > 1 ? `${i + 1}번째 낭독` : undefined} />
        ))}

        {/* 쓰기면 말풍선 */}
        {wrote && (
          <blockquote className="bubble">
            <p className="zh">{check.writing}</p>
          </blockquote>
        )}

        {/* 사진이면 사진 */}
        {check.imageFiles.length > 0 && (
          <div className="shots">
            {check.imageFiles.map((f) => (
              <div className="shot" key={f}>
                <StoredImage file={f} alt={`${who}의 손글씨`} />
              </div>
            ))}
          </div>
        )}

        <div className="react-row">
          <button
            type="button"
            className="heart"
            aria-pressed={!!mine?.heart}
            onClick={() => {
              setReaction(check.id, viewer.id, { heart: !mine?.heart })
              onChange()
            }}
          >
            <svg width="15" height="14" viewBox="0 0 15 14" aria-hidden="true">
              <path
                d="M7.5 12.6S1.3 8.9 1.3 4.9A3.3 3.3 0 0 1 7.5 3.2a3.3 3.3 0 0 1 6.2 1.7c0 4-6.2 7.7-6.2 7.7Z"
                stroke="currentColor"
                strokeWidth="1.5"
                fill={mine?.heart ? 'currentColor' : 'none'}
                strokeLinejoin="round"
              />
            </svg>
            {hearts > 0 && hearts}
          </button>
          <button type="button" className="linkish small" onClick={() => setOpen((o) => !o)}>
            한 줄 응원
          </button>
        </div>

        {open && (
          <div className="write-box tight">
            <label className="sr-only" htmlFor={`c-${check.id}`}>
              {who}에게 한 줄
            </label>
            <input
              id={`c-${check.id}`}
              type="text"
              value={comment}
              maxLength={60}
              onChange={(e) => setComment(e.target.value)}
              placeholder="오늘 발음 좋았어요"
            />
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setReaction(check.id, viewer.id, { comment: comment.trim() })
                setOpen(false)
                onChange()
                toast(comment.trim() ? '응원 남겼어요' : '응원 지웠어요')
              }}
            >
              남기기
            </button>
          </div>
        )}

        {comments.length > 0 && (
          <ul className="comments">
            {comments.map((r) => (
              <li key={r.memberId}>{r.comment}</li>
            ))}
          </ul>
        )}
      </div>
    </article>
  )
}
