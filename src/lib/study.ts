// ─────────────────────────────────────────────────────────
// 운영 중인 스터디 두 개의 데이터.
//
//   단어 스터디   방장이 아침마다 단어 세트를 올린다 (날짜 하나에 세트 하나)
//   책 읽기 스터디 책 두 권. 방장이 날짜·책별로 본문과 선생님 녹음을 올린다
//
// 둘 다 `lang` 을 들고 있다. 화면은 지금 중국어만 보여주지만, 나중에 일본어 스터디를
// 열 때 필드를 더하지 않아도 되도록 자리를 비워 둔다.
//
// 오디오·사진 바이너리는 여기 없다. 파일명만 들고 IndexedDB(audioStore/imageStore)를 가리킨다.
// localStorage 는 텍스트 5MB 한계라 blob 을 넣으면 금방 터진다.
// ─────────────────────────────────────────────────────────
import type { Lang } from '../types'
import { today } from './storage'

export type StudyKind = 'word' | 'reading'

/** 지금 운영 중인 언어. 화면 전환 UI 는 숨기고 이 값만 쓴다. */
export const ACTIVE_LANG: Lang = 'zh'

// ── 단어 스터디 ──────────────────────────────────────────

export interface DropWord {
  id: string
  text: string
  reading: string
  meaning: string
  example?: string
  exampleMeaning?: string
  level?: string // '초급' | '중급' 같은 자유 문자열
}

/** 하루치 단어 세트. date 가 키다 — 하루에 하나. */
export interface WordDrop {
  date: string // yyyy-mm-dd
  lang: Lang
  title?: string
  words: DropWord[]
  createdBy: string // memberId
  createdAt: string
}

// ── 책 읽기 스터디 ───────────────────────────────────────

/** 스터디에서 같이 읽는 책. 지금은 두 권. */
export interface ReadingBook {
  id: string
  lang: Lang
  title: string
  subtitle: string
}

/** 하루치 읽기 과제. (date, bookId) 가 키다. */
export interface ReadingAssign {
  id: string
  date: string
  lang: Lang
  bookId: string
  chapter: string // '3과' / 'Chapter 2'
  page?: string
  text: string // 오늘 읽을 본문
  reading?: string // 병음
  translation?: string // 해석
  imageFiles: string[] // 교재 사진 (imageStore)
  teacherAudio?: string // 선생님 낭독 (audioStore)
  createdBy: string
  createdAt: string
}

// ── 인증 ────────────────────────────────────────────────

export interface CheckIn {
  id: string
  memberId: string
  date: string
  kind: StudyKind
  /** 단어면 drop 날짜, 읽기면 assign id */
  refId: string
  audioFiles: string[]
  imageFiles: string[]
  writing?: string
  createdAt: string
}

export interface Reaction {
  checkInId: string
  memberId: string
  heart: boolean
  comment?: string
  at: string
}

// ── 저장 ────────────────────────────────────────────────

export const DROPS_KEY = 'language-study-drops-v1'
export const BOOKS_KEY = 'language-study-reading-books-v1'
export const ASSIGNS_KEY = 'language-study-assigns-v1'
export const CHECKINS_KEY = 'language-study-checkins-v1'
export const REACTIONS_KEY = 'language-study-reactions-v1'

/** IndexedDB 네임스페이스 — 스터디 파일은 전부 여기 아래 */
export const MEDIA_NS = 'study'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null')
    return raw === null ? fallback : (raw as T)
  } catch {
    return fallback
  }
}
function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value))
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

// ── 단어 세트 ────────────────────────────────────────────

export function loadDrops(): WordDrop[] {
  const list = read<WordDrop[]>(DROPS_KEY, [])
  return Array.isArray(list) ? list.filter((d) => d && typeof d.date === 'string') : []
}

export function dropOf(date: string): WordDrop | null {
  return loadDrops().find((d) => d.date === date) ?? null
}

export function todayDrop(): WordDrop | null {
  return dropOf(today())
}

/** 같은 날짜면 덮어쓴다 — 하루에 세트 하나 */
export function saveDrop(drop: WordDrop) {
  const list = loadDrops().filter((d) => d.date !== drop.date)
  list.push(drop)
  list.sort((a, b) => (a.date < b.date ? 1 : -1))
  write(DROPS_KEY, list)
}

