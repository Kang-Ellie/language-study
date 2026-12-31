import { TONE_LABEL, isHanzi, tonesOf, type Tone } from '../../lib/pinyin'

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

  // 문장부호를 건너뛰며 한자에만 성조를 붙인다
  let i = 0
  return (
    <span className={`${className ?? ''} tt-toned`}>
      {[...text].map((ch, idx) => {
        if (!isHanzi(ch)) return <span key={idx} className="tt-punct">{ch}</span>
        const t = tones[i++] as Tone
        return (
          <span key={idx} className="tt-cell">
            <i className={`tone t${t}`} aria-hidden="true" />
            <span className="sr-only">{TONE_LABEL[t]}</span>
            <span className={textClass}>{ch}</span>
          </span>
        )
      })}
    </span>
  )
}
