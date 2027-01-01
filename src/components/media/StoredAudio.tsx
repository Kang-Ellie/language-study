import { useEffect, useState } from 'react'
import { getAudioBlob } from '../../lib/audioStore'
import { getImageBlob } from '../../lib/imageStore'
import { MEDIA_NS } from '../../lib/study'
import AudioPlayer from './AudioPlayer'
import { backend } from '../../lib/remote/client'
import { mediaUrl } from '../../lib/remote/media'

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
    // 서버 경로(`<profile.id>/<파일명>`)는 IndexedDB 에 없다. 남이 올린 녹음은
    // 내 기기에 있을 수가 없으므로, 슬래시가 있으면 서명 주소를 받아 쓴다
    if (file.includes('/')) {
      if (!backend) return
      void mediaUrl(backend, file).then((u) => {
        if (!dead && u) setUrl(u)
      })
      return () => {
        dead = true
      }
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
