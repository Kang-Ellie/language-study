-- ─────────────────────────────────────────────────────────────────────────
-- My Study Duolingo — 스키마 (0001)
--
-- 전제: **이 앱은 우리 3명이 쓴다.** 테넌트가 하나다.
--
-- 이 한 줄이 스키마의 절반을 결정한다. 앞선 설계에는 study(스터디방) · member ·
-- 초대코드가 있었는데, 전부 "모르는 사람이 각자 방을 판다"를 전제한 장치였다.
-- 3명이면:
--   · 방을 등급별로 쪼개면 방마다 1명씩 앉는다 → 녹음을 들어 줄 사람이 없다
--     → 인증이 의미를 잃는다. 그래서 등급은 방이 아니라 **콘텐츠**를 나누는 축이다.
--   · "전체 공개"가 곧 "우리끼리"다. 공개 범위를 테이블마다 따질 일이 없다.
--   · 모든 테이블에 study_id 를 달 이유가 없다.
--
-- 구조 (docs/REDESIGN.md 참고):
--
--   우리 3명 ─┬─ 📅 오늘의 단어  word_drop + word   전역, 관리자가 매일 올림
--             ├─ 📕 말하기 교재   book               전역, 급수 태그
--             └─ 🎙 인증 타임라인 study_log          셋이 서로 본다
--
--   내 숙련도 srs_card 는 **사람(user_id)**에게 붙는다. 방에 붙이면 안 된다 —
--   급수가 올라 다른 교재로 옮길 때 반년 쌓은 단어 숙련도가 리셋된다.
--
-- 세 가지 원칙은 클라이언트와 같다.
--  1) 교재는 JSONB 문서 한 줄 (가끔 한 사람이 통째로 고치는 문서)
--  2) 매일 쌓이는 것(단어·기록)은 관계형 행 (자주 쓰고, 가로질러 센다)
--  3) 파생값은 저장하지 않는다 (진도·인증·스트릭은 전부 계산)
--
-- 항목 id(item_id) · 챕터 id(chapter_id) · 교재 id(book_id)는 클라이언트가 만든
-- 경로형 문자열이다 (예: zh-mccs-l1-conv/c1/s1/w3). 서버는 해석하지 않고 키로만 쓴다.
-- ─────────────────────────────────────────────────────────────────────────

create extension if not exists pgcrypto;

-- 정책 헬퍼용. public 이 아니므로 PostgREST 로 노출되지 않는다.
create schema if not exists app;

-- ── 그룹 ──────────────────────────────────────────────────────────────────
--
-- 지금은 행이 **하나뿐**이다. 우리 셋이 그 한 줄에 속한다.
--
-- 그런데 사람이 늘 수도, 언젠가 서로 모르는 그룹이 갈라질 수도 있다. 그래서 설정을
-- `app_config` 같은 전역 변수로 두지 않고 처음부터 그룹 테이블로 둔다. 비용은 0이고,
-- 나중에 멀티그룹으로 가는 길이 "행을 더 넣는 것"이 된다.
--
-- 사람이 10명, 20명으로 느는 건 **지금 이대로 그냥 된다** — profile 행이 늘 뿐이다.
-- 갈라지는 쪽은 docs/REDESIGN.md 의 체크리스트를 보라.

