import { useMemo, useState } from 'react'
import type { StudyItem, Unit } from '../../types'
import type { AppState } from '../../lib/storage'
import { today } from '../../lib/storage'
import type { QuizKind, QuizRequest } from '../../lib/quiz'
import { WORD_MODES } from '../../lib/quiz'
import { ttsAvailable } from '../../lib/speak'
import type { Member } from '../../lib/auth'
import { canManageAssignments } from '../../lib/auth'
import { dropItemId, streakOf, todayDrop, type CheckIn, type DropWord } from '../../lib/study'
import { TEN, WHY_LABEL, todayTen, whyOf } from '../../lib/today'
import { doneCount, doneIds, toggleDone } from '../../lib/done'
import { isWeekend, weekReview } from '../../lib/weekly'
import WeekReview from './WeekReview'
import MinuteCheck from './MinuteCheck'
import { allItems } from '../../lib/items'
import { carriedIds, checkedToday, setCarried, withCarried, yesterdayIds } from '../../lib/yesterday'
import { markWrittenAll } from '../../lib/written'
import { exampleOf, sentencesOf } from '../../lib/example'
import { dueCount, gradeSrs, type Grade } from '../../lib/srs'
import { noteOf } from '../../lib/notes'
import CheckInPanel from '../feed/CheckInPanel'
import MateFeed from '../feed/MateFeed'
import LearnScreen from '../word/LearnScreen'
import WordSheet, { type SheetItem } from '../word/WordSheet'
import WriteDrill from '../learn/WriteDrill'
import TonedText, { type Hint } from '../reading/TonedText'
import HintToggle from '../reading/HintToggle'

interface Props {
  viewer: { id: string; admin: boolean; name: string }
  members: Member[]
  books: Unit[]
  roomName: string
  state: AppState
  roomId: string
  nameOf?: (memberId: string) => string
  refresh: () => void
  toast: (m: string) => void
  /** SRS 반영 — 4단계 버튼이 부른다 */
  onSrs: (apply: (srs: AppState['srs']) => AppState['srs']) => void
  onEditDrop: () => void
  /** 서버에서 받은 남들의 인증 */
  remoteCheckIns?: CheckIn[]
  onDropQuiz: (words: DropWord[]) => void
  onQuiz: (req: QuizRequest) => void
}

