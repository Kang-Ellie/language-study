import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBackend } from './fake'
import {
  clearMediaCache,
  forgetMediaUrl,
  mediaPath,
  mediaUrl,
  ownerOfPath,
  uploadMedia,
} from './media'
import { mergeBooks } from './books'
import type { Unit } from '../../types'

describe('저장 경로', () => {
  it('첫 칸이 올린 사람이다 — 버킷 정책이 이걸로 권한을 가린다', () => {
    expect(mediaPath('u1', 'log-1.webm')).toBe('u1/log-1.webm')
    expect(ownerOfPath('u1/log-1.webm')).toBe('u1')
  })

  it('올리면 경로를 돌려준다', async () => {
    const seen: string[] = []
    const be = fakeBackend({ putFile: async (p) => void seen.push(p) })
    const path = await uploadMedia(be, 'u1', 'a.webm', new Blob(['x']))
    expect(path).toBe('u1/a.webm')
    expect(seen).toEqual(['u1/a.webm'])
  })
})

describe('재생 주소', () => {
  beforeEach(clearMediaCache)

  it('서명 주소를 받아 온다', async () => {
    const be = fakeBackend({ fileUrl: async (p) => `https://x/${p}?sig=1` })
    expect(await mediaUrl(be, 'u1/a.webm')).toBe('https://x/u1/a.webm?sig=1')
  })

  it('같은 파일을 다시 누르면 네트워크를 안 탄다', async () => {
    let n = 0
    const be = fakeBackend({
      fileUrl: async (p) => {
        n++
        return `https://x/${p}`
      },
    })
    await mediaUrl(be, 'u1/a.webm')
    await mediaUrl(be, 'u1/a.webm')
    await mediaUrl(be, 'u1/a.webm')
    expect(n).toBe(1)
  })

  it('다른 파일은 따로 받는다', async () => {
    let n = 0
    const be = fakeBackend({
      fileUrl: async (p) => {
        n++
        return `https://x/${p}`
      },
    })
    await mediaUrl(be, 'u1/a.webm')
    await mediaUrl(be, 'u1/b.webm')
    expect(n).toBe(2)
  })

  it('실패하면 null 이고 캐시에 담지 않는다 — 다음에 다시 시도해야 한다', async () => {
    let n = 0
    const be = fakeBackend({
      fileUrl: async () => {
        n++
        return null
      },
    })
    expect(await mediaUrl(be, 'u1/a.webm')).toBeNull()
    await mediaUrl(be, 'u1/a.webm')
    expect(n).toBe(2)
  })

  it('잊으라고 하면 다시 받는다', async () => {
    let n = 0
    const be = fakeBackend({
      fileUrl: async (p) => {
        n++
        return `https://x/${p}`
      },
    })
    await mediaUrl(be, 'u1/a.webm')
    forgetMediaUrl('u1/a.webm')
    await mediaUrl(be, 'u1/a.webm')
    expect(n).toBe(2)
  })
})

describe('교재 합치기', () => {
  const u = (id: string, title: string): Unit =>
    ({ id, lang: 'zh', title, lessons: [] }) as unknown as Unit

  it('서버에 있는 건 서버 것이 이긴다', () => {
    const out = mergeBooks([u('a', '서버판')], [u('a', '옛날판')])
    expect(out).toHaveLength(1)
    expect(out[0].title).toBe('서버판')
  })

  it('로컬에만 있는 건 남긴다 — 아직 안 올린 것이다', () => {
    // 비행기 모드에서 만든 책이 연결되자마자 사라지면 동기화가 아니라 삭제다
    const out = mergeBooks([u('a', 'A')], [u('b', '내가 만든 것')])
    expect(out.map((b) => b.id).sort()).toEqual(['a', 'b'])
  })

  it('서버가 비어 있어도 로컬을 지우지 않는다', () => {
    expect(mergeBooks([], [u('a', 'A')])).toHaveLength(1)
  })

  it('로컬이 비어 있으면 서버 것만', () => {
    expect(mergeBooks([u('a', 'A')], [])).toHaveLength(1)
  })
})
