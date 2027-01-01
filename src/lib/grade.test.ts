import { describe, expect, it } from 'vitest'
import type { SrsEntry } from './storage'
import { today } from './storage'
import { GRADES, LONG_TERM_LEVEL, dueCount, gradeSrs } from './srs'

function daysFromToday(date: string): number {
  const a = new Date(today()).getTime()
  const b = new Date(date).getTime()
  return Math.round((b - a) / 86400000)
}

const empty: Record<string, SrsEntry> = {}

describe('4단계 직접 고르기', () => {
  it('고른 칸의 날짜로 바로 간다', () => {
    for (const g of GRADES) {
      const out = gradeSrs(empty, 'w1', g.value)
      expect(daysFromToday(out.w1.next), g.label).toBe(g.days)
    }
  })

  it('사용자가 정한 간격 그대로 — 1·3·7·30', () => {
    expect(GRADES.map((g) => g.days)).toEqual([1, 3, 7, 30])
  })

  it('레벨이 0이어도 완벽을 누르면 30일 뒤다', () => {
    // 칸으로 보내는 것이지 한 단계씩 올리는 게 아니다. 아니면 버튼이 무의미하다
    const out = gradeSrs(empty, 'w1', 'easy')
    expect(daysFromToday(out.w1.next)).toBe(30)
  })

  it('높은 레벨에서 몰라요를 누르면 내일로 떨어진다', () => {
    const high = { w1: { level: 5, next: '2030-01-01', seen: 9, wrong: 0 } }
    const out = gradeSrs(high, 'w1', 'again')
    expect(out.w1.level).toBe(1)
    expect(daysFromToday(out.w1.next)).toBe(1)
  })

  it('몰라요는 틀린 것으로 친다', () => {
    const out = gradeSrs(empty, 'w1', 'again')
    expect(out.w1.wrong).toBe(1)
    expect(out.w1.lastWrong).toBe(today())
  })

  it('맞힌 경우 틀린 기록을 새로 남기지 않는다', () => {
    const out = gradeSrs(empty, 'w1', 'good')
    expect(out.w1.wrong).toBe(0)
    expect(out.w1.lastWrong).toBeUndefined()
  })

  it('예전에 틀린 기록은 지우지 않는다', () => {
    const prev = { w1: { level: 1, next: today(), seen: 2, wrong: 1, lastWrong: '2026-01-05' } }
    expect(gradeSrs(prev, 'w1', 'good').w1.lastWrong).toBe('2026-01-05')
  })

  it('본 횟수가 쌓인다', () => {
    let s = gradeSrs(empty, 'w1', 'good')
    s = gradeSrs(s, 'w1', 'hard')
    expect(s.w1.seen).toBe(2)
  })

  it('다른 단어를 건드리지 않는다', () => {
    const prev = { w2: { level: 4, next: '2030-01-01', seen: 3, wrong: 0 } }
    const out = gradeSrs(prev, 'w1', 'good')
    expect(out.w2).toEqual(prev.w2)
  })

  it('알아요가 장기 기억 문턱이다', () => {
    const good = GRADES.find((g) => g.value === 'good')
    expect(good?.level).toBe(LONG_TERM_LEVEL)
    expect(good?.days).toBe(7)
    expect(GRADES.find((g) => g.value === 'hard')!.level).toBeLessThan(LONG_TERM_LEVEL)
  })
})

describe('복습 N개 세기', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

  it('기록이 없으면 0 — 새 단어는 복습이 아니다', () => {
    expect(dueCount({ srs: {} } as never, items)).toBe(0)
  })

  it('날짜가 된 것만 센다', () => {
    const state = {
      srs: {
        a: { level: 1, next: '2020-01-01', seen: 1, wrong: 0 },
        b: { level: 1, next: today(), seen: 1, wrong: 0 },
        c: { level: 1, next: '2099-01-01', seen: 1, wrong: 0 },
      },
    }
    expect(dueCount(state as never, items)).toBe(2)
  })

  it('목록에 없는 단어는 세지 않는다', () => {
    const state = { srs: { zzz: { level: 1, next: '2020-01-01', seen: 1, wrong: 0 } } }
    expect(dueCount(state as never, items)).toBe(0)
  })
})
