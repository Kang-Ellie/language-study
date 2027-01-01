import { useState } from 'react'
import type { Member } from '../../lib/auth'
import type { Unit } from '../../types'
import { backend } from '../../lib/remote/client'
import { dropOwner, ownersOf, setOwner, type BookOwner } from '../../lib/remote/assigns'

interface Props {
  books: Unit[]
  members: Member[]
  owners: BookOwner[]
  onChange: () => void
  toast: (m: string) => void
}

/**
 * 책마다 담당자를 세우는 화면 — 방장만.
 *
 * 방 전체 권한과 **따로** 두는 이유: 셋이 스터디를 나눠 맡는데, 책 A 를
 * 올리려고 방 관리 권한까지 받아야 한다면 실수로 남의 스터디를 건드리게
 * 된다. 영아가 책 A, 다른 멤버가 책 B 를 맡는 게 이 앱의 실제 운영이다.
 *
 * 한 책에 여럿을 세울 수 있다. 담당자가 여행을 가는 주에 아무도 못 올리면
 * 그 주 스터디가 통째로 빈다.
 */
export default function OwnerPicker({ books, members, owners, onChange, toast }: Props) {
  const [busy, setBusy] = useState('')

  async function toggle(bookId: string, userId: string, on: boolean) {
    if (!backend) return toast('서버에 연결되어 있지 않아요')
    setBusy(`${bookId}|${userId}`)
    try {
      if (on) await setOwner(backend, bookId, userId)
      else await dropOwner(backend, bookId, userId)
      onChange()
    } catch (e) {
      toast(e instanceof Error ? e.message : '바꾸지 못했어요')
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="card">
      <h2>책별 담당자</h2>
      <p className="hint">
        담당자만 그 책의 이번 주 사진·선생님 녹음·본문을 올릴 수 있어요. 방장은 언제나 올릴 수
        있어요.
      </p>
      {books.map((b) => {
        const mine = ownersOf(owners, b.id)
        return (
          <div key={b.id} className="owner-row">
            <b>{b.title}</b>
            <div className="owner-chips">
              {members.map((m) => {
                const on = mine.includes(m.id)
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`chip ${on ? 'on' : ''}`}
                    aria-pressed={on}
                    disabled={busy === `${b.id}|${m.id}`}
                    onClick={() => void toggle(b.id, m.id, !on)}
                  >
                    {m.name}
                  </button>
                )
              })}
            </div>
            {mine.length === 0 && <span className="owner-none">담당자 없음 — 방장이 올려요</span>}
          </div>
        )
      })}
    </section>
  )
}
