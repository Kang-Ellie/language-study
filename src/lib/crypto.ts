// ─────────────────────────────────────────────────────────
// PIN 을 늘리는 곳. 로컬 모드와 서버 모드가 **같은 함수**를 쓴다.
//
// 왜 중요한가: 서버에 저장된 값은 PBKDF2(PIN, salt) 의 해시다. 로컬과 서버가
// 조금이라도 다르게 늘리면 같은 PIN 인데 로그인이 안 된다. 그래서 늘리는 규칙은
// 한 군데에만 둔다.
//
// 평문 PIN 은 이 파일 밖으로 나가지 않는다. 네트워크로는 늘린 값만 간다.
// ─────────────────────────────────────────────────────────

/** 20만 회. 폰에서 0.3~1초쯤 걸린다 — 사람은 견디고, 1만 가지를 다 넣어 보려는 쪽은 못 견딘다. */
export const ITERATIONS = 200_000

function b64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

export function newSalt(): string {
  const a = new Uint8Array(16)
  crypto.getRandomValues(a)
  return b64(a.buffer)
}

function saltBytes(salt: string): Uint8Array {
  // 서버에서 받은 salt 는 base64 가 아닐 수도 있다(없는 아이디에 돌려주는 가짜 salt 는
  // 16진수다). atob 가 실패하면 글자 그대로 바이트로 쓴다 — 어차피 salt 는 "같은
  // 입력에 같은 결과"만 보장하면 된다.
  try {
    const bin = atob(salt)
    const a = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i)
    return a
  } catch {
    return new TextEncoder().encode(salt)
  }
}

/** PIN/비밀번호 → PBKDF2 해시. 평문은 여기서만 잠깐 존재하고 밖으로 나가지 않는다. */
export async function hashSecret(secret: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes(salt) as BufferSource, iterations: ITERATIONS, hash: 'SHA-256' },
    key,
    256
  )
  return b64(bits)
}

/** 길이가 같을 때 내용 비교 — 타이밍 차이를 줄인다 */
export function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// ── 입력 규칙 ───────────────────────────────────────────
//
// 서버의 check 제약과 같은 규칙이다. 화면에서 먼저 걸러 주면 사람은 왕복을
// 기다리지 않아도 되고, 서버는 화면을 믿지 않아도 된다.

/** 4자리 이상 숫자. 더 길어도 되고, 숫자가 아니어도 받는다 — 아래 isValidSecret 참고 */
export function isValidPin(pin: string): boolean {
  return /^\d{4,}$/.test(pin)
}

/** PIN 이든 더 긴 비밀번호든. 4자 이상이면 통과 */
export function isValidSecret(s: string): boolean {
  return s.length >= 4
}

/** 로그인 아이디. 서버의 profile_login_id_shape 제약과 같은 규칙 */
export function isValidLoginId(id: string): boolean {
  return /^[a-z0-9][a-z0-9._@-]{2,63}$/.test(id)
}

/** 아이디는 대소문자를 가리지 않는다 — 서버도 소문자로만 저장한다 */
export function normalizeLoginId(id: string): string {
  return id.trim().toLowerCase()
}
