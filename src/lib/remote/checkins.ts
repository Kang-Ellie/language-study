// ─────────────────────────────────────────────────────────
// 인증을 서버로 — 셋이 서로 들어볼 수 있게
//
// 이게 이 앱의 절반이다. 카톡 대신 쓰려는 이유가 "서로 한 걸 확인한다"인데,
// 녹음이 내 폰 IndexedDB 에만 있으면 아무도 못 듣는다.
//
// 로컬 기록은 **지우지 않는다**. 서버에 올린 뒤에도 내 폰에 남겨 둔다 —
// 내가 방금 녹음한 걸 다시 듣는 데 네트워크를 탈 이유가 없다.
// ─────────────────────────────────────────────────────────

import type { CheckIn } from '../study'
import { getAudioBlob } from '../audioStore'
import { getImageBlob } from '../imageStore'
import { MEDIA_NS } from '../study'
import type { RemoteBackend } from './client'
import { uploadMedia } from './media'

/** 화면이 쓰는 kind → 서버 kind. 서버는 0001 에서 두 값만 받는다 */
function serverKind(kind: CheckIn['kind']): 'speaking' | 'vocab' {
  return kind === 'reading' ? 'speaking' : 'vocab'
}

export interface RemoteCheckIn {
  localId: string
  userId: string
  date: string
  kind: 'speaking' | 'vocab'
  writing?: string
  audioPaths: string[]
  imagePaths: string[]
  assignId?: string
}

// 0003 이 study_log.user_id 를 profile_id 로 바꿨다. 영구 신분은 profile.id 다
const COLS =
  'local_id,profile_id,date,kind,writing,audio_paths,image_paths,assign_id,chapter_id,drop_date'

interface LogRow {
  local_id: string | null
  profile_id: string
  date: string
  kind: string
  writing: string | null
  audio_paths: string[] | null
  image_paths: string[] | null
  assign_id: string | null
}

export async function fetchCheckIns(be: RemoteBackend): Promise<RemoteCheckIn[]> {
  const rows = await be.where<LogRow>('study_log', COLS)
  return rows.map((r) => ({
    localId: r.local_id ?? '',
    userId: r.profile_id,
    date: r.date,
    kind: r.kind === 'speaking' ? 'speaking' : 'vocab',
    writing: r.writing ?? undefined,
    audioPaths: r.audio_paths ?? [],
    imagePaths: r.image_paths ?? [],
    assignId: r.assign_id ?? undefined,
  }))
}

/**
 * 내 인증 하나를 서버로. blob 은 Storage, 나머지는 테이블.
 *
 * `local_id` 로 덮어쓴다 — 녹음을 하나 더 올릴 때마다 새 행이 생기면
 * 피드에 같은 사람이 열 번 뜬다. unique (profile_id, local_id) 가 서버에
 * 걸려 있어서 같은 인증은 늘 한 행이다.
 *
 * 이미 서버에 있는 경로(`userId/…` 꼴)는 다시 올리지 않는다. 매번 전부
 * 올리면 녹음 하나 추가할 때마다 그 주 녹음 전부가 다시 올라간다.
 */
export async function pushCheckIn(
  be: RemoteBackend,
  userId: string,
  c: CheckIn,
  assignId?: string
): Promise<{ audioPaths: string[]; imagePaths: string[] }> {
  const audioPaths: string[] = []
  for (const f of c.audioFiles) {
    if (f.includes('/')) {
      audioPaths.push(f)
      continue
    }
    const blob = await getAudioBlob(MEDIA_NS, f)
    if (blob) audioPaths.push(await uploadMedia(be, userId, f, blob))
  }

  const imagePaths: string[] = []
  for (const f of c.imageFiles) {
    if (f.includes('/')) {
      imagePaths.push(f)
      continue
    }
    const blob = await getImageBlob(MEDIA_NS, f)
    if (blob) imagePaths.push(await uploadMedia(be, userId, f, blob))
  }

  await be.upsert(
    'study_log',
    [
      {
        profile_id: userId,
        local_id: c.id,
        date: c.date,
        kind: serverKind(c.kind),
        writing: c.writing?.trim() || null,
        audio_paths: audioPaths,
        image_paths: imagePaths,
        assign_id: assignId ?? null,
      },
    ],
    'profile_id,local_id'
  )

  return { audioPaths, imagePaths }
}

/**
 * 서버 기록을 화면이 쓰는 CheckIn 모양으로.
 *
 * 로컬에 같은 local_id 가 있으면 **로컬을 쓴다** — 내가 방금 올린 건 내
 * 폰에 있고, 서버를 거쳐 돌아오기를 기다릴 이유가 없다.
 */
export function asCheckIns(list: RemoteCheckIn[], memberOf: (userId: string) => string): CheckIn[] {
  return list
    .filter((r) => r.localId)
    .map((r) => ({
      id: r.localId,
      memberId: memberOf(r.userId),
      date: r.date,
      kind: r.kind === 'speaking' ? ('reading' as const) : ('word' as const),
      refId: r.assignId ?? r.date,
      audioFiles: r.audioPaths,
      imageFiles: r.imagePaths,
      writing: r.writing,
      createdAt: r.date,
    }))
}

/** 로컬과 서버를 합친다. 같은 id 면 로컬이 이긴다 */
export function mergeCheckIns(local: CheckIn[], server: CheckIn[]): CheckIn[] {
  const byId = new Map(local.map((c) => [c.id, c]))
  for (const c of server) if (!byId.has(c.id)) byId.set(c.id, c)
  return [...byId.values()]
}

/** 이 과제·날짜에 달린 남들의 인증 */
export function checkInsFor(
  list: RemoteCheckIn[],
  kind: CheckIn['kind'],
  refId: string
): RemoteCheckIn[] {
  const k = serverKind(kind)
  return list.filter((c) => c.kind === k && (c.assignId === refId || c.date === refId))
}
