import { GRADES, type Grade } from '../../lib/srs'

interface Props {
  onGrade: (g: Grade) => void
  /** 방금 고른 칸 — 눌린 게 보여야 두 번 누르지 않는다 */
  picked?: Grade | null
  title?: string
}

/**
 * `몰라요 · 헷갈려요 · 알아요 · 완벽` 네 칸.
 *
 * 기계 채점과 **따로** 두는 이유: 4지선다는 찍어서 맞고, 타이핑은 알면서
 * 오타로 틀린다. 본인이 "이건 안다" 고 말하는 쪽이 더 정확할 때가 많다.
 *
 * 날짜를 버튼에 같이 적어 둔다. 언제 다시 볼지 모르고 누르는 것과 알고 누르는
 * 것은 다른 선택이고, 알고 누르면 과장해서 `완벽` 을 고르는 일이 준다.
 */
export default function GradeBar({ onGrade, picked, title = '다음에 언제 볼까요?' }: Props) {
  return (
    <div className="gradebar">
      <p className="grade-title">{title}</p>
      <div className="grade-row">
        {GRADES.map((g) => (
          <button
            key={g.value}
            type="button"
            className={`grade g-${g.value} ${picked === g.value ? 'on' : ''}`}
            onClick={() => onGrade(g.value)}
          >
            <span className="grade-label">{g.label}</span>
            <span className="grade-days">{g.days}일 뒤</span>
          </button>
        ))}
      </div>
    </div>
  )
}
