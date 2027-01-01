import { useEffect, useRef, useState } from 'react'
import { backend } from '../../lib/remote/client'
import { mediaUrl } from '../../lib/remote/media'
import { RATES } from '../../lib/speak'

interface Props {
  path: string
  label?: string
  /** 같이 보여 줄 텍스트 — 녹음이 안 열릴 때 기계 발음으로 넘어가려고 */
  fallbackText?: string
  onFallback?: (text: string, rate: number) => void
}

const PLAY = (
  <svg width="13" height="15" viewBox="0 0 13 15" aria-hidden="true">
    <path d="M1.5 1.4 11.5 7.5l-10 6.1Z" fill="currentColor" />
  </svg>
)

/**
 * 서버에 있는 녹음.
 *
 * 배속은 HTMLAudioElement.playbackRate 다. preservesPitch 를 세워 두지
 * 않으면 0.8배로 들을 때 목소리가 남자 목소리처럼 낮아져서, 느리게 듣는
 * 목적(발음을 또렷이 듣기)이 오히려 망가진다.
 */
export default function RemoteAudio({ path, label = '녹음', fallbackText, onFallback }: Props) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [rate, setRate] = useState(1)
  const [looping, setLooping] = useState(false)
  const ref = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    let alive = true
    if (!backend) return setFailed(true)
    mediaUrl(backend, path).then((u) => {
      if (!alive) return
      if (u) setUrl(u)
      else setFailed(true)
    })
    return () => {
      alive = false
    }
  }, [path])

  useEffect(() => {
    const a = ref.current
    if (!a) return
    a.playbackRate = rate
    type PitchKeeping = HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean }
    const p = a as PitchKeeping
    p.preservesPitch = true
    p.webkitPreservesPitch = true
    a.loop = looping
  }, [rate, looping, url])

  if (failed) {
    return (
      <div className="two-tier">
        <p className="hint">녹음을 불러오지 못했어요.</p>
        {fallbackText && onFallback && (
          <button type="button" className="btn ghost wide" onClick={() => onFallback(fallbackText, rate)}>
            기계 발음으로 듣기
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="two-tier">
      <div className="tier-main">
        <button
          type="button"
          className="tier-play"
          disabled={!url}
          onClick={() => void ref.current?.play()}
        >
          {PLAY}
          <span>{label}</span>
        </button>
        <div className="rate-pick" role="group" aria-label="재생 속도">
          {RATES.map((r) => (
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
      </div>
      <div className="tier-sub">
        <button
          type="button"
          className={`chip ${looping ? 'on' : ''}`}
          aria-pressed={looping}
          onClick={() => setLooping((v) => !v)}
        >
          구간 반복
        </button>
      </div>
      {url && <audio ref={ref} src={url} preload="none" />}
    </div>
  )
}
