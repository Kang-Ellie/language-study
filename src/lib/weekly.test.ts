import { beforeEach, describe, expect, it } from 'vitest'
import { isWeekend, shakyOf, weekDates, weekReview } from './weekly'
import { WRITTEN_KEY, markWritten, markWrittenAll, writtenIds, writtenInDates } from './written'
import { DONE_KEY, toggleDone } from './done'
import { defaults, type AppState } from './storage'
import type { Unit } from '../types'

const BOOK: Unit = {
  id: 'b1',
  lang: 'zh',
  title: '교재',
  emoji: '📘',
  track: 'foundation',
  lessons: [
    {
      id: 'b1/c1',
      order: 1,
      title: '1과',
      sections: [
        {
          id: 'b1/c1/s1',
          order: 1,
          title: '단어',
          words: [
            { id: 'b1/c1/s1/w1', text: '你好', reading: 'nǐ hǎo', meaning: '안녕' },
            { id: 'b1/c1/s1/w2', text: '谢谢', reading: 'xièxie', meaning: '고마워' },
            { id: 'b1/c1/s1/w3', text: '再见', reading: 'zàijiàn', meaning: '안녕히' },
          ],
          passages: [],
          grammar: [],
        },
      ],
    },
  ],
} as unknown as Unit

beforeEach(() => {
  localStorage.removeItem(WRITTEN_KEY)
  localStorage.removeItem(DONE_KEY)
})

describe('주말 판정', () => {
  it('토·일만 주말', () => {
    expect(isWeekend(new Date('2026-05-09T12:00:00'))).toBe(true) // 토
    expect(isWeekend(new Date('2026-05-10T12:00:00'))).toBe(true) // 일
    expect(isWeekend(new Date('2026-05-08T12:00:00'))).toBe(false) // 금
    expect(isWeekend(new Date('2026-05-04T12:00:00'))).toBe(false) // 월
  })
})

describe('이번 주 날짜', () => {
  it('월요일에는 하루', () => {
    expect(weekDates(new Date('2026-05-04T12:00:00'))).toEqual(['2026-05-04'])
  })

  it('금요일에는 월~금 닷새', () => {
    expect(weekDates(new Date('2026-05-08T12:00:00'))).toEqual([
      '2026-05-04',
      '2026-05-05',
      '2026-05-06',
      '2026-05-07',
      '2026-05-08',
    ])
  })

  it('일요일에는 그 주 월요일부터 이레 — 다음 주로 넘어가지 않는다', () => {
    const d = weekDates(new Date('2026-05-10T12:00:00'))
    expect(d[0]).toBe('2026-05-04')
    expect(d).toHaveLength(7)
  })
})

describe('쓰기 기록', () => {
  it('쓴 단어를 남긴다', () => {
    markWritten('u1', 'w1', '2026-05-05')
    expect(writtenIds('u1', '2026-05-05')).toEqual(['w1'])
  })

  it('같은 날 같은 단어는 한 번만', () => {
    markWritten('u1', 'w1', '2026-05-05')
    markWritten('u1', 'w1', '2026-05-05')
    expect(writtenIds('u1', '2026-05-05')).toEqual(['w1'])
  })

  it('사람끼리 섞이지 않는다', () => {
    markWritten('u1', 'w1', '2026-05-05')
    expect(writtenIds('u2', '2026-05-05')).toEqual([])
  })

  it('날짜 여럿을 합쳐 읽는다 — 겹치는 단어는 하나로', () => {
    markWrittenAll('u1', ['w1', 'w2'], '2026-05-05')
    markWrittenAll('u1', ['w2', 'w3'], '2026-05-06')
    expect(writtenInDates('u1', ['2026-05-05', '2026-05-06']).sort()).toEqual(['w1', 'w2', 'w3'])
  })
})

