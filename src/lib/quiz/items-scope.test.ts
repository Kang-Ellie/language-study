import { describe, expect, it } from 'vitest'
import type { AppState } from '../storage'
import { today } from '../storage'
import type { Unit } from '../../types'
import { collectItems } from './scope'
import { buildQuiz } from './index'
import { updateSrs } from '../srs'

function book(id: string, words: [string, string][]): Unit {
  return {
    id,
    lang: 'zh',
    title: id,
    lessons: [
      {
        id: `${id}/c1`,
        order: 1,
        title: '1과',
        sections: [
          {
            id: `${id}/c1/s1`,
            order: 1,
            title: '단어',
            kind: 'words',
            words: words.map(([text, meaning], i) => ({
              id: `${id}/c1/s1/w${i + 1}`,
              text,
              meaning,
              reading: 'x',
            })),
            passages: [],
            grammar: [],
          },
        ],
      },
    ],
  } as unknown as Unit
}

const BOOK = book('b1', [
  ['你好', '안녕하세요'],
  ['再见', '잘 가요'],
  ['谢谢', '고마워요'],
  ['学生', '학생'],
  ['老师', '선생님'],
])
const IDS = ['b1/c1/s1/w1', 'b1/c1/s1/w2', 'b1/c1/s1/w3']
const fresh: AppState = { srs: {} } as AppState

describe("'items' 범위 — 화면이 고른 목록 그대로", () => {
  it('기록이 없는 새 단어도 낸다', () => {
    // 이게 버그의 핵심이었다. 'review' 는 SRS 기록이 있는 것만 골라서,
    // 새 단어뿐인 첫날에는 늘 0개였다 — `출제할 문제가 없어요`
    const got = collectItems([BOOK], { type: 'items', ids: IDS }, fresh)
    expect(got).toHaveLength(3)
  })

  it('같은 상황에서 review 는 0개였다 (회귀 방지)', () => {
    expect(collectItems([BOOK], { type: 'review' }, fresh)).toHaveLength(0)
  })

  it('준 순서를 지킨다 — 같은 과 단어가 흩어지면 안 된다', () => {
    const order = ['b1/c1/s1/w3', 'b1/c1/s1/w1']
    expect(collectItems([BOOK], { type: 'items', ids: order }, fresh).map((i) => i.id)).toEqual(order)
  })

  it('없는 id 는 조용히 건너뛴다', () => {
    const got = collectItems([BOOK], { type: 'items', ids: ['없음', 'b1/c1/s1/w1'] }, fresh)
    expect(got.map((i) => i.id)).toEqual(['b1/c1/s1/w1'])
  })

  it('빈 목록이면 빈 결과', () => {
    expect(collectItems([BOOK], { type: 'items', ids: [] }, fresh)).toHaveLength(0)
  })

  it('체크를 했든 안 했든 그대로 낸다', () => {
    // 완료 체크는 localStorage 에 있고 퀴즈 범위와 아무 상관이 없다.
    // 둘이 엮이면 "다 체크해야 퀴즈가 된다" 가 되어 버린다
    const a = collectItems([BOOK], { type: 'items', ids: IDS }, fresh)
    const seen = updateSrs({}, IDS[0], 'correct')
    const b = collectItems([BOOK], { type: 'items', ids: IDS }, { srs: seen } as AppState)
    expect(a.map((i) => i.id)).toEqual(b.map((i) => i.id))
  })

  it('실제로 문제가 만들어진다 — 뜻 고르기', () => {
    const ex = buildQuiz([BOOK], { type: 'items', ids: IDS }, fresh, {
      count: 3,
      kinds: ['pick'],
      useSrsWeight: false,
      audioOk: new Set(),
      seed: 1,
    })
    expect(ex.length).toBeGreaterThan(0)
    expect(ex.every((e) => e.kind === 'pick')).toBe(true)
  })

  it('실제로 문제가 만들어진다 — 3초 말하기', () => {
    const ex = buildQuiz([BOOK], { type: 'items', ids: IDS }, fresh, {
      count: 3,
      kinds: ['flash'],
      useSrsWeight: false,
      audioOk: new Set(),
      seed: 1,
    })
    expect(ex).toHaveLength(3)
    expect(ex.every((e) => e.kind === 'flash')).toBe(true)
    // 퀴즈는 순서를 섞는다. 순서가 아니라 내용이 맞는지 본다
    const cards = ex.flatMap((e) => (e.kind === 'flash' ? [[e.prompt, e.answer]] : []))
    // 앞면은 한글 뜻, 뒷면이 한자 — 어려운 방향이다
    expect(cards).toContainEqual(['안녕하세요', '你好'])
    expect(new Set(cards.map(([p]) => p)).size).toBe(3)
  })
})

describe('오답은 내일 다시', () => {
  it('틀리면 다음 복습일이 내일이다', () => {
    const srs = updateSrs({}, 'w1', 'wrong')
    const tomorrow = new Date(today())
    tomorrow.setDate(tomorrow.getDate() + 1)
    const ymd = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`
    expect(srs.w1.next).toBe(ymd)
  })

  it('레벨이 높았어도 틀리면 내일이다', () => {
    const high = { w1: { level: 5, next: '2099-01-01', seen: 9, wrong: 0 } }
    const srs = updateSrs(high, 'w1', 'wrong')
    expect(srs.w1.next).not.toBe('2099-01-01')
    expect(srs.w1.level).toBeLessThan(5)
  })

  it('틀린 날짜가 남아 틀린 단어 모아보기에 뜬다', () => {
    expect(updateSrs({}, 'w1', 'wrong').w1.lastWrong).toBe(today())
  })
})
