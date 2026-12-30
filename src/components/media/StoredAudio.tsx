import { useEffect, useState } from 'react'
import { getAudioBlob } from '../../lib/audioStore'
import { getImageBlob } from '../../lib/imageStore'
import { MEDIA_NS } from '../../lib/study'
import AudioPlayer from './AudioPlayer'

/**
 * IndexedDB 에 저장된 파일을 blob URL 로 바꾼다.
 * URL 은 컴포넌트가 사라질 때 반드시 되돌려준다 — 안 그러면 녹음 파일이 메모리에 계속 남는다.
 */
function useStoredUrl(file: string | undefined, kind: 'audio' | 'image'): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let dead = false
    let made: string | null = null
    if (!file) {
      setUrl(null)
      return
    }
    const get = kind === 'audio' ? getAudioBlob : getImageBlob
    void get(MEDIA_NS, file).then((blob) => {
      if (dead || !blob) return
      made = URL.createObjectURL(blob)
      setUrl(made)
    })
    return () => {
      dead = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [file, kind])
  return url
}

export function StoredAudio({ file, full, compact, label }: { file: string; full?: boolean; compact?: boolean; label?: string }) {
  const url = useStoredUrl(file, 'audio')
  if (!url) return <div className="player-missing">소리를 불러오는 중…</div>
  return <AudioPlayer src={url} full={full} compact={compact} label={label} />
}

export function StoredImage({ file, alt }: { file: string; alt: string }) {
  const url = useStoredUrl(file, 'image')
  if (!url) return <div className="img-missing" />
  return <img className="stored-img" src={url} alt={alt} />
}
