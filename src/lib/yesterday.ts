// ─────────────────────────────────────────────────────────
// 어제 단어 1분 체크
//
// 어제 본 열 개를 오늘 다시 열 개 다 풀게 하면, 이미 아는 단어까지
// 스무 개를 매일 돌게 된다. 그러면 사흘쯤에 앱을 안 연다.
//
// 그래서 어제 것은 **거르는 용도**로만 쓴다. 3초 말하기로 빠르게 넘기면서
// 말한 것은 그냥 지나가고, 못 떠올린 것만 오늘 목록에 합류한다. 보통
// 두세 개가 남으므로 오늘 분량은 열두세 개가 된다.
// ─────────────────────────────────────────────────────────

import type { ItemId } from '../types'
import type { AppState } from './storage'
import { ymd } from './storage'
import { doneIds } from './done'

export const YDAY_KEY = 'language-study-yday-v1'

/** 어제 날짜 */
export function yesterdayYmd(now = new Date()): string {
  const d = new Date(now)
  d.setDate(d.getDate() - 1)
  return ymd(d)
}

/**
 * 어제 본 단어.
 *
 * `done` 기록(어제 치로 체크한 것)과 SRS 의 lastSeen 을 합친다. 체크를
 * 안 하고 넘어간 날도 있어서 done 만 보면 빈 날이 생긴다.
 */
export function yesterdayIds(
  state: AppState,
  roomId: string,
  userId: string,
  now = new Date()
): ItemId[] {
  const y = yesterdayYmd(now)
  const out = new Set<ItemId>(doneIds(roomId, userId, y))
  for (const [id, e] of Object.entries(state.srs ?? {})) {
    if (e.lastSeen === y) out.add(id)
  }
  return [...out]
}

// ── 오늘 합류한 단어 ────────────────────────────────────
//
// 1분 체크에서 못 떠올린 것을 오늘 목록 위로 올린다. 날짜별로 남겨서
// 자정이 지나면 저절로 없어진다 — 어제 것이 모레까지 따라다니면
// 목록이 계속 불어난다.

type Store = Record<string, string[]> // `${userId}|${date}` → itemIds

function load(): Store {
  try {
    const raw = localStorage.getItem(YDAY_KEY)
    return raw ? (JSON.parse(raw) as Store) : {}
  } catch {
    return {}
  }
}

function save(s: Store) {
  if (Object.keys(s).length === 0) localStorage.removeItem(YDAY_KEY)
  else localStorage.setItem(YDAY_KEY, JSON.stringify(s))
}

function key(userId: string, date: string) {
  return `${userId}|${date}`
}

/** 오늘 목록에 합류한 어제 단어들 */
export function carriedIds(userId: string, date: string): string[] {
  return load()[key(userId, date)] ?? []
}

/**
 * 1분 체크 결과를 남긴다.
 *
 * `done` 은 빈 배열일 수 있다 — 전부 말했다는 뜻이고, 그래도 기록은
 * 남겨야 한다. 안 남기면 카드가 다시 뜨고, 방금 다 맞힌 사람에게
 * 같은 걸 또 시키게 된다.
 */
export function setCarried(userId: string, date: string, itemIds: string[]): void {
  const s = load()
  s[key(userId, date)] = itemIds
  save(s)
}

/** 오늘 1분 체크를 이미 했나 */
export function checkedToday(userId: string, date: string): boolean {
  return key(userId, date) in load()
}

/**
 * 오늘 볼 목록을 만든다 — 어제 헷갈린 것이 위, 오늘 새 단어가 아래.
 *
 * 합류분을 위에 두는 이유: 아래에 붙이면 열 개를 다 본 뒤에야 나오는데,
 * 그 무렵에는 이미 오늘 치를 끝냈다고 느껴서 안 본다.
 */
export function withCarried<T extends { id: string }>(
  today: T[],
  carried: string[],
  pool: T[]
): T[] {
  const set = new Set(carried)
  const already = new Set(today.map((i) => i.id))
  const extra = pool.filter((i) => set.has(i.id) && !already.has(i.id))
  return [...extra, ...today]
}
