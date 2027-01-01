import { beforeEach, describe, expect, it } from 'vitest'
import { DONE_KEY, doneCount, doneIds, dropRoomDone, isDone, setDone, toggleDone } from './done'

const R = 'room-1'
const ME = 'me'
const DAY = '2026-05-01'

describe('오늘 완료 체크', () => {
  beforeEach(() => localStorage.removeItem(DONE_KEY))

  it('처음에는 아무것도 안 돼 있다', () => {
    expect(doneIds(R, ME, DAY)).toEqual([])
    expect(isDone(R, ME, 'w1', DAY)).toBe(false)
  })

  it('누르면 켜지고 다시 누르면 꺼진다', () => {
    toggleDone(R, ME, 'w1', DAY)
    expect(isDone(R, ME, 'w1', DAY)).toBe(true)
    toggleDone(R, ME, 'w1', DAY)
    expect(isDone(R, ME, 'w1', DAY)).toBe(false)
  })

  it('setDone 은 같은 값을 넣어도 뒤집지 않는다', () => {
    setDone(R, ME, 'w1', true, DAY)
    setDone(R, ME, 'w1', true, DAY)
    expect(isDone(R, ME, 'w1', DAY)).toBe(true)
  })

  it('날짜가 다르면 따로 센다 — 자정이 지나면 0 부터', () => {
    toggleDone(R, ME, 'w1', DAY)
    expect(isDone(R, ME, 'w1', '2026-05-02')).toBe(false)
    // 어제 것은 남아 있다. 지우게 만들면 그 자체가 일이 된다
    expect(isDone(R, ME, 'w1', DAY)).toBe(true)
  })

  it('사람이 다르면 섞이지 않는다', () => {
    toggleDone(R, ME, 'w1', DAY)
    expect(isDone(R, '남', 'w1', DAY)).toBe(false)
  })

  it('방이 다르면 섞이지 않는다', () => {
    toggleDone(R, ME, 'w1', DAY)
    expect(isDone('다른방', ME, 'w1', DAY)).toBe(false)
  })

  it('오늘 목록에 있는 것만 센다', () => {
    toggleDone(R, ME, 'w1', DAY)
    toggleDone(R, ME, '어제꺼', DAY)
    expect(doneCount(R, ME, ['w1', 'w2', 'w3'], DAY)).toBe(1)
  })

  it('다 끄면 빈 줄을 남기지 않는다', () => {
    toggleDone(R, ME, 'w1', DAY)
    toggleDone(R, ME, 'w1', DAY)
    expect(JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}')).toEqual({})
  })

  it('방을 지우면 그 방 기록만 사라진다', () => {
    toggleDone(R, ME, 'w1', DAY)
    toggleDone('다른방', ME, 'w9', DAY)
    dropRoomDone(R)
    expect(doneIds(R, ME, DAY)).toEqual([])
    expect(doneIds('다른방', ME, DAY)).toEqual(['w9'])
  })

  it('망가진 저장값을 만나도 죽지 않는다', () => {
    localStorage.setItem(DONE_KEY, '{망가짐')
    expect(doneIds(R, ME, DAY)).toEqual([])
  })
})
