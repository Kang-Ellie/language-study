import { useState } from 'react'
import type { WeekAssign } from '../../lib/remote/assigns'
import { speak, ttsAvailable, zhVoiceMissing } from '../../lib/speak'
import RemoteAudio from '../media/RemoteAudio'
import RemoteImage from '../media/RemoteImage'

interface Props {
  assign: WeekAssign
  /** 담당자 이름 — "이번 주는 누가 올렸나" */
  byName?: string
  canEdit: boolean
  onEdit: () => void
  toast: (m: string) => void
}

/** 본문을 문장으로 끊는다. 중국어 문장부호는 전각이다 */
export function sentencesOfPassage(text: string): string[] {
  return text
    .split(/(?<=[。！？!?；;])\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * 이번 주 과제 카드 — 멤버가 보는 쪽.
 *
 * 선생님 녹음이 있으면 그게 메인이고, 없으면 기계 발음이 메인이 된다.
 * 녹음이 없다고 버튼을 비활성화하면 그 주는 공부가 멈춘다 — 늦는 주가
 * 실제로 생기고, 그때 "기다리세요" 말고 할 일이 있어야 한다.
 */
export default function WeekCard({ assign, byName, canEdit, onEdit, toast }: Props) {
  const [showTrans, setShowTrans] = useState(false)
  const lines = assign.passage ? sentencesOfPassage(assign.passage) : []
  const [rate, setRate] = useState(1)

  function say(text: string) {
    if (zhVoiceMissing()) {
      toast('이 기기에 중국어 음성이 없어요. 설정에서 중국어를 받으면 들려요.')
      return
    }
    speak(text, rate)
  }

  return (
    <>
      <div className="week-banner">
        <div>
          <b>{assign.chapter || '이번 주 범위'}</b>
          {assign.note && <span className="week-note">{assign.note}</span>}
          {byName && <span className="week-by">{byName} 올림</span>}
        </div>
        {canEdit && (
          <button type="button" className="linkish small" onClick={onEdit}>
            고치기
          </button>
        )}
      </div>

      {/* 선생님 녹음이 1순위, 기계 발음이 2순위 */}
      <section className="card teach">
        {assign.teacherAudio ? (
          <>
            <RemoteAudio path={assign.teacherAudio} label="선생님 녹음" />
            {assign.passage && ttsAvailable() && (
              <div className="tier-sub">
                <button type="button" className="chip" onClick={() => say(assign.passage ?? '')}>
                  기계 발음
                </button>
              </div>
            )}
          </>
        ) : assign.passage && ttsAvailable() ? (
          <>
            <button type="button" className="btn primary wide" onClick={() => say(assign.passage ?? '')}>
              기계 발음 듣기
            </button>
            <div className="rate-pick" role="group" aria-label="재생 속도">
              {[0.8, 1, 1.2].map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={rate === r}
                  className={rate === r ? 'on' : ''}
                  onClick={() => setRate(r)}
                >
                  {r.toFixed(1)}x
                </button>
              ))}
            </div>
            <p className="hint">선생님 녹음 전이라 기계 발음으로 들려드려요</p>
          </>
        ) : (
          <p className="hint">선생님 녹음이 올라오면 여기서 바로 들을 수 있어요.</p>
        )}
      </section>

      {assign.imagePaths.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h2>이번 주 범위</h2>
            <span className="count-chip">{assign.imagePaths.length}장</span>
          </div>
          <div className="shots wide">
            {assign.imagePaths.map((p) => (
              <div className="shot" key={p}>
                <RemoteImage path={p} alt="교재 사진" />
              </div>
            ))}
          </div>
        </section>
      )}

      {lines.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h2>본문</h2>
            {assign.passageTranslation && (
              <button
                type="button"
                className="chip"
                aria-pressed={showTrans}
                onClick={() => setShowTrans((v) => !v)}
              >
                해석
              </button>
            )}
          </div>
          {/* 문장마다 따로 듣는다. 통으로만 들으면 막힌 한 문장을 다시 들으려고
              처음부터 돌려야 하고, 그러면 아무도 다시 안 듣는다 */}
          <ol className="pass-lines">
            {lines.map((s, i) => (
              <li key={i}>
                <span className="pass-text">{s}</span>
                {ttsAvailable() && (
                  <button
                    type="button"
                    className="chip tiny"
                    aria-label={`${i + 1}번째 문장 듣기`}
                    onClick={() => say(s)}
                  >
                    듣기
                  </button>
                )}
              </li>
            ))}
          </ol>
          {showTrans && assign.passageTranslation && (
            <p className="passage-trans">{assign.passageTranslation}</p>
          )}
        </section>
      )}
    </>
  )
}
