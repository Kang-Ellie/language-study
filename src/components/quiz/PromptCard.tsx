import { playMp3, type AudioScope } from '../../lib/audio'

interface Props {
  scope: AudioScope
  prompt: string
  reading?: string
  audio?: string
  /** 듣기 문제 — 글자를 감추고 소리만 낸다 */
  audioOnly?: boolean
}

/** 문제 위쪽의 지문 카드. 4지선다와 조립 문제가 함께 쓴다. */
export default function PromptCard({ scope, prompt, reading, audio, audioOnly }: Props) {
  return (
    <div className="prompt-card">
      {audio && (
        <button className="speaker" onClick={() => playMp3(scope, audio)} aria-label="소리 듣기">
          <svg width="21" height="19" viewBox="0 0 21 19" aria-hidden="true">
            <path d="M2 6.8h3.4L10 2.6v13.8L5.4 12.2H2Z" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
            <path d="M13.4 6.4a4.3 4.3 0 0 1 0 6.2M16 3.8a7.9 7.9 0 0 1 0 11.4" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          </svg>
        </button>
      )}
      {!audioOnly && (
        <div className="prompt-text">
          {reading && <div className="reading">{reading}</div>}
          <div className="prompt-main">{prompt}</div>
        </div>
      )}
    </div>
  )
}
