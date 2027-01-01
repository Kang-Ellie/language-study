// ─────────────────────────────────────────────────────────
// 기본 예문 — 교재에 문장이 없는 단어를 위한 것
//
// 예문은 원래 교재에서 찾아온다(example.ts). 그게 맞다 — 선생님이 가르친
// 문장이라야 수업과 앱이 같은 말을 한다. 하지만 78개 중 9개는 교재에 그
// 단어가 들어간 문장이 아예 없었다. 인사말처럼 단어 하나로 끝나는 것들이다.
//
// 그 9개만 여기에 손으로 적었다. **지어낸 것이 아니라 확인한 것**이지만,
// 교재에서 온 문장과는 구분해서 표시한다 — 수업에서 안 배운 문장을
// 배운 것처럼 보이게 하면 안 된다.
//
// 새 교재를 올리면 거기서 찾은 문장이 우선이다. 이 표는 빈 자리를 메울
// 뿐이고, 교재가 채워지면 저절로 안 쓰이게 된다.
// ─────────────────────────────────────────────────────────

export interface Phrase {
  text: string
  reading: string
  meaning: string
}

/**
 * 단어 그대로를 열쇠로 쓴다. id 를 쓰면 교재를 갈아끼울 때 안 맞는데,
 * `你好` 는 어느 교재에서나 `你好` 다.
 */
export const PHRASES: Record<string, Phrase> = {
  你好: { text: '老师，你好！', reading: 'lǎoshī, nǐ hǎo!', meaning: '선생님, 안녕하세요!' },
  您好: { text: '您好，请进。', reading: 'nín hǎo, qǐng jìn.', meaning: '안녕하세요, 들어오세요.' },
  再见: { text: '老师，再见！', reading: 'lǎoshī, zàijiàn!', meaning: '선생님, 안녕히 계세요!' },
  爸爸: { text: '这是我爸爸。', reading: 'zhè shì wǒ bàba.', meaning: '이분은 저희 아빠예요.' },
  姐姐: { text: '我姐姐是老师。', reading: 'wǒ jiějie shì lǎoshī.', meaning: '우리 언니는 선생님이에요.' },
  你好吗: { text: '你好吗？我很好。', reading: 'nǐ hǎo ma? wǒ hěn hǎo.', meaning: '잘 지내요? 잘 지내요.' },
  还可以: { text: '你好吗？还可以。', reading: 'nǐ hǎo ma? hái kěyǐ.', meaning: '잘 지내요? 그럭저럭요.' },
  写: { text: '请写你的名字。', reading: 'qǐng xiě nǐ de míngzi.', meaning: '이름을 써 주세요.' },
  水: { text: '我要一杯水。', reading: 'wǒ yào yì bēi shuǐ.', meaning: '물 한 잔 주세요.' },
}

export function phraseOf(word: string): Phrase | null {
  return PHRASES[word] ?? null
}
