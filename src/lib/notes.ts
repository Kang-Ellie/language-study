// ─────────────────────────────────────────────────────────
// 개인 필기. 종이책에 연필로 그은 자국에 해당한다.
//
// 키가 (방, 사람, 항목) 세 개인 이유:
//
//   사람   가장 중요하다. 내가 그은 동그라미가 남의 화면에 뜨면 안 된다.
//          남의 책에 낙서하는 셈이고, 무엇을 모르는지는 사적인 정보다.
//   방     같은 책을 두 방이 써도 서로 섞이지 않게. 새 방에 들어온 사람이
//          전 방 사람들의 표시를 물려받으면 자기 책이 아니게 된다.
//   항목   단어/문장 하나.
//
// `다른 멤버 메모 보기`는 기본으로 꺼 둔다. 켜면 **같은 방 사람들** 것만 보인다 —
// 방 밖으로는 절대 넘어가지 않는다.
//
// 본문은 공용이고 필기만 개인이다. 그래서 방장이 본문을 고쳐도 내 메모는 남는다.
// ─────────────────────────────────────────────────────────

/** 종이에 연필로 할 수 있는 것 — 동그라미(모르겠음), 밑줄(중요), 없음 */
export type Mark = 'none' | 'circle' | 'underline'

export interface ItemNote {
  roomId: string
  userId: string
  itemId: string
  mark: Mark
  /** 성조를 내가 맞혔다고 직접 체크한 것 — 채점이 아니라 자기 표시다 */
  toneChecked: boolean
  memo: string
  /** 내 단어장에 담았는가 */
  saved: boolean
  at: string
}

export const NOTES_KEY = 'language-study-notes-v1'

function keyOf(roomId: string, userId: string, itemId: string): string {
  // '|' 는 id 에 쓰이지 않는다 (id 는 경로형이라 '/' 와 '-' 만 쓴다)
  return `${roomId}|${userId}|${itemId}`
}

function readAll(): Record<string, ItemNote> {
  try {
    const raw = JSON.parse(localStorage.getItem(NOTES_KEY) || 'null')
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, ItemNote>) : {}
  } catch {
    return {}
  }
}

function writeAll(map: Record<string, ItemNote>) {
  localStorage.setItem(NOTES_KEY, JSON.stringify(map))
}

export function emptyNote(roomId: string, userId: string, itemId: string): ItemNote {
  return { roomId, userId, itemId, mark: 'none', toneChecked: false, memo: '', saved: false, at: '' }
}

/** 아무것도 안 적었으면 빈 필기를 돌려준다 — 화면이 null 을 다룰 일이 없게 */
export function noteOf(roomId: string, userId: string, itemId: string): ItemNote {
  return readAll()[keyOf(roomId, userId, itemId)] ?? emptyNote(roomId, userId, itemId)
}

/**
 * 필기 일부를 고친다. 빈 필기가 되면 행을 지운다 —
 * 동그라미를 쳤다가 해제한 단어가 저장소에 계속 남아 있을 이유가 없다.
 */
export function setNote(
  roomId: string,
  userId: string,
  itemId: string,
  patch: Partial<Pick<ItemNote, 'mark' | 'toneChecked' | 'memo' | 'saved'>>
): ItemNote {
  const map = readAll()
  const k = keyOf(roomId, userId, itemId)
  const next: ItemNote = {
    ...(map[k] ?? emptyNote(roomId, userId, itemId)),
    ...patch,
    at: new Date().toISOString(),
  }
  if (isBlank(next)) delete map[k]
  else map[k] = next
  writeAll(map)
  return next
}

function isBlank(n: ItemNote): boolean {
  return n.mark === 'none' && !n.toneChecked && !n.memo.trim() && !n.saved
}

/** 내가 이 방에서 남긴 필기 전부 */
export function myNotes(roomId: string, userId: string): ItemNote[] {
  return Object.values(readAll()).filter((n) => n.roomId === roomId && n.userId === userId)
}

/** 내 단어장 — 담아 둔 항목의 id */
export function savedItemIds(roomId: string, userId: string): string[] {
  return myNotes(roomId, userId)
    .filter((n) => n.saved)
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((n) => n.itemId)
}

/** 내가 어려워한 항목 — 복습 뽑을 때 가중치로 쓴다 */
export function circledItemIds(roomId: string, userId: string): string[] {
  return myNotes(roomId, userId).filter((n) => n.mark === 'circle').map((n) => n.itemId)
}

/**
 * 같은 방의 **남들** 메모. `다른 멤버 메모 보기`가 켜졌을 때만 부른다.
 * 메모가 비어 있는 건 보여 줄 게 없으니 뺀다 — 동그라미는 남의 사정이다.
 */
export function othersNotes(roomId: string, userId: string, itemId: string): ItemNote[] {
  return Object.values(readAll())
    .filter((n) => n.roomId === roomId && n.itemId === itemId && n.userId !== userId && n.memo.trim())
    .sort((a, b) => b.at.localeCompare(a.at))
}

/** 방을 지울 때 그 방 필기도 같이 지운다 */
export function dropRoomNotes(roomId: string) {
  const map = readAll()
  for (const [k, n] of Object.entries(map)) if (n.roomId === roomId) delete map[k]
  writeAll(map)
}
