// ─────────────────────────────────────────────────────────
// 병음에서 성조만 뽑아낸다.
//
// 왜 필요한가: 본문을 읽을 때 병음을 통째로 켜 두면 글자를 안 보고 병음만 읽게
// 된다. 그렇다고 다 끄면 성조에서 막힌다. 그 사이가 "성조만"이다 — 자음·모음은
// 스스로 떠올리고 성조만 확인한다.
//
// 뽑는 방법은 두 가지를 차례로 시도한다.
//
//   1. 음절이 띄어져 있고 그 수가 글자 수와 같으면 그대로 짝지운다
//      "píng guǒ" → 苹(2성) 果(3성)
//   2. 아니면 성조 부호가 찍힌 모음을 순서대로 센다. 한 음절에 성조 부호는
//      정확히 하나이므로, 그 수가 글자 수와 같으면 짝이 맞는다
//      "píngguǒ" → í, ǒ → 2성, 3성
//
// 둘 다 안 맞으면 **아무것도 그리지 않는다**. 틀린 성조를 그려 주는 것은
// 안 그려 주는 것보다 나쁘다 — 외우는 중인 사람이 그대로 외운다.
// ─────────────────────────────────────────────────────────

/** 1~4성, 0은 경성 */
export type Tone = 0 | 1 | 2 | 3 | 4

/** 성조 부호가 찍힌 모음 → 성조. ü 계열까지 포함한다 */
const MARKED: Record<string, Tone> = {}
for (const [base, marks] of Object.entries({
  a: 'āáǎà',
  e: 'ēéěè',
  i: 'īíǐì',
  o: 'ōóǒò',
  u: 'ūúǔù',
  ü: 'ǖǘǚǜ',
  // 드물게 쓰이는 것들 (ê, m, n, ng 의 성조형)
  n: 'ńňǹ',
  m: 'ḿ',
})) {
  void base
  ;[...marks].forEach((ch, i) => {
    // ń ň ǹ 은 2·3·4성이라 1성 자리가 없다
    MARKED[ch] = (marks.length === 4 ? i + 1 : i + 2) as Tone
  })
}

/** 한자인가 (CJK 통합 한자) */
export function isHanzi(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0
  return (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf)
}

export function hanziOf(text: string): string[] {
  return [...text].filter(isHanzi)
}

/** 음절 하나의 성조. 숫자 표기(`ping2`)도 받는다 */
export function toneOfSyllable(syllable: string): Tone {
  const digit = syllable.match(/[0-5]\s*$/)
  if (digit) {
    const n = Number(digit[0].trim())
    return (n === 5 ? 0 : n) as Tone
  }
  for (const ch of syllable) {
    const t = MARKED[ch]
    if (t !== undefined) return t
  }
  return 0
}

/**
 * 글자마다 성조 하나. 짝을 맞출 수 없으면 null.
 *
 * null 을 돌려주는 쪽이 중요하다. 길이가 안 맞는데 억지로 자르면 두 번째
 * 글자부터 전부 틀린 성조가 붙는다.
 */
export function tonesOf(text: string, reading: string | undefined): Tone[] | null {
  const chars = hanziOf(text)
  if (chars.length === 0 || !reading?.trim()) return null

  // 1. 띄어 쓴 음절
  const parts = reading.trim().split(/[\s'·・-]+/).filter(Boolean)
  if (parts.length === chars.length) return parts.map(toneOfSyllable)

  // 2. 성조 부호 세기
  const marks: Tone[] = []
  for (const ch of reading) {
    const t = MARKED[ch]
    if (t !== undefined) marks.push(t)
  }
  if (marks.length === chars.length) return marks

  // 3. 숫자 표기가 붙어 있는 경우 (ping2guo3)
  const digits = reading.match(/[0-5]/g)
  if (digits && digits.length === chars.length) {
    return digits.map((d) => (Number(d) === 5 ? 0 : Number(d)) as Tone)
  }

  return null
}

/** 화면에서 읽어 주는 이름 — 스크린리더가 "2" 라고만 읽으면 뜻이 없다 */
export const TONE_LABEL: Record<Tone, string> = {
  0: '경성',
  1: '1성',
  2: '2성',
  3: '3성',
  4: '4성',
}
