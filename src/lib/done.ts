import { today } from './storage'

export const DONE_KEY = 'language-study-done-v1'

/**
 * 오늘 이 단어를 봤다는 표시.
 *
 * SRS 와 **다른 것**이다. SRS 는 "얼마나 외웠나"를 재고, 이건 "오늘 치를 다
 * 돌았나"를 센다. 퀴즈를 안 풀어도 카드를 열어 보고 넘길 수 있어야 하고,
 * 그날 할 일을 끝냈다는 느낌이 있어야 내일 또 연다.
 *
 * 날짜별로 따로 저장해서 자정이 지나면 저절로 0 부터 시작한다 — 어제 친 체크를
 * 오늘 지우게 만들면 그 자체가 일이 된다.
 *
 * 방·계정·날짜로 갈라 둔다. 같은 책을 봐도 사람마다 진도가 다르다.
 */
type Store = Record<string, string[]>

function load(): Store {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}') as Store
  } catch {
    return {}
  }
}

function save(s: Store) {
  localStorage.setItem(DONE_KEY, JSON.stringify(s))
}

function keyOf(roomId: string, userId: string, date: string): string {
  return `${roomId}|${userId}|${date}`
}

export function doneIds(roomId: string, userId: string, date = today()): string[] {
  return load()[keyOf(roomId, userId, date)] ?? []
}

export function isDone(roomId: string, userId: string, itemId: string, date = today()): boolean {
  return doneIds(roomId, userId, date).includes(itemId)
}

/** 같은 걸 다시 누르면 해제된다 — 잘못 누르고 되돌릴 길이 있어야 한다 */
export function toggleDone(
  roomId: string,
  userId: string,
  itemId: string,
  date = today()
): string[] {
  const s = load()
  const k = keyOf(roomId, userId, date)
  const cur = s[k] ?? []
  const next = cur.includes(itemId) ? cur.filter((x) => x !== itemId) : [...cur, itemId]
  if (next.length === 0) delete s[k]
  else s[k] = next
  save(s)
  return next
}

export function setDone(
  roomId: string,
  userId: string,
  itemId: string,
  on: boolean,
  date = today()
): string[] {
  const has = isDone(roomId, userId, itemId, date)
  if (has === on) return doneIds(roomId, userId, date)
  return toggleDone(roomId, userId, itemId, date)
}

/** 오늘 치 가운데 몇 개를 봤나. 목록에 없는 옛 항목은 세지 않는다 */
export function doneCount(
  roomId: string,
  userId: string,
  ids: string[],
  date = today()
): number {
  const set = new Set(doneIds(roomId, userId, date))
  return ids.filter((id) => set.has(id)).length
}

/** 방을 지울 때 같이 치운다 */
export function dropRoomDone(roomId: string) {
  const s = load()
  for (const k of Object.keys(s)) if (k.startsWith(`${roomId}|`)) delete s[k]
  save(s)
}
