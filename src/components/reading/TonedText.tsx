import { TONE_LABEL, isHanzi, sandhiLabel, sandhiOf, tonesOf, type Tone } from '../../lib/pinyin'

/** 본문 위에 뭘 띄워 둘지. 종이책에 연필로 적어 둔 정도를 고르는 것과 같다. */
export type Hint = 'tone' | 'pinyin' | 'off'

export const HINTS: { value: Hint; label: string }[] = [
  { value: 'tone', label: '성조만' },
  { value: 'pinyin', label: '병음' },
  { value: 'off', label: '숨기기' },
]

interface Props {
  text: string
  reading?: string
  hint: Hint
  className?: string
  /** 화면마다 글자 크기가 다르다. 쓰던 클래스를 그대로 넘겨 쓴다 */
  readingClass?: string
  textClass?: string
  /** 성조만 모드에서 실제 발음이 달라지는 단어에 꼬리표를 붙일지 */
  showSandhi?: boolean
}

/**
 * 한자 위에 성조를 **그려서** 올린다.
 *
 * ˉ ˊ ˇ ˋ 글자를 쓰지 않는 이유: 그 글자들은 폭이 제각각이고 한자와 폰트가
 * 달라서, 위에 얹으면 글자가 좌우로 밀린다. 한 줄에 여러 개가 들어가면 본문이
 * 들쭉날쭉해진다. CSS 로 그리면 절대 위치라 자리를 차지하지 않아서 한자는
 * 원래 자리에 그대로 있는다.
 *
 * 성조를 못 알아내면 아무것도 안 그린다. 틀린 성조를 보여 주면 그대로 외운다.
 */
export default function TonedText({
  text,
  reading,
  hint,
  className,
  readingClass = 'tt-reading',
  textClass = 'tt-hanzi',
  showSandhi = true,
}: Props) {
  if (hint === 'pinyin') {
    return (
      <span className={className}>
        {reading && <span className={readingClass}>{reading}</span>}
        <span className={textClass}>{text}</span>
      </span>
    )
  }

  if (hint === 'off') {
    return (
      <span className={className}>
        <span className={textClass}>{text}</span>
      </span>
    )
  }

  const tones = tonesOf(text, reading)
  if (!tones) {
    return (
      <span className={className}>
        <span className={textClass}>{text}</span>
      </span>
    )
  }

  // 적힌 성조와 실제로 내는 소리가 다른 자리가 있으면 작게 덧붙인다.
  // 위에 그리는 획은 **적힌 대로** 둔다 — 교재와 눈으로 맞춰 봐야 하기 때문이다.
  const sandhi = showSandhi ? sandhiOf(text, reading) : null

  // 문장부호를 건너뛰며 한자에만 성조를 붙인다
  let i = 0
  return (
    <span className={`${className ?? ''} tt-toned`}>
      {[...text].map((ch, idx) => {
        if (!isHanzi(ch)) return <span key={idx} className="tt-punct">{ch}</span>
        const at = i++
        const t = tones[at] as Tone
        return (
          <span key={idx} className={`tt-cell${sandhi?.changed[at] ? ' shifts' : ''}`}>
            <i className={`tone t${t}`} aria-hidden="true" />
            <span className="sr-only">{TONE_LABEL[t]}</span>
            <span className={textClass}>{ch}</span>
          </span>
        )
      })}
      {sandhi && (
        <span className="tt-sandhi">
          {sandhiLabel(sandhi)}
          <span className="sr-only">
            로 읽어요. 적힌 성조와 실제 발음이 다른 단어예요.
          </span>
        </span>
      )}
    </span>
  )
}
