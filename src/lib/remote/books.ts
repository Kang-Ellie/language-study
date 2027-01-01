// ─────────────────────────────────────────────────────────
// 교재 동기화 — 서버가 정본, 로컬은 캐시
//
// 화면 수십 군데가 getAllBooks() 를 부른다. 그걸 전부 비동기 서버 호출로
// 바꾸면 네트워크가 느린 순간마다 책장이 빈 화면이 된다. 그래서 모양을
// 바꾸지 않는다 — 앱이 켜질 때 서버에서 받아 **로컬 캐시에 부어 두고**,
// 화면은 지금까지처럼 로컬에서 읽는다.
//
// 충돌은 rev 로 가린다. 같은 책을 둘이 고치면 나중 것이 이기는데, 셋이서
// 서로 다른 책을 맡는 운영에서는 그 일이 거의 없고, 있더라도 "누가 먼저
// 저장했나"를 따지는 UI 를 만드는 비용이 그 드묾에 비해 크다.
// ─────────────────────────────────────────────────────────

import type { Unit } from '../../types'
import { normalizeBook, type RawUnit } from '../normalize'
import type { RemoteBackend } from './client'

interface BookRow {
  book_id: string
  doc: RawUnit
  rev: number
  deleted_at: string | null
}

const COLS = 'book_id,doc,rev,deleted_at'

export interface RemoteBook {
  book: Unit
  rev: number
}

/** 서버의 교재 전부. 지워진 것은 뺀다 */
export async function fetchBooks(be: RemoteBackend): Promise<RemoteBook[]> {
  const rows = await be.where<BookRow>('book', COLS)
  return rows
    .filter((r) => !r.deleted_at && r.doc)
    .map((r) => ({ book: normalizeBook(r.doc, r.book_id), rev: r.rev }))
}

/**
 * 서버에 올린다. rev 는 서버 트리거가 올리므로 보내지 않는다 —
 * 클라이언트가 세면 두 기기가 같은 번호를 보내고 하나가 조용히 사라진다.
 */
export async function pushBook(be: RemoteBackend, book: Unit, userId: string): Promise<void> {
  await be.upsert(
    'book',
    [{ book_id: book.id, doc: book as unknown as RawUnit, updated_by: userId }],
    'book_id'
  )
}

/** 지우기는 행을 없애지 않는다. 없애면 다른 기기가 "아직 못 받은 책"과 구분 못 한다 */
export async function softDeleteBook(be: RemoteBackend, bookId: string): Promise<void> {
  await be.upsert(
    'book',
    [{ book_id: bookId, deleted_at: new Date().toISOString() }],
    'book_id'
  )
}

/**
 * 서버 목록과 로컬 목록을 합친다.
 *
 * 서버에 있는 건 서버 것을 쓴다. 로컬에만 있는 건 **아직 안 올린 것**이므로
 * 지우지 않고 남긴다 — 비행기 모드에서 만든 책이 연결되자마자 사라지면
 * 그건 동기화가 아니라 삭제다.
 */
export function mergeBooks(server: Unit[], local: Unit[]): Unit[] {
  const byId = new Map(server.map((b) => [b.id, b]))
  for (const b of local) if (!byId.has(b.id)) byId.set(b.id, b)
  return [...byId.values()]
}
