import { useCallback, useEffect, useRef, useState } from 'react'
import { hanziOf } from '../../lib/pinyin'
import { strokesOf } from '../../lib/strokes'

export type Verdict = 'again' | 'ok' | 'perfect'

interface Props {
  /** 이어서 쓸 단어들. 한 글자씩 풀어 쓰되 "지금 어느 단어인지"는 남는다 */
  words: string[]
  /** 한 글자를 끝냈을 때 — 기록에 남기려면 */
  onChar?: (ch: string, verdict: Verdict) => void
  onClose: () => void
}

type Step = 1 | 2 | 3

const STEP_TITLE: Record<Step, string> = {
  1: '따라쓰기',
  2: '기억해서 쓰기',
  3: '확인',
}

const HINT_MS = 1500

/**
 * 田字格 3단계 쓰기.
 *
 *   1 따라쓰기      흐린 글자 위에 덧쓴다. 손이 모양을 익히는 단계
 *   2 기억해서 쓰기  가이드가 사라진다. `힌트 잠깐 보기`로 1.5초만 볼 수 있다
 *   3 확인          내가 쓴 것과 정자를 나란히 놓고 직접 본다
 *
 * 3단계에서 기계가 채점하지 않는 이유: 손글씨 한자를 획 단위로 맞다 틀리다
 * 가르는 건 이 앱이 할 수 있는 일이 아니고, 어설프게 하면 맞게 쓴 글자를
 * 틀렸다고 한다. 나란히 놓으면 사람 눈이 더 정확하다. 그래서 판정은 본인이 한다.
 */
