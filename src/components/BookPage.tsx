import { useEffect, useState } from 'react'
import type { Unit } from '../types'
import type { QuizRequest } from '../lib/quiz'
import QuizScopePicker, { type ScopeChoice } from './QuizScopePicker'
import SectionView from './SectionView'
import { bookFill, bookMastery, chapterMastery, pct, sectionHasContent } from '../lib/progress'
import { doneChapterCount, isChapterDone, type AppState } from '../lib/storage'
import { checkAudioFiles } from '../lib/audio'
import { bookAudioFiles } from '../lib/lessonModel'
import { bookLogDays } from '../lib/studyLog'
import { SOURCE_LABEL } from './Shelf'

interface Props {
  books: Unit[]
  book: Unit
  state: AppState
  onQuiz: (request: QuizRequest) => void
  onBack: () => void
  onOpenChapter: (chapterId: string) => void
  onEdit: () => void
}

export default function BookPage({ books, book, state, onQuiz, onBack, onOpenChapter, onEdit }: Props) {
  const [tab, setTab] = useState<'chapters' | 'content'>('chapters')
  const [showPicker, setShowPicker] = useState(false)
  const [audioOk, setAudioOk] = useState<Set<string>>(new Set())
  const lang = book.lang // 오디오·이미지 네임스페이스

  const chapterIds = book.lessons.map((l) => l.id)
  const done = doneChapterCount(state, chapterIds)
  // "이어서" 버튼이 가리킬 챕터 = 아직 완료 표시가 없는 첫 챕터
  const nextChapter = book.lessons.find((l) => !isChapterDone(state, l.id)) ?? book.lessons[0]
  const logDays = bookLogDays(chapterIds)
  const mastery = bookMastery(book, state)
  const fill = bookFill(book)

  useEffect(() => {
    const files = bookAudioFiles(book)
    if (files.length > 0) checkAudioFiles({ bookId: book.id, lang }, files).then(setAudioOk)
  }, [book, lang])

  const scopeChoices: ScopeChoice[] = [
    { scope: { type: 'book', bookId: book.id }, label: `교재 전체 — ${book.title}` },
    ...book.lessons.map((l) => ({ scope: { type: 'chapter' as const, chapterId: l.id }, label: l.title })),
    { scope: { type: 'review' }, label: '오늘 복습할 것' },
    { scope: { type: 'wrong', days: 7 }, label: '최근 일주일 틀린 것' },
  ]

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
        <div className="book-head">
          <span className="cover zh big">中</span>
          <div className="book-head-body">
            <h1 className="book-page-title">{book.title}</h1>
            {book.sourceTitle && (
              <p className="book-source-line">
                {book.sourceType ? SOURCE_LABEL[book.sourceType] : ''} {book.sourceTitle}
              </p>
            )}
            <p className="book-progress-text">
              {done}/{book.lessons.length}과 완료
              {logDays > 0 && ` · ${logDays}일 기록`}
            </p>
            {mastery.total > 0 && (
              <p className="book-progress-text">
                {mastery.mastered}/{mastery.total} 익힘 · {pct(mastery.ratio)}%
              </p>
            )}
            {/* 교재를 얼마나 채웠는지 — 다 채운 책에는 굳이 안 보여준다 */}
            {fill.ratio < 1 && (
              <p className="book-progress-text fill-line">
                소단원 {fill.filled}/{fill.total} 채움 — 빈 곳은 점선으로 표시돼요
              </p>
            )}
          </div>
        </div>

        {nextChapter && (
          <button className="btn primary big" onClick={() => onOpenChapter(nextChapter.id)}>
            {done === 0 ? '학습 시작하기' : done >= book.lessons.length ? '다시 보기' : `이어서 — ${nextChapter.title}`}
          </button>
        )}

        <button className="btn ghost wide" onClick={() => setShowPicker(true)}>
          이 교재로 퀴즈
        </button>

        <div className="seg book-tabs" role="tablist" aria-label="보기 방식">
          <button role="tab" aria-selected={tab === 'chapters'} onClick={() => setTab('chapters')}>
            챕터
          </button>
          <button role="tab" aria-selected={tab === 'content'} onClick={() => setTab('content')}>
            내용 보기
          </button>
        </div>

        {tab === 'chapters' ? (
          <div className="chapter-list">
            {book.lessons.map((lesson) => {
              const isDone = isChapterDone(state, lesson.id)
              const isNext = lesson.id === nextChapter?.id && !isDone
              const cm = chapterMastery(book, lesson, state)
              const emptyCount = lesson.sections.filter((s) => !sectionHasContent(s)).length
              return (
                <button
                  key={lesson.id}
                  className={`node ${isDone ? 'done' : ''} ${isNext ? 'next' : ''}`}
                  onClick={() => onOpenChapter(lesson.id)}
                >
                  <span className="node-label">
                    {lesson.title}
                    {lesson.context && <span className="node-context"> · {lesson.context}</span>}
                    {/* 숙달도는 완료 표시와 별개 — 퀴즈로 익힌 만큼만 찬다 */}
                    {cm.total > 0 && (
                      <span className="node-bar">
                        <span className="node-bar-fill" style={{ width: `${pct(cm.ratio)}%` }} />
                      </span>
                    )}
                  </span>
                  <span className="node-count">
                    {cm.total > 0 ? `${pct(cm.ratio)}%` : emptyCount > 0 ? '비어 있음' : '0개'}
                  </span>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="content-view">
            {book.lessons.map((lesson) => (
              <div key={lesson.id} className="content-chapter">
                <h3 className="content-ch-title">{lesson.title}</h3>
                {lesson.sections.map((section) => (
                  <SectionView key={section.id} book={book} chapter={lesson} section={section} audioOk={audioOk} />
                ))}
              </div>
            ))}
            <p className="vocab-hint">
              소리 아이콘은 mp3 가 있는 항목이에요. 편집 화면에서 올리거나 <code>public/audio/{lang}/</code> 폴더에
              넣으면 켜집니다.
            </p>
          </div>
        )}
      </div>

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
