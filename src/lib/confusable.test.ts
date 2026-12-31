import { describe, expect, it } from 'vitest'
import { confusableCount, confusablesOf } from './confusable'

describe('헷갈리는 글자', () => {
  it('己 를 넣으면 已·巳 를 짚어 준다', () => {
    const [t] = confusablesOf('知己')
    expect(t.char).toBe('己')
    expect(t.others).toEqual(['已', '巳'])
    expect(t.tip).toContain('자기')
  })

  it('한 단어에 여러 무리가 있으면 나온 순서대로', () => {
    // 自(白自) 와 己(己已巳) 는 다른 무리다
    expect(confusablesOf('自己').map((t) => t.char)).toEqual(['自', '己'])
  })

  it('헷갈릴 게 없으면 빈 배열', () => {
    expect(confusablesOf('苹果')).toEqual([])
  })

  it('★ 같은 무리가 두 번 뜨지 않는다', () => {
    // 清 과 情 은 같은 무리다. 설명이 두 번 나오면 읽히지 않는다.
    expect(confusablesOf('清楚心情')).toHaveLength(1)
  })

  it('무리가 다르면 따로 뜬다', () => {
    // 买·卖 가 한 무리, 自 가 한 무리, 己 가 한 무리
    expect(confusablesOf('买卖自己')).toHaveLength(3)
  })

  it('자기 자신은 others 에 없다', () => {
    for (const t of confusablesOf('买')) expect(t.others).not.toContain(t.char)
  })

  it('표가 비어 있지 않다', () => {
    expect(confusableCount()).toBeGreaterThan(80)
  })
})