export function deleteDrop(date: string) {
  write(DROPS_KEY, loadDrops().filter((d) => d.date !== date))
}

export function newDropWord(): DropWord {
  return { id: uid('w'), text: '', reading: '', meaning: '' }
}

/**
 * 붙여넣기로 단어 세트 만들기.
 * 한 줄에 하나, 탭 또는 쉼표로 나눈다: `苹果, píngguǒ, 사과, 我买苹果。, 사과를 산다`
 * 빈 줄과 글자 수가 모자란 줄은 버린다.
 */
export function parseWordLines(src: string): DropWord[] {
  const out: DropWord[] = []
  for (const raw of src.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const cells = line.split(line.includes('\t') ? '\t' : ',').map((c) => c.trim())
    if (cells.length < 2 || !cells[0]) continue
    out.push({
      id: uid('w'),
      text: cells[0],
      reading: cells[1] ?? '',
      meaning: cells[2] ?? '',
      example: cells[3] || undefined,
      exampleMeaning: cells[4] || undefined,
      level: cells[5] || undefined,
    })
  }
  return out
}

/** 단어 세트의 SRS 키 — 교재 단어와 섞이지 않게 접두사를 붙인다 */
export function dropItemId(word: DropWord): string {
  return `drop:${ACTIVE_LANG}:${word.text}`
}

// ── 읽기 책 ─────────────────────────────────────────────

/** 스터디 두 개를 처음 열 때 깔아 두는 책 두 권 */
export function defaultReadingBooks(): ReadingBook[] {
  return [
    { id: 'rb-1', lang: ACTIVE_LANG, title: '책 A', subtitle: '첫 번째 읽기 스터디' },
    { id: 'rb-2', lang: ACTIVE_LANG, title: '책 B', subtitle: '두 번째 읽기 스터디' },
  ]
}

export function loadReadingBooks(): ReadingBook[] {
  const list = read<ReadingBook[]>(BOOKS_KEY, [])
  if (!Array.isArray(list) || list.length === 0) {
    const d = defaultReadingBooks()
    write(BOOKS_KEY, d)
    return d
  }
  return list
}

export function saveReadingBooks(list: ReadingBook[]) {
  write(BOOKS_KEY, list)
}

// ── 읽기 과제 ────────────────────────────────────────────

export function loadAssigns(): ReadingAssign[] {
  const list = read<ReadingAssign[]>(ASSIGNS_KEY, [])
  return Array.isArray(list) ? list.filter((a) => a && typeof a.id === 'string') : []
}

/** 날짜·책이 같으면 덮어쓴다 */
export function saveAssign(a: ReadingAssign) {
  const list = loadAssigns().filter((x) => !(x.date === a.date && x.bookId === a.bookId))
  list.push(a)
  list.sort((x, y) => (x.date < y.date ? 1 : -1))
  write(ASSIGNS_KEY, list)
}

export function deleteAssign(id: string) {
  write(ASSIGNS_KEY, loadAssigns().filter((a) => a.id !== id))
}

export function assignOf(date: string, bookId: string): ReadingAssign | null {
  return loadAssigns().find((a) => a.date === date && a.bookId === bookId) ?? null
}

/** 그 책의 과제를 최신순으로 — 카톡처럼 묻히지 않게 날짜별로 쌓아 둔 것 */
export function assignsOfBook(bookId: string): ReadingAssign[] {
  return loadAssigns().filter((a) => a.bookId === bookId)
}

export function newAssign(bookId: string, createdBy: string): ReadingAssign {
  return {
    id: uid('a'),
    date: today(),
    lang: ACTIVE_LANG,
    bookId,
    chapter: '',
    text: '',
    imageFiles: [],
    createdBy,
    createdAt: new Date().toISOString(),
  }
}

// ── 인증 ────────────────────────────────────────────────

export function loadCheckIns(): CheckIn[] {
  const list = read<CheckIn[]>(CHECKINS_KEY, [])
  return Array.isArray(list) ? list.filter((c) => c && typeof c.id === 'string') : []
}

export function saveCheckIn(c: CheckIn) {
  write(CHECKINS_KEY, [...loadCheckIns().filter((x) => x.id !== c.id), c])
}

