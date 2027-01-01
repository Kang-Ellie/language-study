// ─────────────────────────────────────────────────────────
// 주말 한 주 복습
//
// 월~금에 본 단어를 주말에 한 번 더 돈다. 간격 반복이 이미 날짜별로
// 돌려주긴 하지만, 그건 단어 하나하나의 일정이다. 사람은 "이번 주에 뭘
// 했더라"로 기억하지 "3일 전 단어"로 기억하지 않는다 — 그래서 주 단위로
// 한 번 더 묶는다.
//
// 모으는 기준은 셋이다: 오늘 치로 끝낸 것, 퀴즈에서 틀린 것, 쓰기 연습한 것.
// 틀린 것이 먼저다 — 주말에 시간이 없으면 위에서 몇 개만 하게 된다.
// ─────────────────────────────────────────────────────────

import type { ItemId, Unit } from '../types'
import type { AppState } from './storage'
import { doneIds } from './done'
import { allItems } from './items'
import { writtenInDates } from './written'
import type { StudyItem } from '../types'

/** 오늘이 주말인가 (토·일) */
export function isWeekend(d = new Date()): boolean {
  const day = d.getDay()
  return day === 0 || day === 6
}

/** 이번 주 월요일부터 오늘까지의 날짜 문자열 */
export function weekDates(d = new Date()): string[] {
  const dow = d.getDay()
  const back = dow === 0 ? 6 : dow - 1
  const out: string[] = []
  for (let i = 0; i <= back; i++) {
    const x = new Date(d)
    x.setDate(x.getDate() - back + i)
    out.push(
      `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
    )
  }
  return out
}

export interface WeekItem {
  item: StudyItem
  /** 왜 모였나 — 화면에 뱃지로 보여 준다 */
  why: 'wrong' | 'written' | 'done'
}

/**
 * 이번 주에 본 단어를 모은다.
 *
 * 틀린 것 → 쓰기 연습한 것 → 끝낸 것 순. 한 단어가 여러 이유에 걸리면
 * 가장 무거운 이유 하나만 남긴다 — 같은 단어가 목록에 두 번 나오면
 * "N개"라는 숫자가 거짓말이 된다.
 */
export function weekReview(
  state: AppState,
  books: Unit[],
  roomId: string,
  userId: string,
  now = new Date()
): WeekItem[] {
  const dates = new Set(weekDates(now))
  const items = allItems(books)
  const byId = new Map(items.map((i) => [i.id, i]))

  const why = new Map<ItemId, WeekItem['why']>()

  // 1. 퀴즈에서 틀린 것. lastWrong 이 이번 주면 센다
  for (const [id, e] of Object.entries(state.srs ?? {})) {
    if (e.lastWrong && dates.has(e.lastWrong.slice(0, 10))) why.set(id, 'wrong')
  }

  // 2. 쓰기 연습한 것 — 획순을 따라 쓴 것은 아직 손에 안 익었다는 뜻이다
  for (const id of writtenInDates(userId, [...dates])) {
    if (!why.has(id)) why.set(id, 'written')
  }

  // 3. 오늘 치로 끝낸 것. 날짜별로 남아 있으므로 이번 주 치만 본다
  for (const date of dates) {
    for (const id of doneIds(roomId, userId, date)) {
      if (!why.has(id)) why.set(id, 'done')
    }
  }

  const rank: Record<WeekItem['why'], number> = { wrong: 0, written: 1, done: 2 }
  return [...why.entries()]
    .map(([id, w]) => ({ item: byId.get(id), why: w }))
    .filter((x): x is WeekItem => !!x.item)
    .sort((a, b) => rank[a.why] - rank[b.why])
}

/** 헷갈린 것만 — 쓰기 연습으로 넘길 목록 */
export function shakyOf(list: WeekItem[]): StudyItem[] {
  return list.filter((w) => w.why !== 'done').map((w) => w.item)
}
