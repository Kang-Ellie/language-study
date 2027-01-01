// ─────────────────────────────────────────────────────────
// 쓰기 연습 기록
//
// 획순을 따라 쓴 단어는 "아직 손에 안 익었다"는 신호다. 주말 복습이
// 그걸 쓰려면 어딘가에 남아 있어야 하는데, 지금까지는 남지 않았다 —
// 田字格 캔버스는 그리고 지우면 끝이었다.
//
// SRS 와 따로 두는 이유: SRS 는 "얼마나 외웠나"이고 이건 "이번 주에 손으로
// 썼나"다. 쓰기를 SRS 레벨에 섞으면 쓰기만 한 단어가 외운 것으로 취급된다.
// ─────────────────────────────────────────────────────────

import { today } from './storage'

export const WRITTEN_KEY = 'language-study-written-v1'

type Store = Record<string, string[]> // `${userId}|${date}` → itemIds

function load(): Store {
  try {
    const raw = localStorage.getItem(WRITTEN_KEY)
    return raw ? (JSON.parse(raw) as Store) : {}
  } catch {
    return {}
  }
}

function save(s: Store) {
  const empty = Object.keys(s).length === 0
  if (empty) localStorage.removeItem(WRITTEN_KEY)
  else localStorage.setItem(WRITTEN_KEY, JSON.stringify(s))
}

function key(userId: string, date: string) {
  return `${userId}|${date}`
}

export function writtenIds(userId: string, date = today()): string[] {
  return load()[key(userId, date)] ?? []
}

/** 한 단어를 썼다고 남긴다. 같은 날 같은 단어를 여러 번 써도 한 번만 남는다 */
export function markWritten(userId: string, itemId: string, date = today()): string[] {
  const s = load()
  const k = key(userId, date)
  const cur = s[k] ?? []
  if (cur.includes(itemId)) return cur
  const next = [...cur, itemId]
  s[k] = next
  save(s)
  return next
}

/** 여러 단어를 한 번에 — 쓰기 연습은 보통 목록으로 들어간다 */
export function markWrittenAll(userId: string, itemIds: string[], date = today()): void {
  const s = load()
  const k = key(userId, date)
  const cur = new Set(s[k] ?? [])
  for (const id of itemIds) cur.add(id)
  s[k] = [...cur]
  save(s)
}

/** 이번 주(주어진 날짜들) 동안 쓴 단어 전부 */
export function writtenInDates(userId: string, dates: string[]): string[] {
  const s = load()
  const out = new Set<string>()
  for (const d of dates) for (const id of s[key(userId, d)] ?? []) out.add(id)
  return [...out]
}
