import { useState } from 'react'
import { today } from '../../lib/storage'
import {
  ACTIVE_LANG,
  deleteDrop,
  dropOf,
  newDropWord,
  parseWordLines,
  saveDrop,
  type DropWord,
} from '../../lib/study'

interface Props {
  date: string
  createdBy: string
  onDone: () => void
  onBack: () => void
  toast: (m: string) => void
}

/**
 * 방장만 여는 화면 — 오늘 단어 세트 등록·수정·삭제.
 *
 * 한 줄씩 손으로 넣는 것도 되고, 엑셀이나 메모장에서 복사해 붙여넣는 것도 된다.
 * 아침마다 하는 일이라 붙여넣기가 기본이다.
 */
export default function DropEditor({ date, createdBy, onDone, onBack, toast }: Props) {
  const existing = dropOf(date)
  const [title, setTitle] = useState(existing?.title ?? '')
  const [words, setWords] = useState<DropWord[]>(existing?.words ?? [newDropWord()])
  const [paste, setPaste] = useState('')
  const [showPaste, setShowPaste] = useState(false)

  function set(i: number, patch: Partial<DropWord>) {
    setWords((ws) => ws.map((w, j) => (j === i ? { ...w, ...patch } : w)))
  }

  function applyPaste() {
    const parsed = parseWordLines(paste)
    if (!parsed.length) {
      toast('읽을 수 있는 줄이 없어요')
      return
    }
    setWords(parsed)
    setShowPaste(false)
    setPaste('')
    toast(`${parsed.length}개 읽었어요`)
  }

  function save() {
    const clean = words.filter((w) => w.text.trim() && w.meaning.trim())
    if (!clean.length) {
      toast('한자와 뜻은 채워 주세요')
      return
    }
    saveDrop({
      date,
      lang: ACTIVE_LANG,
      title: title.trim() || undefined,
      words: clean,
      createdBy,
      createdAt: new Date().toISOString(),
    })
    toast(`단어 ${clean.length}개 올렸어요`)
    onDone()
  }

  function remove() {
    if (!window.confirm(`${date} 단어 세트를 지울까요? 되돌릴 수 없어요.`)) return
    deleteDrop(date)
    toast('단어 세트를 지웠어요')
    onDone()
  }

  return (
    <div className="view">
      <div className="page-head">
        <p className="eyebrow">{date === today() ? '오늘' : date}</p>
        <h1>단어 세트 {existing ? '수정' : '등록'}</h1>
      </div>

      <label className="field">
        <span>세트 이름 (없어도 돼요)</span>
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="HSK 3급 — 음식" />
      </label>

      <div className="row-between">
        <h2 className="sub-h">단어 {words.length}개</h2>
        <button type="button" className="linkish small" onClick={() => setShowPaste((s) => !s)}>
          붙여넣기로 채우기
        </button>
      </div>

      {showPaste && (
        <div className="write-box">
          <label className="sr-only" htmlFor="paste">
            단어 목록 붙여넣기
          </label>
          <textarea
            id="paste"
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder={'苹果, píngguǒ, 사과, 我买苹果。, 사과를 산다\n喜欢, xǐhuan, 좋아하다'}
          />
          <p className="hint">한 줄에 하나. 쉼표나 탭으로 나눠요 — 한자, 병음, 뜻, 예문, 예문 뜻, 난이도</p>
          <button type="button" className="btn primary" onClick={applyPaste}>
            읽어 오기
          </button>
        </div>
      )}

      {words.map((w, i) => (
        <fieldset className="word-edit" key={w.id}>
          <legend className="sr-only">{i + 1}번째 단어</legend>
          <span className="word-no">{i + 1}</span>
          <div className="word-grid">
            <input
              aria-label={`${i + 1}번째 한자`}
              className="hz-in"
              value={w.text}
              onChange={(e) => set(i, { text: e.target.value })}
              placeholder="苹果"
            />
            <input
              aria-label={`${i + 1}번째 병음`}
              value={w.reading}
              onChange={(e) => set(i, { reading: e.target.value })}
              placeholder="píngguǒ"
            />
            <input
              aria-label={`${i + 1}번째 뜻`}
              value={w.meaning}
              onChange={(e) => set(i, { meaning: e.target.value })}
              placeholder="사과"
            />
            <input
              aria-label={`${i + 1}번째 예문`}
              value={w.example ?? ''}
              onChange={(e) => set(i, { example: e.target.value })}
              placeholder="예문 (없어도 돼요)"
            />
          </div>
          <button
            type="button"
            className="iconb"
            aria-label={`${i + 1}번째 단어 빼기`}
            onClick={() => setWords((ws) => ws.filter((_, j) => j !== i))}
          >
            <svg width="13" height="13" viewBox="0 0 15 15" aria-hidden="true">
              <path d="M3.5 3.5l8 8M11.5 3.5l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </fieldset>
      ))}

      <button type="button" className="btn ghost wide" onClick={() => setWords((ws) => [...ws, newDropWord()])}>
        단어 더하기
      </button>

      <button type="button" className="btn primary big" onClick={save}>
        올리기
      </button>
      <button type="button" className="btn ghost wide" onClick={onBack}>
        그만두기
      </button>
      {existing && (
        <button type="button" className="btn danger wide" onClick={remove}>
          이 세트 지우기
        </button>
      )}
    </div>
  )
}
