import type { StudyItem } from '../../types'

/**
 * 퀴즈 범위. 화면에서 고르는 "어디까지 낼까".
 * StudyItem이 bookId/chapterId/sectionId를 싣고 있어서 필터 한 번이면 끝난다.
 */
export type QuizScope =
  | { type: 'section'; sectionId: string }
  | { type: 'chapter'; chapterId: string }
  | { type: 'book'; bookId: string }
  | { type: 'review' } // 오늘 복습할 것 (SRS 만기)
  | { type: 'wrong'; days: number } // 최근 N일 안에 틀린 것
  /**
   * 화면이 이미 고른 목록 그대로.
   *
   * `오늘 볼 단어` 처럼 화면이 자기 규칙으로 뽑아 둔 묶음을 그대로 낼 때 쓴다.
   * 전에는 이런 데도 'review' 를 넘겼는데, 'review' 는 **SRS 기록이 있고
   * 복습일이 된 것만** 고른다. 오늘 목록에는 한 번도 안 본 새 단어가 섞여
   * 있으니 처음 쓰는 사람은 늘 0개가 나왔다 — `출제할 문제가 없어요`.
   */
  | { type: 'items'; ids: string[] }

/**
 * 문제 유형. 사용자가 켜고 끌 수 있는 단위와 같다.
 *  pick   4지선다 (원문↔뜻, 방향은 숙련도로 결정)
 *  match  짝 맞추기 (단어 전용, 한 번에 5개 소비)
 *  bank   문장 조립 (문장 전용)
 *  fill   빈칸 채우기 (문장 전용)
 *  type   직접 타이핑
 *  listen 듣기 (오디오가 실제로 있는 항목만)
 */
export type QuizKind = 'pick' | 'match' | 'bank' | 'fill' | 'type' | 'listen' | 'flash'

export const ALL_KINDS: QuizKind[] = ['pick', 'match', 'bank', 'fill', 'type', 'listen', 'flash']

export const KIND_LABEL: Record<QuizKind, string> = {
  pick: '뜻 고르기',
  match: '짝 맞추기',
  bank: '문장 조립',
  fill: '빈칸 채우기',
  type: '타이핑',
  listen: '듣기',
  flash: '3초 말하기',
}

/**
 * 오늘 단어를 풀 때 고르는 세 가지. 전체 유형 목록과 **따로 두는** 이유는,
 * 문장 조립·빈칸은 문장이 있어야 나오는데 단어 묶음에는 문장이 없어서
 * 골라 봐야 빈 퀴즈가 되기 때문이다.
 *
 *   뜻 고르기   알아보는 힘 (재인)
 *   듣고 맞추기 소리에서 뜻으로
 *   3초 말하기  떠올리는 힘 (인출) — 가장 어렵고 가장 남는다
 */
export const WORD_MODES: { value: QuizKind; label: string; hint: string }[] = [
  { value: 'pick', label: '뜻 고르기', hint: '네 개 중에 고르기' },
  { value: 'listen', label: '듣고 맞추기', hint: '소리만 듣고' },
  { value: 'flash', label: '3초 말하기', hint: '보고 바로 입으로' },
]

export interface QuizOptions {
  /** 문항 수. 'all'이면 만들 수 있는 만큼 */
  count: number | 'all'
  kinds: QuizKind[]
  /** 약한 항목에 가중치를 줄지. 교재 전체 범위에서는 항상 켜진다 */
  useSrsWeight: boolean
  /** 실제로 파일이 있는 오디오 파일명 — 없는 오디오로 듣기 문제를 내지 않기 위해 */
  audioOk: Set<string>
  /** 이 기기에서 중국어 기계 발음을 낼 수 있는가. 녹음이 없을 때의 2순위 */
  ttsOk?: boolean
  /** 재현 가능한 세션 (테스트·"같은 퀴즈 다시") */
  seed?: number
}

export function defaultOptions(scope: QuizScope, audioOk: Set<string>, ttsOk = false): QuizOptions {
  // 범위가 넓을수록 기본 문항 수가 는다. 교재 전체는 가중 샘플링을 강제한다 —
  // 300개 중 20개를 균등 무작위로 뽑으면 "매번 새 문제만 나오고 아무것도 안 외워진다"가 된다.
  const count =
    scope.type === 'items'
      ? scope.ids.length // 고른 것을 다 낸다. 10개를 고르고 15문제가 나오면 이상하다
      : scope.type === 'section'
        ? 10
        : scope.type === 'book'
          ? 20
          : 15
  return {
    count,
    kinds: [...ALL_KINDS],
    useSrsWeight: true,
    audioOk,
    ttsOk,
  }
}

/**
 * 화면이 만들어 넘기는 퀴즈 요청.
 * 오디오 존재 확인(audioOk)은 비동기라 퀴즈 화면이 직접 하므로 여기 없다.
 */
export interface QuizRequest {
  scope: QuizScope
  count: number | 'all'
  kinds: QuizKind[]
  useSrsWeight: boolean
}

export function requestToOptions(req: QuizRequest, audioOk: Set<string>, ttsOk = false): QuizOptions {
  return { count: req.count, kinds: req.kinds, useSrsWeight: req.useSrsWeight, audioOk, ttsOk }
}

export function defaultRequest(scope: QuizScope): QuizRequest {
  const { count, kinds, useSrsWeight } = defaultOptions(scope, new Set())
  return { scope, count, kinds, useSrsWeight }
}

/** 퀴즈 엔진이 다루는 항목. 저장 구조가 아니라 투영 뷰(types.ts의 StudyItem)를 쓴다. */
export type QuizItem = StudyItem
