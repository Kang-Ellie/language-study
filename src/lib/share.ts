// 카톡에 붙여 넣을 인증 문구.
// 스터디는 여전히 카톡에서 굴러간다 — 앱에서 인증하고 카톡에는 한 줄만 남기면 되도록.
import type { StudyKind } from './study'

export interface ShareInput {
  name: string
  kind: StudyKind
  /** 단어 개수 또는 챕터 이름 */
  what: string
  streak: number
  recordings: number
  wrote: boolean
}

export function shareText(i: ShareInput): string {
  const head = i.kind === 'word' ? `오늘 단어 인증 완료!` : `오늘 본문 인증 완료!`
  const bits: string[] = []
  if (i.what) bits.push(i.what)
  if (i.recordings > 0) bits.push(`녹음 ${i.recordings}개`)
  if (i.wrote) bits.push('문장 씀')
  const detail = bits.length ? `\n${bits.join(' · ')}` : ''
  const streak = i.streak > 1 ? `\n${i.streak}일 연속` : ''
  return `${i.name} — ${head}${detail}${streak}`
}

/**
 * 클립보드에 복사. navigator.clipboard 는 https 아니면 막히므로
 * 옛 방식(execCommand)으로 한 번 더 시도한다.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 아래 대체 수단으로 */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.top = '-1000px'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}
