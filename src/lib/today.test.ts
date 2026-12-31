import { beforeEach, describe, expect, it } from 'vitest'
import type { Unit } from '../types'
import type { AppState } from './storage'
import { NOTES_KEY, setNote } from './notes'
import { todayTen, whyOf } from './today'

const ROOM = 'room-1'
const ME = 'me'

function book(id: string, words: string[]): Unit {
  return {
    id,
    lang: 'zh',
    title: id,
    emoji: '',
    track: 'foundation',
    lessons: [
      {
        id: `${id}/c1`,
        title: '1과',
        sections: [
          {
            id: `${id}/c1/s1`,
            kind: 'words',
            title: '단어',
            words: words.map((w, n) => ({
              id: `${id}/c1/s1/w${n}`,
              text: w,
              meaning: `뜻${n}`,
            })),
            passages: [],
            grammar: [],
          },
        ],
      },
    ],
  } as unknown as Unit
}

function state(srs: Record<string, { level: number; next: string }> = {}): AppState {
  return { srs, xp: 0, days: {} } as unknown as AppState
}

const YESTERDAY = '2000-01-01'
const FUTURE = '2999-01-01'

describe('오늘의 10단어', () => {
  beforeEach(() => localStorage.removeItem(NOTES_KEY))

  it('아무 기록이 없으면 새 단어로 10개를 채운다', () => {
    const b = book('b1', Array.from({ length: 30 }, (_, n) => `단어${n}`))
    const ten = todayTen([b], state(), ROOM, ME)
    expect(ten).toHaveLength(10)
    expect(ten[0].text).toBe('단어0')
  })

  it('단어가 10개보다 적으면 있는 만큼만', () => {
    const ten = todayTen([book('b1', ['一', '二', '三'])], state(), ROOM, ME)
    expect(ten).toHaveLength(3)
  })

  it('복습 만기가 맨 앞에 온다', () => {
    const b = book('b1', ['一', '二', '三', '四'])
    const s = state({ 'b1/c1/s1/w2': { level: 2, next: YESTERDAY } })
    const ten = todayTen([b], s, ROOM, ME)
    expect(ten[0].text).toBe('三')
  })

  it('아직 때가 안 된 복습은 끌어오지 않는다', () => {
    const b = book('b1', ['一', '二'])
    const s = state({ 'b1/c1/s1/w0': { level: 3, next: FUTURE } })
    const ten = todayTen([b], s, ROOM, ME)
    // 만기가 아니고 이미 본 단어라 새 단어에도 안 들어간다
    expect(ten.map((i) => i.text)).toEqual(['二'])
  })

  it('내가 담은 단어가 새 단어보다 먼저 온다', () => {
    const b = book('b1', ['一', '二', '三', '四'])
    setNote(ROOM, ME, 'b1/c1/s1/w3', { saved: true })
    const ten = todayTen([b], state(), ROOM, ME, 2)
    expect(ten.map((i) => i.text)).toEqual(['四', '一'])
  })

  it('다른 사람이 담은 것은 내 목록에 끼지 않는다', () => {
    const b = book('b1', ['一', '二', '三', '四'])
    setNote(ROOM, '남', 'b1/c1/s1/w3', { saved: true })
    const ten = todayTen([b], state(), ROOM, ME, 1)
    expect(ten.map((i) => i.text)).toEqual(['一'])
  })

  it('다른 방에서 담은 것도 끼지 않는다', () => {
    const b = book('b1', ['一', '二', '三', '四'])
    setNote('다른방', ME, 'b1/c1/s1/w3', { saved: true })
    const ten = todayTen([b], state(), ROOM, ME, 1)
    expect(ten.map((i) => i.text)).toEqual(['一'])
  })

  it('한 단어가 두 묶음에 걸려도 한 번만 나온다', () => {
    const b = book('b1', ['一', '二'])
    setNote(ROOM, ME, 'b1/c1/s1/w0', { saved: true })
    const s = state({ 'b1/c1/s1/w0': { level: 1, next: YESTERDAY } })
    const ten = todayTen([b], s, ROOM, ME)
    expect(ten.filter((i) => i.text === '一')).toHaveLength(1)
  })

  it('방의 책 여러 권에서 모아 온다', () => {
    const ten = todayTen([book('b1', ['一']), book('b2', ['二'])], state(), ROOM, ME)
    expect(ten.map((i) => i.text)).toEqual(['一', '二'])
  })

  it('묶음 안에서는 책·과 순서를 지킨다 (무작위로 섞지 않는다)', () => {
    const b = book('b1', ['一', '二', '三', '四', '五'])
    const ten = todayTen([b], state(), ROOM, ME)
    expect(ten.map((i) => i.text)).toEqual(['一', '二', '三', '四', '五'])
  })

  it('왜 뽑혔는지 꼬리표를 붙인다', () => {
    const b = book('b1', ['一', '二', '三'])
    setNote(ROOM, ME, 'b1/c1/s1/w1', { saved: true })
    const s = state({ 'b1/c1/s1/w2': { level: 1, next: YESTERDAY } })
    const ten = todayTen([b], s, ROOM, ME)
    const why = (t: string) => whyOf(ten.find((i) => i.text === t)!, s, ROOM, ME)
    expect(why('三')).toBe('due')
    expect(why('二')).toBe('saved')
    expect(why('一')).toBe('new')
  })
})
