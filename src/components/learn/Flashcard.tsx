import { useEffect, useRef, useState } from 'react'
import type { DropWord } from '../../lib/study'
import TraceCanvas from './TraceCanvas'

export type LearnMode = 'read' | 'trace' | 'type'

export const MODE_LABEL: Record<LearnMode, string> = { read: '보기', trace: '따라쓰기', type: '타이핑' }

interface Props {
  word: DropWord
  mode: LearnMode
  maskReading: boolean
  maskMeaning: boolean
  /** 좌우로 밀었을 때. 보기 모드에서만 동작한다 */
  onSwipe: (dir: 'left' | 'right') => void
}

/**
 * 외우기 카드.
 *
 * 보기 / 따라쓰기 / 타이핑 세 모드. 따라쓰기와 타이핑에서는 좌우 스와이프를 끈다 —
 * 획을 긋거나 글자를 고르는 동작이 카드 넘김으로 새면 쓸 수가 없다.
 */
export default function Flashcard({ word, mode, maskReading, maskMeaning, onSwipe }: Props) {
  const [shown, setShown] = useState(false)
  const [typed, setTyped] = useState('')
  const [verdict, setVerdict] = useState<'none' | 'ok' | 'no'>('none')
  const cardRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setShown(false)
    setTyped('')
    setVerdict('none')
  }, [word.id, mode])

  // 스와이프 — 세로로 먼저 움직이면 페이지 스크롤에 양보한다
  useEffect(() => {
    const card = cardRef.current
    if (!card || mode !== 'read') return
    let sx = 0
    let sy = 0
    let dx = 0
    let dragging = false
    let decided = false

    const down = (e: PointerEvent) => {
      dragging = true
      decided = false
      sx = e.clientX
      sy = e.clientY
      dx = 0
      card.style.transition = ''
      card.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!dragging) return
      const mx = e.clientX - sx
      const my = e.clientY - sy
      if (!decided) {
        if (Math.abs(mx) < 6 && Math.abs(my) < 6) return
        decided = true
        if (Math.abs(my) > Math.abs(mx)) {
          dragging = false
          return
        }
      }
      dx = mx
      card.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`
      card.style.borderColor = dx > 40 ? '#4B6E59' : dx < -40 ? '#B83A2D' : ''
    }
    const end = () => {
      if (!dragging) return
      dragging = false
      card.style.borderColor = ''
      if (Math.abs(dx) > 78) {
        card.style.transform = ''
        onSwipe(dx > 0 ? 'right' : 'left')
      } else {
        card.style.transition = 'transform .4s cubic-bezier(.22,1,.36,1)'
        card.style.transform = ''
        if (Math.abs(dx) < 6) setShown(true)
      }
      dx = 0
    }
    card.addEventListener('pointerdown', down)
    card.addEventListener('pointermove', move)
    card.addEventListener('pointerup', end)
    card.addEventListener('pointercancel', end)
    return () => {
      card.removeEventListener('pointerdown', down)
      card.removeEventListener('pointermove', move)
      card.removeEventListener('pointerup', end)
      card.removeEventListener('pointercancel', end)
    }
  }, [mode, word.id, onSwipe])

  function check(v: string) {
    setTyped(v)
    if (v.trim().length >= Array.from(word.text).length) {
      setVerdict(v.trim() === word.text ? 'ok' : 'no')
    } else setVerdict('none')
  }

  if (mode === 'trace') {
    return (
      <div className="fcard" ref={cardRef}>
        {word.level && <span className="lvl">{word.level}</span>}
        <p className="f-reading">{word.reading}</p>
        <p className="f-meaning small">{word.meaning}</p>
        <TraceCanvas text={word.text} />
      </div>
    )
  }

  if (mode === 'type') {
    return (
      <div className="fcard" ref={cardRef}>
        {word.level && <span className="lvl">{word.level}</span>}
        <p className="f-meaning">{word.meaning}</p>
        <p className="f-reading small">{word.reading}</p>
        <label className="sr-only" htmlFor="type-in">
          한자를 입력하세요
        </label>
        <input
          id="type-in"
          className={`type-in ${verdict === 'none' ? '' : verdict}`}
          type="text"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={typed}
          onChange={(e) => check(e.target.value)}
          placeholder="한자를 입력"
        />
        <p className={`hint ${verdict === 'none' ? '' : verdict}`}>
          {verdict === 'ok'
            ? `맞았어요 — ${word.reading}`
            : verdict === 'no'
              ? `정답은 ${word.text}`
              : '중국어 자판이 없으면 따라쓰기로 하세요'}
        </p>
      </div>
    )
  }

  const hideR = maskReading && !shown
  const hideM = maskMeaning && !shown

  return (
    <div
      className="fcard tappable"
      ref={cardRef}
      role="button"
      tabIndex={0}
      aria-label="카드를 눌러 가려진 부분 보기"
      onClick={() => setShown(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          setShown(true)
        }
      }}
    >
      {word.level && <span className="lvl">{word.level}</span>}
      <p className="f-hz">{word.text}</p>
      {hideR ? <p className="mask">탭해서 병음 보기</p> : <p className="f-reading">{word.reading}</p>}
      {hideM ? <p className="mask">탭해서 뜻 보기</p> : <p className="f-meaning">{word.meaning}</p>}
      {(word.example || word.exampleMeaning) && (
        <>
          <hr className="f-div" />
          {word.example && <p className="f-ex">{word.example}</p>}
          {word.exampleMeaning && <p className="f-exk">{word.exampleMeaning}</p>}
        </>
      )}
    </div>
  )
}
