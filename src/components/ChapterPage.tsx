// 챕터 학습 화면 — 이 앱의 중심 화면.
// 교재 내용(SectionView)과 내 학습 기록(StudyLogTimeline)을 위아래로 놓고,
// 퀴즈 진입과 완료 표시를 그 사이에 둔다.
import { useEffect, useState } from 'react'
import type { Lesson, Unit } from '../types'
import type { QuizRequest } from '../lib/quiz'
import type { AppState } from '../lib/storage'
import { chapterMastery, pct } from '../lib/progress'
import { lessonAudioFiles } from '../lib/lessonModel'
import { checkAudioFiles } from '../lib/audio'
import QuizScopePicker, { type ScopeChoice } from './QuizScopePicker'
import SectionView from './SectionView'
import StudyLogTimeline from './StudyLogTimeline'
import HintToggle from './reading/HintToggle'
import TonedText, { type Hint } from './reading/TonedText'
import { noteOf, savedItemIds } from '../lib/notes'
import WordSheet, { type SheetItem } from './word/WordSheet'
import WriteDrill from './learn/WriteDrill'

interface Props {
  books: Unit[]
  state: AppState
  book: Unit
  chapter: Lesson
  isDone: boolean
  onBack: () => void
  onQuiz: (request: QuizRequest) => void
  onMarkDone: () => void
  onEdit: () => void
  /** 학습 기록이 바뀌었을 때 */
  onLogChange?: () => void
  /** 지금 보고 있는 방. 개인 필기가 여기에 매달린다 */
  roomId: string
  userId: string
  nameOf?: (memberId: string) => string
}

const HINT_KEY = 'language-study-hint-v1'
const OTHERS_KEY = 'language-study-show-others-v1'

/** 책 한 권 안의 세 갈래 */
type Pane = 'text' | 'vocab' | 'write'

const PANE_LABEL: Record<Pane, string> = { text: '본문', vocab: '단어장', write: '쓰기' }

