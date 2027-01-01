import { useCallback, useEffect, useMemo, useState } from 'react'
import type { LessonResult, Unit } from './types'
import { loadState, recordStudy, saveState, today, type AppState } from './lib/storage'
import type { MigrationReport } from './lib/migrate'
import { defaultRequest, type QuizRequest } from './lib/quiz'
import { booksOfLang, getAllBooks } from './lib/books'
import { canManageAssignments, currentMember, loadMembers, loadSession, saveSession } from './lib/auth'
import { OFFLINE, pullAll, pushBookSafe, type SyncState } from './lib/remote/sync'
import { assignOfWeek, canUpload, mondayOf } from './lib/remote/assigns'
import WeekUpload from './components/reading/WeekUpload'
import OwnerPicker from './components/admin/OwnerPicker'
import { asCheckIns } from './lib/remote/checkins'
import { ensureRoom, newRoom, roleOf, roomsOf, setCurrentRoom, setRoomBooks } from './lib/rooms'
import { ACTIVE_LANG, loadReadingBooks, type DropWord } from './lib/study'
import LoginGate from './components/auth/LoginGate'
import AdminPanel from './components/auth/AdminPanel'
import { StudySwitcher, TabBar, TopBar, type Tab, type TodayView } from './components/shell/Chrome'
import TodayWords from './components/today/TodayWords'
import RoomSwitcher from './components/shell/RoomSwitcher'
import NewRoomModal from './components/shell/NewRoomModal'
import RoomSettings from './components/shell/RoomSettings'
import Editor from './components/Editor'
import DropEditor from './components/word/DropEditor'
import ReadingToday from './components/reading/ReadingToday'
import AssignEditor from './components/reading/AssignEditor'
import BooksTab from './components/tabs/BooksTab'
import LogTab from './components/tabs/LogTab'
import BookPage from './components/BookPage'
import ChapterPage from './components/ChapterPage'
import LessonScreen from './components/LessonScreen'
import Complete from './components/Complete'

/** 탭 위에 겹쳐 뜨는 화면들. 탭 자체는 따로 들고 있다. */
type Overlay =
  | null
  | { name: 'dropEdit' }
  | { name: 'assignEdit'; bookId: string }
  | { name: 'profile' }
  | { name: 'book'; bookId: string }
  | { name: 'bookEdit'; bookId?: string }
  | { name: 'weekUp'; bookId: string; week: string }
  | { name: 'chapter'; bookId: string; chapterId: string }
  | { name: 'quiz'; request: QuizRequest; backTo: Overlay; extraBook?: Unit }
  | { name: 'done'; result: LessonResult; backTo: Overlay }

