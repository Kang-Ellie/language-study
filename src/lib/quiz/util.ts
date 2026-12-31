import type { QuizItem } from './types'

/** 파일이 실제로 있는 오디오만 인정한다 (없는 mp3로 듣기 문제를 내지 않기 위해) */
export function hasAudio(item: QuizItem, audioOk: Set<string>): boolean {
  return !!item.audio && audioOk.has(item.audio)
}

/**
 * 이 항목으로 듣기 문제를 낼 수 있는가.
 *
 * 선생님 녹음이 1순위, 없으면 기계 발음(TTS)이 받는다. 다만 **기계 발음을
 * 실제로 낼 수 있을 때만** 센다 — 중국어 목소리가 깔리지 않은 기기에서
 * 소리가 안 나는 듣기 문제를 내면 풀 방법이 없다.
 */
export function hasSound(item: QuizItem, audioOk: Set<string>, ttsOk: boolean): boolean {
  return hasAudio(item, audioOk) || (ttsOk && item.text.trim().length > 0)
}

/** 뜻(한국어)을 어절 단위로 — '우리말 뜻 조립' 문제의 타일 */
export function koTokens(meaning: string): string[] {
  return meaning
    .replace(/[.?!]/g, '')
    .split(' ')
    .filter(Boolean)
}
