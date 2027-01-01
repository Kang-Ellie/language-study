import { useRef, useState } from 'react'
import type { Unit } from '../../types'
import { backend } from '../../lib/remote/client'
import { mondayOf, saveAssign, type WeekAssign } from '../../lib/remote/assigns'
import { uploadMedia } from '../../lib/remote/media'
import RemoteImage from '../media/RemoteImage'
import RemoteAudio from '../media/RemoteAudio'

interface Props {
  book: Unit
  /** 지금 편집 중인 주 (어느 날짜든 월요일로 맞춰 쓴다) */
  week: string
  userId: string
  existing?: WeekAssign | null
  onDone: () => void
  onBack: () => void
  toast: (m: string) => void
}

function weekLabel(monday: string): string {
  const a = new Date(`${monday}T00:00:00`)
  const b = new Date(a)
  b.setDate(b.getDate() + 6)
  const f = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`
  return `${f(a)} – ${f(b)}`
}

/**
 * 월요일 한 번에 올리는 화면.
 *
 * 하루치가 아니라 **한 주치**다. 실제 운영이 그렇다 — 월요일에 담당자가
 * 이번 주 범위를 올리고, 나머지 엿새 동안 셋이 각자 녹음을 올린다.
 * 날마다 올리게 만들면 담당자가 매일 아침 알람을 맞춰야 하고, 그 운영은
 * 2주를 못 간다.
 *
 * 한 화면에 넷을 모은 이유: 교재 사진, 선생님 녹음, 한 줄 안내, 본문은
 * 따로 올릴 수 있는 게 아니라 **한 번에 올리는 한 덩이**다. 화면을 나누면
 * 사진만 올리고 녹음을 빠뜨린 주가 생긴다.
 *
 * 본문은 선택이다. 적어 두면 선생님 녹음이 아직 없어도 기계 발음으로
 * 들을 수 있다 — 녹음이 늦는 주에 공부가 멈추지 않는다.
 */
export default function WeekUpload({ book, week, userId, existing, onDone, onBack, toast }: Props) {
  const monday = mondayOf(week)
  const [chapter, setChapter] = useState(existing?.chapter ?? '')
  const [note, setNote] = useState(existing?.note ?? '')
  const [passage, setPassage] = useState(existing?.passage ?? '')
  const [translation, setTranslation] = useState(existing?.passageTranslation ?? '')
  const [images, setImages] = useState<string[]>(existing?.imagePaths ?? [])
  const [audio, setAudio] = useState<string | undefined>(existing?.teacherAudio)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const imgInput = useRef<HTMLInputElement | null>(null)
  const audInput = useRef<HTMLInputElement | null>(null)

  async function addImages(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (files.length === 0 || !backend) return
    setBusy(`사진 ${files.length}장 올리는 중…`)
    setError('')
    try {
      const paths: string[] = []
      for (const f of files) {
        const ext = (f.name.split('.').pop() || 'jpg').toLowerCase()
        paths.push(await uploadMedia(backend, userId, `week-${monday}-${Date.now()}-${paths.length}.${ext}`, f))
      }
      setImages((cur) => [...cur, ...paths])
    } catch (err) {
      setError(err instanceof Error ? err.message : '사진을 올리지 못했어요.')
    } finally {
      setBusy('')
    }
  }

  async function pickAudio(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f || !backend) return
    setBusy('녹음 올리는 중…')
    setError('')
    try {
      const ext = (f.name.split('.').pop() || 'm4a').toLowerCase()
      setAudio(await uploadMedia(backend, userId, `teach-${monday}-${Date.now()}.${ext}`, f))
    } catch (err) {
      setError(err instanceof Error ? err.message : '녹음을 올리지 못했어요.')
    } finally {
      setBusy('')
    }
  }

  async function submit(draft: boolean) {
    if (!backend) return setError('서버에 연결되어 있지 않아요.')
    // 넷 다 비면 올릴 게 없다. 빈 주차가 멤버 화면에 뜨면 "이번 주는 쉬나" 가 된다
    if (images.length === 0 && !audio && !passage.trim() && !note.trim()) {
      return setError('사진·녹음·본문·안내 중 하나는 넣어 주세요.')
    }
    setBusy(draft ? '임시 저장 중…' : '올리는 중…')
    setError('')
    try {
      await saveAssign(backend, {
        bookId: book.id,
        week: monday,
        chapter: chapter.trim() || undefined,
        note: note.trim() || undefined,
        passage: passage.trim() || undefined,
        passageTranslation: translation.trim() || undefined,
        imagePaths: images,
        teacherAudio: audio,
        draft,
        createdBy: userId,
      })
      toast(draft ? '임시 저장했어요' : '이번 주 과제를 올렸어요')
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장하지 못했어요.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="view pad week-up">
      <header className="topbar">
        <button className="backb" onClick={onBack} aria-label="뒤로">
          <svg width="9" height="15" viewBox="0 0 9 15" aria-hidden="true">
            <path d="M7.6 1.2 1.4 7.5l6.2 6.3" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <span className="toptitle">이번 주 올리기</span>
      </header>

      <div className="week-head">
        <b>{book.title}</b>
        <span>
          {weekLabel(monday)} · 월요일 기준
        </span>
      </div>

      <label className="editor-field">
        진도 (선택)
        <input value={chapter} onChange={(e) => setChapter(e.target.value)} placeholder="3과 ~ 4과" />
      </label>

      <label className="editor-field">
        한 줄 안내
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="이번 주는 복습이에요"
        />
      </label>

      <section className="card">
        <div className="card-head">
          <h2>교재 사진</h2>
          <span className="count-chip">{images.length}장</span>
        </div>
        {images.length > 0 && (
          <div className="img-gallery-edit">
            {images.map((p) => (
              <div key={p} className="img-gallery-item">
                <RemoteImage path={p} alt="교재" />
                <button
                  type="button"
                  className="mini-del gallery-del"
                  onClick={() => setImages((cur) => cur.filter((x) => x !== p))}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
        <input
          ref={imgInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={addImages}
        />
        <button type="button" className="btn ghost wide" onClick={() => imgInput.current?.click()}>
          ＋ 사진 고르기 (여러 장)
        </button>
      </section>

      <section className="card">
        <h2>선생님 녹음</h2>
        {audio ? (
          <>
            <RemoteAudio path={audio} label="선생님 낭독" />
            <button type="button" className="linkish small" onClick={() => setAudio(undefined)}>
              빼기
            </button>
          </>
        ) : (
          <p className="hint">없어도 돼요. 본문을 적어 두면 기계 발음으로 들을 수 있어요.</p>
        )}
        <input ref={audInput} type="file" accept="audio/*" hidden onChange={pickAudio} />
        <button type="button" className="btn ghost wide" onClick={() => audInput.current?.click()}>
          {audio ? '다른 파일로 바꾸기' : '녹음 파일 고르기'}
        </button>
      </section>

      <label className="editor-field">
        본문 (선택)
        <textarea
          rows={4}
          value={passage}
          onChange={(e) => setPassage(e.target.value)}
          placeholder="이번 주 본문을 붙여넣으면 문장별로 기계 발음을 들을 수 있어요"
        />
      </label>

      <label className="editor-field">
        해석 (선택)
        <textarea rows={2} value={translation} onChange={(e) => setTranslation(e.target.value)} />
      </label>

      {error && <p className="editor-error">{error}</p>}
      {busy && <p className="hint">{busy}</p>}

      <div className="editor-actions">
        <button type="button" className="pill" disabled={!!busy} onClick={() => submit(true)}>
          임시 저장
        </button>
        <button type="button" className="pill primary" disabled={!!busy} onClick={() => submit(false)}>
          이번 주 올리기
        </button>
      </div>
    </div>
  )
}
