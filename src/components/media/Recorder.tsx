import { useEffect, useRef, useState } from 'react'
import { putAudio } from '../../lib/audioStore'
import { MEDIA_NS } from '../../lib/study'
import AudioPlayer from './AudioPlayer'

interface Props {
  /** 올리기를 누르면 IndexedDB 에 저장된 파일명을 돌려준다 */
  onSave: (file: string) => void
  label?: string
}

type Phase = 'idle' | 'recording' | 'preview'

function pickMime(): string | undefined {
  const cands = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']
  for (const c of cands) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(c)) return c
  }
  return undefined
}

function extFromMime(mime: string): string {
  if (mime.includes('mp4')) return 'm4a'
  if (mime.includes('ogg')) return 'ogg'
  return 'webm'
}

export function clock(s: number): string {
  const m = Math.floor(s / 60)
  return `${String(m).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

/**
 * 녹음 → 미리듣기 → 재녹음 → 올리기.
 *
 * 올리기 전까지는 아무 데도 저장하지 않는다. 마음에 안 들면 다시 녹음하면 되고,
 * 저장은 사용자가 '올리기'를 눌렀을 때만 일어난다.
 * 파일 고르기로 m4a/mp3/wav 를 바로 올릴 수도 있다 (다른 앱에서 녹음해 온 경우).
 */
export default function Recorder({ onSave, label = '녹음하기' }: Props) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [seconds, setSeconds] = useState(0)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const mrRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<number | null>(null)
  const extRef = useRef('webm')

  // 미리듣기 URL 은 blob 이 바뀔 때마다 새로 만들고 반드시 되돌려준다
  useEffect(() => {
    if (!blob) {
      setUrl(null)
      return
    }
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
      mrRef.current?.stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  async function start() {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mime = pickMime()
      const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
      chunksRef.current = []
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      mr.onstop = () => {
        const type = mr.mimeType || 'audio/webm'
        extRef.current = extFromMime(type)
        setBlob(new Blob(chunksRef.current, { type }))
        stream.getTracks().forEach((t) => t.stop())
        setPhase('preview')
      }
      mr.start()
      mrRef.current = mr
      setSeconds(0)
      setPhase('recording')
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    } catch {
      setError('마이크를 쓸 수 없어요. 브라우저 설정에서 허용해 주세요.')
    }
  }

  function stop() {
    mrRef.current?.stop()
    if (timerRef.current) window.clearInterval(timerRef.current)
  }

  function discard() {
    setBlob(null)
    setSeconds(0)
    setPhase('idle')
  }

  async function save() {
    if (!blob) return
    const file = `rec-${Date.now()}.${extRef.current}`
    await putAudio(MEDIA_NS, file, blob)
    onSave(file)
    discard()
  }

  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const ext = (f.name.split('.').pop() || 'm4a').toLowerCase()
    const file = `up-${Date.now()}.${ext}`
    await putAudio(MEDIA_NS, file, f)
    onSave(file)
  }

  if (phase === 'recording') {
    return (
      <div className="recorder">
        <button type="button" className="rec-stop" onClick={stop}>
          <span className="rec-dot" aria-hidden="true" />
          정지 {clock(seconds)}
        </button>
      </div>
    )
  }

  if (phase === 'preview' && url) {
    return (
      <div className="recorder">
        <AudioPlayer src={url} compact />
        <div className="rec-row">
          <button type="button" className="btn ghost" onClick={discard}>
            다시 녹음
          </button>
          <button type="button" className="btn primary" onClick={save}>
            올리기
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="recorder">
      <div className="rec-row">
        <button type="button" className="btn ghost rec-start" onClick={start}>
          <svg width="15" height="16" viewBox="0 0 15 16" aria-hidden="true">
            <rect x="5" y="1" width="5" height="8.5" rx="2.5" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <path d="M2 7.6a5.5 5.5 0 0 0 11 0M7.5 13.2V15" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
          </svg>
          {label}
        </button>
        <label className="btn ghost file-btn">
          파일 올리기
          <input type="file" accept="audio/*,.m4a,.mp3,.wav" onChange={pickFile} />
        </label>
      </div>
      {error && <p className="field-error">{error}</p>}
    </div>
  )
}
