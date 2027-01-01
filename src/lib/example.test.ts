import { describe, expect, it } from 'vitest'
import type { StudyItem } from '../types'
import { exampleOf, pickExample, splitAt } from './example'

function word(text: string, bookId = 'b1'): StudyItem {
  return { id: `w-${text}`, type: 'word', lang: 'zh', text, meaning: '뜻', bookId, chapterId: 'c', sectionId: 's' }
}
function sent(text: string, bookId = 'b1', meaning = '해석'): StudyItem {
  return { id: `s-${text}`, type: 'sentence', lang: 'zh', text, meaning, bookId, chapterId: 'c', sectionId: 's' }
}

describe('예문 고르기', () => {
  it('단어가 들어간 문장을 찾는다', () => {
    const e = pickExample(word('你好'), [sent('再见！'), sent('你好，我是小明。')])
    expect(e?.text).toBe('你好，我是小明。')
  })

  it('없으면 null — 지어내지 않는다', () => {
    expect(pickExample(word('图书馆'), [sent('你好！')])).toBeNull()
  })

  it('여럿이면 짧은 쪽 — 처음 보는 단어엔 짧은 문장이 낫다', () => {
    const e = pickExample(word('你'), [
      sent('你好，今天天气很好，我们一起去公园吧。'),
      sent('你好吗？'),
    ])
    expect(e?.text).toBe('你好吗？')
  })

  it('같은 책 문장을 먼저 — 길어도', () => {
    const e = pickExample(word('你', 'b1'), [
      sent('你好！', 'b2'),
      sent('你是学生吗？', 'b1'),
    ])
    expect(e?.text).toBe('你是学生吗？')
  })

  it('단어와 똑같은 문장은 예문이 아니다', () => {
    expect(pickExample(word('你好'), [sent('你好')])).toBeNull()
  })

  it('단어에 문장부호만 붙은 것도 예문이 아니다', () => {
    // 你好 의 예문이 `你好！` 면 문장 안에서 어떻게 쓰이는지 하나도 안 보인다
    expect(pickExample(word('你好'), [sent('你好！')])).toBeNull()
  })

  it('한자가 실제로 더 들어간 문장만 고른다', () => {
    const e = pickExample(word('你好'), [sent('你好！'), sent('你好，老师。')])
    expect(e?.text).toBe('你好，老师。')
  })

  it('단어가 시작하는 자리를 알려준다', () => {
    expect(pickExample(word('学生'), [sent('我是学生。')])?.at).toBe(2)
  })

  it('해석과 병음을 그대로 가져온다', () => {
    const s = sent('你好，老师！')
    s.reading = 'nǐ hǎo, lǎo shī'
    s.meaning = '안녕하세요, 선생님!'
    const e = pickExample(word('你好'), [s])
    expect(e?.reading).toBe('nǐ hǎo, lǎo shī')
    expect(e?.meaning).toBe('안녕하세요, 선생님!')
  })

  it('빈 단어는 null', () => {
    expect(pickExample(word('  '), [sent('你好！')])).toBeNull()
  })

  it('문장이 하나도 없으면 null', () => {
    expect(pickExample(word('你好'), [])).toBeNull()
  })

  it('빈 단어는 null', () => {
    expect(pickExample(word(''), [sent('你好，老师！')])).toBeNull()
  })
})

describe('예문 토막내기', () => {
  it('앞·단어·뒤로 자른다', () => {
    expect(splitAt('我是学生。', 2, 2)).toEqual(['我是', '学生', '。'])
  })

  it('맨 앞이면 앞 토막은 빈 문자열', () => {
    expect(splitAt('你好！', 0, 2)).toEqual(['', '你好', '！'])
  })

  it('자리를 모르면 통째로 앞 토막', () => {
    expect(splitAt('你好！', -1, 2)).toEqual(['你好！', '', ''])
  })
})

describe('교재에 문장이 없을 때 — 기본 예문', () => {
  const word = (text: string, meaning: string): StudyItem =>
    ({
      id: `w/${text}`,
      lang: 'zh',
      type: 'word',
      text,
      meaning,
      bookId: 'b',
      chapterId: 'c',
      sectionId: 's',
    }) as StudyItem

  it('교재 문장이 있으면 그게 먼저다', () => {
    // 선생님이 가르친 문장이 있는데 앱이 들고 있는 문장을 보여 주면
    // 수업과 앱이 서로 다른 말을 하게 된다
    const sents = [
      {
        id: 's1',
        lang: 'zh',
        type: 'sentence',
        text: '你好，我叫小明。',
        meaning: '안녕하세요, 저는 샤오밍이에요.',
        bookId: 'b',
        chapterId: 'c',
        sectionId: 's',
      } as StudyItem,
    ]
    const ex = exampleOf(word('你好', '안녕하세요'), sents)
    expect(ex?.text).toBe('你好，我叫小明。')
    expect(ex?.source).toBe('book')
  })

  it('교재에 없으면 기본 예문으로 메운다', () => {
    const ex = exampleOf(word('你好', '안녕하세요'), [])
    expect(ex?.text).toBe('老师，你好！')
    expect(ex?.source).toBe('basic')
  })

  it('기본 예문에도 그 단어가 들어 있고, 칠할 자리를 찾는다', () => {
    const ex = exampleOf(word('水', '물'), [])
    expect(ex).not.toBeNull()
    expect(ex!.text.slice(ex!.at, ex!.at + 1)).toBe('水')
  })

  it('표에 없는 단어는 여전히 null — 지어내지 않는다', () => {
    expect(exampleOf(word('量子力学', '양자역학'), [])).toBeNull()
  })

  it('기본 예문에는 병음과 뜻이 같이 있다', () => {
    const ex = exampleOf(word('写', '쓰다'), [])
    expect(ex?.reading).toBeTruthy()
    expect(ex?.meaning).toBeTruthy()
  })
})
