import type { Lesson, Section, Unit } from '../types'
import type { AppState } from '../lib/storage'
import { sectionHasContent, sectionMastery } from '../lib/progress'
import { playMp3 } from '../lib/audio'
import { noteOf } from '../lib/notes'
import type { SheetItem } from './word/WordSheet'
import TonedText, { type Hint } from './reading/TonedText'
import ImageThumb from './ImageThumb'

/** 얇은 단색 스피커 — 이모지 대신 쓴다 */
const SPK = (
  <svg width="15" height="14" viewBox="0 0 21 19" aria-hidden="true">
    <path d="M2 6.8h3.4L10 2.6v13.8L5.4 12.2H2Z" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinejoin="round" />
    <path d="M13.4 6.4a4.3 4.3 0 0 1 0 6.2" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" />
  </svg>
)

interface Props {
  book: Unit
  chapter: Lesson
  section: Section
  /** 파일이 실제로 있는 오디오 — 파일이 없으면 소리 버튼을 띄우지 않는다 */
  audioOk: Set<string>
  /** 숙달도를 함께 보여줄지 (학습 화면 O, 훑어보기 X) */
  state?: AppState
  /**
   * 단어·문장을 탭했을 때. 넘기면 줄이 눌리는 것이 되고, 안 넘기면 읽기 전용이다.
   * (편집 미리보기처럼 탭할 이유가 없는 화면도 있다)
   */
  onPick?: (item: SheetItem) => void
  /** 내 표시(동그라미·밑줄)를 줄에 그리려면 둘 다 필요하다 */
  roomId?: string
  userId?: string
  /** 본문 위에 병음을 띄울지, 성조만 그릴지, 끌지 */
  hint?: Hint
}

/** 소단원 하나 — 본문 · 문장 · 새단어 · 문법 · 첨부 이미지 */
export default function SectionView({
  book,
  chapter,
  section,
  audioOk,
  state,
  onPick,
  roomId,
  userId,
  hint = 'pinyin',
}: Props) {
  const lang = book.lang
  const scope = { bookId: book.id, lang }

  // 빈 소단원은 점선 회색 카드로 — "여기 아직 안 채웠다"가 눈에 보이게
  if (!sectionHasContent(section)) {
    return (
      <div className="study-section empty-section">
        <div className="content-sec-title">{section.title}</div>
        <p className="empty-section-hint">아직 안 채운 곳이에요. 편집에서 본문과 새 단어를 넣어 보세요.</p>
      </div>
    )
  }

  const mastery = state ? sectionMastery(book, chapter, section, state) : null

  // 내가 그어 둔 표시를 줄에 입힌다. 방·사람을 모르면 아무것도 안 그린다.
  const markOf = (id: string) =>
    roomId && userId ? noteOf(roomId, userId, id).mark : 'none'

  /**
   * 줄 전체를 덮는 투명 버튼.
   *
   * 줄 자체를 <button> 으로 바꾸지 않는 이유: 안에 소리 버튼이 들어 있어서
   * 버튼 안의 버튼이 된다 — 유효하지 않은 마크업이고, 소리만 누르려 해도
   * 바깥 버튼이 같이 눌린다. 깔아 두고 소리 버튼만 위로 올린다.
   */
  const Hit = ({ item }: { item: SheetItem }) =>
    onPick ? (
      <button
        type="button"
        className="vrow-hit"
        aria-label={`${item.text} 자세히 보기`}
        onClick={() => onPick(item)}
      />
    ) : null

  const Speaker = ({ file, label }: { file?: string; label?: string }) =>
    file && audioOk.has(file) ? (
      <button className="spk" onClick={() => playMp3(scope, file)} title={label} aria-label={label}>{SPK}</button>
    ) : (
      <span className="spk off">·</span>
    )

  return (
    <div className="study-section">
      <div className="content-sec-title">
        {section.title}
        {mastery && mastery.total > 0 && (
          <span className="sec-mastery">{mastery.mastered}/{mastery.total} 익힘</span>
        )}
      </div>

      {(section.images ?? []).length > 0 && (
        <div className="img-gallery">
          {section.images!.map((img, i) => (
            <ImageThumb key={i} ns={lang} file={img} className="gallery-thumb" />
          ))}
        </div>
      )}

      {section.passageText && (
        <div className="passage-block">
          <div className="content-kind">
            본문
            {section.passageAudio && audioOk.has(section.passageAudio) && (
              <button className="spk inline" onClick={() => playMp3(scope, section.passageAudio!)}>{SPK} 전체 듣기</button>
            )}
          </div>
          <p className="passage-text">
            <TonedText text={section.passageText} hint={hint} textClass="tt-hanzi" />
          </p>
          {section.passageTranslation && <p className="passage-translation">{section.passageTranslation}</p>}
        </div>
      )}

      {section.passages.length > 0 && (
        <>
          <div className="content-kind">문장별 보기</div>
          {section.passages.map((p) => (
            <div key={p.id}>
              <div className={`vrow ${onPick ? 'tappable' : ''} mark-${markOf(p.id)}`}>
                <Hit item={{ id: p.id, text: p.text, reading: p.reading, meaning: p.meaning, audio: p.audio, tip: p.tip }} />
                <Speaker file={p.audio} label="선생님 녹음" />
                <div className="vtext">
                  <TonedText
                    text={p.text}
                    reading={p.reading}
                    hint={hint}
                    readingClass="vreading"
                    textClass="vmain"
                  />
                </div>
                <div className="vmean">{p.meaning}</div>
              </div>
              {p.tip && <div className="vtip">{p.tip}</div>}
            </div>
          ))}
        </>
      )}

      {section.words.length > 0 && (
        <>
          <div className="content-kind">새 단어</div>
          {section.words.map((w) => (
            <div key={w.id}>
              <div className={`vrow ${onPick ? 'tappable' : ''} mark-${markOf(w.id)}`}>
                <Hit item={{ id: w.id, text: w.text, reading: w.reading, meaning: w.meaning, audio: w.audio, example: w.example, tip: w.note }} />
                <Speaker file={w.audio} />
                <div className="vtext">
                  <TonedText
                    text={w.text}
                    reading={w.reading}
                    hint={hint}
                    readingClass="vreading"
                    textClass="vmain"
                  />
                  {w.pos && <span className="vpos">{w.pos}</span>}
                </div>
                <div className="vmean">{w.meaning}</div>
              </div>
              {w.example && <div className="vexample">{w.example}</div>}
              {w.note && <div className="vnote">{w.note}</div>}
            </div>
          ))}
        </>
      )}

      {section.grammar.length > 0 && (
        <>
          <div className="content-kind">📐 문법</div>
          {section.grammar.map((g) => (
            <div key={g.id} className="grammar-box">
              <div className="grammar-point">{g.point}</div>
              {g.explanation && <div className="grammar-explain">{g.explanation}</div>}
              {g.examples.map((ex) => (
                <div key={ex.id} className="vrow example">
                  <Speaker file={ex.audio} />
                  <div className="vtext"><span className="vmain">{ex.text}</span></div>
                  <div className="vmean">{ex.meaning}</div>
                </div>
              ))}
            </div>
          ))}
        </>
      )}
    </div>
  )
}
