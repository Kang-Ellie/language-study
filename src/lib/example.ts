import type { StudyItem, Unit } from '../types'
import { allItems } from './items'
import { hanziOf } from './pinyin'

export interface Example {
  id: string
  text: string
  reading?: string
  meaning: string
  /** 예문 안에서 이 단어가 시작하는 자리 — 화면에서 굵게 칠하려고 */
  at: number
}

/**
 * 단어가 실제로 쓰인 예문 찾기.
 *
 * 예문을 **지어내지 않는다**. 교재에 실려 있는 문장 중에서 그 단어가 들어간
 * 것을 고른다. 없으면 없는 대로 둔다 — 틀린 예문 하나가 단어 열 개를 망친다.
 * (데이터의 `example` 칸은 타입에만 있고 한 건도 채워져 있지 않아서,
 *  본문과 회화 문장을 예문 창고로 쓴다.)
 *
 * 고르는 기준은 **가장 짧은 것**. 같은 단어가 긴 문장과 짧은 문장에 다 나오면,
 * 처음 보는 단어를 익힐 때는 짧은 쪽이 낫다. 긴 문장은 모르는 단어가 더
 * 섞여 있어서 정작 배우려던 단어에 눈이 안 간다.
 */
export function pickExample(word: StudyItem, sentences: StudyItem[]): Example | null {
  const w = word.text.trim()
  if (!w) return null

  let best: StudyItem | null = null
  let bestAt = -1

  const wLen = hanziOf(w).length

  for (const s of sentences) {
    // 단어에 문장부호만 붙은 것은 예문이 아니다. 你好 의 예문이 `你好！` 면
    // 그 단어가 문장 안에서 어떻게 쓰이는지 하나도 안 보여 준다.
    // 한자가 실제로 더 들어간 문장만 센다.
    if (hanziOf(s.text).length <= wLen) continue
    const at = s.text.indexOf(w)
    if (at < 0) continue
    // 같은 책 것을 먼저. 그다음 짧은 것
    const sameBook = s.bookId === word.bookId
    const bestSameBook = best !== null && best.bookId === word.bookId
    const better =
      best === null ||
      (sameBook && !bestSameBook) ||
      (sameBook === bestSameBook && s.text.length < best.text.length)
    if (better) {
      best = s
      bestAt = at
    }
  }

  if (!best) return null
  return { id: best.id, text: best.text, reading: best.reading, meaning: best.meaning, at: bestAt }
}

/** 책 묶음에서 문장만 추려 둔다 — 단어마다 전체를 다시 훑지 않도록 */
export function sentencesOf(books: Unit[]): StudyItem[] {
  return allItems(books).filter((i) => i.type === 'sentence' && i.text.trim().length > 0)
}

/** 예문을 단어 앞·단어·단어 뒤 세 토막으로 — 가운데만 굵게 칠하려고 */
export function splitAt(text: string, at: number, len: number): [string, string, string] {
  if (at < 0) return [text, '', '']
  return [text.slice(0, at), text.slice(at, at + len), text.slice(at + len)]
}
