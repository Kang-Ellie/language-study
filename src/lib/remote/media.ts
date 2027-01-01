// ─────────────────────────────────────────────────────────
// 녹음·사진을 서버로
//
// 지금까지 blob 은 IndexedDB 에만 있었다. 내 폰에서 녹음한 건 내 폰에서만
// 들렸다. 셋이 서로 인증을 확인하는 게 이 앱의 절반인데 그게 안 됐다.
//
// 규칙은 버킷 정책이 정한다 (0002·0003): 쓰는 건 `<내 profile.id>/…` 아래에만,
// 읽는 건 명단에 있는 사람 누구나. 그래서 경로 첫 칸이 곧 권한이다.
//
// 버킷은 비공개다. 공개 URL 이 없으므로 들을 때마다 짧게 서명한 주소를
// 받는다 — 링크만 알면 아무나 열리는 상태가 되면 안 된다.
// ─────────────────────────────────────────────────────────

import type { RemoteBackend } from './client'

/**
 * 올릴 경로. 파일명은 쓰던 이름 그대로 — 제 신분 폴더 아래라 사람끼리
 * 안 부딪친다. userId 는 profile.id 다 (버킷 정책이 app.me() 와 맞춰 본다).
 */
export function mediaPath(userId: string, file: string): string {
  return `${userId}/${file}`
}

/** 경로에서 올린 사람 — `<profile.id>/<파일명>` */
export function ownerOfPath(path: string): string {
  return path.split('/')[0] ?? ''
}

export async function uploadMedia(
  be: RemoteBackend,
  userId: string,
  file: string,
  blob: Blob
): Promise<string> {
  const path = mediaPath(userId, file)
  await be.putFile(path, blob)
  return path
}

/**
 * 재생 주소. 서명이 만료되면 소리가 안 나므로 캐시는 짧게 잡는다.
 *
 * 같은 파일을 연달아 누르는 일(배속 바꿔 다시 듣기)이 잦아서, 매번 서명을
 * 새로 받으면 누를 때마다 네트워크를 탄다. 30분만 들고 있는다 —
 * 서명 자체는 1시간이라 쓰는 동안 만료될 일은 없다.
 */
const urlCache = new Map<string, { url: string; at: number }>()
const CACHE_MS = 30 * 60 * 1000

export async function mediaUrl(be: RemoteBackend, path: string): Promise<string | null> {
  const hit = urlCache.get(path)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.url
  const url = await be.fileUrl(path, 3600)
  if (url) urlCache.set(path, { url, at: Date.now() })
  return url
}

export function forgetMediaUrl(path: string) {
  urlCache.delete(path)
}

/** 테스트와 로그아웃용 */
export function clearMediaCache() {
  urlCache.clear()
}

/** 서버에 있는 파일을 내려받아 기기에 캐시하고 싶을 때 */
export async function downloadMedia(be: RemoteBackend, path: string): Promise<Blob | null> {
  return be.getFile(path)
}
