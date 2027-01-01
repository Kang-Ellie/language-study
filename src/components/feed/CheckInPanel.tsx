import { useState } from 'react'
import { putImage } from '../../lib/imageStore'
import {
  MEDIA_NS,
  hasEvidence,
  myCheckIn,
  newCheckIn,
  saveCheckIn,
  streakOf,
  type CheckIn,
  type StudyKind,
} from '../../lib/study'
import { copyText, shareText } from '../../lib/share'
import Recorder from '../media/Recorder'
import { StoredAudio, StoredImage } from '../media/StoredAudio'
import { backend } from '../../lib/remote/client'
import { pushCheckIn } from '../../lib/remote/checkins'

interface Props {
  memberId: string
  memberName: string
  kind: StudyKind
  refId: string
  /** 비교 듣기의 기준 — 선생님 녹음이 있으면 그걸, 없으면 본문으로 기계 발음 */
  refAudio?: string
  refText?: string
  /** 카톡 문구에 들어갈 설명 — '단어 5개' / '3과 p.42' */
  what: string
  onChange: () => void
  toast: (m: string) => void
}

/**
 * 내 인증 — 녹음, 문장 쓰기, 손글씨 사진.
 * 셋 중 하나만 있어도 그날은 인증이 된다. 셋 다 해도 되고.
 */
export default function CheckInPanel({
  memberId,
  memberName,
  kind,
  refId,
  what,
  refAudio,
  refText,
  onChange,
  toast,
}: Props) {
  const existing = myCheckIn(memberId, kind, refId)
  const [writing, setWriting] = useState(existing?.writing ?? '')
  const [open, setOpen] = useState(false)

  const mine: CheckIn = existing ?? newCheckIn(memberId, kind, refId)
  const done = existing ? hasEvidence(existing) : false

  function patch(next: Partial<CheckIn>) {
    const merged = { ...mine, ...next }
    saveCheckIn(merged)
    onChange()
    // 서버로도 올린다. 셋이 서로 들어보려면 내 폰 밖으로 나가야 한다.
    // 실패해도 로컬에는 남으므로 녹음이 사라지지는 않는다 — 다음에
    // 무언가를 더 올릴 때 같이 올라간다
    if (backend) {
      void pushCheckIn(backend, memberId, merged).catch(() => {
        toast('이 기기에는 저장됐어요. 서버 전송은 나중에 다시 해볼게요.')
      })
    }
  }

  async function addImage(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const file = `img-${Date.now()}.${(f.name.split('.').pop() || 'jpg').toLowerCase()}`
    await putImage(MEDIA_NS, file, f)
    patch({ imageFiles: [...mine.imageFiles, file] })
    toast('사진 올렸어요')
  }

  function saveWriting() {
    patch({ writing: writing.trim() })
    setOpen(false)
    toast(writing.trim() ? '문장 남겼어요' : '문장 지웠어요')
  }

  async function share() {
    const text = shareText({
      name: memberName,
      kind,
      what,
      streak: streakOf(memberId),
      recordings: mine.audioFiles.length,
      wrote: !!mine.writing?.trim(),
    })
    toast((await copyText(text)) ? '카톡에 붙여 넣으세요' : '복사가 막혔어요 — 길게 눌러 복사해 주세요')
  }

  return (
    <section className="card">
      <div className="card-head">
        <h2>내 인증</h2>
        {done && (
          <span className="done-tag">
            <svg width="13" height="13" viewBox="0 0 15 15" aria-hidden="true">
              <path d="M2.5 8 5.8 11.3 12.5 3.9" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            완료
          </span>
        )}
      </div>

      <Recorder
        onSave={(file) => {
          patch({ audioFiles: [...mine.audioFiles, file] })
          toast('녹음 올렸어요')
        }}
        refScope={{ lang: 'zh' }}
        refFile={refAudio}
        refText={refText}
      />

      {mine.audioFiles.length > 0 && (
        <ul className="my-takes">
          {mine.audioFiles.map((f, i) => (
            <li key={f}>
              <span className="take-no">{i + 1}</span>
              <StoredAudio file={f} compact />
              <button
                type="button"
                className="iconb"
                aria-label={`${i + 1}번 녹음 지우기`}
                onClick={() => { patch({ audioFiles: mine.audioFiles.filter((x) => x !== f) }); toast('녹음 지웠어요') }}
              >
                <svg width="13" height="13" viewBox="0 0 15 15" aria-hidden="true">
                  <path d="M3.5 3.5l8 8M11.5 3.5l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="split">
        <button type="button" className="btn ghost" onClick={() => setOpen((o) => !o)}>
          <svg width="15" height="15" viewBox="0 0 15 15" aria-hidden="true">
            <path d="M1 14h3.2L13 5.2a1.7 1.7 0 0 0 0-2.4l-.8-.8a1.7 1.7 0 0 0-2.4 0L1 10.8V14Z" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinejoin="round" />
          </svg>
          문장 쓰기
        </button>
        <label className="btn ghost file-btn">
          손글씨 사진
          <input type="file" accept="image/*" onChange={addImage} />
        </label>
      </div>

      {open && (
        <div className="write-box">
          <label className="sr-only" htmlFor="writing">
            오늘 남길 문장
          </label>
          <textarea
            id="writing"
            value={writing}
            onChange={(e) => setWriting(e.target.value)}
            placeholder="오늘 배운 걸로 한 문장"
          />
          <button type="button" className="btn primary" onClick={saveWriting}>
            남기기
          </button>
        </div>
      )}

      {!open && mine.writing?.trim() && (
        <blockquote className="bubble">
          <p className="zh">{mine.writing}</p>
          <p className="kr">내가 남긴 문장</p>
        </blockquote>
      )}

      {mine.imageFiles.length > 0 && (
        <div className="shots">
          {mine.imageFiles.map((f) => (
            <div className="shot" key={f}>
              <StoredImage file={f} alt="내가 올린 손글씨" />
              <button
                type="button"
                className="iconb on-img"
                aria-label="사진 지우기"
                onClick={() => { patch({ imageFiles: mine.imageFiles.filter((x) => x !== f) }); toast('사진 지웠어요') }}
              >
                <svg width="13" height="13" viewBox="0 0 15 15" aria-hidden="true">
                  <path d="M3.5 3.5l8 8M11.5 3.5l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}

      {done && (
        <button type="button" className="btn ghost wide" onClick={share}>
          카톡 공유 문구 복사
        </button>
      )}
    </section>
  )
}