export function newCheckIn(memberId: string, kind: StudyKind, refId: string): CheckIn {
  return {
    id: uid('c'),
    memberId,
    date: today(),
    kind,
    refId,
    audioFiles: [],
    imageFiles: [],
    createdAt: new Date().toISOString(),
  }
}

export function deleteCheckIn(id: string) {
  write(CHECKINS_KEY, loadCheckIns().filter((c) => c.id !== id))
  write(REACTIONS_KEY, loadReactions().filter((r) => r.checkInId !== id))
}

/** 이 사람이 오늘 이 과제에 남긴 인증 */
export function myCheckIn(memberId: string, kind: StudyKind, refId: string): CheckIn | null {
  return (
    loadCheckIns().find((c) => c.memberId === memberId && c.kind === kind && c.refId === refId) ?? null
  )
}

export function checkInsFor(kind: StudyKind, refId: string): CheckIn[] {
  return loadCheckIns()
    .filter((c) => c.kind === kind && c.refId === refId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

/** 인증으로 쳐 주는가 — 녹음이든 쓰기든 **증거가 하나라도** 있으면 */
export function hasEvidence(c: CheckIn): boolean {
  return c.audioFiles.length > 0 || c.imageFiles.length > 0 || !!c.writing?.trim()
}

export function checkedDatesOf(memberId: string): Set<string> {
  const out = new Set<string>()
  for (const c of loadCheckIns()) if (c.memberId === memberId && hasEvidence(c)) out.add(c.date)
  return out
}

// ── 반응 (하트 · 한 줄 응원) ────────────────────────────

export function loadReactions(): Reaction[] {
  const list = read<Reaction[]>(REACTIONS_KEY, [])
  return Array.isArray(list) ? list.filter((r) => r && typeof r.checkInId === 'string') : []
}

export function reactionsFor(checkInId: string): Reaction[] {
  return loadReactions().filter((r) => r.checkInId === checkInId)
}

/** 한 사람이 한 인증에 남기는 반응은 하나. 다시 누르면 하트가 꺼진다. */
export function setReaction(checkInId: string, memberId: string, patch: { heart?: boolean; comment?: string }) {
  const list = loadReactions()
  const i = list.findIndex((r) => r.checkInId === checkInId && r.memberId === memberId)
  const base: Reaction = i >= 0 ? list[i] : { checkInId, memberId, heart: false, at: '' }
  const next: Reaction = { ...base, ...patch, at: new Date().toISOString() }
  if (!next.heart && !next.comment?.trim()) {
    // 하트도 코멘트도 없으면 행을 남길 이유가 없다
    if (i >= 0) list.splice(i, 1)
  } else if (i >= 0) list[i] = next
  else list.push(next)
  write(REACTIONS_KEY, list)
}

export function heartCount(checkInId: string): number {
  return reactionsFor(checkInId).filter((r) => r.heart).length
}

// ── 스트릭 ──────────────────────────────────────────────

function dayBefore(d: string): string {
  const [y, m, day] = d.split('-').map(Number)
  const dt = new Date(y, m - 1, day - 1)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

/**
 * 연속 인증 일수. **오늘·기록 두 화면이 같은 숫자를 쓰도록 여기 한 군데서만 센다.**
 * 오늘 아직 안 했어도 어제 했으면 스트릭은 살아 있다 — 하루가 끝나기 전에 0으로 깎지 않는다.
 */
export function streakOf(memberId: string, from: string = today()): number {
  const days = checkedDatesOf(memberId)
  let cursor = days.has(from) ? from : dayBefore(from)
  let n = 0
  while (days.has(cursor)) {
    n++
    cursor = dayBefore(cursor)
  }
  return n
}

/** 최근 n일의 인증 여부 — 오래된 날이 앞 */
export function recentDays(memberId: string, n: number, from: string = today()): { date: string; done: boolean }[] {
  const days = checkedDatesOf(memberId)
  const out: { date: string; done: boolean }[] = []
  let cursor = from
  for (let i = 0; i < n; i++) {
    out.unshift({ date: cursor, done: days.has(cursor) })
    cursor = dayBefore(cursor)
  }
  return out
}
