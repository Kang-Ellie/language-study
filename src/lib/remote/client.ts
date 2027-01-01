// ─────────────────────────────────────────────────────────
// Supabase 연결. 없으면 없는 대로 돈다.
//
// 키가 없으면 `remote` 는 null 이고, 앱은 지금까지처럼 이 기기 안에서만 동작한다.
// 그래야 키 없이 받은 저장소에서도 `npm run dev` 가 그냥 되고, 셋 중 한 명의
// 네트워크가 죽어도 앱이 백지로 뜨지 않는다.
// ─────────────────────────────────────────────────────────

import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** 서버가 붙어 있는가. 화면은 이 값으로 "혼자 쓰는 중" 안내를 띄울지 정한다 */
export const remoteEnabled = !!(url && anonKey)

export const supabase: SupabaseClient | null = remoteEnabled
  ? createClient(url as string, anonKey as string, {
      auth: {
        // 익명 세션을 기기에 남겨 둔다. 앱을 다시 열 때마다 새 사람이 되면
        // sign_in 을 매번 다시 해야 한다.
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null

// ── 백엔드 인터페이스 ───────────────────────────────────
//
// 화면과 로직은 SupabaseClient 가 아니라 이 작은 인터페이스에만 기댄다.
// 테스트에서 가짜를 끼울 수 있고, 나중에 다른 서버로 옮겨도 여기만 바뀐다.

export interface RemoteBackend {
  /** 익명 세션을 만든다(이미 있으면 그대로). 모든 RPC 의 전제 */
  ensureSession(): Promise<void>
  /** 지금 세션의 auth user id. 없으면 null */
  authUserId(): Promise<string | null>
  rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T>
  /**
   * 테이블 읽기. **칸 이름을 반드시 적는다** — `*` 는 쓰지 않는다.
   *
   * profile 의 secret_hash·secret_salt·reset_hash 는 컬럼 권한으로 막혀 있어서
   * `*` 를 보내면 통째로 "permission denied" 가 난다. 막아 둔 게 동작하는 증거다.
   */
  list<T>(table: string, columns: string): Promise<T[]>
  /** 칸 하나로 거른 읽기. eq 가 없으면 list 와 같다 */
  where<T>(table: string, columns: string, eq?: Record<string, unknown>): Promise<T[]>
  /** 넣거나 고치기. onConflict 를 주면 그 칸 기준으로 덮어쓴다 */
  upsert<T>(table: string, rows: T[], onConflict?: string): Promise<void>
  remove(table: string, eq: Record<string, unknown>): Promise<void>
  /** 파일 올리기. 같은 경로면 덮어쓴다 */
  putFile(path: string, blob: Blob): Promise<void>
  /**
   * 잠깐 열리는 재생 주소. 버킷이 비공개라 공개 URL 이 없다.
   * 링크만 알면 아무나 듣는 상태가 되면 안 된다.
   */
  fileUrl(path: string, seconds?: number): Promise<string | null>
  getFile(path: string): Promise<Blob | null>
  signOut(): Promise<void>
}

/** 녹음·사진이 들어가는 버킷 (0002) */
export const MEDIA_BUCKET = 'study-media'

export class RpcError extends Error {
  constructor(
    message: string,
    /** Postgres SQLSTATE. '28P01' 비밀번호 틀림, 'P0002' 없음, '42501' 권한 없음 */
    readonly code?: string
  ) {
    super(message)
    this.name = 'RpcError'
  }
}

export function backendOf(client: SupabaseClient): RemoteBackend {
  return {
    async ensureSession() {
      const { data } = await client.auth.getSession()
      if (data.session) return
      const { error } = await client.auth.signInAnonymously()
      if (error) throw new RpcError(error.message)
    },
    async authUserId() {
      const { data } = await client.auth.getSession()
      return data.session?.user.id ?? null
    },
    async rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
      const { data, error } = await client.rpc(fn, args)
      if (error) throw new RpcError(error.message, error.code)
      return data as T
    },
    async list<T>(table: string, columns: string): Promise<T[]> {
      const { data, error } = await client.from(table).select(columns)
      if (error) throw new RpcError(error.message, error.code)
      return (data ?? []) as T[]
    },
    async where<T>(table: string, columns: string, eq?: Record<string, unknown>): Promise<T[]> {
      let q = client.from(table).select(columns)
      for (const [k, v] of Object.entries(eq ?? {})) q = q.eq(k, v)
      const { data, error } = await q
      if (error) throw new RpcError(error.message, error.code)
      return (data ?? []) as T[]
    },
    async upsert<T>(table: string, rows: T[], onConflict?: string): Promise<void> {
      if (rows.length === 0) return
      const { error } = await client
        .from(table)
        .upsert(rows as never, onConflict ? { onConflict } : undefined)
      if (error) throw new RpcError(error.message, error.code)
    },
    async remove(table: string, eq: Record<string, unknown>): Promise<void> {
      let q = client.from(table).delete()
      for (const [k, v] of Object.entries(eq)) q = q.eq(k, v)
      const { error } = await q
      if (error) throw new RpcError(error.message, error.code)
    },
    async putFile(path: string, blob: Blob): Promise<void> {
      const { error } = await client.storage
        .from(MEDIA_BUCKET)
        .upload(path, blob, { upsert: true, contentType: blob.type || undefined })
      if (error) throw new RpcError(error.message)
    },
    async fileUrl(path: string, seconds = 3600): Promise<string | null> {
      const { data, error } = await client.storage
        .from(MEDIA_BUCKET)
        .createSignedUrl(path, seconds)
      if (error) return null
      return data?.signedUrl ?? null
    },
    async getFile(path: string): Promise<Blob | null> {
      const { data, error } = await client.storage.from(MEDIA_BUCKET).download(path)
      if (error) return null
      return data ?? null
    },
    async signOut() {
      await client.auth.signOut()
    },
  }
}

/** 앱이 실제로 쓰는 백엔드. 키가 없으면 null */
export const backend: RemoteBackend | null = supabase ? backendOf(supabase) : null
