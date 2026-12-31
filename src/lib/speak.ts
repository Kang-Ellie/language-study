// ─────────────────────────────────────────────────────────
// 소리는 두 단이다.
//
//   1순위  선생님 녹음 — 현지인이 직접 읽은 mp3/m4a. 성조와 리듬이 진짜다.
//   2순위  기계 발음 — 브라우저 TTS(zh-CN). 파일이 없을 때만.
//
// 순서를 이렇게 두는 이유: 기계 발음은 성조는 맞지만 연음·경성·끊어 읽기가
// 어색하다. 중국어는 거기서 말맛이 갈린다. 그래도 아무 소리도 안 나는 것보다는
// 낫기 때문에 지우지 않고 밑에 둔다.
//
// 파일 유무를 화면이 매번 묻지 않도록, 고르는 일은 전부 여기서 한다.
// ─────────────────────────────────────────────────────────

import { audioExists, playMp3, type AudioScope } from './audio'

export type Source = 'teacher' | 'tts' | 'none'

/** 선생님 녹음 배속. 0.8 은 받아쓰기용, 1.2 는 익숙해졌을 때 */
export const RATES = [0.8, 1.0, 1.2] as const
export type Rate = (typeof RATES)[number]

// ── 기계 발음 ───────────────────────────────────────────

export function ttsAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

/**
 * 중국어 목소리를 고른다.
 *
 * 목소리 목록은 브라우저가 **비동기로** 채운다. 페이지를 연 직후에는 빈 배열이
 * 올 수 있어서, 못 찾으면 목소리를 지정하지 않고 lang 만 넘긴다 — 그러면
 * 브라우저가 알아서 고른다. 여기서 기다리면 버튼이 먹통처럼 느껴진다.
 */
function chineseVoice(): SpeechSynthesisVoice | null {
  if (!ttsAvailable()) return null
  const all = window.speechSynthesis.getVoices()
  return (
    all.find((v) => v.lang === 'zh-CN') ??
    all.find((v) => v.lang.replace('_', '-').startsWith('zh-CN')) ??
    all.find((v) => v.lang.toLowerCase().startsWith('zh')) ??
    null
  )
}

export function stopSpeaking() {
  if (ttsAvailable()) window.speechSynthesis.cancel()
}

export function speak(text: string, rate: number = 1, lang = 'zh-CN') {
  if (!ttsAvailable() || !text.trim()) return
  // 앞의 말이 아직 남아 있으면 겹쳐서 들린다. 늘 끊고 시작한다.
  stopSpeaking()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = lang
  u.rate = rate
  const v = chineseVoice()
  if (v) u.voice = v
  window.speechSynthesis.speak(u)
}

// ── 둘을 합친 재생 ──────────────────────────────────────

/**
 * 이 항목을 어떤 소리로 들려줄 수 있는가.
 * 화면은 이 값으로 `선생님 녹음`/`기계 발음` 중 무엇이 1순위인지 표시한다.
 */
export async function sourceOf(scope: AudioScope, file: string | undefined, text: string): Promise<Source> {
  if (file && (await audioExists(scope, file))) return 'teacher'
  if (text.trim() && ttsAvailable()) return 'tts'
  return 'none'
}

/**
 * 들려준다. 선생님 녹음이 있으면 그걸로, 없으면 기계 발음으로.
 * 무엇으로 났는지 돌려준다 — 화면이 "기계 발음으로 들려드렸어요"라고 말할 수 있게.
 */
export async function play(
  scope: AudioScope,
  file: string | undefined,
  text: string,
  rate: number = 1
): Promise<Source> {
  if (file && (await audioExists(scope, file))) {
    await playMp3(scope, file, rate)
    return 'teacher'
  }
  if (text.trim() && ttsAvailable()) {
    speak(text, rate)
    return 'tts'
  }
  return 'none'
}
