import type { Member } from '../../lib/auth'
import {
  hasEvidence,
  loadAssigns,
  loadCheckIns,
  loadReadingBooks,
  recentDays,
  streakOf,
  type CheckIn,
} from '../../lib/study'
import { today } from '../../lib/storage'
import type { AppState } from '../../lib/storage'
import type { Unit } from '../../types'
import { LONG_TERM_LEVEL, longTermCount } from '../../lib/srs'
import { allItems } from '../../lib/items'
import { StoredAudio, StoredImage } from '../media/StoredAudio'

interface Props {
  viewer: { id: string; admin: boolean; name: string }
  members: Member[]
  state: AppState
  /** 이 방의 책 — 장기 기억 개수를 여기서만 센다 */
  books: Unit[]
}

const DAYS = 28

function when(iso: string): string {
  const d = new Date(iso)
  const t = today()
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const hh = d.getHours()
  const clock = `${hh < 12 ? '오전' : '오후'} ${hh % 12 === 0 ? 12 : hh % 12}:${String(d.getMinutes()).padStart(2, '0')}`
  return ymd === t ? `오늘 ${clock}` : `${d.getMonth() + 1}/${d.getDate()} ${clock}`
}

/**
 * 기록 탭 — 4주 격자와 타임라인만.
 *
 * '내 인증' 카드는 오늘 탭에만 둔다. 두 탭에 같은 카드가 있으면 어디서 눌렀는지
 * 헷갈리고, 기록 탭은 "지금 남기는" 곳이 아니라 "쌓인 걸 보는" 곳이다.
 */
export default function LogTab({ viewer, members, state, books }: Props) {
  const longTerm = longTermCount(state, books)
  const started = allItems(books).filter((i) => state.srs[i.id]).length
  const streak = streakOf(viewer.id)
  const grid = recentDays(viewer.id, DAYS)
  const rate = Math.round((grid.filter((g) => g.done).length / DAYS) * 100)
  const readBooks = loadReadingBooks()
  const assigns = loadAssigns()

  const feed: CheckIn[] = loadCheckIns()
    .filter(hasEvidence)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 40)

  function label(c: CheckIn): string {
    if (c.kind === 'word') return '단어'
    // 읽기 인증의 refId 는 과제 id다 — 과제를 거쳐 책 이름까지 간다
    const bookId = assigns.find((a) => a.id === c.refId)?.bookId
    return readBooks.find((b) => b.id === bookId)?.title ?? '책 읽기'
  }

  return (
    <div className="view pad">
      <h2 className="slabel">인증</h2>
      <section className="card">
        <div className="streak">
          <b>{streak}</b>
          <span>일 연속 · 최근 4주 {rate}%</span>
        </div>
        <div className="cal" role="img" aria-label={`최근 ${DAYS}일 인증 현황`}>
          {grid.map((g, i) => (
            <span key={g.date} className={`${g.done ? 'done' : ''} ${i === grid.length - 1 ? 'today' : ''}`} />
          ))}
        </div>
      </section>

      {/* 장기 기억 — 인증(매일 했나)과 다른 축이다. 인증은 꾸준함을 재고
          이건 실제로 남은 게 얼마인지를 잰다. 둘 다 있어야 한다:
          매일 들어와도 아무것도 안 남을 수 있고, 띄엄띄엄 해도 남을 수 있다 */}
      <h2 className="slabel">장기 기억</h2>
      <section className="card">
        <div className="streak">
          <b>{longTerm}</b>
          <span>개 · {LONG_TERM_LEVEL >= 3 ? '7일 이상 간격으로 넘어간 단어' : ''}</span>
        </div>
        {started > 0 ? (
          <>
            <div className="prog" role="progressbar" aria-valuenow={longTerm} aria-valuemin={0} aria-valuemax={started} aria-label="장기 기억 비율">
              <div className="prog-fill sage" style={{ width: `${(longTerm / started) * 100}%` }} />
            </div>
            <p className="hint small">한 번이라도 본 {started}개 가운데</p>
          </>
        ) : (
          <p className="hint">아직 없어요. 단어 카드에서 `알아요` 나 `완벽` 을 고르면 여기 쌓여요.</p>
        )}
      </section>

      <h2 className="slabel">타임라인</h2>
      {feed.length === 0 ? (
        <p className="empty small">아직 쌓인 게 없어요.</p>
      ) : (
        <ol className="tl">
          {feed.map((c) => {
            const who = members.find((m) => m.id === c.memberId)?.name ?? '알 수 없음'
            const n = c.audioFiles.length
            return (
              <li className={`tli ${c.memberId === viewer.id ? 'me' : ''}`} key={c.id}>
                <p className="when">{when(c.createdAt)}</p>
                <p className="who">
                  {who}
                  <span className="tag">{label(c)}</span>
                </p>
                {/* 배지를 개수만큼 늘리지 않는다 — 녹음은 바로 들을 수 있게 */}
                {n > 0 && (
                  <>
                    <p className="what">녹음 {n}개</p>
                    <StoredAudio file={c.audioFiles[0]} compact />
                  </>
                )}
                {c.writing?.trim() && (
                  <blockquote className="bubble">
                    <p className="zh">{c.writing}</p>
                  </blockquote>
                )}
                {c.imageFiles.length > 0 && (
                  <div className="shots">
                    <div className="shot">
                      <StoredImage file={c.imageFiles[0]} alt={`${who}의 손글씨`} />
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
