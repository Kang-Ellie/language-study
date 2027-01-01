import { useEffect, useRef, useState } from 'react'
import { putAudio } from '../../lib/audioStore'
import { MEDIA_NS } from '../../lib/study'
import AudioPlayer from './AudioPlayer'
import type { AudioScope } from '../../lib/audio'
import { playUntilEnd, ttsAvailable } from '../../lib/speak'
import { audioExists } from '../../lib/audio'
import { backend } from '../../lib/remote/client'
import { mediaUrl } from '../../lib/remote/media'

/** 주소 하나를 끝까지 튼다. 서버 녹음은 파일명이 아니라 주소로 온다 */
function playUrlUntilEnd(src: string): Promise<void> {
  return new Promise((resolve) => {
    const a = new Audio(src)
    const done = () => resolve()
    a.onended = done
    a.onerror = done
    void a.play().catch(done)
  })
}

interface Props {
  /** 올리기를 누르면 IndexedDB 에 저장된 파일명을 돌려준다 */
  onSave: (file: string) => void
  label?: string
  /**
   * 비교 듣기의 기준 소리. 선생님 녹음이 1순위, 없으면 refText 로 기계 발음.
   * 둘 다 없으면 비교 버튼이 안 뜬다 — 비교할 게 없는데 버튼만 있으면
   * 눌렀을 때 아무 일도 안 일어난다.
   */
  refScope?: AudioScope
  refFile?: string
  refText?: string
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
export default function Recorder({
  onSave,
  label = '녹음하기',
  refScope,
  refFile,
  refText,
}: Props) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [seconds, setSeconds] = useState(0)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const mrRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<number | null>(null)
  const extRef = useRef('webm')
  const mineRef = useRef<HTMLAudioElement | null>(null)
  const [comparing, setComparing] = useState(false)
  /**
   * 비교 듣기가 실제로 무엇을 틀 것인가.
   *
   * 파일명이 있다고 파일이 있는 건 아니다 — 교재 단어에는 audio 칸이
   * 채워져 있어도 그 녹음이 아직 안 올라온 경우가 많다. 그때 "선생님 녹음"
   * 이라고 적어 놓고 기계 발음을 들려주면 안 되니, 정말 있는지 보고
   * 라벨을 고른다.
   */
  const [refKind, setRefKind] = useState<'teacher' | 'tts' | 'none'>('none')

  useEffect(() => {
    let alive = true
    if (!refScope) {
      setRefKind('none')
      return
    }
    void (async () => {
      let kind: 'teacher' | 'tts' | 'none' = 'none'
      if (refFile) {
        // 서버 경로는 버킷에 있다. 기기 파일은 IndexedDB·public 폴더를 본다
        kind = refFile.includes('/')
          ? backend
            ? 'teacher'
            : 'none'
          : (await audioExists(refScope, refFile))
            ? 'teacher'
            : 'none'
      }
      if (kind === 'none' && refText?.trim() && ttsAvailable()) kind = 'tts'
      if (alive) setRefKind(kind)
    })()
    return () => {
      alive = false
    }
  }, [refScope, refFile, refText])

  const canCompare = refKind !== 'none'

  /**
   * 기준 소리 → 내 목소리를 이어서 튼다.
   *
   * 성조는 혼자 들으면 맞는지 모른다. 바로 뒤에 붙여 들어야 "내가 3성을
   * 2성처럼 냈구나" 가 들린다. 사이를 완전히 붙이지 않고 350ms 쉰다 —
   * 딱 붙이면 두 소리가 한 덩이로 들려서 비교가 안 된다.
   */
  async function compare() {
    if (!url || !refScope) return
    setComparing(true)
    try {
      // 서버에 올라온 녹음은 IndexedDB 에 없다. playUntilEnd 는 기기에 없는
      // 파일을 조용히 기계 발음으로 바꿔 버리므로, 서버 경로는 여기서
      // 직접 틀어 준다 — 안 그러면 "선생님 녹음" 이라고 적어 놓고 기계
      // 발음을 들려주게 된다
      if (refKind === 'tts') {
        await playUntilEnd(refScope, undefined, refText ?? '')
      } else if (refFile?.includes('/') && backend) {
        const src = await mediaUrl(backend, refFile)
        if (src) await playUrlUntilEnd(src)
        else await playUntilEnd(refScope, undefined, refText ?? '')
      } else {
        await playUntilEnd(refScope, refFile, refText ?? '')
      }
      await new Promise((r) => setTimeout(r, 350))
      const a = mineRef.current
      if (a) {
        a.currentTime = 0
        await a.play()
      }
    } catch {
      /* 재생이 막히면 조용히 넘어간다 — 비교는 거들 뿐이다 */
    } finally {
      setComparing(false)
    }
  }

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
        {/* 녹음 직후가 고칠 수 있는 유일한 순간이다. 올리고 나서 들으면
            이미 올린 뒤라 다시 하기가 번거롭다 */}
        {canCompare && (
          <div className="rec-compare">
            <button type="button" className="chip" disabled={comparing} onClick={() => void compare()}>
              {comparing ? '비교 듣는 중…' : '비교 듣기'}
            </button>
            <span className="hint small">
              {refKind === 'teacher' ? '선생님 녹음' : '기계 발음'} 다음에 내 목소리가 이어서 나와요
            </span>
            <audio ref={mineRef} src={url} preload="auto" />
          </div>
        )}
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
