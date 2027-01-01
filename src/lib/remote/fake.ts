import type { RemoteBackend } from './client'

/**
 * 테스트용 백엔드. 쓰는 것만 덮어쓰면 된다.
 *
 * 인터페이스에 칸을 하나 더할 때마다 가짜 객체 전부를 고치게 되는데, 그러면
 * 인터페이스를 넓히기가 싫어진다. 기본값을 여기 한 곳에 두면 새 칸은
 * "아무것도 안 하는 것"으로 시작하고, 그 칸을 실제로 쓰는 테스트만 덮어쓴다.
 *
 * 기본값은 **조용히 실패하지 않는다**. 안 덮어쓴 칸을 부르면 빈 값이 오므로
 * 테스트가 엉뚱하게 통과하지 않도록 반환값을 비워 둔다.
 */
export function fakeBackend(over: Partial<RemoteBackend> = {}): RemoteBackend {
  return {
    ensureSession: async () => {},
    authUserId: async () => null,
    rpc: async <T,>() => undefined as T,
    list: async <T,>() => [] as T[],
    where: async <T,>() => [] as T[],
    upsert: async () => {},
    remove: async () => {},
    putFile: async () => {},
    fileUrl: async () => null,
    getFile: async () => null,
    signOut: async () => {},
    ...over,
  }
}
