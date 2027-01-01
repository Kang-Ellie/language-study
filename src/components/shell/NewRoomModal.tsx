import { useState } from 'react'
import type { Unit } from '../../types'

interface Props {
  /** 라이브러리에 있는 책 전부 — 어느 방에 속해 있든 가져다 쓸 수 있다 */
  library: Unit[]
  onCreate: (name: string, bookIds: string[]) => void
  onClose: () => void
}

/**
 * 새 스터디 방 만들기.
 *
 * 책을 **고르게** 하지 새로 만들게 하지 않는다. 방을 열 때마다 본문과 녹음을
 * 다시 올려야 한다면 방을 나누는 의미가 없다. 하나도 안 고르고 만들어도 된다 —
 * 나중에 방 설정에서 더할 수 있고, 사람부터 모으는 경우가 많다.
 */
export default function NewRoomModal({ library, onCreate, onClose }: Props) {
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<string[]>([])

  function toggle(id: string) {
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  }

  return (
    <div className="sheet-wrap" role="dialog" aria-label="새 스터디 방">
      {/* 바깥을 눌러도 닫히지만 보조기기에는 읽히지 않는다 — 읽히면 `닫기`
              버튼이 두 개가 되고, 둘 중 뭐가 뭔지 알 길이 없다. 진짜 닫기
              버튼은 아래 손잡이 하나다 */}
          <div className="sheet-scrim" aria-hidden="true" onClick={onClose} />
      <div className="sheet">
        <button type="button" className="sheet-grip" aria-label="닫기" onClick={onClose} />
        <h2 className="sheet-h2">새 스터디 방</h2>

        <label className="field">
          <span>방 이름</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="수요일 회화반"
            autoFocus
          />
        </label>

        <div className="sheet-label">함께 쓸 책</div>
        {library.length === 0 ? (
          <p className="hint">아직 책이 없어요. 방을 만든 뒤에 올려도 돼요.</p>
        ) : (
          <div className="pick-list">
            {library.map((b) => (
              <button
                key={b.id}
                type="button"
                className="pick-row"
                aria-pressed={picked.includes(b.id)}
                onClick={() => toggle(b.id)}
              >
                <span className="pick-name">{b.title}</span>
                {b.sourceTitle && <span className="pick-sub">{b.sourceTitle}</span>}
              </button>
            ))}
          </div>
        )}
        <p className="hint">책은 여러 방이 같이 써요. 방을 지워도 책은 남아요.</p>

        <div className="sheet-actions">
          <button
            type="button"
            className="btn primary wide"
            disabled={!name.trim()}
            onClick={() => onCreate(name.trim(), picked)}
          >
            만들기
          </button>
        </div>
      </div>
    </div>
  )
}
