-- ─────────────────────────────────────────────────────────────────────────
-- 책별 담당자 · 주간 과제 (0005)
--
-- 지금까지 교재와 과제는 기기 안 localStorage 에만 있었다. 방장이 폰에서 넣은
-- 본문이 다른 멤버 화면에는 없었다. 셋이 각자 폰으로 쓰는 앱에서 그건 앱이
-- 아니라 메모장이다.
--
-- 여기서 더하는 것은 두 가지다.
--
--   book_owner   책마다 담당자. 방 권한과 **따로** 둔다 — 셋이서 스터디를
--                나눠 맡는데, 책 A 를 올리려고 방 전체 관리 권한까지 받아야
--                한다면 실수로 남의 스터디를 건드리게 된다.
--
--   assign       월요일에 한 번 올리는 한 주치. 교재 사진 여러 장 + 선생님
--                녹음 + 한 줄 안내 + 본문(선택). 하루치가 아니라 주 단위인
--                이유는 실제 운영이 그렇기 때문이다.
--
-- 교재(book)와 인증(study_log)은 0001 에 이미 있다. 여기서는 study_log 에
-- assign 을 가리키는 칸만 더한다.
--
-- ── 신분에 대하여 ────────────────────────────────────────────────────────
-- 0003 이 신분을 뒤집었다. `profile.user_id` 는 더 이상 없고, 영구 신분은
-- `profile.id`, 로그인 수단은 `profile.auth_user_id` 다. 그래서 여기서도
--   · 외래키는 `public.profile (id)` 를 가리킨다
--   · 사람을 담는 칸은 `profile_id` 라고 부른다 (0003 이 study_log 에서
--     user_id → profile_id 로 바꾼 것과 같은 이름)
--   · 지금 사람은 `auth.uid()` 가 아니라 `app.me()` 로 찾는다 —
--     auth.uid() 는 로그인 수단이지 신분이 아니다. 폰을 바꾸면 달라진다
-- ─────────────────────────────────────────────────────────────────────────

-- ── 책별 담당자 ───────────────────────────────────────────────────────────

create table if not exists public.book_owner (
  book_id    text not null,
  profile_id uuid not null references public.profile (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (book_id, profile_id)
);

create index if not exists book_owner_profile_idx on public.book_owner (profile_id);

comment on table public.book_owner is
  '책마다 이번 주 자료를 올릴 수 있는 사람. 방 전체 권한과 별개다.';

-- 이 사람이 이 책의 담당자인가. 관리자는 늘 참 —
-- 담당자가 폰을 잃어버렸을 때 아무도 못 올리는 상태가 되면 안 된다.
create or replace function app.owns_book(p_book_id text)
returns boolean
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select app.is_admin() or exists (
    select 1 from public.book_owner o
    where o.book_id = p_book_id and o.profile_id = app.me()
  );
$$;

revoke all on function app.owns_book(text) from public;
grant execute on function app.owns_book(text) to authenticated;

-- ── 주간 과제 ─────────────────────────────────────────────────────────────

create table if not exists public.assign (
  id            uuid primary key default gen_random_uuid(),
  book_id       text not null,
  -- 그 주 월요일 날짜. (book_id, week) 로 한 주에 하나 — 같은 주에 두 번 올리면
  -- 덮어쓴다. 새 행이 쌓이면 멤버 화면에 같은 주가 두 개 뜬다.
  week          date not null,
  chapter       text,
  note          text,          -- 한 줄 안내 (진도·복습 표시)
  passage       text,          -- 본문 (선택). 있으면 선생님 녹음 없이도 기계 발음이 된다
  passage_reading     text,
  passage_translation text,
  -- Storage 경로. 버킷 안 경로는 `<profile.id>/<파일명>` — 0003 의 버킷 정책이
  -- 첫 칸을 app.me() 와 맞춰 본다.
  image_paths   text[] not null default '{}',
  teacher_audio text,
  published_at  timestamptz,   -- null 이면 초안. 넣다 만 것이 멤버에게 보이면 안 된다
  created_by    uuid references public.profile (id) on delete set null,
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (book_id, week)
);

create index if not exists assign_book_week_idx on public.assign (book_id, week desc);
create index if not exists assign_week_idx on public.assign (week desc);

comment on column public.assign.week is
  '그 주 월요일. 클라이언트가 어느 요일에 올리든 월요일로 맞춰 보낸다.';

drop trigger if exists assign_touch on public.assign;
create trigger assign_touch before update on public.assign
  for each row execute function app.touch_updated_at();

-- 인증이 어느 주 과제에 달린 것인지. 기존 chapter_id 는 남겨 둔다 —
-- 이미 쌓인 기록이 있고, 지우면 그 기록이 어디에도 안 붙는다.
alter table public.study_log
  add column if not exists assign_id uuid references public.assign (id) on delete set null;

create index if not exists study_log_assign_idx on public.study_log (assign_id, date desc);

-- ── RLS ───────────────────────────────────────────────────────────────────

alter table public.book_owner enable row level security;
alter table public.assign enable row level security;

-- 담당자 명단은 모두 본다. 누가 무엇을 맡았는지는 숨길 이유가 없고,
-- 화면이 "이번 주는 영아 차례"라고 말하려면 읽을 수 있어야 한다.
drop policy if exists book_owner_read on public.book_owner;
create policy book_owner_read on public.book_owner
  for select to authenticated using (app.is_member());

-- 담당자를 **세우는** 것은 관리자만. 담당자가 스스로를 다른 책에 임명할 수
-- 있으면 책별로 나눈 의미가 없다.
drop policy if exists book_owner_write on public.book_owner;
create policy book_owner_write on public.book_owner
  for insert to authenticated with check (app.is_admin());

drop policy if exists book_owner_delete on public.book_owner;
create policy book_owner_delete on public.book_owner
  for delete to authenticated using (app.is_admin());

-- 과제는 발행된 것만 보인다. 초안은 올린 사람과 관리자만.
drop policy if exists assign_read on public.assign;
create policy assign_read on public.assign
  for select to authenticated
  using (
    app.is_member()
    and deleted_at is null
    and (published_at is not null or created_by = app.me() or app.is_admin())
  );

drop policy if exists assign_write on public.assign;
create policy assign_write on public.assign
  for insert to authenticated
  with check (app.owns_book(book_id) and created_by = app.me());

-- 고치는 것도 그 책 담당자만. 남의 스터디 주차를 건드릴 수 없다.
drop policy if exists assign_update on public.assign;
create policy assign_update on public.assign
  for update to authenticated
  using (app.owns_book(book_id))
  with check (app.owns_book(book_id));

drop policy if exists assign_delete on public.assign;
create policy assign_delete on public.assign
  for delete to authenticated using (app.is_admin());

-- ── 교재 쓰기 권한을 담당자에게도 ────────────────────────────────────────
--
-- 0003 의 book_write/book_update 는 관리자만이었다. 담당자가 자기 책에 본문을
-- 넣을 수 있어야 주간 업로드가 실제로 굴러간다.

drop policy if exists book_write on public.book;
create policy book_write on public.book
  for insert to authenticated with check (app.owns_book(book_id));

drop policy if exists book_update on public.book;
create policy book_update on public.book
  for update to authenticated
  using (app.owns_book(book_id))
  with check (app.owns_book(book_id));

-- 지우는 건 여전히 관리자만. 남의 교재를 담당자가 지울 일은 없다.

-- ── 권한 ──────────────────────────────────────────────────────────────────

grant select, insert, delete on public.book_owner to authenticated;
grant select, insert, update, delete on public.assign to authenticated;
