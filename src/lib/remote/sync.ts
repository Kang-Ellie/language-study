// ─────────────────────────────────────────────────────────
// 앱이 켜질 때 한 번, 그리고 저장할 때마다.
//
// 화면은 여전히 로컬에서 읽는다. 여기서 하는 일은 서버에서 받아 로컬에
// 부어 두고, 로컬에 쓴 걸 서버로 밀어 올리는 것뿐이다.
//
// 실패해도 **앱을 세우지 않는다**. 지하철에서 앱을 열었는데 책장이 비어
// 있으면 그날 공부는 없던 일이 된다. 서버가 안 되면 있던 캐시로 돈다.
// ─────────────────────────────────────────────────────────

import type { Unit } from '../../types'
import { loadCustomBooks, replaceCustomBooks } from '../books'
import { backend, remoteEnabled } from './client'
import { fetchBooks, mergeBooks, pushBook } from './books'
import { fetchAssigns, fetchOwners, type BookOwner, type WeekAssign } from './assigns'
import { fetchCheckIns, type RemoteCheckIn } from './checkins'

export interface SyncState {
  /** 서버에서 실제로 받아왔나. false 면 캐시로 도는 중 */
  online: boolean
  assigns: WeekAssign[]
  owners: BookOwner[]
  /** 남들이 올린 인증. 이게 있어야 `오늘 함께한 사람`이 실제로 함께한다 */
  checkIns: RemoteCheckIn[]
  /** 사람이 읽을 실패 사유. 화면 구석에 조용히 보여 준다 */
  problem?: string
}

export const OFFLINE: SyncState = { online: false, assigns: [], owners: [], checkIns: [] }

function why(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  if (/fetch|network|Failed to fetch/i.test(m)) return '서버에 연결하지 못했어요. 이 기기에 있는 것만 보여요.'
  return m
}

/**
 * 서버에서 받아 로컬 캐시를 맞춘다.
 *
 * 교재는 로컬에 **부어 둔다** — 화면이 getAllBooks() 로 읽으므로 그 한 곳만
 * 채워 두면 나머지는 손댈 게 없다. 과제와 담당자는 로컬에 쓸 자리가 없어서
 * 그대로 돌려준다.
 */
export async function pullAll(): Promise<SyncState> {
  if (!remoteEnabled || !backend) return OFFLINE
  try {
    await backend.ensureSession()
    const [books, assigns, owners, checkIns] = await Promise.all([
      fetchBooks(backend),
      fetchAssigns(backend),
      fetchOwners(backend),
      fetchCheckIns(backend),
    ])
    // 서버에 있는 책만 덮어쓰고, 이 기기에만 있는 건 남긴다
    replaceCustomBooks(mergeBooks(books.map((b) => b.book), loadCustomBooks()))
    return { online: true, assigns, owners, checkIns }
  } catch (e) {
    return { ...OFFLINE, problem: why(e) }
  }
}

/**
 * 책 하나를 서버로. 실패하면 **로컬에는 남는다** — 저장을 눌렀는데 아무 데도
 * 안 남는 것이 제일 나쁘다. 다음에 켤 때 다시 올라간다.
 */
export async function pushBookSafe(book: Unit, userId: string): Promise<string | null> {
  if (!remoteEnabled || !backend) return null
  try {
    await backend.ensureSession()
    await pushBook(backend, book, userId)
    return null
  } catch (e) {
    return why(e)
  }
}

/** 아직 서버에 없는 로컬 책을 올린다. 연결이 돌아왔을 때 부른다 */
export async function pushPending(userId: string): Promise<number> {
  if (!remoteEnabled || !backend) return 0
  try {
    await backend.ensureSession()
    const server = new Set((await fetchBooks(backend)).map((b) => b.book.id))
    const mine = loadCustomBooks().filter((b) => !server.has(b.id))
    for (const b of mine) await pushBook(backend, b, userId)
    return mine.length
  } catch {
    return 0
  }
}
