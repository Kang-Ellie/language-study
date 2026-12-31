import { useMemo, useState } from 'react'
import type { StudyItem, Unit } from '../../types'
import type { AppState } from '../../lib/storage'
import type { QuizRequest } from '../../lib/quiz'
import { TEN, WHY_LABEL, todayTen, whyOf } from '../../lib/today'
import { noteOf } from '../../lib/notes'
import WordSheet, { type SheetItem } from '../word/WordSheet'
import WriteDrill from '../learn/WriteDrill'
import TonedText, { type Hint } from '../reading/TonedText'
import HintToggle from '../reading/HintToggle'

interface Props {
  books: Unit[]
  roomName: string
  state: AppState
  roomId: string
  userId: string
  nameOf?: (memberId: string) => string
  onQuiz: (req: QuizRequest) => void
}

/**
 * 오늘 볼 10개. 방과 책을 바꾸면 내용이 따라 바뀐다.
 *
 * 이 화면은 **모아보기**다. 여기서 외우는 게 아니라, 오늘 뭘 봐야 하는지
 * 한 화면에서 보고 들어가는 곳이다. 그래서 단어를 누르면 바로 단어 카드가
 * 뜨고, 아래 버튼으로 퀴즈나 쓰기로 넘어간다.
 */
export default function TodayTen({ books, roomName, state, roomId, userId, nameOf, onQuiz }: Props) {
  const [hint, setHint] = useState<Hint>('pinyin')
  const [picked, setPicked] = useState<SheetItem | null>(null)
  const [writing, setWriting] = useState<string | null>(null)

  const ten = useMemo(
    () => todayTen(books, state, roomId, userId, TEN),
    [books, state, roomId, userId]
  )

  const scope = { lang: 'zh', bookId: ten[0]?.bookId }
  const dueCount = ten.filter((i) => whyOf(i, state, roomId, userId) === 'due').length

  if (books.length === 0) {
    return (
      <div className="view pad">
        <section className="card">
          <h2>{roomName}</h2>
          <p className="hint">이 방에 아직 책이 없어요. 방 설정에서 책을 골라 주세요.</p>
        </section>
      </div>
    )
  }

  if (ten.length === 0) {
    return (
      <div className="view pad">
        <section className="card">
          <h2>오늘 볼 단어</h2>
          <p className="hint">오늘 복습할 게 없어요. 교재에서 새 과를 열어 보세요.</p>
        </section>
      </div>
    )
  }

  return (
    <div className="view pad">
      <section className="card">
        <div className="card-head">
          <h2>오늘 볼 단어</h2>
          <span className="count-chip">{ten.length}개</span>
        </div>
        <p className="hint">
          {roomName} · {dueCount > 0 ? `복습 ${dueCount}개가 오늘까지예요` : '복습 만기는 없어요'}
        </p>

        <HintToggle value={hint} onChange={setHint} />

        <ol className="ten-list">
          {ten.map((item) => {
            const why = whyOf(item, state, roomId, userId)
            const mark = noteOf(roomId, userId, item.id).mark
            return (
              <li key={item.id} className={`ten-row mark-${mark}`}>
                <button
                  type="button"
                  className="ten-hit"
                  aria-label={`${item.text} 자세히 보기`}
                  onClick={() => setPicked(toSheet(item))}
                />
                <span className={`why why-${why}`}>{WHY_LABEL[why]}</span>
                <span className="ten-text">
                  <TonedText
                    text={item.text}
                    reading={item.reading}
                    hint={hint}
                    readingClass="ten-reading"
                    textClass="ten-hanzi"
                  />
                </span>
                <span className="ten-mean">{item.meaning}</span>
              </li>
            )
          })}
        </ol>
      </section>

      <div className="today-actions">
        <button
          type="button"
          className="btn primary wide"
          onClick={() =>
            onQuiz({
              scope: { type: 'review' },
              count: ten.length,
              kinds: ['pick', 'match', 'listen', 'type'],
              useSrsWeight: true,
            })
          }
        >
          이 {ten.length}개로 퀴즈
        </button>
        <button
          type="button"
          className="btn ghost wide"
          onClick={() => setWriting(ten.map((i) => i.text).join(''))}
        >
          이어서 쓰기 연습
        </button>
      </div>

      {picked && (
        <WordSheet
          item={picked}
          scope={scope}
          roomId={roomId}
          userId={userId}
          nameOf={nameOf}
          onWrite={setWriting}
          onClose={() => setPicked(null)}
        />
      )}
      {writing && <WriteDrill text={writing} onClose={() => setWriting(null)} />}
    </div>
  )
}

function toSheet(i: StudyItem): SheetItem {
  return { id: i.id, text: i.text, reading: i.reading, meaning: i.meaning, audio: i.audio }
}
