import { useEffect, useRef, useState } from 'react'
import { clock } from './Recorder'

interface Props {
  src: string
  /** 선생님 음성처럼 배속·구간 이동이 필요한 경우 */
  full?: boolean
  compact?: boolean
  label?: string
}

const SPEEDS = [0.8, 1, 1.2]

/**
 * 배속을 바꿔도 음높이가 그대로이게 한다.
 *
 * 중국어는 성조 언어라서, 느리게 틀었다고 음이 내려가면 1성이 3성처럼 들린다.
 * 그대로 따라 읽으면 틀린 성조를 연습하게 된다.
 */
function keepPitch(a: HTMLAudioElement) {
  type Pitchy = HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean }
  const p = a as Pitchy
  p.preservesPitch = true
  p.webkitPreservesPitch = true
}

/**
 * 오디오 플레이어.
 *
 * `full` 이면 배속(0.75·1·1.25)과 ±3초 이동이 붙는다 — 선생님 낭독을 따라 읽을 때
 * 한 문장만 다시 듣는 일이 많아서, 바를 정확히 집는 것보다 ±3초 버튼이 빠르다.
 */
export default function AudioPlayer({ src, full, compact, label }: Props) {
  const ref = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const [dur, setDur] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [looping, setLooping] = useState(false)

  useEffect(() => {
    // src 가 바뀌면 처음부터
    setPlaying(false)
    setAt(0)
    setDur(0)
  }, [src])

  useEffect(() => {
    const a = ref.current
    if (!a) return
    a.playbackRate = speed
    keepPitch(a)
  }, [speed, src])

  useEffect(() => {
    const a = ref.current
    if (a) a.loop = looping
  }, [looping, src])

  function toggle() {
    const a = ref.current
    if (!a) return
    if (a.paused) {
      a.playbackRate = speed
      keepPitch(a)
      a.loop = looping
      void a.play()
    } else a.pause()
  }

  function nudge(d: number) {
    const a = ref.current
    if (!a) return
    a.currentTime = Math.max(0, Math.min(a.duration || 0, a.currentTime + d))
  }

  function seek(e: React.ChangeEvent<HTMLInputElement>) {
    const a = ref.current
    if (!a) return
    a.currentTime = Number(e.target.value)
    setAt(a.currentTime)
  }

  return (
    <div className={`player ${compact ? 'compact' : ''} ${full ? 'full' : ''}`}>
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration
          setDur(Number.isFinite(d) ? d : 0)
        }}
      />
      {label && <div className="player-label">{label}</div>}
      <div className="player-row">
        {full && (
          <button type="button" className="player-nudge" onClick={() => nudge(-3)} aria-label="3초 뒤로">
            <svg width="17" height="17" viewBox="0 0 17 17" aria-hidden="true">
              <path d="M8.5 3.2A5.8 5.8 0 1 1 2.9 8" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" />
              <path d="M5.6 1.2 2.6 3.4l3 2.2" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>3</span>
          </button>
        )}
        <button
          type="button"
          className={`player-play ${playing ? 'on' : ''}`}
          onClick={toggle}
          aria-label={playing ? '멈춤' : '재생'}
        >
          {playing ? (
            <svg width="15" height="16" viewBox="0 0 15 16" aria-hidden="true">
              <rect x="3" y="2" width="3.4" height="12" rx="1.1" fill="currentColor" />
              <rect x="8.6" y="2" width="3.4" height="12" rx="1.1" fill="currentColor" />
            </svg>
          ) : (
            <svg width="15" height="16" viewBox="0 0 15 16" aria-hidden="true">
              <path d="M4 2.6 12.4 8 4 13.4Z" fill="currentColor" />
            </svg>
          )}
        </button>
        {full && (
          <button type="button" className="player-nudge" onClick={() => nudge(3)} aria-label="3초 앞으로">
            <svg width="17" height="17" viewBox="0 0 17 17" aria-hidden="true">
              <path d="M8.5 3.2A5.8 5.8 0 1 0 14.1 8" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" />
              <path d="M11.4 1.2l3 2.2-3 2.2" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>3</span>
          </button>
        )}
        <input
          className="player-bar"
          type="range"
          min={0}
          max={dur || 0}
          step={0.1}
          value={Math.min(at, dur || 0)}
          onChange={seek}
          aria-label="재생 위치"
          disabled={!dur}
        />
        <span className="player-time">
          {clock(at)}
          {dur ? ` / ${clock(dur)}` : ''}
        </span>
      </div>
      {full && (
        <div className="player-speeds">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              className="speed"
              aria-pressed={speed === s}
              onClick={() => setSpeed(s)}
            >
              {s}x
            </button>
          ))}
          <button
            type="button"
            className="speed"
            aria-pressed={looping}
            onClick={() => setLooping((v) => !v)}
          >
            구간 반복
          </button>
        </div>
      )}
    </div>
  )
}
