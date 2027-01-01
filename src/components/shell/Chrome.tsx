import type { ReactNode } from 'react'
import type { StudyKind } from '../../lib/study'

export type Tab = 'today' | 'books' | 'log'

export const TAB_LABEL: Record<Tab, string> = { today: '오늘', books: '교재', log: '기록' }

// 아이콘은 전부 얇은 단색 라인. 이모지를 쓰지 않는다.
const ICONS: Record<Tab, ReactNode> = {
  today: (
    <svg width="19" height="19" viewBox="0 0 19 19" aria-hidden="true">
      <rect x="1.8" y="3.2" width="15.4" height="14" rx="3" stroke="currentColor" strokeWidth="1.7" fill="none" />
      <path d="M1.8 7.6h15.4M6 1.5v3.4M13 1.5v3.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  books: (
    <svg width="19" height="19" viewBox="0 0 19 19" aria-hidden="true">
      <path d="M2.5 3.2h5a3 3 0 0 1 3 3v10a2.4 2.4 0 0 0-2.4-2.4H2.5Z" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
      <path d="M16.5 3.2h-5a3 3 0 0 0-3 3v10a2.4 2.4 0 0 1 2.4-2.4h5.6Z" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
    </svg>
  ),
  log: (
    <svg width="19" height="19" viewBox="0 0 19 19" aria-hidden="true">
      <path d="M4 2.2h11a1.6 1.6 0 0 1 1.6 1.6v11.4A1.6 1.6 0 0 1 15 16.8H4a1.6 1.6 0 0 1-1.6-1.6V3.8A1.6 1.6 0 0 1 4 2.2Z" stroke="currentColor" strokeWidth="1.6" fill="none" />
      <path d="M5.8 6.4h7.4M5.8 9.5h7.4M5.8 12.6h4.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  ),
}

export function TabBar({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  return (
    <nav className="tabbar" role="tablist" aria-label="화면">
      {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
        <button key={t} role="tab" aria-selected={tab === t} onClick={() => onTab(t)}>
          {ICONS[t]}
          <span>{TAB_LABEL[t]}</span>
        </button>
      ))}
    </nav>
  )
}

/**
 * 오늘 단어 | 책 읽기
 *
 * 셋이었다가 둘로 줄였다. `오늘 10개` 와 `단어` 를 나눠 두면 방장이 아직 안
 * 올린 날에 탭 하나가 통째로 빈 화면이 되고, 빈 탭은 "오늘은 할 게 없나" 로
 * 읽힌다. 방장이 올린 단어는 `오늘 단어` 위쪽 한 덩이로 들어간다.
 */
export type TodayView = StudyKind

const VIEW_LABEL: Record<TodayView, string> = {
  word: '오늘 단어',
  reading: '책 읽기',
}

export function StudySwitcher({ view, onView }: { view: TodayView; onView: (v: TodayView) => void }) {
  return (
    <div className="switcher" role="tablist" aria-label="스터디">
      <span className="switcher-thumb" data-at={view} aria-hidden="true" />
      {(Object.keys(VIEW_LABEL) as TodayView[]).map((v) => (
        <button key={v} role="tab" aria-selected={view === v} onClick={() => onView(v)}>
          {VIEW_LABEL[v]}
        </button>
      ))}
    </div>
  )
}

export function TopBar({
  title,
  onBack,
  right,
}: {
  title?: string
  onBack?: () => void
  right?: ReactNode
}) {
  return (
    <header className="top">
      {onBack ? (
        <button className="backb" onClick={onBack} aria-label="뒤로">
          <svg width="11" height="17" viewBox="0 0 11 17" aria-hidden="true">
            <path d="M9 1.5 1.8 8.5 9 15.5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      ) : (
        <span className="seal" aria-hidden="true">
          今
        </span>
      )}
      <span className={onBack ? 'toptitle' : 'wordmark'}>{title ?? '오늘의 단어 노트'}</span>
      {right}
    </header>
  )
}
