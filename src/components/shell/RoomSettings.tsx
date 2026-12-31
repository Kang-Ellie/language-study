import { useState } from 'react'
import type { Unit } from '../../types'
import type { Member } from '../../lib/auth'
import {
  ROLE_LABEL,
  canManageRoom,
  deleteRoom,
  membersOf,
  removeMember,
  setMembersCanPost,
  setRole,
  setRoomBooks,
  type Role,
  type Room,
} from '../../lib/rooms'
import { dropRoomNotes } from '../../lib/notes'

interface Props {
  room: Room
  role: Role | null
  viewerId: string
  members: Member[]
  library: Unit[]
  onChange: () => void
  toast: (m: string) => void
}

const ROLES: Role[] = ['owner', 'editor', 'member']

/**
 * 방 설정. 방장만 본다.
 *
 * 멤버에게 이 카드를 아예 숨기는 이유: 눌러도 안 되는 버튼을 보여 주는 건
 * 권한을 알려 주는 게 아니라 앱이 고장 난 것처럼 느끼게 한다. 할 수 있는 일만
 * 보이는 쪽이 낫다.
 */
export default function RoomSettings({ room, role, viewerId, members, library, onChange, toast }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  if (!canManageRoom(role)) return null

  const roster = membersOf(room.id)
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? id

  function change(memberId: string, next: Role) {
    // 방장이 자기를 강등하면 아무도 설정을 못 바꾼다. 다른 방장이 있을 때만 허용한다.
    if (memberId === viewerId && next !== 'owner') {
      const owners = roster.filter((m) => m.role === 'owner').length
      if (owners <= 1) {
        toast('방장이 한 명뿐이라 바꿀 수 없어요. 먼저 다른 방장을 세워 주세요.')
        return
      }
    }
    setRole(room.id, memberId, next)
    onChange()
  }

  function toggleBook(id: string) {
    const next = room.bookIds.includes(id)
      ? room.bookIds.filter((x) => x !== id)
      : [...room.bookIds, id]
    setRoomBooks(room.id, next)
    onChange()
  }

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>방 설정</h2>
          <span className="count-chip">{room.name}</span>
        </div>

        <label className="row-toggle">
          <input
            type="checkbox"
            checked={room.membersCanPost}
            onChange={(e) => {
              setMembersCanPost(room.id, e.target.checked)
              onChange()
            }}
          />
          <span>멤버도 단어·본문 직접 올리기 허용</span>
        </label>
        <p className="hint">
          꺼 두면 방장과 운영진만 올려요. 켜면 멤버도 올릴 수 있어요.
        </p>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>멤버와 역할</h2>
          <span className="count-chip">{roster.length}명</span>
        </div>
        {roster.map((m) => (
          <div className="role-row" key={m.memberId}>
            <span className="member-name">
              {nameOf(m.memberId)}
              {m.memberId === viewerId && <span className="who-tag">나</span>}
            </span>
            <div className="role-pick" role="group" aria-label={`${nameOf(m.memberId)} 역할`}>
              {ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={m.role === r}
                  onClick={() => change(m.memberId, r)}
                >
                  {ROLE_LABEL[r]}
                </button>
              ))}
            </div>
            {m.memberId !== viewerId && (
              <button
                type="button"
                className="linkish small"
                onClick={() => {
                  removeMember(room.id, m.memberId)
                  onChange()
                  toast(`${nameOf(m.memberId)} 을 내보냈어요`)
                }}
              >
                내보내기
              </button>
            )}
          </div>
        ))}
        <p className="hint">
          방장은 방 설정과 역할을, 운영진은 본문·단어 올리기를, 멤버는 학습과 개인 필기를 할 수 있어요.
        </p>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>이 방의 책</h2>
          <span className="count-chip">{room.bookIds.length}권</span>
        </div>
        {library.length === 0 ? (
          <p className="hint">아직 책이 없어요.</p>
        ) : (
          library.map((b) => (
            <button
              key={b.id}
              type="button"
              className="pick-row"
              aria-pressed={room.bookIds.includes(b.id)}
              onClick={() => toggleBook(b.id)}
            >
              <span className="pick-name">{b.title}</span>
              {b.sourceTitle && <span className="pick-sub">{b.sourceTitle}</span>}
            </button>
          ))
        )}
        <p className="hint">빼도 책은 지워지지 않아요. 이 방에서 안 쓸 뿐이에요.</p>
      </section>

      <section className="card danger-card">
        <div className="card-head">
          <h2>방 지우기</h2>
        </div>
        {confirmDelete ? (
          <>
            <p className="hint">
              <strong>{room.name}</strong> 의 멤버·역할·개인 필기가 사라져요. 책과 본문은 남아요.
            </p>
            <div className="sheet-actions">
              <button
                type="button"
                className="btn danger wide"
                onClick={() => {
                  dropRoomNotes(room.id)
                  deleteRoom(room.id)
                  onChange()
                  toast('방을 지웠어요')
                }}
              >
                정말 지우기
              </button>
              <button type="button" className="btn ghost wide" onClick={() => setConfirmDelete(false)}>
                그만두기
              </button>
            </div>
          </>
        ) : (
          <button type="button" className="btn ghost wide" onClick={() => setConfirmDelete(true)}>
            이 방 지우기
          </button>
        )}
      </section>
    </>
  )
}
