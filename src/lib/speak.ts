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

/**
 * 이 기기에 중국어 목소리가 **없는** 게 확실한가.
 *
 * 없는 것과 아직 안 불러온 것을 구분한다. 목록이 비어 있으면 아직 로딩
 * 중일 수 있으므로 false 를 준다 — 앱을 연 직후 "음성이 없어요" 토스트를
 * 띄우면 사실은 있는데 거짓말을 하는 셈이 된다.
 *
 * 목록이 차 있는데 zh 가 하나도 없을 때만 true. 그때는 브라우저가 영어로
 * 읽어 주는데, 중국어를 영어 발음으로 들으면 배우는 게 아니라 망가진다.
 */
export function zhVoiceMissing(): boolean {
  if (!ttsAvailable()) return true
  const all = window.speechSynthesis.getVoices()
  if (all.length === 0) return false
  return !all.some((v) => v.lang.toLowerCase().replace('_', '-').startsWith('zh'))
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

// ── 끝까지 기다리는 재생 ────────────────────────────────
//
// 섀도잉은 "소리가 끝나면 내가 따라 말한다" 가 전부라, 언제 끝났는지 모르면
// 아무것도 못 한다. play() 는 재생을 **시작만** 하고 바로 돌아온다.

/** 기계 발음이 끝날 때까지 */
export function speakUntilEnd(text: string, rate: number = 1, lang = 'zh-CN'): Promise<void> {
  return new Promise((resolve) => {
    if (!ttsAvailable() || !text.trim()) return resolve()
    stopSpeaking()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = lang
    u.rate = rate
    const v = chineseVoice()
    if (v) u.voice = v
    // 일부 브라우저가 onend 를 안 주고 끝내는 일이 있다. 그러면 영영 안 끝나므로
    // 글자 수로 어림한 시간을 상한으로 둔다 — 멈춘 화면보다는 조금 이른 편이 낫다
    const cap = setTimeout(resolve, 1200 + text.length * 420)
    const done = () => {
      clearTimeout(cap)
      resolve()
    }
    u.onend = done
    u.onerror = done
    window.speechSynthesis.speak(u)
  })
}

/** 들려주고, 끝날 때까지 기다린다. 무엇으로 났는지 돌려준다 */
export async function playUntilEnd(
  scope: AudioScope,
  file: string | undefined,
  text: string,
  rate: number = 1
): Promise<Source> {
  if (file && (await audioExists(scope, file))) {
    const a = await playMp3(scope, file, rate)
    if (a) {
      await new Promise<void>((resolve) => {
        if (a.ended) return resolve()
        a.addEventListener('ended', () => resolve(), { once: true })
        a.addEventListener('error', () => resolve(), { once: true })
      })
    }
    return 'teacher'
  }
  if (text.trim() && ttsAvailable()) {
    await speakUntilEnd(text, rate)
    return 'tts'
  }
  return 'none'
}
