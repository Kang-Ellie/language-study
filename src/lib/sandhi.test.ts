import { describe, expect, it } from 'vitest'
import { sandhiLabel, sandhiOf } from './pinyin'

describe('성조 변조', () => {
  it('3성 + 3성 은 앞이 2성이 된다 — 你好', () => {
    const s = sandhiOf('你好', 'nǐ hǎo')
    expect(s?.tones).toEqual([2, 3])
    expect(s?.changed).toEqual([true, false])
  })

  it('不 은 4성 앞에서 2성이 된다 — 不客气', () => {
    const s = sandhiOf('不客气', 'bù kè qi')
    expect(s?.tones).toEqual([2, 4, 0])
    expect(s?.changed).toEqual([true, false, false])
  })

  it('不 이 4성이 아닌 글자 앞에 오면 그대로다 — 不高', () => {
    expect(sandhiOf('不高', 'bù gāo')).toBeNull()
  })

  it('一 은 4성 앞에서 2성 — 一个', () => {
    expect(sandhiOf('一个', 'yī gè')?.tones).toEqual([2, 4])
  })

  it('一 은 그 밖에서 4성 — 一天', () => {
    expect(sandhiOf('一天', 'yī tiān')?.tones).toEqual([4, 1])
  })

  it('一 이 1성으로 적혀 있지 않으면 건드리지 않는다 — 第一', () => {
    // 서수는 변조하지 않는다. 교재가 yī 가 아닌 성조로 적었다면 그 뜻을 존중한다
    expect(sandhiOf('第一', 'dì yí')).toBeNull()
  })

  it('바뀌는 자리가 없으면 null — 学校', () => {
    expect(sandhiOf('学校', 'xuéxiào')).toBeNull()
  })

  it('3성이 셋 이어지면 손대지 않는다', () => {
    // 끊어 읽기에 따라 2-2-3 도 2-3-3 도 된다. 하나로 정할 수 없으면 침묵한다
    expect(sandhiOf('我很好', 'wǒ hěn hǎo')).toBeNull()
  })

  it('성조를 못 읽으면 null — 병음과 글자 수가 안 맞는 경우', () => {
    expect(sandhiOf('哪儿', 'nǎr')).toBeNull()
  })

  it('병음이 아예 없으면 null', () => {
    expect(sandhiOf('你好')).toBeNull()
  })

  it('세 글자 안의 3성 쌍도 잡는다 — 很好吃', () => {
    const s = sandhiOf('很好吃', 'hěn hǎo chī')
    expect(s?.tones).toEqual([2, 3, 1])
  })

  it('꼬리표는 사람이 읽는 말로', () => {
    expect(sandhiLabel({ tones: [2, 3], changed: [true, false] })).toBe('발음 2·3')
    expect(sandhiLabel({ tones: [2, 4, 0], changed: [true, false, false] })).toBe('발음 2·4·경')
  })
})
