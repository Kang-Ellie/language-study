import { useEffect, useRef } from 'react'

/**
 * 따라쓰기 — 흐린 글자 위에 손가락으로 덧쓴다.
 *
 * 중국어 자판이 없어도 쓸 수 있는 유일한 산출 연습이다. 타이핑 문제는 자판이 깔려
 * 있어야만 풀 수 있어서, 자판 없는 사람에게는 그냥 벽이 된다.
 */
export default function TraceCanvas({ text }: { text: string }) {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const cvRef = useRef<HTMLCanvasElement | null>(null)
  const chars = Array.from(text)

  useEffect(() => {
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
    ctx.lineWidth = 7
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#1F1D1A'

    let drawing = false
    const at = (e: PointerEvent) => {
      const b = cv.getBoundingClientRect()
      return { x: e.clientX - b.left, y: e.clientY - b.top }
    }
    const down = (e: PointerEvent) => {
      // 카드 스와이프로 새어 나가면 획을 긋다가 단어가 넘어간다
      e.stopPropagation()
      drawing = true
      cv.setPointerCapture(e.pointerId)
      const p = at(e)
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(p.x + 0.01, p.y) // 점 하나만 찍어도 보이도록
      ctx.stroke()
    }
    const move = (e: PointerEvent) => {
      if (!drawing) return
      e.stopPropagation()
      const p = at(e)
      ctx.lineTo(p.x, p.y)
      ctx.stroke()
    }
    const up = (e: PointerEvent) => {
      if (!drawing) return
      drawing = false
      e.stopPropagation()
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
  }, [text])

  function clear() {
    const cv = cvRef.current
    const ctx = cv?.getContext('2d')
    if (cv && ctx) ctx.clearRect(0, 0, cv.width, cv.height)
  }

  return (
    <>
      <div className="trace" ref={boxRef} style={{ ['--n' as string]: String(chars.length) }}>
        {chars.map((c, i) => (
          <div className="tcell" key={i}>
            <span className="tghost">{c}</span>
          </div>
        ))}
        <canvas ref={cvRef} aria-label={`${text} 따라쓰기`} />
      </div>
      <div className="ttools">
        <button type="button" className="btn ghost small" onClick={clear}>
          지우고 다시
        </button>
      </div>
    </>
  )
}