export default function App({ report }: { report?: MigrationReport }) {
  const [state, setState] = useState<AppState>(loadState)
  const [session, setSession] = useState(loadSession)
  const [tab, setTab] = useState<Tab>('today')
  const [readingBook, setReadingBook] = useState('rb-1')
  /** 전환기에서 고른 책. 비어 있으면 방의 첫 책을 쓴다 */
  const [pickedBook, setPickedBook] = useState<string | null>(null)
  /** 오늘 탭 안의 화면. 기본은 모아보기 */
  const [view, setView] = useState<TodayView>('word')
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [ver, setVer] = useState(0) // localStorage 변경을 리액트에 알리는 신호
  const [toastMsg, setToastMsg] = useState('')
  const [notice, setNotice] = useState<string[]>(report?.ran ? (report.notes ?? []) : [])

  useEffect(() => {
    saveState(state)
  }, [state])

  const toast = useCallback((m: string) => {
    setToastMsg(m)
    window.setTimeout(() => setToastMsg((cur) => (cur === m ? '' : cur)), 1800)
  }, [])

  const refresh = useCallback(() => {
    setVer((v) => v + 1)
    setState(loadState())
  }, [])

  // ── 서버에서 받아 오기 ────────────────────────────────
  // 앱이 켜질 때 한 번. 실패해도 앱을 세우지 않는다 — 지하철에서 열었는데
  // 책장이 비어 있으면 그날 공부는 없던 일이 된다
  const [sync, setSync] = useState<SyncState>(OFFLINE)
  useEffect(() => {
    let alive = true
    pullAll().then((s) => {
      if (!alive) return
      setSync(s)
      if (s.online) refresh()
    })
    return () => {
      alive = false
    }
  }, [refresh])

  // ver 는 localStorage 가 바뀌었다는 신호다 — eslint 는 외부 저장소를 모른다
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const members = useMemo(() => loadMembers(), [ver, session])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const allBooks = useMemo(() => getAllBooks(), [ver])
  const zhBooks: Unit[] = useMemo(() => booksOfLang(allBooks, ACTIVE_LANG), [allBooks])

  const me = session ? currentMember() : null
  const viewer = me ? { id: me.id, admin: !!session?.admin, name: me.name } : null

  // 지금 보고 있는 방. 개인 필기·출석·권한이 전부 여기에 매달린다.
  const viewerId = viewer?.id
  const room = useMemo(
    () => (viewerId ? ensureRoom(viewerId, zhBooks.map((b) => b.id)) : null),
    // ver 는 localStorage 가 바뀌었다는 신호다 — eslint 는 외부 저장소를 모른다
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewerId, zhBooks, ver]
  )
  // 서버에서 받은 남들의 인증. `오늘 함께한 사람`이 실제로 함께하려면 필요하다
  const remoteCheckIns = useMemo(
    () => asCheckIns(sync.checkIns, (userId) => userId),
    [sync.checkIns]
  )
  const nameOf = useCallback(
    (id: string) => members.find((m) => m.id === id)?.name ?? '멤버',
    [members]
  )
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const myRooms = useMemo(() => (viewerId ? roomsOf(viewerId) : []), [viewerId, ver])
  const role = viewerId && room ? roleOf(room.id, viewerId) : null
  /** 이 방이 쓰는 책만. 라이브러리 전체가 아니라 방이 고른 것 */
  const roomBooks = useMemo(
    () => (room ? zhBooks.filter((b) => room.bookIds.includes(b.id)) : []),
    [room, zhBooks]
  )
  const [showNewRoom, setShowNewRoom] = useState(false)
  // 방을 바꾸면 그 방에 없는 책을 가리키고 있을 수 있다
  const roomBookId = pickedBook && roomBooks.some((b) => b.id === pickedBook) ? pickedBook : roomBooks[0]?.id ?? null
  const setRoomBookId = (id: string) => setPickedBook(id)

  if (notice.length > 0) {
    return (
      <div className="gate">
        <div className="gate-box">
          <h1 className="gate-title">저장된 기록을 새 방식으로 옮겼어요</h1>
          {notice.map((n, i) => (
            <p className="gate-sub" key={i}>
              {n}
            </p>
          ))}
          <button className="btn primary big" onClick={() => setNotice([])}>
            확인
          </button>
        </div>
      </div>
    )
  }

  if (!viewer) {
    return (
      <LoginGate
        onDone={() => {
          setSession(loadSession())
          refresh()
        }}
      />
    )
  }

  function setAdmin(on: boolean) {
    const s = loadSession()
    if (!s) return
    const next = { ...s, admin: on }
    saveSession(next)
    setSession(next)
  }

  function startQuiz(request: QuizRequest, backTo: Overlay) {
    setOverlay({ name: 'quiz', request, backTo })
  }

  function finishQuiz(result: LessonResult, backTo: Overlay) {
    setState((s) => recordStudy(s, result.xp))
    setOverlay({ name: 'done', result, backTo })
  }

  // ── 겹쳐 뜨는 화면 ────────────────────────────────────
  if (overlay?.name === 'quiz') {
    const back = overlay.backTo
    // 오늘 단어는 교재가 아니므로 임시 한 권으로 감싸 엔진에 같이 넘긴다
    const quizBooks = overlay.extraBook ? [...zhBooks, overlay.extraBook] : zhBooks
    return (
      <div className="app">
        <LessonScreen
          lang={ACTIVE_LANG}
          books={quizBooks}
          request={overlay.request}
          isReview={overlay.request.scope.type === 'review'}
          state={state}
          setState={setState}
          onExit={() => setOverlay(back)}
          onFinish={(r) => finishQuiz(r, back)}
        />
      </div>
    )
  }

  if (overlay?.name === 'done') {
    const back = overlay.backTo
    return (
      <div className="app">
        <Complete result={overlay.result} state={state} onContinue={() => setOverlay(back)} />
      </div>
    )
  }

  if (overlay?.name === 'dropEdit') {
    return (
      <div className="app">
        <TopBar title="단어 세트" onBack={() => setOverlay(null)} />
        <DropEditor
          date={today()}
          createdBy={viewer.id}
          onDone={() => {
            setOverlay(null)
            refresh()
          }}
          onBack={() => setOverlay(null)}
          toast={toast}
        />
        <Toast msg={toastMsg} />
      </div>
    )
  }

  if (overlay?.name === 'assignEdit') {
    const books = loadReadingBooks()
    const book = books.find((b) => b.id === overlay.bookId) ?? books[0]
    return (
      <div className="app">
        <TopBar title={book.title} onBack={() => setOverlay(null)} />
        <AssignEditor
          book={book}
          date={today()}
          createdBy={viewer.id}
          onDone={() => {
            setOverlay(null)
            refresh()
          }}
          onBack={() => setOverlay(null)}
          toast={toast}
        />
        <Toast msg={toastMsg} />
      </div>
    )
  }

  if (overlay?.name === 'profile') {
    return (
      <div className="app">
        <TopBar title="프로필" onBack={() => setOverlay(null)} />
        <AdminPanel
          viewer={viewer}
          role={role}
          onAdmin={setAdmin}
          onSignOut={() => {
            setSession(null)
            setOverlay(null)
          }}
          toast={toast}
        />
        {room && (
          <div className="view pad no-top">
            <RoomSettings
              room={room}
              role={role}
              viewerId={viewer.id}
              members={members}
              library={zhBooks}
              onChange={refresh}
              toast={toast}
            />
            {/* 책별 담당자는 방 권한과 따로다. 방장만 세울 수 있다 */}
            {viewer.admin && roomBooks.length > 0 && (
              <OwnerPicker
                books={roomBooks}
                members={members}
                owners={sync.owners}
                onChange={() => void pullAll().then(setSync)}
                toast={toast}
              />
            )}
            {!sync.online && (
              <p className="hint">
                {sync.problem ?? '서버에 연결되어 있지 않아 이 기기에 있는 것만 보여요.'}
              </p>
            )}
          </div>
        )}
        <Toast msg={toastMsg} />
      </div>
    )
  }

  if (overlay?.name === 'chapter') {
    const book = allBooks.find((b) => b.id === overlay.bookId)
    const chapter = book?.lessons.find((l) => l.id === overlay.chapterId)
    if (!book || !chapter) {
      setOverlay(null)
      return null
    }
    const self: Overlay = { name: 'chapter', bookId: book.id, chapterId: chapter.id }
    return (
      <div className="app">
        <ChapterPage
          book={book}
          chapter={chapter}
          roomId={room?.id ?? ''}
          userId={viewer.id}
          nameOf={nameOf}
          isDone={state.progress[chapter.id]?.markedDone === true}
          onBack={() => setOverlay({ name: 'book', bookId: book.id })}
          books={zhBooks}
          state={state}
          onQuiz={(request) => startQuiz(request, self)}
          onMarkDone={() => refresh()}
          onLogChange={refresh}
          onEdit={() => {
            if (!canManageAssignments(viewer)) return toast('교재 편집은 방장과 운영진만 할 수 있어요.')
            setOverlay({ name: 'bookEdit', bookId: book.id })
          }}
        />
        <Toast msg={toastMsg} />
      </div>
    )
  }

  // 교재 편집 — 본문·새 단어를 책 자체에 넣는다.
  // 방장이 올리는 `오늘 본문` 과 다른 것이다. 그쪽은 그날 하루치 과제라
  // 별도 저장소에 들어가고, 예문·퀴즈가 보는 교재에는 안 쌓인다.
  // 월요일 주간 업로드 — 이 책 담당자만
  if (overlay?.name === 'weekUp') {
    const book = zhBooks.find((b) => b.id === overlay.bookId)
    if (!book || !viewer) {
      setOverlay(null)
      return null
    }
    return (
      <div className="app">
        <WeekUpload
          key={`wu-${ver}-${overlay.bookId}-${overlay.week}`}
          book={book}
          week={overlay.week}
          userId={viewer.id}
          existing={assignOfWeek(sync.assigns, book.id, mondayOf(overlay.week))}
          onDone={() => {
            void pullAll().then(setSync)
            setOverlay(null)
          }}
          onBack={() => setOverlay(null)}
          toast={toast}
        />
        <Toast msg={toastMsg} />
      </div>
    )
  }

  if (overlay?.name === 'bookEdit') {
    const base = overlay.bookId ? allBooks.find((b) => b.id === overlay.bookId) : undefined
    return (
      <div className="app">
        <Editor
          key={`e-${ver}-${overlay.bookId ?? 'new'}`}
          lang={ACTIVE_LANG}
          initial={base}
          onDone={(savedId) => {
            // 만든 책을 지금 방에 바로 넣는다. 이걸 안 하면 책은 생겼는데
            // 예문에도 퀴즈에도 안 잡혀서, 방 설정까지 찾아 들어가 체크해야
            // 비로소 쓰인다 — 만든 사람은 그걸 알 길이 없다
            if (savedId && room && !room.bookIds.includes(savedId)) {
              setRoomBooks(room.id, [...room.bookIds, savedId])
            }
            // 서버에도 올린다. 실패해도 로컬에는 남아 있으므로 저장을 눌렀는데
            // 아무 데도 안 남는 일은 없다 — 다음에 켤 때 다시 올라간다
            if (savedId && viewer) {
              const book = getAllBooks().find((b) => b.id === savedId)
              if (book) {
                void pushBookSafe(book, viewer.id).then((problem) => {
                  if (problem) toast('이 기기에는 저장됐어요. 서버 전송은 나중에 다시 시도해요.')
                })
              }
            }
            refresh()
            setOverlay(savedId ? { name: 'book', bookId: savedId } : null)
          }}
          onBack={() => setOverlay(overlay.bookId ? { name: 'book', bookId: overlay.bookId } : null)}
        />
        <Toast msg={toastMsg} />
      </div>
    )
  }

  if (overlay?.name === 'book') {
    const book = allBooks.find((b) => b.id === overlay.bookId)
    if (!book) {
      setOverlay(null)
      return null
    }
    const self: Overlay = { name: 'book', bookId: book.id }
    return (
      <div className="app">
        <BookPage
          books={zhBooks}
          book={book}
          state={state}
          onQuiz={(request) => startQuiz(request, self)}
          onBack={() => setOverlay(null)}
          onOpenChapter={(chapterId) => setOverlay({ name: 'chapter', bookId: book.id, chapterId })}
          onEdit={() => {
            if (!canManageAssignments(viewer)) return toast('교재 편집은 방장과 운영진만 할 수 있어요.')
            setOverlay({ name: 'bookEdit', bookId: book.id })
          }}
        />
        <Toast msg={toastMsg} />
      </div>
    )
  }

  // ── 탭 ───────────────────────────────────────────────
  const profileButton = (
    <button className="avatar-btn" onClick={() => setOverlay({ name: 'profile' })} aria-label="프로필">
      <span className="ava">{viewer.name.slice(0, 1)}</span>
    </button>
  )

  return (
    <div className="app">
      <TopBar right={profileButton} />
      <RoomSwitcher
        rooms={myRooms}
        room={room}
        role={role}
        books={roomBooks}
        bookId={roomBookId}
        onRoom={(id) => {
          setCurrentRoom(id)
          refresh()
        }}
        onBook={setRoomBookId}
        onNewRoom={() => setShowNewRoom(true)}
      />
      {tab === 'today' && <StudySwitcher view={view} onView={setView} />}

      {tab === 'today' && view === 'word' && room && (
        <TodayWords
          key={`w-${ver}-${room.id}`}
          viewer={viewer}
          members={members}
          books={roomBooks}
          roomName={room.name}
          state={state}
          roomId={room.id}
          nameOf={nameOf}
          refresh={refresh}
          toast={toast}
          onSrs={(apply) => setState((st) => ({ ...st, srs: apply(st.srs) }))}
          remoteCheckIns={remoteCheckIns}
          onEditDrop={() => setOverlay({ name: 'dropEdit' })}
          onDropQuiz={(words: DropWord[]) => startDropQuiz(words)}
          onQuiz={(req) => startQuiz(req, null)}
        />
      )}

      {tab === 'today' && view === 'reading' && (
        <ReadingToday
          key={`r-${ver}-${readingBook}`}
          viewer={viewer}
          members={members}
          bookId={readingBook}
          onBook={setReadingBook}
          refresh={refresh}
          toast={toast}
          onEditAssign={() => setOverlay({ name: 'assignEdit', bookId: readingBook })}
          onGoWords={() => setView('word')}
          nameOf={nameOf}
          remoteCheckIns={remoteCheckIns}
          weekAssign={roomBookId ? assignOfWeek(sync.assigns, roomBookId) : null}
          canUploadWeek={
            // 서버가 없으면 주간 업로드는 저장할 곳이 없다. 열어 주면
            // 다 채우고 저장을 눌렀을 때 실패하므로, 예전 경로로 보낸다
            !!(
              sync.online &&
              roomBookId &&
              viewer &&
              canUpload(sync.owners, roomBookId, viewer.id, viewer.admin)
            )
          }
          onWeekUpload={
            roomBookId
              ? () =>
                  setOverlay({
                    name: 'weekUp',
                    bookId: roomBookId,
                    week: mondayOf(new Date()),
                  })
              : undefined
          }
        />
      )}

      {tab === 'books' && (
        <BooksTab
          key={`b-${ver}`}
          books={zhBooks}
          state={state}
          onOpenBook={(bookId) => setOverlay({ name: 'book', bookId })}
          onNewBook={canManageAssignments(viewer) ? () => setOverlay({ name: 'bookEdit' }) : undefined}
          onOpenReading={(bookId) => {
            setReadingBook(bookId)
            setView('reading')
            setTab('today')
          }}
        />
      )}

      {tab === 'log' && (
        <LogTab key={`l-${ver}`} viewer={viewer} members={members} state={state} books={roomBooks} />
      )}

      <TabBar tab={tab} onTab={setTab} />

      {showNewRoom && (
        <NewRoomModal
          library={zhBooks}
          onClose={() => setShowNewRoom(false)}
          onCreate={(name, bookIds) => {
            const made = newRoom(name, viewer.id, bookIds)
            setCurrentRoom(made.id)
            setShowNewRoom(false)
            refresh()
            toast(`${made.name} 을 만들었어요`)
          }}
        />
      )}
      <Toast msg={toastMsg} />
    </div>
  )

  /**
   * 오늘 단어로 퀴즈.
   * 퀴즈 엔진은 교재(Unit)를 먹으므로, 오늘 세트를 교재 한 권 모양으로 감싸 넘긴다.
   * 임시 책이지만 SRS 키는 dropItemId 와 같은 규칙이라 숙련도가 이어진다.
   */
  function startDropQuiz(words: DropWord[]) {
    if (words.length < 2) {
      toast('단어가 두 개는 있어야 퀴즈를 내요')
      return
    }
    const bookId = `drop:${ACTIVE_LANG}`
    const unit: Unit = {
      id: bookId,
      lang: ACTIVE_LANG,
      title: '오늘의 단어',
      emoji: '',
      track: 'vocab',
      lessons: [
        {
          id: `${bookId}/c1`,
          order: 0,
          title: '오늘의 단어',
          sections: [
            {
              id: `${bookId}/c1/s1`,
              order: 0,
              title: '오늘의 단어',
              kind: 'vocab',
              passages: [],
              grammar: [],
              words: words.map((w) => ({
                // dropItemId 와 같은 키 — 외우기에서 쌓은 숙련도를 그대로 쓴다
                id: `drop:${ACTIVE_LANG}:${w.text}`,
                text: w.text,
                reading: w.reading,
                meaning: w.meaning,
                example: w.example,
              })),
            },
          ],
        },
      ],
    }
    setOverlay({
      name: 'quiz',
      request: defaultRequest({ type: 'section', sectionId: `${bookId}/c1/s1` }),
      backTo: null,
      extraBook: unit,
    })
  }
}

function Toast({ msg }: { msg: string }) {
  return (
    <div className={`toast ${msg ? 'on' : ''}`} role="status" aria-live="polite">
      {msg}
    </div>
  )
}
