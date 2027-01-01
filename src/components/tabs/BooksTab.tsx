import type { Unit } from '../../types'
import type { AppState } from '../../lib/storage'
import { ACTIVE_LANG, assignsOfBook, loadReadingBooks } from '../../lib/study'
import { doneChapterCount } from '../../lib/storage'

interface Props {
  books: Unit[]
  state: AppState
  onOpenBook: (bookId: string) => void
  onOpenReading: (bookId: string) => void
  /** 방장·운영진만. 없으면 버튼을 아예 안 보여 준다 */
  onNewBook?: () => void
}

/**
 * 교재 탭.
 *
 * 맨 위는 **지금 진행 중인 읽기 스터디 두 권**이다. 매일 여는 건 이 둘뿐이라
 * 내장 교재 목록에 섞이면 매번 찾아 내려가야 한다. 표지 모서리의 01·02 는
 * 장식이 아니라 스터디 번호다.
 */
export default function BooksTab({ books, state, onOpenBook, onOpenReading, onNewBook }: Props) {
  const reading = loadReadingBooks()
  // 화면에는 중국어만. lang 필드는 남겨 두되 거르고 보여준다.
  const shelf = books.filter((b) => b.lang === ACTIVE_LANG)

  return (
    <div className="view pad">
      <h2 className="slabel">진행 중</h2>
      <ul className="rlist">
        {reading.map((b, i) => {
          const n = assignsOfBook(b.id).length
          return (
            <li key={b.id}>
              <button type="button" className="brow live" onClick={() => onOpenReading(b.id)}>
                <span className="cover zh">
                  中
                  <span className="cover-no">{String(i + 1).padStart(2, '0')}</span>
                </span>
                <span className="bbody">
                  <b>{b.title}</b>
                  <span className="sub">{b.subtitle}</span>
                  <span className="meta">{n > 0 ? `지난 과제 ${n}개` : '아직 과제 없음'}</span>
                </span>
                <span className="chev" aria-hidden="true">
                  <svg width="8" height="13" viewBox="0 0 8 13">
                    <path d="M1.2 1.2 6.6 6.5l-5.4 5.3" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <h2 className="slabel">단어 교재</h2>
      {shelf.length === 0 ? (
        <p className="empty small">교재가 없어요.</p>
      ) : (
        <ul className="rlist">
          {shelf.map((b) => {
            const ids = b.lessons.map((l) => l.id)
            const done = doneChapterCount(state, ids)
            return (
              <li key={b.id}>
                <button type="button" className="brow" onClick={() => onOpenBook(b.id)}>
                  <span className="cover zh">中</span>
                  <span className="bbody">
                    <b>{b.title}</b>
                    {b.sourceTitle && <span className="sub">{b.sourceTitle}</span>}
                    <span className="meta">
                      {b.lessons.length}과
                      {done > 0 ? ` · ${done}과 완료` : ''}
                    </span>
                  </span>
                  <span className="chev" aria-hidden="true">
                    <svg width="8" height="13" viewBox="0 0 8 13">
                      <path d="M1.2 1.2 6.6 6.5l-5.4 5.3" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {/* 교재에 본문·단어를 넣는 곳은 여기 하나다. 방장이 올리는 `오늘 본문` 은
          그날 하루치 과제라 따로 쌓이고, 예문과 퀴즈는 교재만 본다 */}
      {onNewBook && (
        <button type="button" className="btn ghost wide newbook" onClick={onNewBook}>
          ＋ 새 교재 만들기
        </button>
      )}
    </div>
  )
}
