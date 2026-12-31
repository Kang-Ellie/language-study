import { HINTS, type Hint } from './TonedText'

interface Props {
  value: Hint
  onChange: (h: Hint) => void
}

/**
 * 본문 위 공통 힌트 토글. 한 화면에 하나만 두고 본문 전체가 따른다.
 *
 * 줄마다 따로 켜게 하지 않는 이유: 읽는 중에 줄마다 버튼을 누르면 읽기가
 * 끊긴다. 종이책에 병음을 적어 둘지 말지는 책 단위로 정하는 일이다.
 */
export default function HintToggle({ value, onChange }: Props) {
  return (
    <div className="hint-toggle" role="group" aria-label="본문 힌트">
      {HINTS.map((h) => (
        <button
          key={h.value}
          type="button"
          aria-pressed={value === h.value}
          onClick={() => onChange(h.value)}
        >
          {h.label}
        </button>
      ))}
    </div>
  )
}
