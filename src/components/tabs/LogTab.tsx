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
import { StoredAudio, StoredImage } from '../media/StoredAudio'

interface Props {
  viewer: { id: string; admin: boolean; name: string }
  members: Member[]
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
export default function LogTab({ viewer, members }: Props) {
  const streak = streakOf(viewer.id)
  const grid = recentDays(viewer.id, DAYS)
  const rate = Math.round((grid.filter((g) => g.done).length / DAYS) * 100)
  const books = loadReadingBooks()
  const assigns = loadAssigns()

  const feed: CheckIn[] = loadCheckIns()
    .filter(hasEvidence)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 40)

  function label(c: CheckIn): string {
    if (c.kind === 'word') return '단어'
    // 읽기 인증의 refId 는 과제 id다 — 과제를 거쳐 책 이름까지 간다
    const bookId = assigns.find((a) => a.id === c.refId)?.bookId
    return books.find((b) => b.id === bookId)?.title ?? '책 읽기'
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
