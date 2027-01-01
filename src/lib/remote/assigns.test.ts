import { describe, expect, it } from 'vitest'
import { fakeBackend } from './fake'
import {
  assignOfWeek,
  canUpload,
  fetchAssigns,
  latestAssign,
  mondayOf,
  ownersOf,
  saveAssign,
  type WeekAssign,
} from './assigns'

describe('주 시작 맞추기', () => {
  it('월요일은 그대로', () => {
    expect(mondayOf('2026-05-04')).toBe('2026-05-04') // 월
  })

  it('화~토는 그 주 월요일로 당긴다', () => {
    expect(mondayOf('2026-05-05')).toBe('2026-05-04') // 화
    expect(mondayOf('2026-05-09')).toBe('2026-05-04') // 토
  })

  it('일요일은 그 주의 끝이다 — 다음 주로 넘기지 않는다', () => {
    // 한국에서 일요일은 주의 마지막 날이다. 일요일에 복습하는 사람이
    // 다음 주 과제를 보게 되면 안 된다
    expect(mondayOf('2026-05-10')).toBe('2026-05-04')
  })

  it('달을 넘어가도 맞다', () => {
    expect(mondayOf('2026-06-02')).toBe('2026-06-01')
    expect(mondayOf('2026-03-01')).toBe('2026-02-23') // 일요일
  })
})

describe('담당자', () => {
  const owners = [
    { bookId: 'A', userId: '영아' },
    { bookId: 'B', userId: '멤버B' },
    { bookId: 'A', userId: '보조' },
  ]

  it('책마다 담당자를 센다', () => {
    expect(ownersOf(owners, 'A')).toEqual(['영아', '보조'])
    expect(ownersOf(owners, 'B')).toEqual(['멤버B'])
  })

  it('담당자만 그 책을 올린다', () => {
    expect(canUpload(owners, 'A', '영아', false)).toBe(true)
    expect(canUpload(owners, 'A', '멤버B', false)).toBe(false)
    expect(canUpload(owners, 'B', '멤버B', false)).toBe(true)
  })

  it('관리자는 늘 올릴 수 있다 — 담당자가 폰을 잃어버려도 멈추지 않게', () => {
    expect(canUpload(owners, 'B', '방장', true)).toBe(true)
  })

  it('담당자가 아무도 없으면 관리자가 맡는다', () => {
    expect(canUpload(owners, '새책', '방장', true)).toBe(true)
    expect(canUpload(owners, '새책', '아무나', false)).toBe(false)
  })
})

describe('과제 읽기', () => {
  const rows = [
    { id: '1', book_id: 'A', week: '2026-05-04', chapter: '3과', note: '복습 주간', passage: null, passage_reading: null, passage_translation: null, image_paths: ['u/1.jpg'], teacher_audio: 'u/a.webm', published_at: '2026-05-04T00:00:00Z', created_by: '영아' },
    { id: '2', book_id: 'A', week: '2026-04-27', chapter: '2과', note: null, passage: null, passage_reading: null, passage_translation: null, image_paths: [], teacher_audio: null, published_at: null, created_by: '영아' },
    { id: '3', book_id: 'B', week: '2026-05-04', chapter: '1과', note: null, passage: '你好。', passage_reading: null, passage_translation: null, image_paths: [], teacher_audio: null, published_at: '2026-05-04T00:00:00Z', created_by: '멤버B' },
  ]
  const be = fakeBackend({ where: async () => rows as never })

  it('서버 모양을 화면 모양으로 옮긴다', async () => {
    const list = await fetchAssigns(be)
    expect(list[0].bookId).toBe('A')
    expect(list[0].imagePaths).toEqual(['u/1.jpg'])
    expect(list[0].teacherAudio).toBe('u/a.webm')
    expect(list[0].published).toBe(true)
  })

  it('최신 주가 위로', async () => {
    const list = await fetchAssigns(be)
    expect(list.map((a) => a.week)[0]).toBe('2026-05-04')
    expect(list[list.length - 1].week).toBe('2026-04-27')
  })

  it('발행 안 된 것은 published=false 로 구분된다', async () => {
    const list = await fetchAssigns(be)
    expect(list.find((a) => a.id === '2')?.published).toBe(false)
  })

  it('책과 주로 하나를 고른다', async () => {
    const list = await fetchAssigns(be)
    expect(assignOfWeek(list, 'A', '2026-05-04')?.chapter).toBe('3과')
    expect(assignOfWeek(list, 'B', '2026-05-04')?.passage).toBe('你好。')
    expect(assignOfWeek(list, 'B', '2026-04-27')).toBeNull()
  })

  it('이번 주에 없으면 가장 최근 것', async () => {
    const list = await fetchAssigns(be)
    expect(latestAssign(list, 'A')?.week).toBe('2026-05-04')
    expect(latestAssign(list, '없는책')).toBeNull()
  })

  it('빈 칸은 undefined 로 — null 이 화면까지 새지 않게', async () => {
    const list = await fetchAssigns(be)
    const a = list.find((x) => x.id === '2') as WeekAssign
    expect(a.note).toBeUndefined()
    expect(a.teacherAudio).toBeUndefined()
    expect(a.imagePaths).toEqual([])
  })
})

describe('과제 저장', () => {
  it('어느 요일에 올려도 그 주 월요일로 저장된다', async () => {
    let sent: Record<string, unknown> = {}
    const be = fakeBackend({
      upsert: async (_t, rows) => {
        sent = (rows as Record<string, unknown>[])[0]
      },
    })
    await saveAssign(be, {
      bookId: 'A',
      week: '2026-05-07', // 목요일
      imagePaths: [],
      createdBy: '영아',
    })
    expect(sent.week).toBe('2026-05-04')
  })

  it('한 주에 하나 — 같은 주를 다시 올리면 덮어쓴다', async () => {
    let conflict: string | undefined
    const be = fakeBackend({
      upsert: async (_t, _r, c) => {
        conflict = c
      },
    })
    await saveAssign(be, { bookId: 'A', week: '2026-05-04', imagePaths: [], createdBy: '영아' })
    expect(conflict).toBe('book_id,week')
  })

  it('기본은 바로 발행', async () => {
    let sent: Record<string, unknown> = {}
    const be = fakeBackend({
      upsert: async (_t, rows) => {
        sent = (rows as Record<string, unknown>[])[0]
      },
    })
    await saveAssign(be, { bookId: 'A', week: '2026-05-04', imagePaths: [], createdBy: '영아' })
    expect(sent.published_at).not.toBeNull()
  })

  it('초안은 published_at 이 비어 있다 — 넣다 만 게 멤버에게 보이면 안 된다', async () => {
    let sent: Record<string, unknown> = {}
    const be = fakeBackend({
      upsert: async (_t, rows) => {
        sent = (rows as Record<string, unknown>[])[0]
      },
    })
    await saveAssign(be, {
      bookId: 'A',
      week: '2026-05-04',
      imagePaths: [],
      createdBy: '영아',
      draft: true,
    })
    expect(sent.published_at).toBeNull()
  })
})
