import { useEffect, useState } from 'react'
import { backend } from '../../lib/remote/client'
import { mediaUrl } from '../../lib/remote/media'

/**
 * 서버에 있는 사진.
 *
 * 버킷이 비공개라 `<img src="...">` 에 바로 넣을 주소가 없다. 짧게 서명한
 * 주소를 받아 끼운다. 주소를 못 받으면 빈 칸 대신 그렇다고 말한다 —
 * 사진이 있는데 안 보이는 것과 없는 것은 다른 상황이고, 멤버는 그걸 알아야
 * 담당자에게 물어볼 수 있다.
 */
export default function RemoteImage({ path, alt = '' }: { path: string; alt?: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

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

  if (failed) return <span className="media-miss">사진을 불러오지 못했어요</span>
  if (!url) return <span className="media-load" aria-label="불러오는 중" />
  return <img src={url} alt={alt} loading="lazy" />
}
