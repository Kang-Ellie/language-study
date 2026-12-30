import { useState } from 'react'
import { putAudio } from '../../lib/audioStore'
import { putImage } from '../../lib/imageStore'
import {
  MEDIA_NS,
  assignOf,
  deleteAssign,
  newAssign,
  saveAssign,
  type ReadingAssign,
  type ReadingBook,
} from '../../lib/study'
import { StoredAudio, StoredImage } from '../media/StoredAudio'

interface Props {
  book: ReadingBook
  date: string
  createdBy: string
  onDone: () => void
  onBack: () => void
  toast: (m: string) => void
}

/**
 * 방장만 여는 화면 — 오늘 읽을 본문과 선생님 녹음을 올린다.
 *
 * 선생님이 카톡으로 보내 준 m4a 를 여기 올려 두면 날짜·책별로 쌓인다.
 * 카톡은 파일이 만료되거나 스크롤에 묻히지만 여기서는 안 그렇다 — 그게 이 화면의 이유다.
 */
export default function AssignEditor({ book, date, createdBy, onDone, onBack, toast }: Props) {
  const existing = assignOf(date, book.id)
  const [a, setA] = useState<ReadingAssign>(existing ?? { ...newAssign(book.id, createdBy), date })

  function set(patch: Partial<ReadingAssign>) {
    setA((x) => ({ ...x, ...patch }))
  }

  async function pickAudio(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const file = `teach-${Date.now()}.${(f.name.split('.').pop() || 'm4a').toLowerCase()}`
    await putAudio(MEDIA_NS, file, f)
    set({ teacherAudio: file })
    toast('선생님 녹음 올렸어요')
  }

  async function pickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const file = `page-${Date.now()}.${(f.name.split('.').pop() || 'jpg').toLowerCase()}`
    await putImage(MEDIA_NS, file, f)
    set({ imageFiles: [...a.imageFiles, file] })
    toast('사진 올렸어요')
  }

  function save() {
    if (!a.chapter.trim()) {
      toast('챕터를 적어 주세요')
      return
    }
    if (!a.text.trim() && a.imageFiles.length === 0) {
      toast('본문이나 사진 중 하나는 있어야 해요')
      return
    }
    saveAssign({ ...a, createdBy: a.createdBy || createdBy })
    toast('오늘 과제 올렸어요')
    onDone()
  }

  function remove() {
    if (!existing) return
    if (!window.confirm(`${date} ${book.title} 과제를 지울까요? 되돌릴 수 없어요.`)) return
    deleteAssign(existing.id)
    toast('과제를 지웠어요')
    onDone()
  }

  return (
    <div className="view">
      <div className="page-head">
        <p className="eyebrow">{book.title}</p>
        <h1>{existing ? '과제 수정' : '오늘 과제 등록'}</h1>
        <p className="page-sub">{date}</p>
      </div>

      <div className="two-up">
        <label className="field">
          <span>챕터</span>
          <input value={a.chapter} onChange={(e) => set({ chapter: e.target.value })} placeholder="3과" />
        </label>
        <label className="field">
          <span>페이지</span>
          <input value={a.page ?? ''} onChange={(e) => set({ page: e.target.value })} placeholder="42–43" />
        </label>
      </div>

      <label className="field">
        <span>오늘 본문</span>
        <textarea value={a.text} onChange={(e) => set({ text: e.target.value })} rows={5} placeholder="你去哪儿？我去学校。" />
      </label>
      <label className="field">
        <span>병음 (없어도 돼요)</span>
        <textarea value={a.reading ?? ''} onChange={(e) => set({ reading: e.target.value })} rows={2} placeholder="nǐ qù nǎr? wǒ qù xuéxiào." />
      </label>
      <label className="field">
        <span>해석 (없어도 돼요)</span>
        <textarea value={a.translation ?? ''} onChange={(e) => set({ translation: e.target.value })} rows={2} placeholder="어디 가요? 학교에 가요." />
      </label>

      <h2 className="sub-h">선생님 녹음</h2>
      {a.teacherAudio ? (
        <>
          <StoredAudio file={a.teacherAudio} full />
          <button type="button" className="btn ghost wide" onClick={() => set({ teacherAudio: undefined })}>
            녹음 빼기
          </button>
        </>
      ) : (
        <label className="btn ghost wide file-btn">
          m4a · mp3 올리기
          <input type="file" accept="audio/*,.m4a,.mp3,.wav" onChange={pickAudio} />
        </label>
      )}

      <h2 className="sub-h">교재 사진</h2>
      {a.imageFiles.length > 0 && (
        <div className="shots">
          {a.imageFiles.map((f) => (
            <div className="shot" key={f}>
              <StoredImage file={f} alt="교재 사진" />
              <button
                type="button"
                className="iconb on-img"
                aria-label="사진 빼기"
                onClick={() => set({ imageFiles: a.imageFiles.filter((x) => x !== f) })}
              >
                <svg width="13" height="13" viewBox="0 0 15 15" aria-hidden="true">
                  <path d="M3.5 3.5l8 8M11.5 3.5l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}
      <label className="btn ghost wide file-btn">
        사진 더하기
        <input type="file" accept="image/*" onChange={pickImage} />
      </label>

      <button type="button" className="btn primary big" onClick={save}>
        올리기
      </button>
      <button type="button" className="btn ghost wide" onClick={onBack}>
        그만두기
      </button>
      {existing && (
        <button type="button" className="btn danger wide" onClick={remove}>
          이 과제 지우기
        </button>
      )}
    </div>
  )
}