describe('주말 복습 묶음', () => {
  function stateWith(srs: AppState['srs']): AppState {
    return { ...defaults(), srs }
  }

  it('퀴즈 오답을 모은다', () => {
    const st = stateWith({
      'b1/c1/s1/w1': { level: 1, next: '2026-05-06', seen: 2, wrong: 1, lastWrong: '2026-05-05' },
    })
    const out = weekReview(st, [BOOK], 'r1', 'u1', new Date('2026-05-09T12:00:00'))
    expect(out.map((w) => w.item.text)).toEqual(['你好'])
    expect(out[0].why).toBe('wrong')
  })

  it('지난주 오답은 안 센다 — 이번 주 복습이다', () => {
    const st = stateWith({
      'b1/c1/s1/w1': { level: 1, next: '2026-05-06', seen: 2, wrong: 1, lastWrong: '2026-04-28' },
    })
    expect(weekReview(st, [BOOK], 'r1', 'u1', new Date('2026-05-09T12:00:00'))).toEqual([])
  })

  it('쓰기 연습한 단어를 모은다', () => {
    markWritten('u1', 'b1/c1/s1/w2', '2026-05-06')
    const out = weekReview(defaults(), [BOOK], 'r1', 'u1', new Date('2026-05-09T12:00:00'))
    expect(out.map((w) => w.item.text)).toEqual(['谢谢'])
    expect(out[0].why).toBe('written')
  })

  it('오늘 치로 끝낸 단어도 모은다', () => {
    toggleDone('r1', 'u1', 'b1/c1/s1/w3', '2026-05-07')
    const out = weekReview(defaults(), [BOOK], 'r1', 'u1', new Date('2026-05-09T12:00:00'))
    expect(out.map((w) => w.item.text)).toEqual(['再见'])
    expect(out[0].why).toBe('done')
  })

  it('틀린 것이 맨 위 — 시간이 없으면 위에서 몇 개만 하게 된다', () => {
    toggleDone('r1', 'u1', 'b1/c1/s1/w3', '2026-05-07')
    markWritten('u1', 'b1/c1/s1/w2', '2026-05-06')
    const st = stateWith({
      'b1/c1/s1/w1': { level: 1, next: '2026-05-06', seen: 2, wrong: 1, lastWrong: '2026-05-05' },
    })
    const out = weekReview(st, [BOOK], 'r1', 'u1', new Date('2026-05-09T12:00:00'))
    expect(out.map((w) => w.why)).toEqual(['wrong', 'written', 'done'])
  })

  it('한 단어가 여러 이유에 걸려도 한 번만 — N개가 거짓말이 되면 안 된다', () => {
    toggleDone('r1', 'u1', 'b1/c1/s1/w1', '2026-05-07')
    markWritten('u1', 'b1/c1/s1/w1', '2026-05-06')
    const st = stateWith({
      'b1/c1/s1/w1': { level: 1, next: '2026-05-06', seen: 2, wrong: 1, lastWrong: '2026-05-05' },
    })
    const out = weekReview(st, [BOOK], 'r1', 'u1', new Date('2026-05-09T12:00:00'))
    expect(out).toHaveLength(1)
    expect(out[0].why).toBe('wrong') // 가장 무거운 이유가 남는다
  })

  it('교재에 없는 단어는 버린다 — 지운 교재의 기록이 남아 있을 수 있다', () => {
    const st = stateWith({
      '없는/단어': { level: 1, next: '2026-05-06', seen: 1, wrong: 1, lastWrong: '2026-05-05' },
    })
    expect(weekReview(st, [BOOK], 'r1', 'u1', new Date('2026-05-09T12:00:00'))).toEqual([])
  })

  it('아무것도 안 했으면 빈 목록', () => {
    expect(weekReview(defaults(), [BOOK], 'r1', 'u1', new Date('2026-05-09T12:00:00'))).toEqual([])
  })

  it('헷갈린 것만 따로 — 쓰기 연습으로 넘길 목록', () => {
    toggleDone('r1', 'u1', 'b1/c1/s1/w3', '2026-05-07')
    markWritten('u1', 'b1/c1/s1/w2', '2026-05-06')
    const st = stateWith({
      'b1/c1/s1/w1': { level: 1, next: '2026-05-06', seen: 2, wrong: 1, lastWrong: '2026-05-05' },
    })
    const out = weekReview(st, [BOOK], 'r1', 'u1', new Date('2026-05-09T12:00:00'))
    // 끝낸 것(done)은 빠진다 — 이미 아는 걸 또 쓰게 하면 연습이 벌이 된다
    expect(shakyOf(out).map((i) => i.text)).toEqual(['你好', '谢谢'])
  })
})
