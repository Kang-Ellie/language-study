import { describe, expect, it } from 'vitest'
import { hasAudio, hasSound } from './util'
import type { QuizItem } from './types'

function item(over: Partial<QuizItem> = {}): QuizItem {
  return {
    id: 'b/c/s/w1',
    type: 'word',
    text: '学校',
    reading: 'xuéxiào',
    meaning: '학교',
    bookId: 'b',
    chapterId: 'b/c',
    sectionId: 'b/c/s',
    ...over,
  } as QuizItem
}

describe('소리 2단 — 선생님 녹음 1순위, 기계 발음 2순위', () => {
  it('녹음 파일이 실제로 있으면 1순위로 센다', () => {
    const it1 = item({ audio: 'xuexiao.mp3' })
    expect(hasAudio(it1, new Set(['xuexiao.mp3']))).toBe(true)
    expect(hasSound(it1, new Set(['xuexiao.mp3']), false)).toBe(true)
  })

  it('파일 이름만 있고 실제 파일이 없으면 녹음으로 치지 않는다', () => {
    // 지워진 파일로 듣기 문제를 내면 소리가 안 나서 풀 수 없다
    const it1 = item({ audio: '없어진.mp3' })
    expect(hasAudio(it1, new Set())).toBe(false)
    expect(hasSound(it1, new Set(), false)).toBe(false)
  })

  it('녹음이 없어도 기계 발음을 낼 수 있으면 듣기 문제를 낼 수 있다', () => {
    expect(hasSound(item(), new Set(), true)).toBe(true)
  })

  it('기계 발음을 못 내는 기기에서는 듣기 문제를 만들지 않는다', () => {
    // 중국어 목소리가 깔리지 않은 기기 — 소리가 안 나면 답할 방법이 없다
    expect(hasSound(item(), new Set(), false)).toBe(false)
  })

  it('읽을 글자가 없으면 기계 발음도 소용없다', () => {
    expect(hasSound(item({ text: '   ' }), new Set(), true)).toBe(false)
  })

  it('녹음이 있으면 기계 발음 가능 여부와 무관하게 소리가 난다', () => {
    const it1 = item({ audio: 'a.mp3' })
    expect(hasSound(it1, new Set(['a.mp3']), false)).toBe(true)
    expect(hasSound(it1, new Set(['a.mp3']), true)).toBe(true)
  })
})
