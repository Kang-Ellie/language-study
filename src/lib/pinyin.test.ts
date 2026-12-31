import { describe, expect, it } from 'vitest'
import { hanziOf, isHanzi, toneOfSyllable, tonesOf } from './pinyin'

describe('성조 뽑기', () => {
  it('띄어 쓴 음절을 글자와 짝지운다', () => {
    expect(tonesOf('苹果', 'píng guǒ')).toEqual([2, 3])
  })

  it('붙여 쓴 병음도 성조 부호를 세서 짝지운다', () => {
    expect(tonesOf('苹果', 'píngguǒ')).toEqual([2, 3])
    expect(tonesOf('中国', 'Zhōngguó')).toEqual([1, 2])
  })

  it('숫자 표기도 읽는다', () => {
    expect(tonesOf('苹果', 'ping2 guo3')).toEqual([2, 3])
    expect(tonesOf('苹果', 'ping2guo3')).toEqual([2, 3])
  })

  it('경성은 0', () => {
    expect(toneOfSyllable('ma')).toBe(0)
    expect(toneOfSyllable('ma5')).toBe(0)
    expect(tonesOf('谢谢', 'xiè xie')).toEqual([4, 0])
  })

  it('ü 계열도 읽는다', () => {
    expect(toneOfSyllable('lǜ')).toBe(4)
    expect(tonesOf('绿茶', 'lǜ chá')).toEqual([4, 2])
  })

  it('★ 짝이 안 맞으면 null — 틀린 성조를 그리느니 안 그린다', () => {
    // 경성이 섞여 붙여 쓰면 부호 수가 모자란다. 억지로 자르면 전부 밀린다.
    expect(tonesOf('谢谢', 'xièxie')).toBeNull()
    expect(tonesOf('苹果', 'píng')).toBeNull()
  })

  it('병음이 없으면 null', () => {
    expect(tonesOf('苹果', undefined)).toBeNull()
    expect(tonesOf('苹果', '  ')).toBeNull()
  })

  it('한자가 없으면 null', () => {
    expect(tonesOf('hello', 'hē')).toBeNull()
  })

  it('한자만 골라낸다 — 문장부호는 센 수에 들어가지 않는다', () => {
    expect(hanziOf('我买苹果。')).toEqual(['我', '买', '苹', '果'])
    expect(isHanzi('。')).toBe(false)
    expect(isHanzi('我')).toBe(true)
  })

  it('문장부호가 섞여도 짝이 맞는다', () => {
    expect(tonesOf('我买苹果。', 'wǒ mǎi píng guǒ')).toEqual([3, 3, 2, 3])
  })
})
