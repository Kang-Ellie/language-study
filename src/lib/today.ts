import type { StudyItem, Unit } from '../types'
import type { AppState } from './storage'
import { today } from './storage'
import { allItems, quizable } from './items'
import { savedItemIds } from './notes'

export const TEN = 10

/**
 * `오늘` 탭에 올릴 단어를 고른다. 지금 고른 방·책 안에서만.
 *
 * 순서가 곧 공부 순서다:
 *   1 복습 만기 — SRS 가 오늘까지라고 한 것. 미루면 다시 처음부터라 제일 급하다
 *   2 내가 담은 것 — 본문 읽다가 직접 "이건 외워야겠다" 한 단어
 *   3 아직 한 번도 안 본 것 — 빈자리를 새 단어로 채운다
 *
 * 왜 10개인가: 한 번 앉아서 끝낼 수 있는 양이어야 매일 한다. 30개를 띄우면
 * 오늘은 많이 하고 내일은 안 한다.
 *
 * 세 묶음 안에서는 **원래 순서(책·과·단어 순)** 를 지킨다. 무작위로 섞으면
 * 같은 과의 단어가 흩어져서, 맥락으로 외우는 길이 끊긴다.
 */
export function todayTen(
  books: Unit[],
  state: AppState,
  roomId: string,
  userId: string,
  limit = TEN
): StudyItem[] {
  const all = quizable(allItems(books)).filter((i) => i.type === 'word')
  const t = today()
  const saved = new Set(savedItemIds(roomId, userId))
  const out: StudyItem[] = []
  const seen = new Set<string>()

  const take = (list: StudyItem[]) => {
    for (const i of list) {
      if (out.length >= limit) return
      if (seen.has(i.id)) continue
      seen.add(i.id)
      out.push(i)
    }
  }

  take(all.filter((i) => { const e = state.srs[i.id]; return !!e && e.next <= t }))
  take(all.filter((i) => saved.has(i.id)))
  take(all.filter((i) => !state.srs[i.id]))

  return out
}

/** 셋 중 어디서 뽑혀 왔는지 — 화면에 한 글자 꼬리표로 붙인다 */
export type Why = 'due' | 'saved' | 'new'

export function whyOf(item: StudyItem, state: AppState, roomId: string, userId: string): Why {
  const e = state.srs[item.id]
  if (e && e.next <= today()) return 'due'
  if (savedItemIds(roomId, userId).includes(item.id)) return 'saved'
  return 'new'
}

export const WHY_LABEL: Record<Why, string> = {
  due: '복습',
  saved: '담은 것',
  new: '새 단어',
}