export default function WriteDrill({ words, onChar, onClose }: Props) {
  // 글자를 풀어 놓되 어느 단어에서 왔는지 같이 들고 간다.
  // 전에는 단어를 통째로 이어 붙인 문자열 하나만 받아서, 제목에 스무 글자가
  // 그대로 찍혔다 — 지금 뭘 쓰고 있는지 알 수 없는 제목이었다.
  const cells = words.flatMap((w) => hanziOf(w).map((ch) => ({ ch, word: w })))
  const chars = cells.map((c) => c.ch)
  const [idx, setIdx] = useState(0)
  const [step, setStep] = useState<Step>(1)
  const [peeking, setPeeking] = useState(false)
  const [shot, setShot] = useState<string | null>(null)
  const [inked, setInked] = useState(false)

  const boxRef = useRef<HTMLDivElement | null>(null)
  const cvRef = useRef<HTMLCanvasElement | null>(null)
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const ch = chars[idx] ?? ''
  const word = cells[idx]?.word ?? ''
  const strokes = strokesOf(ch)

  const clear = useCallback(() => {
    const cv = cvRef.current
    const ctx = cv?.getContext('2d')
    if (cv && ctx) ctx.clearRect(0, 0, cv.width, cv.height)
    setInked(false)
  }, [])

  // 캔버스는 단계·글자가 바뀔 때마다 새로 깐다.
  // 1·2단계에서만 그린다 — 3단계는 찍어 둔 그림을 보는 화면이다.
  useEffect(() => {
    if (step === 3) return
    const cv = cvRef.current
    const box = boxRef.current
    if (!cv || !box) return
    const r = box.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    cv.width = Math.max(1, Math.round(r.width * dpr))
    cv.height = Math.max(1, Math.round(r.height * dpr))
    const ctx = cv.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    ctx.lineWidth = 9
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#1F1D1A'

    let drawing = false
    const at = (e: PointerEvent) => {
      const b = cv.getBoundingClientRect()
      return { x: e.clientX - b.left, y: e.clientY - b.top }
    }
    const down = (e: PointerEvent) => {
      e.preventDefault()
      drawing = true
      cv.setPointerCapture(e.pointerId)
      const p = at(e)
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(p.x + 0.01, p.y)
      ctx.stroke()
      setInked(true)
    }
    const move = (e: PointerEvent) => {
      if (!drawing) return
      e.preventDefault()
      const p = at(e)
      ctx.lineTo(p.x, p.y)
      ctx.stroke()
    }
    const up = () => {
      drawing = false
    }
    cv.addEventListener('pointerdown', down)
    cv.addEventListener('pointermove', move)
    cv.addEventListener('pointerup', up)
    cv.addEventListener('pointercancel', up)
    return () => {
      cv.removeEventListener('pointerdown', down)
      cv.removeEventListener('pointermove', move)
      cv.removeEventListener('pointerup', up)
      cv.removeEventListener('pointercancel', up)
    }
  }, [step, idx])

  useEffect(() => {
    return () => {
      if (peekTimer.current) clearTimeout(peekTimer.current)
    }
  }, [])

  function peek() {
    if (peekTimer.current) clearTimeout(peekTimer.current)
    setPeeking(true)
    peekTimer.current = setTimeout(() => setPeeking(false), HINT_MS)
  }

  /** 2단계 → 3단계. 내가 쓴 것을 찍어 둔다 */
  function toCheck() {
    const cv = cvRef.current
    setShot(cv && inked ? cv.toDataURL() : null)
    setStep(3)
  }

  function next(v: Verdict) {
    onChar?.(ch, v)
    if (v === 'again') {
      setShot(null)
      setInked(false)
      setStep(1)
      return
    }
    if (idx + 1 >= chars.length) {
      onClose()
      return
    }
    setShot(null)
    setInked(false)
    setIdx(idx + 1)
    setStep(1)
  }

  if (chars.length === 0) {
    return (
      <div className="drill-wrap" role="dialog" aria-label="쓰기 연습">
        <div className="drill">
          <p className="hint">쓸 한자가 없어요.</p>
          <button type="button" className="btn ghost wide" onClick={onClose}>
            닫기
          </button>
        </div>
      </div>
    )
  }

  // 1단계는 늘 흐린 글자, 2단계는 힌트를 누른 1.5초만
  const ghostOn = step === 1 || (step === 2 && peeking)

  return (
    <div className="drill-wrap" role="dialog" aria-label={`${ch} 쓰기 연습`}>
      <div className="drill">
        <div className="drill-head">
          <div>
            <p className="eyebrow">
              {step}단계 · {STEP_TITLE[step]}
            </p>
            <h2 className="drill-title">
              <span className="drill-word">{word}</span>
              {chars.length > 1 && (
                <span className="drill-count">
                  <span aria-hidden="true"> · </span>
                  {idx + 1}/{chars.length}
                </span>
              )}
            </h2>
          </div>
          <button type="button" className="linkish nowrap" onClick={onClose}>
            그만
          </button>
        </div>

        {strokes !== null && step === 1 && <p className="drill-strokes">{strokes}획</p>}

        {step === 3 ? (
          <div className="drill-compare">
            <figure>
              <div className="tz">{shot ? <img src={shot} alt="내가 쓴 글씨" /> : <span className="tz-empty">안 썼어요</span>}</div>
              <figcaption>내가 쓴 것</figcaption>
            </figure>
            <figure>
              <div className="tz">
                <span className="tz-print">{ch}</span>
              </div>
              <figcaption>정자</figcaption>
            </figure>
          </div>
        ) : (
          <div className="tz drill-pad" ref={boxRef}>
            {ghostOn && <span className="tz-ghost">{ch}</span>}
            <canvas ref={cvRef} aria-label={`${ch} 쓰는 곳`} />
          </div>
        )}

        {step === 1 && (
          <div className="drill-actions">
            <button type="button" className="btn ghost" onClick={clear}>
              지우기
            </button>
            <button type="button" className="btn primary" onClick={() => { clear(); setStep(2) }}>
              외워서 써 볼게요 →
            </button>
          </div>
        )}

        {step === 2 && (
          <>
            <div className="drill-actions">
              <button type="button" className="btn ghost" onClick={peek} disabled={peeking}>
                {peeking ? '보는 중…' : '힌트 잠깐 보기'}
              </button>
              <button type="button" className="btn ghost" onClick={clear}>
                지우기
              </button>
            </div>
            <div className="drill-actions">
              <button type="button" className="btn primary wide" onClick={toCheck}>
                다 썼어요 →
              </button>
              <button type="button" className="linkish" onClick={() => next('again')}>
                그냥 넘어가기
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <div className="drill-verdict">
            <button type="button" className="btn ghost" onClick={() => next('again')}>
              다시
            </button>
            <button type="button" className="btn ghost" onClick={() => next('ok')}>
              괜찮음
            </button>
            <button type="button" className="btn primary" onClick={() => next('perfect')}>
              완벽
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
