import { useState } from 'react'
import { loadState, saveState } from '../../lib/storage'
import { updateSrs } from '../../lib/srs'
import { dropItemId, type DropWord } from '../../lib/study'
import Flashcard, { MODE_LABEL, type LearnMode } from '../learn/Flashcard'

interface Props {
  words: DropWord[]
  onExit: () => void
}

const MODES: LearnMode[] = ['read', 'trace', 'type']

/**
 * 외우기 — 카드를 한 장씩.
 *
 * '외웠어/아직'은 SRS 에 그대로 들어간다. 퀴즈에서 쌓은 숙련도와 같은 칸을 쓰므로
 * 여기서 외운 단어는 퀴즈에서 덜 나오고, 퀴즈에서 틀린 단어는 여기서 다시 만난다.
 */
export default function LearnScreen({ words, onExit }: Props) {
  const [i, setI] = useState(0)
  const [mode, setMode] = useState<LearnMode>('read')
  const [maskReading, setMaskReading] = useState(false)
  const [maskMeaning, setMaskMeaning] = useState(false)
  const [marks, setMarks] = useState<Record<string, 'ok' | 'no'>>({})

  const word = words[i]
  if (!word) {
    onExit()
    return null
  }

  function mark(ok: boolean) {
    const id = dropItemId(word)
    const s = loadState()
    saveState({ ...s, srs: updateSrs(s.srs, id, ok ? 'correct' : 'wrong') })
    setMarks((m) => ({ ...m, [word.id]: ok ? 'ok' : 'no' }))
    if (i >= words.length - 1) onExit()
    else setI(i + 1)
  }

  return (
    <div className="view learn">
      <div className="qhead">
        <div className="qtop">
          <span className="qcount">
            {i + 1} / {words.length}
          </span>
          {mode === 'read' && (
            <div className="toggles">
              <button type="button" className="chip" aria-pressed={maskReading} onClick={() => setMaskReading((v) => !v)}>
                병음 가리기
              </button>
              <button type="button" className="chip" aria-pressed={maskMeaning} onClick={() => setMaskMeaning((v) => !v)}>
                뜻 가리기
              </button>
            </div>
          )}
        </div>
        <div className="seg" role="tablist" aria-label="연습 방식">
          {MODES.map((m) => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}>
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
        <div className="pbar">
          {words.map((w, j) => (
            <button
              key={w.id}
              className={`pseg ${j === i ? 'cur' : (marks[w.id] ?? '')}`}
              aria-label={`${j + 1}번째 단어로`}
              onClick={() => setI(j)}
            />
          ))}
        </div>
      </div>

      <div className="stage">
        <Flashcard
          word={word}
          mode={mode}
          maskReading={maskReading}
          maskMeaning={maskMeaning}
          onSwipe={(dir) => mark(dir === 'right')}
        />
      </div>

      <p className="hint center">
        {mode === 'read' ? '좌우로 밀어도 됩니다' : mode === 'trace' ? '흐린 글자 위에 손가락으로 덧쓰세요' : ''}
      </p>

      <div className="two-up">
        <button type="button" className="btn ghost" onClick={() => mark(false)}>
          아직 모르겠어
        </button>
        <button type="button" className="btn sage" onClick={() => mark(true)}>
          외웠어
        </button>
      </div>
      <button type="button" className="btn ghost wide" onClick={onExit}>
        그만하기
      </button>
    </div>
  )
}