const CHECK = (
  <svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true">
    <path d="M2 6.3 4.6 8.9 10 3.2" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/**
 * `오늘 단어` 탭 하나에 오늘 할 일을 다 모은다.
 *
 *   1 방장이 올린 단어   있을 때만. 없으면 그 자리는 아예 없다
 *   2 오늘 볼 10개      복습 만기 → 담은 것 → 새 단어
 *   3 하단 고정 바       퀴즈 / 쓰기
 *   4 인증과 친구 피드
 *
 * 탭을 셋에서 둘로 줄인 이유: `오늘 10개` 와 `단어` 를 나눠 두면, 방장이 아직
 * 안 올린 날에는 탭 하나가 통째로 빈 화면이 된다. 빈 탭은 "오늘은 할 게 없나"
 * 로 읽힌다. 합쳐 두면 올라온 날은 위에 한 덩이가 더 붙을 뿐이다.
 */
export default function TodayWords({
  viewer,
  members,
  books,
  roomName,
  state,
  roomId,
  nameOf,
  refresh,
  toast,
  onSrs,
  onEditDrop,
  remoteCheckIns,
  onDropQuiz,
  onQuiz,
}: Props) {
  const [hint, setHint] = useState<Hint>('pinyin')
  const [picked, setPicked] = useState<SheetItem | null>(null)
  const [writing, setWriting] = useState<string[] | null>(null)
  const [learning, setLearning] = useState(false)
  const [mode, setMode] = useState<QuizKind>('pick')
  // 체크는 localStorage 에 있어서 리액트가 변화를 모른다. 셀 때마다 다시 읽는다
  const [tick, setTick] = useState(0)

  const drop = todayDrop()
  const userId = viewer.id

  const todayDate = today()

  // ── 어제 단어 1분 체크 ──────────────────────────────────
  // 어제 본 것을 거르는 용도다. 말한 것은 지나가고 막힌 것만 오늘 위로
  // 올라온다 — 그래야 아는 단어까지 매일 스무 개를 돌지 않는다
  const pool = useMemo(() => allItems(books).filter((i) => i.type === 'word'), [books])
  const yIds = useMemo(
    () => yesterdayIds(state, roomId, userId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, roomId, userId, tick]
  )
  const yWords = useMemo(() => pool.filter((i) => yIds.includes(i.id)), [pool, yIds])
  /* eslint-disable-next-line react-hooks/exhaustive-deps */
  const didCheck = useMemo(() => checkedToday(userId, todayDate), [userId, todayDate, tick])
  /* eslint-disable-next-line react-hooks/exhaustive-deps */
  const carried = useMemo(() => carriedIds(userId, todayDate), [userId, todayDate, tick])

  const base = useMemo(
    () => todayTen(books, state, roomId, userId, TEN),
    [books, state, roomId, userId]
  )
  // 합류분이 위, 오늘 새 단어가 아래
  const ten = useMemo(() => withCarried(base, carried, pool), [base, carried, pool])
  const carriedSet = useMemo(() => new Set(carried), [carried])

  // 예문 창고는 책이 바뀔 때만 다시 만든다 — 단어마다 전체를 훑으면 느리다
  const sentences = useMemo(() => sentencesOf(books), [books])
  const due = dueCount(state, ten)

  // tick 은 localStorage 가 바뀌었다는 신호다. eslint 는 외부 저장소를 모르므로
  // "쓸데없는 의존성"이라고 하지만, 이게 없으면 체크해도 화면이 안 바뀐다.
  /* eslint-disable-next-line react-hooks/exhaustive-deps */
  const checked = useMemo(() => new Set(doneIds(roomId, userId)), [roomId, userId, tick])
  // 주말에만 쓰는 값이지만 훅은 조건부로 부를 수 없다. 평일에도 계산은
  // 하되 화면에 안 붙인다 — 열 개 남짓을 훑는 일이라 값이 싸다
  const weekly = useMemo(
    () => weekReview(state, books, roomId, userId),
    // tick 은 localStorage 가 바뀌었다는 신호다. weekReview 가 doneIds 와
    // writtenInDates 로 localStorage 를 읽는데 eslint 는 외부 저장소를 모른다
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, books, roomId, userId, tick]
  )
  const done = doneCount(roomId, userId, ten.map((i) => i.id))
  const allDone = ten.length > 0 && done >= ten.length

  function check(id: string) {
    toggleDone(roomId, userId, id)
    setTick((n) => n + 1)
  }

  if (learning && drop) {
    return (
      <LearnScreen
        words={drop.words}
        onExit={() => {
          setLearning(false)
          refresh()
        }}
      />
    )
  }

  const scope = { lang: 'zh', bookId: ten[0]?.bookId }
  const dropDone = drop
    ? drop.words.filter((w) => (state.srs[dropItemId(w)]?.level ?? 0) > 0).length
    : 0

  return (
    <div className={`view pad ${ten.length > 0 ? 'has-dock' : ''}`}>
      <div className="datehead">
        <span className="dnum">{new Date().getDate()}</span>
        <span className="dmeta">
          <b>{roomName}</b>
          <span>{streakOf(userId) > 0 ? `${streakOf(userId)}일째 쓰는 중` : '오늘 시작해요'}</span>
        </span>
      </div>

      {/* ── 0. 주말 한 주 복습 ── 평일에는 통째로 없다.
             맨 위에 두는 이유: 주말에 앱을 여는 사람은 "이번 주에 뭘 했더라"를
             궁금해하지 오늘 치 새 단어를 궁금해하지 않는다 */}
      {isWeekend() && (
        <WeekReview
          items={weekly}
          toast={toast}
          onQuiz={(ids) =>
            onQuiz({
              scope: { type: 'items', ids },
              count: ids.length,
              kinds: ['pick', 'listen'],
              useSrsWeight: true,
            })
          }
          onWrite={(words) => setWriting(words)}
        />
      )}

      {/* ── 0.5 어제 단어 1분 체크 ── 어제 본 게 없는 첫날엔 통째로 없다 */}
      {!didCheck && yWords.length > 0 && (
        <MinuteCheck
          words={yWords}
          toast={toast}
          onDone={(shaky) => {
            setCarried(userId, todayDate, shaky)
            setTick((n) => n + 1)
            if (shaky.length > 0) toast(`헷갈린 ${shaky.length}개를 오늘 목록에 올렸어요`)
          }}
        />
      )}

      {/* ── 1. 방장이 올린 단어 ── 없는 날은 이 덩이가 통째로 없다 */}
      {drop ? (
        <section className="card">
          <div className="card-head">
            <h2>{drop.title ?? '방장이 올린 오늘 단어'}</h2>
            <span className="count-chip">
              {dropDone}/{drop.words.length}
            </span>
          </div>
          <ul className="wlist tight">
            {drop.words.map((w) => {
              const lvl = state.srs[dropItemId(w)]?.level ?? 0
              return (
                <li key={w.id}>
                  <button type="button" className={`wcard ${lvl > 0 ? 'done' : ''}`} onClick={() => setLearning(true)}>
                    <span className="hz">{w.text}</span>
                    <span className="mid">
                      <span className="py">{w.reading}</span>
                      <span className="ko">{w.meaning}</span>
                    </span>
                    <span className={`ring ${lvl > 0 ? 'done' : ''}`}>{lvl > 0 && CHECK}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="drop-actions">
            <button type="button" className="btn primary wide" onClick={() => setLearning(true)}>
              {dropDone >= drop.words.length ? '다시 한 바퀴' : `${drop.words.length}개 외우러 가기`}
            </button>
            <button type="button" className="btn ghost wide" onClick={() => onDropQuiz(drop.words)}>
              이 단어로 퀴즈
            </button>
          </div>
          {canManageAssignments(viewer) && (
            <button type="button" className="linkish small" onClick={onEditDrop}>
              고치기
            </button>
          )}
        </section>
      ) : (
        canManageAssignments(viewer) && (
          <section className="card">
            <p className="hint">오늘 단어를 아직 안 올리셨어요.</p>
            <button type="button" className="btn ghost wide" onClick={onEditDrop}>
              오늘 단어 올리기
            </button>
          </section>
        )
      )}

      {/* ── 2. 오늘 볼 10개 ── */}
      {books.length === 0 ? (
        <section className="card">
          <h2>오늘 볼 단어</h2>
          <p className="hint">이 방에 아직 책이 없어요. 방 설정에서 책을 골라 주세요.</p>
        </section>
      ) : ten.length === 0 ? (
        <section className="card">
          <h2>오늘 볼 단어</h2>
          <p className="hint">오늘 복습할 게 없어요. 교재에서 새 과를 열어 보세요.</p>
        </section>
      ) : (
        <section className="card">
          <div className="card-head">
            <h2>오늘 볼 단어</h2>
            <span className={`count-chip ${allDone ? 'full' : ''}`}>
              {done}/{ten.length} 완료
            </span>
          </div>

          {/* 복습일이 된 것이 섞여 있으면 먼저 알려 준다. 목록 맨 위에 이미
              복습부터 올라와 있으니, 배지는 "몇 개인지" 만 말한다 */}
          {due > 0 && (
            <p className="due-badge">
              복습 {due}개 <span>— 맨 위부터예요</span>
            </p>
          )}

          <div
            className="prog"
            role="progressbar"
            aria-valuenow={done}
            aria-valuemin={0}
            aria-valuemax={ten.length}
            aria-label="오늘 진행률"
          >
            <div className="prog-fill" style={{ width: `${(done / ten.length) * 100}%` }} />
          </div>

          {allDone && (
            <p className="prog-done">오늘 치를 다 봤어요. 퀴즈로 확인해 볼까요?</p>
          )}

          <HintToggle value={hint} onChange={setHint} />

          {/* 퀴즈 방식 — 같은 단어라도 묻는 방식이 다르면 다른 힘이 는다.
              고르기는 알아보는 힘, 3초 말하기는 떠올리는 힘이다 */}
          <div className="mode-row" role="radiogroup" aria-label="퀴즈 방식">
            {WORD_MODES.map((m) => {
              // 듣기는 소리가 나야 문제가 된다. 낼 수 없는 걸 고르게 두면
              // 눌러 놓고 `출제할 문제가 없어요` 를 보게 된다
              const off = m.value === 'listen' && !ttsAvailable() && !ten.some((i) => i.audio)
              return (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={mode === m.value}
                  className={`mode ${mode === m.value ? 'on' : ''}`}
                  disabled={off}
                  onClick={() => setMode(m.value)}
                >
                  <span className="mode-label">{m.label}</span>
                  <span className="mode-hint">{off ? '소리가 없어요' : m.hint}</span>
                </button>
              )
            })}
          </div>

          <ol className="ten-list">
            {ten.map((item) => {
              const why = whyOf(item, state, roomId, userId)
              const mark = noteOf(roomId, userId, item.id).mark
              const on = checked.has(item.id)
              return (
                <li key={item.id} className={`ten-row mark-${mark} ${on ? 'checked' : ''}`}>
                  <button
                    type="button"
                    className="ten-hit"
                    aria-label={`${item.text} 자세히 보기`}
                    onClick={() => setPicked(toSheet(item))}
                  />
                  {/* 1분 체크에서 막힌 단어는 그렇다고 말해 준다. 그냥 위로
                      올려만 두면 왜 낯선 단어가 맨 위에 있는지 알 수 없다 */}
                  {carriedSet.has(item.id) ? (
                    <span className="why why-carried">어제 복습</span>
                  ) : (
                    <span className={`why why-${why}`}>{WHY_LABEL[why]}</span>
                  )}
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
                  {/* 체크는 줄 덮개(.ten-hit) 위에 따로 올린다 — 카드 열기와 섞이면
                      체크하려다 시트가 뜬다 */}
                  <button
                    type="button"
                    className={`ten-check ${on ? 'on' : ''}`}
                    aria-pressed={on}
                    aria-label={`${item.text} ${on ? '완료 해제' : '완료'}`}
                    onClick={() => check(item.id)}
                  >
                    {CHECK}
                  </button>
                </li>
              )
            })}
          </ol>
        </section>
      )}

      {/* 비교 듣기의 기준은 오늘 목록 첫 단어다. 단어 인증은 보통 목록을
          읽어 내려가므로 첫 단어가 가장 가깝다 */}
      <CheckInPanel
        memberId={userId}
        memberName={viewer.name}
        kind="word"
        refId={today()}
        what={`단어 ${ten.length}개`}
        refAudio={ten[0]?.audio}
        refText={ten[0]?.text}
        onChange={refresh}
        toast={toast}
      />
      <MateFeed
        viewer={viewer}
        members={members}
        kind="word"
        refId={today()}
        onChange={refresh}
        toast={toast}
        remote={remoteCheckIns}
      />

      {/* ── 3. 하단 고정 바 ── 목록이 길어 아래까지 내려가도 늘 손에 닿는다 */}
      {ten.length > 0 && (
        <div className={`dock ${allDone ? 'ready' : ''}`}>
          <button
            type="button"
            className="btn primary"
            onClick={() =>
              onQuiz({
                // 'review' 가 아니라 목록 그대로. 'review' 는 SRS 기록이 있는
                // 것만 골라서, 새 단어뿐인 첫날에는 늘 0문제가 나왔다
                scope: { type: 'items', ids: ten.map((i) => i.id) },
                count: ten.length,
                kinds: [mode],
                useSrsWeight: true,
              })
            }
          >
            {allDone ? `${ten.length}개 퀴즈 →` : `이 ${ten.length}개로 퀴즈`}
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              // 시작할 때 남긴다. 끝낼 때만 남기면 도중에 닫은 연습이
              // 사라지는데, 한 글자라도 쓴 단어는 이미 "손에 안 익었다"는
              // 신호라 주말 복습에 올라와야 한다
              markWrittenAll(userId, ten.map((i) => i.id))
              setWriting(ten.map((i) => i.text))
            }}
          >
            쓰기 연습
          </button>
        </div>
      )}

      {picked && (
        <WordSheet
          item={picked}
          scope={scope}
          roomId={roomId}
          userId={userId}
          nameOf={nameOf}
          example={exampleOf(
            ten.find((i) => i.id === picked.id) ?? { ...picked, type: 'word', lang: 'zh', bookId: '', chapterId: '', sectionId: '' },
            sentences
          )}
          onGrade={(g: Grade) => {
            onSrs((srs) => gradeSrs(srs, picked.id, g))
            setTick((n) => n + 1)
          }}
          onWrite={(t) => {
            markWrittenAll(userId, [picked.id])
            setWriting([t])
          }}
          onClose={() => setPicked(null)}
        />
      )}
      {writing && <WriteDrill words={writing} onClose={() => setWriting(null)} />}
    </div>
  )
}

function toSheet(i: StudyItem): SheetItem {
  return { id: i.id, text: i.text, reading: i.reading, meaning: i.meaning, audio: i.audio }
}
