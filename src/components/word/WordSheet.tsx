import { useEffect, useRef, useState } from 'react'
import type { AudioScope } from '../../lib/audio'
import { confusablesOf } from '../../lib/confusable'
import { noteOf, othersNotes, setNote, type Mark } from '../../lib/notes'
import { play, speak, ttsAvailable, zhVoiceMissing, type Source } from '../../lib/speak'
import { splitAt, type Example } from '../../lib/example'
import type { Grade } from '../../lib/srs'
import TwoTierAudio from '../audio/TwoTierAudio'
import GradeBar from '../learn/GradeBar'
import Shadow from '../learn/Shadow'
import { type Hint } from '../reading/TonedText'

export interface SheetItem {
  id: string
  text: string
  reading?: string
  meaning: string
  audio?: string
  example?: string
  tip?: string
}

interface Props {
  item: SheetItem
  scope: AudioScope
  roomId: string
  userId: string
  /** 멤버 id → 표시 이름. 남의 메모에 이름을 붙이려고 */
  nameOf?: (memberId: string) => string
  /** 기본 OFF. 켜면 같은 방 사람들 메모가 보인다 */
  showOthers?: boolean
  /** 교재에서 찾아낸 실전 예문. 없으면 안 보여 준다 */
  example?: Example | null
  /** 다음에 언제 볼지 본인이 정한 결과 */
  onGrade?: (g: Grade) => void
  onWrite?: (text: string) => void
  onClose: () => void
}

const SPK = (
  <svg width="17" height="16" viewBox="0 0 21 19" aria-hidden="true">
    <path d="M2 6.8h3.4L10 2.6v13.8L5.4 12.2H2Z" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinejoin="round" />
    <path d="M13.4 6.4a4.3 4.3 0 0 1 0 6.2" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" />
  </svg>
)

const MARKS: { value: Mark; label: string }[] = [
  { value: 'circle', label: '동그라미' },
  { value: 'underline', label: '밑줄' },
  { value: 'none', label: '해제' },
]

/**
 * 단어를 탭하면 올라오는 바텀시트.
 *
 * 여기서 하는 일은 전부 **내 것**이다 — 표시도 메모도 단어장도 내 화면에만 남는다.
 * 본문은 방장이 올린 공용이고, 그 위에 연필로 긋는 층이 따로 있는 셈이다.
 *
 * 메모는 저장 버튼이 없다. 손으로 쓴 걸 저장 안 누르고 닫으면 날아가는데,
 * 폰에서 바텀시트는 바깥을 잘못 눌러 닫히기 쉽다. 그래서 멈춘 뒤 자동으로 쓴다.
 */