export default function ChapterPage({
  books,
  state,
  book,
  chapter,
  isDone,
  onBack,
  onQuiz,
  onMarkDone,
  onEdit,
  onLogChange,
  roomId,
  userId,
  nameOf,
}: Props) {
  const sections = chapter.sections
  const chapterNo = book.lessons.findIndex((l) => l.id === chapter.id) + 1
  const lang = book.lang // 오디오·이미지 네임스페이스
  const [audioOk, setAudioOk] = useState<Set<string>>(new Set())
  const [showPicker, setShowPicker] = useState(false)
  // 힌트와 `다른 멤버 메모 보기`는 기기에 남긴다 — 화면을 옮길 때마다 다시
  // 고르게 하면 성가시다. 둘 다 보기 설정이라 서버에 둘 이유가 없다.
  const [hint, setHint] = useState<Hint>(() => (localStorage.getItem(HINT_KEY) as Hint) || 'pinyin')
  const [showOthers, setShowOthers] = useState(() => localStorage.getItem(OTHERS_KEY) === '1')
  const [picked, setPicked] = useState<SheetItem | null>(null)
  const [writing, setWriting] = useState<string[] | null>(null)
  const [pane, setPane] = useState<Pane>('text')
  const [savedOnly, setSavedOnly] = useState(false)

  function chooseHint(h: Hint) {
    setHint(h)
    localStorage.setItem(HINT_KEY, h)
  }

  function toggleOthers() {
    const next = !showOthers
    setShowOthers(next)
    localStorage.setItem(OTHERS_KEY, next ? '1' : '0')
  }

  useEffect(() => {
    const files = lessonAudioFiles(chapter)
    if (files.length > 0) checkAudioFiles({ bookId: book.id, lang }, files).then(setAudioOk)
    else setAudioOk(new Set())
  }, [book.id, lang, chapter])

  // 소단원이 여럿일 때만 소단원 범위를 따로 보여준다 (하나뿐이면 챕터와 같다)
  const scopeChoices: ScopeChoice[] = [
    ...(sections.length > 1
      ? sections.map((s) => ({ scope: { type: 'section' as const, sectionId: s.id }, label: `📂 ${s.title}` }))
      : []),
    { scope: { type: 'chapter', chapterId: chapter.id }, label: `이 챕터 — ${chapter.title}` },
    { scope: { type: 'book', bookId: book.id }, label: `교재 전체 — ${book.title}` },
    { scope: { type: 'review' }, label: '오늘 복습할 것' },
    { scope: { type: 'wrong', days: 7 }, label: '최근 일주일 틀린 것' },
  ]

  const mastery = chapterMastery(book, chapter, state)

  // 단어장·쓰기 갈래가 쓰는 이 과의 단어들
  const words: SheetItem[] = sections.flatMap((sec) =>
    sec.words.map((w) => ({ id: w.id, text: w.text, reading: w.reading, meaning: w.meaning, audio: w.audio }))
  )
  const mine = new Set(savedItemIds(roomId, userId))
  const shown = savedOnly ? words.filter((w) => mine.has(w.id)) : words

  return (
    <>
      <header className="top">
        <button className="backb" onClick={onBack} aria-label="뒤로">
          <svg width="11" height="17" viewBox="0 0 11 17" aria-hidden="true">
            <path d="M9 1.5 1.8 8.5 9 15.5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <span className="toptitle">{book.title}</span>
        <button className="linkish" onClick={onEdit}>
          편집
        </button>
      </header>

      <div className="view">
        <div className="page-head">
          <p className="eyebrow">{chapterNo}</p>
          <h1>{chapter.title}</h1>
          {chapter.context && <p className="page-sub">{chapter.context}</p>}
        </div>

        {/* 숙달도(퀴즈로 익힌 정도)와 완료 표시는 서로 다른 것이라 따로 보여준다 */}
        {mastery.total > 0 && (
          <div className="mastery-line">
            <div className="mastery-bar">
              <div className="mastery-fill" style={{ width: `${pct(mastery.ratio)}%` }} />
            </div>
            <span className="mastery-text">
              {mastery.mastered}/{mastery.total} 익힘
            </span>
            {isDone && <span className="done-tag">완료</span>}
          </div>
        )}

        <div className="switcher three" role="tablist" aria-label="보기">
          <span className="switcher-thumb" data-at={pane} aria-hidden="true" />
          {(Object.keys(PANE_LABEL) as Pane[]).map((v) => (
            <button key={v} role="tab" aria-selected={pane === v} onClick={() => setPane(v)}>
              {PANE_LABEL[v]}
            </button>
          ))}
        </div>

        {pane !== 'write' && <HintToggle value={hint} onChange={chooseHint} />}

        {pane === 'text' && (
          <>
            {sections.map((section) => (
              <SectionView
                key={section.id}
                book={book}
                chapter={chapter}
                section={section}
                audioOk={audioOk}
                state={state}
                hint={hint}
                roomId={roomId}
                userId={userId}
                onPick={setPicked}
              />
            ))}

            <label className="row-toggle">
              <input type="checkbox" checked={showOthers} onChange={toggleOthers} />
              <span>다른 멤버 메모 보기</span>
            </label>
          </>
        )}

        {pane === 'vocab' && (
          <section className="card">
            <div className="card-head">
              <h2>단어장</h2>
              <span className="count-chip">{shown.length}개</span>
            </div>
            <label className="row-toggle">
              <input type="checkbox" checked={savedOnly} onChange={() => setSavedOnly((v) => !v)} />
              <span>내가 담은 것만</span>
            </label>
            {shown.length === 0 ? (
              <p className="hint">
                {savedOnly ? '아직 담은 단어가 없어요. 본문에서 단어를 눌러 담아 보세요.' : '이 과에는 단어가 없어요.'}
              </p>
            ) : (
              <ol className="ten-list">
                {shown.map((w) => (
                  <li key={w.id} className={`ten-row mark-${noteOf(roomId, userId, w.id).mark}`}>
                    <button
                      type="button"
                      className="ten-hit"
                      aria-label={`${w.text} 자세히 보기`}
                      onClick={() => setPicked(w)}
                    />
                    <span className="ten-text">
                      <TonedText
                        text={w.text}
                        reading={w.reading}
                        hint={hint}
                        readingClass="ten-reading"
                        textClass="ten-hanzi"
                      />
                    </span>
                    <span className="ten-mean">{w.meaning}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}

        {pane === 'write' && (
          <section className="card">
            <div className="card-head">
              <h2>쓰기</h2>
              <span className="count-chip">{words.length}개</span>
            </div>
            {words.length === 0 ? (
              <p className="hint">이 과에는 쓸 단어가 없어요.</p>
            ) : (
              <>
                <div className="write-grid">
                  {words.map((w) => (
                    <button key={w.id} type="button" className="write-chip" onClick={() => setWriting([w.text])}>
                      <span className="write-hanzi">{w.text}</span>
                      <span className="write-mean">{w.meaning}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn primary wide"
                  onClick={() => setWriting(shown.map((w) => w.text))}
                >
                  처음부터 이어서 쓰기
                </button>
              </>
            )}
          </section>
        )}

        <div className="chapter-actions">
          <button className="btn primary big" onClick={() => setShowPicker(true)}>
            퀴즈로 복습
          </button>
          <button className={`btn wide ${isDone ? 'danger' : 'ghost'}`} onClick={onMarkDone}>
            {isDone ? '완료 표시 취소' : '오늘 학습 완료로 표시'}
          </button>
        </div>

        <hr className="divider" />

        <StudyLogTimeline lang={lang} chapterId={chapter.id} onChange={onLogChange} />
      </div>

      {picked && (
        <WordSheet
          item={picked}
          scope={{ bookId: book.id, lang }}
          roomId={roomId}
          userId={userId}
          nameOf={nameOf}
          showOthers={showOthers}
          onWrite={(t) => setWriting([t])}
          onClose={() => setPicked(null)}
        />
      )}

      {writing && <WriteDrill words={writing} onClose={() => setWriting(null)} />}

      {showPicker && (
        <QuizScopePicker
          books={books}
          state={state}
          audioOk={audioOk}
          choices={scopeChoices}
          onClose={() => setShowPicker(false)}
          onStart={(req) => {
            setShowPicker(false)
            onQuiz(req)
          }}
        />
      )}
    </>
  )
}
