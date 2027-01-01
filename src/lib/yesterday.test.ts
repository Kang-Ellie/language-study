import { beforeEach, describe, expect, it } from 'vitest'
import { DONE_KEY, toggleDone } from './done'
import { defaults, type AppState } from './storage'
import {
  YDAY_KEY,
  carriedIds,
  checkedToday,
  setCarried,
  withCarried,
  yesterdayIds,
  yesterdayYmd,
} from './yesterday'

const NOW = new Date('2026-05-09T10:00:00') // 토
const Y = '2026-05-08' // 금

beforeEach(() => {
  localStorage.removeItem(YDAY_KEY)
  localStorage.removeItem(DONE_KEY)
})

describe('어제 날짜', () => {
  it('하루 뺀다', () => {
    expect(yesterdayYmd(NOW)).toBe(Y)
  })

  it('달을 넘어가도 맞다', () => {
    expect(yesterdayYmd(new Date('2026-06-01T10:00:00'))).toBe('2026-05-31')
  })

  it('해를 넘어가도 맞다', () => {
    expect(yesterdayYmd(new Date('2026-01-01T10:00:00'))).toBe('2025-12-31')
  })
})

describe('어제 본 단어 모으기', () => {
  function withSrs(srs: AppState['srs']): AppState {
    return { ...defaults(), srs }
  }

  it('어제 체크한 것을 센다', () => {
    toggleDone('r1', 'u1', 'w1', Y)
    toggleDone('r1', 'u1', 'w2', Y)
    expect(yesterdayIds(defaults(), 'r1', 'u1', NOW).sort()).toEqual(['w1', 'w2'])
  })

  it('체크를 안 했어도 SRS 의 lastSeen 으로 잡는다', () => {
    // 체크 없이 넘어간 날이 실제로 있다. done 만 보면 그런 날이 빈다
    const st = withSrs({ w3: { level: 1, next: Y, seen: 1, wrong: 0, lastSeen: Y } })
    expect(yesterdayIds(st, 'r1', 'u1', NOW)).toEqual(['w3'])
  })

  it('둘이 겹쳐도 한 번만', () => {
    toggleDone('r1', 'u1', 'w1', Y)
    const st = withSrs({ w1: { level: 1, next: Y, seen: 1, wrong: 0, lastSeen: Y } })
    expect(yesterdayIds(st, 'r1', 'u1', NOW)).toEqual(['w1'])
  })

  it('그저께 것은 안 센다', () => {
    toggleDone('r1', 'u1', 'w1', '2026-05-07')
    expect(yesterdayIds(defaults(), 'r1', 'u1', NOW)).toEqual([])
  })

  it('첫날에는 빈 배열 — 카드를 숨길 근거가 된다', () => {
    expect(yesterdayIds(defaults(), 'r1', 'u1', NOW)).toEqual([])
  })

  it('사람끼리 섞이지 않는다', () => {
    toggleDone('r1', 'u1', 'w1', Y)
    expect(yesterdayIds(defaults(), 'r1', 'u2', NOW)).toEqual([])
  })
})

describe('1분 체크 결과', () => {
  it('못 떠올린 것만 남긴다', () => {
    setCarried('u1', '2026-05-09', ['w2', 'w5'])
    expect(carriedIds('u1', '2026-05-09')).toEqual(['w2', 'w5'])
  })

  it('전부 말했으면 빈 배열이지만 기록은 남는다', () => {
    // 안 남기면 카드가 다시 떠서, 방금 다 맞힌 사람에게 또 시키게 된다
    setCarried('u1', '2026-05-09', [])
    expect(carriedIds('u1', '2026-05-09')).toEqual([])
    expect(checkedToday('u1', '2026-05-09')).toBe(true)
  })

  it('안 했으면 checkedToday 가 false', () => {
    expect(checkedToday('u1', '2026-05-09')).toBe(false)
  })

  it('날짜가 다르면 따로다 — 자정이 지나면 저절로 없어진다', () => {
    setCarried('u1', '2026-05-09', ['w2'])
    expect(carriedIds('u1', '2026-05-10')).toEqual([])
    expect(checkedToday('u1', '2026-05-10')).toBe(false)
  })
})

describe('오늘 목록에 합류', () => {
  const pool = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
  const today = [{ id: 'c' }, { id: 'd' }]

  it('헷갈린 것이 위로 — 아래에 붙이면 끝냈다고 느껴서 안 본다', () => {
    expect(withCarried(today, ['a'], pool).map((i) => i.id)).toEqual(['a', 'c', 'd'])
  })

  it('이미 오늘 목록에 있으면 중복으로 넣지 않는다', () => {
    expect(withCarried(today, ['c'], pool).map((i) => i.id)).toEqual(['c', 'd'])
  })

  it('교재에 없는 id 는 버린다', () => {
    expect(withCarried(today, ['없음'], pool).map((i) => i.id)).toEqual(['c', 'd'])
  })

  it('합류분이 없으면 오늘 목록 그대로', () => {
    expect(withCarried(today, [], pool)).toEqual(today)
  })

  it('여러 개가 합류하면 pool 순서를 따른다', () => {
    expect(withCarried(today, ['b', 'a'], pool).map((i) => i.id)).toEqual(['a', 'b', 'c', 'd'])
  })
})
