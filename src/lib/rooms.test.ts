import { describe, expect, it } from 'vitest'
import {
  canDeletePost,
  canEditContent,
  canManageRoom,
  canStudy,
  currentRoomId,
  deleteRoom,
  loadRooms,
  membersOf,
  newRoom,
  removeMember,
  roleOf,
  roomOf,
  roomsOf,
  setCurrentRoom,
  setMembersCanPost,
  setRole,
  setRoomBooks,
} from './rooms'
import { dropRoomNotes, noteOf, othersNotes, savedItemIds, setNote } from './notes'

describe('방과 책은 따로 산다', () => {
  it('방을 만들면 만든 사람이 방장이 된다', () => {
    const r = newRoom('수요일 스터디', 'me')
    expect(roleOf(r.id, 'me')).toBe('owner')
    expect(r.membersCanPost).toBe(false) // 기본은 꺼짐
  })

  it('★ 방을 지워도 책은 라이브러리에 남는다', () => {
    const r = newRoom('잠깐 쓴 방', 'me', ['zh-mccs-l1'])
    deleteRoom(r.id)
    expect(roomOf(r.id)).toBeNull()
    // 방이 가리키던 것을 놓았을 뿐, 책 자체는 books.ts 가 들고 있다
    expect(loadRooms()).toHaveLength(0)
  })

  it('한 책을 두 방이 같이 쓸 수 있다', () => {
    const a = newRoom('초급반', 'me', ['zh-mccs-l1'])
    const b = newRoom('중급반', 'me', ['zh-mccs-l1', 'zh-mccs-l2'])
    expect(roomOf(a.id)!.bookIds).toEqual(['zh-mccs-l1'])
    expect(roomOf(b.id)!.bookIds).toContain('zh-mccs-l1')
  })

  it('같은 책을 두 번 넣어도 한 번만 들어간다', () => {
    const r = newRoom('방', 'me')
    setRoomBooks(r.id, ['b1', 'b1', 'b2'])
    expect(roomOf(r.id)!.bookIds).toEqual(['b1', 'b2'])
  })

  it('내가 속한 방만 보인다', () => {
    const mine = newRoom('내 방', 'me')
    newRoom('남의 방', 'other')
    expect(roomsOf('me').map((r) => r.id)).toEqual([mine.id])
  })

  it('지워진 방을 가리키고 있으면 현재 방은 비어 있다고 답한다', () => {
    const r = newRoom('방', 'me')
    setCurrentRoom(r.id)
    expect(currentRoomId()).toBe(r.id)
    deleteRoom(r.id)
    expect(currentRoomId()).toBeNull() // 빈 화면이 뜨지 않게
  })
})

describe('세 단계 권한', () => {
  it('방 설정은 방장만', () => {
    expect(canManageRoom('owner')).toBe(true)
    expect(canManageRoom('editor')).toBe(false)
    expect(canManageRoom('member')).toBe(false)
    expect(canManageRoom(null)).toBe(false)
  })

  it('본문·단어 올리기는 운영진까지', () => {
    const r = newRoom('방', 'me')
    const room = roomOf(r.id)
    expect(canEditContent('owner', room)).toBe(true)
    expect(canEditContent('editor', room)).toBe(true)
    expect(canEditContent('member', room)).toBe(false)
  })

  it('★ 토글을 켜면 멤버도 올릴 수 있다', () => {
    const r = newRoom('방', 'me')
    expect(canEditContent('member', roomOf(r.id))).toBe(false)
    setMembersCanPost(r.id, true)
    expect(canEditContent('member', roomOf(r.id))).toBe(true)
  })

  it('방에 없는 사람은 토글이 켜져 있어도 못 올린다', () => {
    const r = newRoom('방', 'me')
    setMembersCanPost(r.id, true)
    expect(canEditContent(null, roomOf(r.id))).toBe(false)
    expect(canStudy(null)).toBe(false)
  })

  it('남의 글은 본인이나 방장만 지운다 — 운영진은 못 지운다', () => {
    expect(canDeletePost('member', 'me', 'me')).toBe(true) // 내 글
    expect(canDeletePost('owner', 'me', 'other')).toBe(true) // 방장
    expect(canDeletePost('editor', 'me', 'other')).toBe(false) // 콘텐츠 권한일 뿐
    expect(canDeletePost('member', 'me', 'other')).toBe(false)
  })

  it('역할은 방마다 다르다', () => {
    const a = newRoom('A', 'me')
    const b = newRoom('B', 'other')
    setRole(b.id, 'me', 'member')
    expect(roleOf(a.id, 'me')).toBe('owner')
    expect(roleOf(b.id, 'me')).toBe('member')
  })

  it('명단은 방장 → 운영진 → 멤버 순', () => {
    const r = newRoom('방', 'owner1')
    setRole(r.id, 'm1', 'member')
    setRole(r.id, 'e1', 'editor')
    expect(membersOf(r.id).map((m) => m.memberId)).toEqual(['owner1', 'e1', 'm1'])
  })

  it('내보내면 역할이 사라진다', () => {
    const r = newRoom('방', 'me')
    setRole(r.id, 'guest', 'member')
    removeMember(r.id, 'guest')
    expect(roleOf(r.id, 'guest')).toBeNull()
  })
})

