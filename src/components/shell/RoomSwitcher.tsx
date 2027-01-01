import { useState } from 'react'
import type { Unit } from '../../types'
import type { Role, Room } from '../../lib/rooms'
import { ROLE_LABEL } from '../../lib/rooms'

interface Props {
  rooms: Room[]
  room: Room | null
  role: Role | null
  books: Unit[]
  bookId: string | null
  onRoom: (id: string) => void
  onBook: (id: string) => void
  onNewRoom: () => void
}

const CARET = (
  <svg width="9" height="6" viewBox="0 0 9 6" aria-hidden="true">
    <path d="M1 1.2 4.5 4.6 8 1.2" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/**
 * 지금 어느 방의 어느 책을 보고 있는지. 헤더 바로 아래 한 줄.
 *
 * 둘을 한 줄에 두는 이유: 방과 책은 따로 고르는 것이지만 **같이 읽어야**
 * 뜻이 통한다. "수요일 스터디 / 기초회화"는 한눈에 들어오는데, 떨어뜨려 놓으면
 * 지금 올리는 단어가 어느 방으로 가는지 헷갈린다.
 */
export default function RoomSwitcher({ rooms, room, role, books, bookId, onRoom, onBook, onNewRoom }: Props) {
  const [open, setOpen] = useState<'room' | 'book' | null>(null)
  const book = books.find((b) => b.id === bookId) ?? null

  return (
    <>
      <div className="switch-row">
        <button type="button" className="switch-chip" onClick={() => setOpen('room')}>
          <span className="switch-kind">방</span>
          <span className="switch-name">{room?.name ?? '방 없음'}</span>
          {CARET}
        </button>
        <span className="switch-sep" aria-hidden="true" />
        <button
          type="button"
          className="switch-chip"
          onClick={() => setOpen('book')}
          disabled={books.length === 0}
        >
          <span className="switch-kind">책</span>
          <span className="switch-name">{book?.title ?? '책 없음'}</span>
          {books.length > 0 && CARET}
        </button>
      </div>

      {open && (
        <div className="sheet-wrap" role="dialog" aria-label={open === 'room' ? '스터디 방 고르기' : '책 고르기'}>
          {/* 바깥을 눌러도 닫히지만 보조기기에는 읽히지 않는다 — 읽히면 `닫기`
              버튼이 두 개가 되고, 둘 중 뭐가 뭔지 알 길이 없다. 진짜 닫기
              버튼은 아래 손잡이 하나다 */}
          <div className="sheet-scrim" aria-hidden="true" onClick={() => setOpen(null)} />
          <div className="sheet">
            <button type="button" className="sheet-grip" aria-label="닫기" onClick={() => setOpen(null)} />
            <div className="sheet-label">{open === 'room' ? '스터디 방' : '이 방의 책'}</div>

            {open === 'room' &&
              rooms.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="pick-row"
                  aria-pressed={r.id === room?.id}
                  onClick={() => {
                    onRoom(r.id)
                    setOpen(null)
                  }}
                >
                  <span className="pick-name">{r.name}</span>
                  <span className="pick-sub">
                    책 {r.bookIds.length}권{r.id === room?.id && role ? ` · ${ROLE_LABEL[role]}` : ''}
                  </span>
                </button>
              ))}

            {open === 'book' &&
              (books.length === 0 ? (
                <p className="hint">이 방에 아직 책이 없어요.</p>
              ) : (
                books.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className="pick-row"
                    aria-pressed={b.id === bookId}
                    onClick={() => {
                      onBook(b.id)
                      setOpen(null)
                    }}
                  >
                    <span className="pick-name">{b.title}</span>
                    {b.sourceTitle && <span className="pick-sub">{b.sourceTitle}</span>}
                  </button>
                ))
              ))}

            {open === 'room' && (
              <button
                type="button"
                className="btn ghost wide"
                onClick={() => {
                  setOpen(null)
                  onNewRoom()
                }}
              >
                + 새 스터디 방
              </button>
            )}
          </div>
        </div>
      )}
    </>
  )
}
