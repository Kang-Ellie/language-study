import type { AppState, SrsEntry } from './storage'
import { today } from './storage'
import type { ItemId, StudyItem, Unit } from '../types'
import { bookWords } from './lessonModel'
import { allItems } from './items'

// 간격 반복: 숙련도별 다음 복습까지의 일수
const INTERVALS = [0, 1, 3, 7, 14, 30]

function addDays(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * 한 문제의 결과.
 *  correct  맞음 → 숙련도 +1
 *  near     오타 한 글자 / 재시도로 맞춤 → 맞은 걸로 넘기되 숙련도는 그대로
 *  wrong    틀림 → 숙련도를 절반으로
 */
export type Outcome = 'correct' | 'near' | 'wrong'

/**
 * 결과를 SRS에 반영. 키는 항목의 id다 — 텍스트를 고쳐도 이력이 유지된다.
 *
 * 오답 페널티: v1은 `level - 1` 이라 레벨 5를 틀려도 4(=14일 뒤)로만 내려갔다.
 * 한 번 틀린 건 그만큼 안 외운 것이므로 **절반으로** 떨어뜨린다 (5 → 2 → 1 → 0).
 */
export function updateSrs(
  srs: Record<ItemId, SrsEntry>,
  itemId: ItemId,
  outcome: Outcome
): Record<ItemId, SrsEntry> {
  const t = today()
  const cur = srs[itemId] ?? { level: 0, next: t, seen: 0, wrong: 0 }
  const level =
    outcome === 'correct'
      ? Math.min(cur.level + 1, 5)
      : outcome === 'near'
        ? cur.level
        : Math.max(0, Math.floor(cur.level / 2))

  const entry: SrsEntry = {
    level,
    next: addDays(outcome === 'wrong' ? 1 : INTERVALS[level]),
    seen: cur.seen + 1,
    wrong: cur.wrong + (outcome === 'wrong' ? 1 : 0),
    lastSeen: t,
  }
  if (outcome === 'wrong') entry.lastWrong = t
  else if (cur.lastWrong) entry.lastWrong = cur.lastWrong
  return { ...srs, [itemId]: entry }
}

/** 학습한(1회 이상 본) 단어 수 — 주어진 책에 실제로 존재하는 것만 센다 */
export function learnedCount(state: AppState, books: Unit[]): number {
  let n = 0
  const seen = new Set<string>()
  for (const book of books) {
    for (const w of bookWords(book)) {
      if (seen.has(w.id)) continue
      seen.add(w.id)
      if (state.srs[w.id]) n++
    }
  }
  return n
}

/**
 * 오늘 복습 대상 항목 — **단어와 문장 모두**.
 * v1의 dueWords()는 단어만 훑어서 문장은 아무리 틀려도 복습에 안 나왔다.
 */
export function dueItems(state: AppState, books: Unit[]): StudyItem[] {
  const t = today()
  return allItems(books).filter((it) => {
    const e = state.srs[it.id]
    return !!e && e.next <= t
  })
}

// ── 직접 고르는 4단계 ─────────────────────────────────
//
// 퀴즈가 맞다/틀리다를 판정하는 것과 **다른 길**이다. 단어 카드를 보고 "이건
// 알아" 라고 본인이 말하는 쪽이 더 정확할 때가 있다 — 4지선다는 찍어서 맞고,
// 타이핑은 알면서 오타로 틀린다. 본인 판단을 그대로 받는다.
//
// 간격은 사용자가 정한 대로 1·3·7·30 일이다. 레벨을 올리고 내리는 게 아니라
// **바로 그 칸으로 보낸다** — `알아요` 를 눌렀으면 다음은 7일 뒤여야지,
// 지금 레벨이 0이라고 내일 또 나오면 버튼을 누른 의미가 없다.

export type Grade = 'again' | 'hard' | 'good' | 'easy'

export const GRADES: { value: Grade; label: string; days: number; level: number }[] = [
  { value: 'again', label: '몰라요', days: 1, level: 1 },
  { value: 'hard', label: '헷갈려요', days: 3, level: 2 },
  { value: 'good', label: '알아요', days: 7, level: 3 },
  { value: 'easy', label: '완벽', days: 30, level: 5 },
]

const BY_GRADE = new Map(GRADES.map((g) => [g.value, g]))

/** 7일 이상 버틴 것부터 "장기 기억" 으로 본다 (GRADES 의 `알아요` 칸) */
export const LONG_TERM_LEVEL = 3

export function gradeSrs(
  srs: Record<ItemId, SrsEntry>,
  itemId: ItemId,
  grade: Grade
): Record<ItemId, SrsEntry> {
  const g = BY_GRADE.get(grade)
  if (!g) return srs
  const t = today()
  const cur = srs[itemId] ?? { level: 0, next: t, seen: 0, wrong: 0 }
  const missed = grade === 'again'

  const entry: SrsEntry = {
    level: g.level,
    next: addDays(g.days),
    seen: cur.seen + 1,
    wrong: cur.wrong + (missed ? 1 : 0),
    lastSeen: t,
  }
  // `몰라요` 는 틀린 것으로 친다 — 내일 다시 나오고, 틀린 단어 모아보기에도 뜬다
  if (missed) entry.lastWrong = t
  else if (cur.lastWrong) entry.lastWrong = cur.lastWrong
  return { ...srs, [itemId]: entry }
}

/** 오늘 복습일이 된 개수 — `복습 N개` 배지용 */
export function dueCount(state: AppState, items: { id: ItemId }[]): number {
  const t = today()
  return items.filter((i) => {
    const e = state.srs[i.id]
    return !!e && e.next <= t
  }).length
}

/** 장기 기억에 들어간 개수 (7일 이상 간격) */
export function longTermCount(state: AppState, books: Unit[]): number {
  const seen = new Set<string>()
  let n = 0
  for (const it of allItems(books)) {
    if (seen.has(it.id)) continue
    seen.add(it.id)
    if ((state.srs[it.id]?.level ?? 0) >= LONG_TERM_LEVEL) n++
  }
  return n
}