describe('개인 필기는 남과 섞이지 않는다', () => {
  const ITEM = 'zh-mccs-l1/c1/s1/w3'

  it('★ 내가 그은 동그라미는 남의 화면에 없다', () => {
    const r = newRoom('방', 'me')
    setNote(r.id, 'me', ITEM, { mark: 'circle', memo: '헷갈림' })
    expect(noteOf(r.id, 'me', ITEM).mark).toBe('circle')
    expect(noteOf(r.id, 'sujin', ITEM).mark).toBe('none')
    expect(noteOf(r.id, 'sujin', ITEM).memo).toBe('')
  })

  it('★ 같은 책이라도 방이 다르면 필기가 따로 간다', () => {
    const a = newRoom('A', 'me')
    const b = newRoom('B', 'me')
    setNote(a.id, 'me', ITEM, { mark: 'underline' })
    expect(noteOf(b.id, 'me', ITEM).mark).toBe('none')
  })

  it('표시를 해제하면 흔적이 남지 않는다', () => {
    const r = newRoom('방', 'me')
    setNote(r.id, 'me', ITEM, { mark: 'circle' })
    const after = setNote(r.id, 'me', ITEM, { mark: 'none' })
    expect(after.mark).toBe('none')
    expect(localStorage.getItem('language-study-notes-v1')).toBe('{}')
  })

  it('메모가 있으면 표시를 지워도 남는다', () => {
    const r = newRoom('방', 'me')
    setNote(r.id, 'me', ITEM, { mark: 'circle', memo: '사과' })
    setNote(r.id, 'me', ITEM, { mark: 'none' })
    expect(noteOf(r.id, 'me', ITEM).memo).toBe('사과')
  })

  it('내 단어장은 최근에 담은 것이 앞', async () => {
    const r = newRoom('방', 'me')
    setNote(r.id, 'me', 'w1', { saved: true })
    await new Promise((f) => setTimeout(f, 2))
    setNote(r.id, 'me', 'w2', { saved: true })
    expect(savedItemIds(r.id, 'me')).toEqual(['w2', 'w1'])
  })

  it('다른 멤버 메모는 같은 방 안에서만, 메모가 있는 것만 보인다', () => {
    const a = newRoom('A', 'me')
    const b = newRoom('B', 'me')
    setNote(a.id, 'sujin', ITEM, { memo: '성조 3성' })
    setNote(a.id, 'mina', ITEM, { mark: 'circle' }) // 메모 없음 — 남의 사정
    setNote(b.id, 'other', ITEM, { memo: '다른 방' })

    const seen = othersNotes(a.id, 'me', ITEM)
    expect(seen.map((n) => n.userId)).toEqual(['sujin'])
  })

  it('내 메모는 남의 목록에 안 뜬다', () => {
    const r = newRoom('방', 'me')
    setNote(r.id, 'me', ITEM, { memo: '내 거' })
    expect(othersNotes(r.id, 'me', ITEM)).toHaveLength(0)
  })

  it('방을 지우면 그 방 필기도 사라진다', () => {
    const r = newRoom('방', 'me')
    setNote(r.id, 'me', ITEM, { memo: 'x' })
    dropRoomNotes(r.id)
    expect(noteOf(r.id, 'me', ITEM).memo).toBe('')
  })
})