create table public.study_group (
  id            uuid primary key default gen_random_uuid(),
  name          text not null default '우리 스터디',
  -- 가입코드. 3명이라도 URL 을 아는 사람이 익명 계정으로 들어오는 건 막아야 한다.
  -- null 로 두면 가입이 닫힌다 — 다 들어온 뒤에는 지우면 된다.
  signup_code   text,
  -- 하루에 무엇을 남겨야 '인증 완료'인가. 클라이언트 CheckInRule 과 같은 값.
  check_in_rule text not null default 'either' check (check_in_rule in ('either', 'recording', 'both')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- 이 인덱스 한 줄이 "싱글 그룹"의 전부다. 그룹이 갈라질 날이 오면 이걸 지우는 것이
-- 첫 단계이고, 콘텐츠 테이블에 group_id 를 더하는 것이 두 번째다.
create unique index study_group_singleton on public.study_group ((true));

insert into public.study_group (name) values ('우리 스터디');

-- ── 사람 ──────────────────────────────────────────────────────────────────
--
-- auth.users 에 행이 있어도 여기 없으면 아무것도 못 본다. 즉 이 테이블이 곧 명단이다.

create table public.profile (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  -- 지금은 전원이 같은 한 그룹을 가리킨다. 정책은 아직 이 값을 보지 않는다 —
  -- 그룹이 갈라질 때 is_member() 의 본문만 이 컬럼을 보도록 바꾸면 된다.
  -- 명단에만 미리 달아 두는 이유: 콘텐츠 테이블까지 지금 달면 그게 곧 멀티그룹
  -- 구현이고, 쓰지 않는 컬럼이 늘면 틀린 질의를 부른다.
  group_id     uuid not null references public.study_group (id) on delete cascade,
  display_name text not null check (btrim(display_name) <> ''),
  -- 급수. '초급' / 'HSK 3급' 등 자유 문자열 — 셋이 쓰는 말을 코드가 정할 이유가 없다.
  level        text,
  -- 단어를 올릴 수 있는 사람. 처음에는 한 명뿐이지만, 당번을 돌리게 되면 늘리면 된다.
  is_admin     boolean not null default false,
  joined_at    timestamptz not null default now(),
  last_seen_at timestamptz
);

-- ── 교재 ──────────────────────────────────────────────────────────────────
--
-- 전역이다. 방마다 복제하지 않는다 — 올리는 사람이 한 명이고, 무엇보다
-- 교재를 방에 매달면 같은 책의 같은 단어가 방마다 다른 item_id 를 갖게 되어
-- 초급에서 외운 단어를 중급에서 처음 보는 단어로 취급한다.

create table public.book (
  book_id    text primary key check (btrim(book_id) <> ''),
  doc        jsonb not null,
  -- 목록을 그리려고 문서 전체를 내려받을 필요는 없다. 자주 쓰는 두 필드만 뽑아 둔다.
  lang       text generated always as (doc ->> 'lang') stored,
  title      text generated always as (doc ->> 'title') stored,
  -- 급수. 각자 자기 급수 교재를 고른다 (방을 쪼개는 대신).
  level      text,
  -- 낙관적 동기화용. 클라이언트가 세면 어긋나므로 트리거가 올린다.
  rev        bigint not null default 1,
  -- 삭제도 동기화되어야 한다. 행을 지우면 다른 기기는 "아직 못 받은 책"과 구분 못 한다.
  deleted_at timestamptz,
  updated_by uuid references public.profile (user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint book_doc_is_object check (jsonb_typeof(doc) = 'object'),
  constraint book_doc_id_matches check (doc ->> 'id' = book_id)
);

create index book_updated_idx on public.book (updated_at desc);

-- ── 오늘의 단어 ───────────────────────────────────────────────────────────
--
-- 하루 한 묶음(word_drop) + 그 안의 단어들(word).
--
-- 왜 교재처럼 JSONB 가 아닌가: 매일 아침 한 묶음씩 **추가**된다. 문서 한 줄로 두면
-- 아침마다 전체 문서를 다시 쓰게 되고, 멤버 쪽도 매일 전체를 다시 받는다.
-- 반대로 교재는 가끔 통째로 고치는 거라 문서가 맞다. 기준은 정규화가 아니라
-- "누가 얼마나 자주 쓰는가"다.

create table public.word_drop (
  -- 하루에 한 묶음. 두 번 올리고 싶으면 같은 묶음에 단어를 더하면 된다.
  date         date primary key,
  title        text,
  note         text,
  -- 예약 발행. null 이면 초안 — 넣다가 만 것이 멤버에게 보이면 안 된다.
  -- 주말에 5일치를 넣어 두고 평일에 자동 공개하는 것이 이 컬럼의 주 용도다.
  -- 매일 아침 알람 맞춰 입력하는 운영은 2주를 못 간다.
  published_at timestamptz,
  created_by   uuid references public.profile (user_id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index word_drop_published_idx on public.word_drop (published_at);

create table public.word (
  id         uuid primary key default gen_random_uuid(),
  drop_date  date not null references public.word_drop (date) on delete cascade,
  ord        integer not null default 0,
  text       text not null check (btrim(text) <> ''),
  reading    text,                      -- 병음 / 후리가나
  meaning    text not null check (btrim(meaning) <> ''),
  pos        text,                      -- 품사 — 오답 보기 생성에 쓴다
  example    text,
  -- 급수 태그. 피드는 하나로 두고 난이도만 표시한다 — 급수로 피드를 쪼개면
  -- 셋이 각자 다른 걸 봐서 "오늘 단어 봤어?" 가 안 통한다.
  level      text,
  audio_path text,                      -- Storage 경로 (선택)
  quiz_ok    boolean not null default true,  -- 고유명사 등 출제 제외
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index word_drop_idx on public.word (drop_date, ord);

-- ── 내 학습 상태 — 사람에게 붙는다 ────────────────────────────────────────
--
-- ★ user_id 로 키를 잡는 게 핵심이다.
--   단어는 전역이고 교재는 급수별로 갈아탄다. 숙련도를 방이나 교재에 매달면
--   급수가 오를 때 쌓아 둔 기록이 통째로 날아간다.
--
-- item_id 는 교재 항목의 경로형 id(zh-.../c1/s1/w3)일 수도, word.id(uuid)일 수도
-- 있다. 둘 다 전역 유일이라 한 공간에 섞어도 안전하다. 그래서 외래키를 걸지 않는다 —
-- 걸면 둘 중 한쪽밖에 못 가리킨다.

create table public.srs_card (
  user_id    uuid not null references auth.users (id) on delete cascade,
  item_id    text not null,
  level      smallint not null default 0 check (level between 0 and 5),
  next_at    date,
  seen       integer not null default 0 check (seen >= 0),
  wrong      integer not null default 0 check (wrong >= 0),
  last_seen  date,
  last_wrong date,
  updated_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create index srs_due_idx on public.srs_card (user_id, next_at);

create table public.chapter_progress (
  user_id      uuid not null references auth.users (id) on delete cascade,
  chapter_id   text not null,
  marked_done  boolean not null default false,
  marked_at    date,
  quiz_runs    integer not null default 0 check (quiz_runs >= 0),
  last_quiz_at date,
  updated_at   timestamptz not null default now(),
  primary key (user_id, chapter_id)
);

-- ── 인증 타임라인 ─────────────────────────────────────────────────────────
--
-- 셋의 녹음·쓰기가 한 줄로 쌓인다. 초급 녹음 옆에 고급 녹음이 나란히 — 이게
-- 방을 쪼개지 않는 이유다. 쪼개면 서로 못 듣는다.

create table public.study_log (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  date          date not null,
  -- 어느 쪽 과제인가. speaking=교재 말하기, vocab=오늘의 단어로 문장 만들기
  kind          text not null default 'speaking' check (kind in ('speaking', 'vocab')),
  chapter_id    text,   -- speaking: 어느 과
  drop_date     date,   -- vocab: 어느 날 단어
  writing       text,
  note          text,
  -- Storage 경로. 버킷 안 경로는 `<user_id>/<파일명>`.
  audio_paths   text[] not null default '{}',
  image_paths   text[] not null default '{}',
  -- 인증 판정 재료. 클라이언트 checkin.ts 와 같은 규칙:
  -- 사진·메모만 남긴 날은 인증이 아니고, 공백뿐인 쓰기는 쓰기로 치지 않는다.
  has_recording boolean generated always as (coalesce(array_length(audio_paths, 1), 0) > 0) stored,
  has_writing   boolean generated always as (btrim(coalesce(writing, '')) <> '') stored,
  -- 로컬 캐시에서 올릴 때 두 번 올라가는 걸 막는다. 로컬 id 는 `${Date.now()}` 라
  -- 사람끼리는 충돌할 수 있어서 user_id 와 함께 묶는다.
  local_id      text,
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, local_id)
);

create index study_log_board_idx on public.study_log (date desc);
create index study_log_user_idx on public.study_log (user_id, date desc);
create index study_log_chapter_idx on public.study_log (chapter_id, date desc);

-- ── updated_at 자동 갱신 ──────────────────────────────────────────────────

create function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger group_touch    before update on public.study_group
  for each row execute function app.touch_updated_at();
create trigger book_touch     before update on public.book
  for each row execute function app.touch_updated_at();
create trigger drop_touch     before update on public.word_drop
  for each row execute function app.touch_updated_at();
create trigger word_touch     before update on public.word
  for each row execute function app.touch_updated_at();
create trigger srs_touch      before update on public.srs_card
  for each row execute function app.touch_updated_at();
create trigger progress_touch before update on public.chapter_progress
  for each row execute function app.touch_updated_at();
create trigger log_touch      before update on public.study_log
  for each row execute function app.touch_updated_at();

create function app.bump_rev() returns trigger
language plpgsql as $$
begin
  if new.doc is distinct from old.doc or new.deleted_at is distinct from old.deleted_at then
    new.rev := old.rev + 1;
  end if;
  return new;
end;
$$;

create trigger book_bump_rev before update on public.book
  for each row execute function app.bump_rev();

-- ── 권한 헬퍼 ─────────────────────────────────────────────────────────────
--
-- security definer 인 이유: profile 의 RLS 정책이 profile 을 다시 읽으면 무한 재귀가
-- 난다. definer 함수는 search_path 를 고정하지 않으면 위험하므로 반드시 고정한다.

create function app.is_member() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profile p where p.user_id = auth.uid());
$$;

create function app.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profile p where p.user_id = auth.uid() and p.is_admin);
$$;

-- ── RLS ───────────────────────────────────────────────────────────────────
--
-- 규칙이 두 줄로 끝난다. 명단(profile)에 있으면 다 읽고, 쓰기는 본인 것만.
-- 콘텐츠(교재·단어)를 올리는 건 관리자만.
--
-- 기록을 셋이 서로 보는 건 의도다 — 그게 인증의 뜻이다. 단어 쓰기만 가리고 싶으면
-- log_read 정책 한 줄만 고치면 된다.

alter table public.study_group      enable row level security;
alter table public.profile          enable row level security;
alter table public.book             enable row level security;
alter table public.word_drop        enable row level security;
alter table public.word             enable row level security;
alter table public.srs_card         enable row level security;
alter table public.chapter_progress enable row level security;
alter table public.study_log        enable row level security;

create policy group_read on public.study_group
  for select using (app.is_member());
create policy group_write on public.study_group
  for update using (app.is_admin()) with check (app.is_admin());

-- 명단은 서로 본다(인증 현황판에 이름이 필요하다). 가입은 claim_seat() 로만.
create policy profile_read on public.profile
  for select using (app.is_member());
create policy profile_update_self on public.profile
  for update using (user_id = auth.uid())
  -- 자기 자신에게 관리자 권한을 줄 수는 없다.
  with check (user_id = auth.uid() and is_admin = (select p.is_admin from public.profile p where p.user_id = auth.uid()));
create policy profile_admin_update on public.profile
  for update using (app.is_admin()) with check (app.is_admin());

-- 교재: 셋 다 읽고, 올리고 고치는 건 관리자만.
create policy book_read on public.book
  for select using (app.is_member());
create policy book_write on public.book
  for insert with check (app.is_admin());
create policy book_update on public.book
  for update using (app.is_admin()) with check (app.is_admin());
create policy book_delete on public.book
  for delete using (app.is_admin());

-- 단어 묶음: 발행된 것만 보인다. 초안·예약분은 관리자에게만.
create policy drop_read on public.word_drop
  for select using (
    app.is_member() and (app.is_admin() or (published_at is not null and published_at <= now()))
  );
create policy drop_write on public.word_drop
  for all using (app.is_admin()) with check (app.is_admin());

-- 단어도 묶음을 따라간다 — 발행 전 묶음의 단어가 먼저 새면 안 된다.
create policy word_read on public.word
  for select using (
    app.is_member() and (
      app.is_admin() or exists (
        select 1 from public.word_drop d
        where d.date = word.drop_date
          and d.published_at is not null and d.published_at <= now()
      )
    )
  );
create policy word_write on public.word
  for all using (app.is_admin()) with check (app.is_admin());

-- 숙련도·진도: 본인만. 읽기도 본인만 — 남의 오답률까지 공개할 이유가 없다.
create policy srs_own on public.srs_card
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy progress_own on public.chapter_progress
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 기록: 읽기는 셋 다, 쓰기·지우기는 본인 것만.
create policy log_read on public.study_log
  for select using (app.is_member());
create policy log_insert on public.study_log
  for insert with check (user_id = auth.uid());
create policy log_update on public.study_log
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy log_delete on public.study_log
  for delete using (user_id = auth.uid());

-- ── 인증 판정 ─────────────────────────────────────────────────────────────
--
-- 클라이언트 lib/checkin.ts 의 dayChecks() 와 같은 규칙. 하루치 기록을 합쳐서 본다 —
-- 아침에 녹음만, 저녁에 쓰기만 올려도 그날은 둘 다 한 것.
--
-- 저장하지 않는 이유: check_in_rule 은 나중에 바꿀 수 있는 값인데, done 을 저장해 두면
-- 기준을 바꾼 순간 과거 기록이 거짓말을 시작한다.
--
-- security_invoker: 뷰를 만든 사람이 아니라 조회하는 사람의 권한으로 읽는다.
-- 빼면 뷰가 RLS 를 통째로 우회한다.

create view public.day_check with (security_invoker = true) as
select
  l.user_id,
  l.date,
  bool_or(l.has_recording) as has_recording,
  bool_or(l.has_writing)   as has_writing,
  count(*)::int            as entries,
  case g.check_in_rule
    when 'recording' then bool_or(l.has_recording)
    when 'both'      then bool_or(l.has_recording) and bool_or(l.has_writing)
    else                  bool_or(l.has_recording) or bool_or(l.has_writing)
  end                      as done
from public.study_log l
-- 기준을 전역 설정이 아니라 **그 사람의 그룹**에서 가져온다. 지금은 그룹이 하나라
-- 결과가 같지만, 그룹이 갈라져도 이 뷰는 고칠 게 없다.
join public.profile p     on p.user_id = l.user_id
join public.study_group g on g.id = p.group_id
where l.deleted_at is null
group by l.user_id, l.date, g.check_in_rule;

comment on view public.day_check is
  '하루 단위 인증 판정. 저장하지 않고 study_log 에서 매번 계산한다.';

-- 연속 인증일. 오늘 아직 안 했어도 어제까지 이어졌으면 살아 있다
-- (아침에 열었을 때 0일이 떠서 의욕이 꺾이는 걸 막는다 — 클라이언트와 같은 규칙).
create function public.check_in_streak(p_user uuid, p_date date default current_date)
returns integer
language sql stable as $$
  with done as (
    select date from public.day_check
    where user_id = p_user and done and date <= p_date
  ),
  anchor as (
    select case when exists (select 1 from done where date = p_date) then p_date
                else p_date - 1 end as d
  ),
  run as (
    select date, row_number() over (order by date desc) as rn
    from done, anchor
    where date <= anchor.d
  )
  -- 날짜가 하루씩 정확히 내려가는 동안만 센다. 한 번 끊기면 이후로는 영영 안 맞는다.
  select count(*)::int from run, anchor where run.date = anchor.d - (run.rn - 1)::int;
$$;

-- 현황판: "오늘 누가 인증했나". 아직 아무 기록도 없는 사람도 미완으로 한 줄 나온다.
create function public.board(p_date date default current_date)
returns table (
  user_id       uuid,
  display_name  text,
  level         text,
  has_recording boolean,
  has_writing   boolean,
  entries       integer,
  done          boolean,
  streak        integer
)
language sql stable as $$
  select
    p.user_id,
    p.display_name,
    p.level,
    coalesce(d.has_recording, false),
    coalesce(d.has_writing, false),
    coalesce(d.entries, 0),
    coalesce(d.done, false),
    public.check_in_streak(p.user_id, p_date)
  from public.profile p
  left join public.day_check d on d.user_id = p.user_id and d.date = p_date
  order by coalesce(d.done, false) desc, p.display_name;
$$;

-- ── 오늘 할 것 ────────────────────────────────────────────────────────────
--
-- 빈 날 폴백의 근거. 방장이 단어를 못 올린 날 앱이 빈 화면을 보여주면 그날로 끝난다.
-- 새 단어가 없으면 클라이언트가 SRS 만기분으로 복습 퀴즈를 만든다 — AI 없이 공짜다.

create function public.today_drop(p_date date default current_date)
returns table (drop_date date, title text, note text, word_count integer)
language sql stable as $$
  select d.date, d.title, d.note, count(w.id)::int
  from public.word_drop d
  left join public.word w on w.drop_date = d.date
  where d.date = p_date and d.published_at is not null and d.published_at <= now()
  group by d.date, d.title, d.note;
$$;

-- ── 가입 ──────────────────────────────────────────────────────────────────
--
-- 가입코드는 정책이 아니라 함수로만 통과시킨다. select 로 app_config 를 읽어
-- 코드를 알아내는 경로가 없어야 하기 때문이다 (정책상 비멤버는 못 읽지만,
-- 가입 전에는 누구나 비멤버다).

create function public.claim_seat(p_code text, p_display_name text)
returns public.profile
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  g record;
  me public.profile;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다' using errcode = '28000';
  end if;
  if btrim(coalesce(p_display_name, '')) = '' then
    raise exception '이름을 입력해 주세요' using errcode = '22023';
  end if;

  -- 이미 들어온 사람이 다시 부르면 이름만 바꾼다. 새로 만들면 기록이 둘로 쪼개진다.
  select * into me from public.profile where user_id = auth.uid();
  if found then
    update public.profile set display_name = btrim(p_display_name), last_seen_at = now()
    where user_id = auth.uid() returning * into me;
    return me;
  end if;

  -- 코드로 그룹을 찾는다. 지금은 한 줄뿐이지만, 여러 줄이 되어도 이 질의 그대로다.
  select id, signup_code into g from public.study_group
  where signup_code is not null and upper(signup_code) = upper(btrim(p_code));

  if not found then
    -- 코드가 틀린 것과 가입이 닫힌 것을 구분해 준다 (양쪽 다 코드는 흘리지 않는다).
    if exists (select 1 from public.study_group where signup_code is not null) then
      raise exception '가입코드가 맞지 않아요' using errcode = 'P0002';
    else
      raise exception '지금은 가입을 받지 않아요' using errcode = 'P0002';
    end if;
  end if;

  insert into public.profile (user_id, group_id, display_name)
  values (auth.uid(), g.id, btrim(p_display_name))
  returning * into me;
  return me;
end;
$$;

-- ── 실행 권한 ─────────────────────────────────────────────────────────────
--
-- app 스키마는 PostgREST 로 노출되지 않으니 클라이언트가 RPC 로 부를 수 없다.
-- 하지만 **정책식은 조회하는 사람의 권한으로 실행된다**. authenticated 에게 실행
-- 권한을 안 주면 모든 질의가 "permission denied for function is_member" 로 죽는다.
-- PUBLIC 에서는 걷어내고 authenticated 에게만 콕 집어 준다.

revoke all on schema app from public;
revoke all on all functions in schema app from public;

grant usage on schema app to authenticated;
grant execute on function app.is_member() to authenticated;
grant execute on function app.is_admin() to authenticated;

grant usage on schema public to anon, authenticated;
grant execute on function public.claim_seat(text, text)      to authenticated;
grant execute on function public.check_in_streak(uuid, date)  to authenticated;
grant execute on function public.board(date)                  to authenticated;
grant execute on function public.today_drop(date)             to authenticated;

grant select, insert, update, delete on
  public.profile, public.book, public.word_drop, public.word,
  public.srs_card, public.chapter_progress, public.study_log
  to authenticated;
grant select, update on public.study_group to authenticated;
grant select on public.day_check to authenticated;
