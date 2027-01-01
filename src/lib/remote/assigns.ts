// ─────────────────────────────────────────────────────────
// 주간 과제 · 책별 담당자 — 서버가 정본
//
// 월요일에 담당자가 한 주치를 올리면 셋 다 자기 폰에서 같은 걸 본다.
// 여기서 하는 일은 서버 ↔ 화면이 쓰는 모양 사이를 오가는 번역뿐이다.
// 저장 규칙(누가 올릴 수 있나)은 SQL 의 RLS 가 정한다 — 화면에서 숨기는 건
// 친절이고, 실제로 막는 건 서버다.
// ─────────────────────────────────────────────────────────

import type { RemoteBackend } from './client'

export interface BookOwner {
  bookId: string
  /** profile.id — 로그인 수단(auth_user_id)이 아니라 영구 신분이다 */
  userId: string
}

/** 한 주치. 화면이 쓰는 모양 */
export interface WeekAssign {
  id: string
  bookId: string
  /** 그 주 월요일 (YYYY-MM-DD) */
  week: string
  chapter?: string
  note?: string
  passage?: string
  passageReading?: string
  passageTranslation?: string
  /** Storage 경로들 */
  imagePaths: string[]
  teacherAudio?: string
  published: boolean
  createdBy?: string
}

interface AssignRow {
  id: string
  book_id: string
  week: string
  chapter: string | null
  note: string | null
  passage: string | null
  passage_reading: string | null
  passage_translation: string | null
  image_paths: string[] | null
  teacher_audio: string | null
  published_at: string | null
  created_by: string | null
}

const COLS =
  'id,book_id,week,chapter,note,passage,passage_reading,passage_translation,image_paths,teacher_audio,published_at,created_by'

/**
 * 어느 날짜든 그 주 **월요일**로 맞춘다.
 *
 * 담당자가 월요일에 못 올리고 화요일에 올려도 같은 주여야 한다. 올린 날짜를
 * 그대로 쓰면 한 주에 과제가 둘 생기고, 멤버 화면에 같은 범위가 두 번 뜬다.
 * 일요일은 **그 주의 끝**으로 본다 (한국에서 일요일은 주의 마지막 날이다).
 */
export function mondayOf(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(`${date}T00:00:00`) : new Date(date)
  const dow = d.getDay() // 0=일 … 6=토
  const back = dow === 0 ? 6 : dow - 1
  d.setDate(d.getDate() - back)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function toAssign(r: AssignRow): WeekAssign {
  return {
    id: r.id,
    bookId: r.book_id,
    week: r.week,
    chapter: r.chapter ?? undefined,
    note: r.note ?? undefined,
    passage: r.passage ?? undefined,
    passageReading: r.passage_reading ?? undefined,
    passageTranslation: r.passage_translation ?? undefined,
    imagePaths: r.image_paths ?? [],
    teacherAudio: r.teacher_audio ?? undefined,
    published: !!r.published_at,
    createdBy: r.created_by ?? undefined,
  }
}

export async function fetchAssigns(be: RemoteBackend): Promise<WeekAssign[]> {
  const rows = await be.where<AssignRow>('assign', COLS)
  // 최신 주가 위로. 서버 정렬에 기대지 않는다 — 정렬 하나 때문에 쿼리를
  // 고치느니 셋이서 쓰는 양(한 해 52주)은 여기서 줄 세우는 편이 싸다.
  // 같은 주는 0 을 돌려줘야 한다. -1 을 주면 비교가 일관되지 않아 같은 주의
  // 책 순서가 엔진 마음대로 뒤집힌다.
  return rows.map(toAssign).sort((a, b) => (a.week === b.week ? 0 : a.week < b.week ? 1 : -1))
}

export async function fetchOwners(be: RemoteBackend): Promise<BookOwner[]> {
  const rows = await be.where<{ book_id: string; profile_id: string }>(
    'book_owner',
    'book_id,profile_id'
  )
  return rows.map((r) => ({ bookId: r.book_id, userId: r.profile_id }))
}

export async function setOwner(be: RemoteBackend, bookId: string, userId: string) {
  await be.upsert('book_owner', [{ book_id: bookId, profile_id: userId }], 'book_id,profile_id')
}

export async function dropOwner(be: RemoteBackend, bookId: string, userId: string) {
  await be.remove('book_owner', { book_id: bookId, profile_id: userId })
}

export interface SaveAssign {
  bookId: string
  week: string
  chapter?: string
  note?: string
  passage?: string
  passageReading?: string
  passageTranslation?: string
  imagePaths: string[]
  teacherAudio?: string
  /** 초안으로 둘지. 기본은 바로 발행 */
  draft?: boolean
  createdBy: string
}

export async function saveAssign(be: RemoteBackend, a: SaveAssign): Promise<void> {
  await be.upsert(
    'assign',
    [
      {
        book_id: a.bookId,
        week: mondayOf(a.week),
        chapter: a.chapter ?? null,
        note: a.note ?? null,
        passage: a.passage ?? null,
        passage_reading: a.passageReading ?? null,
        passage_translation: a.passageTranslation ?? null,
        image_paths: a.imagePaths,
        teacher_audio: a.teacherAudio ?? null,
        published_at: a.draft ? null : new Date().toISOString(),
        created_by: a.createdBy,
      },
    ],
    // 한 주에 하나. 같은 주를 다시 올리면 덮어쓴다
    'book_id,week'
  )
}

/** 이 책의 이번 주 과제 */
export function assignOfWeek(
  list: WeekAssign[],
  bookId: string,
  week = mondayOf(new Date())
): WeekAssign | null {
  return list.find((a) => a.bookId === bookId && a.week === week) ?? null
}

/** 이 책의 가장 최근 과제 — 이번 주에 아직 안 올라왔으면 지난주 것을 본다 */
export function latestAssign(list: WeekAssign[], bookId: string): WeekAssign | null {
  return list.find((a) => a.bookId === bookId) ?? null
}

export function ownersOf(list: BookOwner[], bookId: string): string[] {
  return list.filter((o) => o.bookId === bookId).map((o) => o.userId)
}

/**
 * 이 사람이 이 책을 올릴 수 있나.
 *
 * 담당자가 **아무도 없으면** 관리자가 올린다. 책을 막 만들었을 때 담당자를
 * 세우기 전까지 아무도 못 올리는 상태가 되면, 담당자를 세우는 화면까지
 * 가기 전에 막힌다.
 */
export function canUpload(
  list: BookOwner[],
  bookId: string,
  userId: string,
  isAdmin: boolean
): boolean {
  if (isAdmin) return true
  return ownersOf(list, bookId).includes(userId)
}