export default function WordSheet({
  item,
  scope,
  roomId,
  userId,
  nameOf,
  showOthers = false,
  example,
  onGrade,
  onWrite,
  onClose,
}: Props) {
  const [note, setLocal] = useState(() => noteOf(roomId, userId, item.id))
  const [memo, setMemo] = useState(note.memo)
  const [said, setSaid] = useState<Source | null>(null)
  // 예문 병음은 처음엔 가려 둔다. 보이면 한자를 안 읽고 병음만 읽는다
  const [exHint, setExHint] = useState<Hint>('off')
  const [graded, setGraded] = useState<Grade | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** 기기에 중국어 음성이 없으면 알려 준다. 영어 발음으로 읽히면 배움이 망가진다 */
  const [noVoice, setNoVoice] = useState(false)

  function sayEx(text: string) {
    if (zhVoiceMissing()) {
      setNoVoice(true)
      return
    }
    setNoVoice(false)
    speak(text)
  }

  // 다른 단어를 탭하면 같은 시트가 재사용된다. 앞 단어의 메모가 남아 있으면
  // 그걸 이 단어에 저장해 버린다.
  useEffect(() => {
    const n = noteOf(roomId, userId, item.id)
    setLocal(n)
    setMemo(n.memo)
    setSaid(null)
    setExHint('off')
    setGraded(null)
  }, [roomId, userId, item.id])

  // 타자를 멈추고 0.6초 뒤에 쓴다. 한 글자마다 쓰면 localStorage 를 너무 자주 건드린다.
  useEffect(() => {
    if (memo === note.memo) return
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setLocal(setNote(roomId, userId, item.id, { memo })), 600)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [memo, note.memo, roomId, userId, item.id])

  // 닫는 순간 아직 안 쓴 메모가 있으면 흘리지 않고 쓴다
  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  function close() {
    if (timer.current) clearTimeout(timer.current)
    const latest = noteOf(roomId, userId, item.id)
    if (memo !== latest.memo) setNote(roomId, userId, item.id, { memo })
    onClose()
  }

  function mark(next: Mark) {
    // 같은 걸 다시 누르면 해제 — 토글처럼 쓰인다
    setLocal(setNote(roomId, userId, item.id, { mark: note.mark === next ? 'none' : next }))
  }

  async function sound() {
    setSaid(await play(scope, item.audio, item.text))
  }

  const tips = confusablesOf(item.text)
  const others = showOthers ? othersNotes(roomId, userId, item.id) : []

  return (
    <div className="sheet-wrap" role="dialog" aria-label={`${item.text} 단어 카드`}>
      {/* 바깥을 눌러도 닫히지만 보조기기에는 읽히지 않는다 — 읽히면 `닫기`
              버튼이 두 개가 되고, 둘 중 뭐가 뭔지 알 길이 없다. 진짜 닫기
              버튼은 아래 손잡이 하나다 */}
          <div className="sheet-scrim" aria-hidden="true" onClick={close} />
      <div className="sheet">
        {/* 손잡이를 버튼으로 둔다. 시트가 길면 위에 남는 어두운 띠가 얇아져서
            바깥을 눌러 닫기가 어렵다 — 닫을 자리가 하나는 확실히 있어야 한다 */}
        <button type="button" className="sheet-grip" aria-label="닫기" onClick={close} />

        <div className="sheet-head">
          <div className="sheet-word">
            {item.reading && <span className="sheet-reading">{item.reading}</span>}
            <span className="sheet-hanzi">{item.text}</span>
          </div>
          <button type="button" className="spk big" onClick={sound} aria-label="발음 듣기">
            {SPK}
          </button>
        </div>

        <p className="sheet-meaning">{item.meaning}</p>
        {said === 'tts' && <p className="sheet-src">선생님 녹음이 없어 기계 발음으로 들려드렸어요.</p>}
        {said === 'none' && <p className="sheet-src">이 기기에서는 소리를 낼 수 없어요.</p>}

        {/* 선생님 녹음 1순위 · 기계 발음 2순위, 배속까지 한 줄에 */}
        <TwoTierAudio scope={scope} file={item.audio} text={item.text} />

        {/* 실전 예문 — 교재에 실제로 있는 문장에서 찾아온 것이다.
            병음은 눌러야 보인다. 같이 띄워 두면 한자를 안 보고 병음만 읽는다 */}
        {example && (
          <div className="sheet-ex">
            <div className="ex-head">
              <span className="sheet-label">
                예문
                {/* 교재에서 온 문장과 앱이 들고 있는 기본 예문을 구분한다 —
                    수업에서 안 배운 문장을 배운 것처럼 보이면 안 된다 */}
                {example.source === 'basic' && <span className="ex-tag">기본</span>}
              </span>
              <div className="ex-tools">
                {ttsAvailable() && (
                  <button
                    type="button"
                    className="chip tiny"
                    aria-label="예문 듣기"
                    onClick={() => sayEx(example.text)}
                  >
                    듣기
                  </button>
                )}
                <button
                  type="button"
                  className="chip tiny"
                  aria-pressed={exHint === 'pinyin'}
                  onClick={() => setExHint((h) => (h === 'pinyin' ? 'off' : 'pinyin'))}
                >
                  {exHint === 'pinyin' ? '병음 가리기' : '병음 보기'}
                </button>
              </div>
            </div>
            <p className="ex-hanzi">
              {(() => {
                const [a, b, c] = splitAt(example.text, example.at, item.text.length)
                return (
                  <>
                    {a}
                    <mark>{b}</mark>
                    {c}
                  </>
                )
              })()}
            </p>
            {exHint === 'pinyin' && example.reading && <p className="ex-reading">{example.reading}</p>}
            <p className="ex-mean">{example.meaning}</p>
            {noVoice && <p className="hint">이 기기에 중국어 음성이 없어요.</p>}
            <Shadow scope={scope} text={example.text} label="예문 따라 말하기" />
          </div>
        )}

        {!example && <Shadow scope={scope} file={item.audio} text={item.text} />}

        {item.tip && <p className="sheet-tip">{item.tip}</p>}

        {tips.length > 0 && (
          <div className="sheet-confuse">
            <div className="sheet-label">헷갈리는 글자</div>
            {tips.map((t) => (
              <div key={t.char} className="confuse-row">
                <span className="confuse-chars">
                  <strong>{t.char}</strong>
                  {t.others.map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                </span>
                <span className="confuse-tip">{t.tip}</span>
              </div>
            ))}
          </div>
        )}

        <div className="sheet-marks" role="group" aria-label="표시">
          {MARKS.map((m) => (
            <button
              key={m.value}
              type="button"
              className={`mark-btn ${m.value}`}
              aria-pressed={note.mark === m.value}
              onClick={() => mark(m.value)}
            >
              {m.label}
            </button>
          ))}
        </div>

        <label className="field sheet-memo">
          <span>내 메모</span>
          <textarea
            rows={2}
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            placeholder="나만 보는 메모예요"
          />
        </label>

        {others.length > 0 && (
          <div className="sheet-others">
            <div className="sheet-label">다른 멤버 메모</div>
            {others.map((n) => (
              <p key={n.userId} className="other-memo">
                <strong>{nameOf?.(n.userId) ?? n.userId}</strong>
                {n.memo}
              </p>
            ))}
          </div>
        )}

        {onGrade && (
          <GradeBar
            picked={graded}
            onGrade={(g) => {
              setGraded(g)
              onGrade(g)
            }}
          />
        )}

        <div className="sheet-actions">
          <button
            type="button"
            className={`btn ${note.saved ? 'ghost' : 'primary'} wide`}
            onClick={() => setLocal(setNote(roomId, userId, item.id, { saved: !note.saved }))}
          >
            {note.saved ? '내 단어장에서 빼기' : '내 단어장에 담기'}
          </button>
          {onWrite && (
            <button
              type="button"
              className="btn ghost wide"
              onClick={() => {
                close()
                onWrite(item.text)
              }}
            >
              3단계 쓰기 연습 →
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
