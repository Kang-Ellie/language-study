-- ─────────────────────────────────────────────────────────────────────────
-- 신분과 로그인 수단을 분리한다 (0003)
--
-- 0001 에서는 `profile.user_id` 가 곧 `auth.users.id` 였다. 로그인 수단이 신분이었다.
-- 그 구조에는 두 가지가 불가능하다:
--
--   1. 기기를 바꾸면 익명 계정이 새로 생기고, 그 순간 다른 사람이 된다
--   2. 나중에 카카오·구글을 붙이면 또 다른 사람이 된다 — 기록·녹음이 끊긴다
--
-- 그래서 뒤집는다. **신분은 `profile` 행이고, 로그인 수단은 갈아끼우는 자리다.**
--
--     profile.id            영구 신분. 기록·녹음·숙련도가 전부 여기에 매달린다
--     profile.auth_user_id  지금 이 사람이 쓰는 로그인 수단. 바뀌어도 된다
--     profile.login_id      로그인 식별자. 중복 불가
--     profile.display_name  화면에 뜨는 이름. 동명이인 허용
--
-- 카카오 로그인을 붙이는 날 할 일은 `auth_user_id` 한 칸을 갈아끼우는 것뿐이다.
-- 스키마도 기록도 건드리지 않는다.
--
-- ── 비밀번호를 다루는 방식 ────────────────────────────────────────────────
--
-- PIN 평문은 기기 밖으로 나가지 않는다. 클라이언트가 PBKDF2(SHA-256, 20만 회)로
-- 늘린 값만 보내고, 서버는 그 값을 다시 해시해서 저장한다. 그래서
--
--   · 네트워크를 들여다봐도 PIN 이 안 보인다
--   · DB 가 통째로 새도 저장된 값으로 바로 로그인할 수는 없다
--
-- 서버 쪽 해시는 내장 `sha256()` 한 번이다. bcrypt 를 겹치지 않는 이유: 들어오는
-- 값이 이미 20만 회 늘어난 256비트라서 서버에서 한 번 더 늘려도 공격자의 비용이
-- 의미 있게 오르지 않는다. 비용은 이미 클라이언트에서 치렀다. 그리고 pgcrypto 를
-- 끌어오지 않아야 로컬 Postgres 테스트가 확장 없이 그대로 돈다.
--
-- 솔직한 한계: 4자리 PIN 은 경우의 수가 1만 개다. DB 가 새면 PBKDF2 를 1만 번
-- 돌려 PIN 을 되찾을 수 있다(한 시간 안쪽). 그래서 **연속 실패 잠금**을 건다 —
-- 온라인 추측은 막힌다. 더 긴 비밀번호를 쓰면 그만큼 강해진다.
-- ─────────────────────────────────────────────────────────────────────────

-- 빈 테이블을 전제한다. 이미 사람이 들어와 있으면 손으로 옮겨야 하므로 멈춘다.
do $$
begin
  if exists (select 1 from public.profile) then
    raise exception
      '0003 은 profile 이 빈 상태를 전제합니다. 이미 멤버가 있으면 손으로 옮겨 주세요.';
  end if;
end;
$$;

-- ── 1. 옛 정책·뷰·함수를 걷어낸다 ─────────────────────────────────────────
--
-- 전부 다시 만든다. cascade 대신 하나씩 적는 이유: cascade 는 무엇이 사라졌는지
-- 말해 주지 않아서, 빠뜨린 정책이 조용히 없어진 채 배포될 수 있다.

drop policy if exists group_read           on public.study_group;
drop policy if exists group_write          on public.study_group;
drop policy if exists profile_read         on public.profile;
drop policy if exists profile_update_self  on public.profile;
drop policy if exists profile_admin_update on public.profile;
drop policy if exists book_read            on public.book;
drop policy if exists book_write           on public.book;
drop policy if exists book_update          on public.book;
drop policy if exists book_delete          on public.book;
drop policy if exists drop_read            on public.word_drop;
drop policy if exists drop_write           on public.word_drop;
drop policy if exists word_read            on public.word;
drop policy if exists word_write           on public.word;
drop policy if exists srs_own              on public.srs_card;
drop policy if exists progress_own         on public.chapter_progress;
drop policy if exists log_read             on public.study_log;
drop policy if exists log_insert           on public.study_log;
drop policy if exists log_update           on public.study_log;
drop policy if exists log_delete           on public.study_log;

do $$
begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists "media read"        on storage.objects;
    drop policy if exists "media write own"   on storage.objects;
    drop policy if exists "media update own"  on storage.objects;
    drop policy if exists "media delete own"  on storage.objects;
    drop policy if exists "media write words" on storage.objects;
    drop policy if exists "media manage words" on storage.objects;
  end if;
end;
$$;

drop view     if exists public.day_check;
drop function if exists public.board(date);
drop function if exists public.check_in_streak(uuid, date);
drop function if exists public.claim_seat(text, text);
drop function if exists app.is_member();
drop function if exists app.is_admin();

-- ── 2. profile 을 신분 테이블로 바꾼다 ────────────────────────────────────

-- book.updated_by 와 word_drop.created_by 가 profile(user_id) 를 가리키고 있다.
-- 둘도 신분 쪽으로 옮긴다 — "누가 올렸나"는 로그인 수단이 아니라 사람을 가리켜야
-- 한다. 그래야 그 사람이 기기를 바꿔도 "엘리가 올린 교재"로 남는다.
alter table public.book      drop constraint book_updated_by_fkey;
alter table public.word_drop drop constraint word_drop_created_by_fkey;

alter table public.profile drop constraint profile_pkey;
alter table public.profile drop constraint profile_user_id_fkey;
alter table public.profile rename column user_id to auth_user_id;

alter table public.profile
  add column id uuid not null default gen_random_uuid();
alter table public.profile add primary key (id);

-- 로그인 수단은 비어 있을 수 있다. 방장이 멤버를 초기화하면 잠시 아무 계정도
-- 안 붙은 상태가 되고, 그 사람이 새 기기에서 다시 붙인다.
alter table public.profile alter column auth_user_id drop not null;
alter table public.profile
  add constraint profile_auth_user_uniq unique (auth_user_id),
  add constraint profile_auth_user_fkey
    foreign key (auth_user_id) references auth.users (id) on delete set null;

alter table public.profile
  -- 로그인 식별자. 소문자로만 저장해서 대소문자 때문에 둘이 생기는 걸 막는다.
  add column login_id         text,
  -- 클라이언트가 PBKDF2 에 쓸 salt. 비밀이 아니다 — 로그인 전에 공개로 내려준다.
  add column secret_salt      text,
  -- 클라이언트가 늘려 보낸 값의 sha256. 이것만으로는 로그인할 수 없다.
  add column secret_hash      text,
  add column failed_count     integer not null default 0,
  add column locked_until     timestamptz,
  -- 방장이 초기화하면 1회용 코드가 생긴다. 코드도 해시로만 둔다.
  add column reset_hash       text,
  add column reset_expires_at timestamptz;

-- 빈 테이블이므로 바로 못 박는다.
alter table public.profile
  alter column login_id set not null,
  add constraint profile_login_id_uniq unique (login_id),
  -- 아이디는 소문자·숫자·`.`·`_`·`-`·`@` 만. 이메일을 그대로 써도 통과한다.
  add constraint profile_login_id_shape
    check (login_id ~ '^[a-z0-9][a-z0-9._@-]{2,63}$');

comment on column public.profile.id is
  '영구 신분. 기록·녹음·숙련도가 전부 이 값에 매달린다. 절대 바뀌지 않는다.';
comment on column public.profile.auth_user_id is
  '지금 쓰는 로그인 수단. 기기를 바꾸거나 카카오를 붙이면 이 칸만 갈아끼운다.';
comment on column public.profile.display_name is
  '화면에 뜨는 이름. 동명이인을 허용한다 — 구분은 login_id 가 한다.';

-- ── 3. 자식 테이블이 auth.users 가 아니라 profile 을 가리키게 한다 ────────
--
-- 이게 "기기를 바꿔도 기록이 따라온다"의 전부다. 기록이 로그인 수단이 아니라
-- 신분에 매달려 있으면, 로그인 수단이 바뀌어도 기록은 제자리에 있다.

alter table public.srs_card drop constraint srs_card_user_id_fkey;
alter table public.srs_card rename column user_id to profile_id;
alter table public.srs_card
  add constraint srs_card_profile_fkey
    foreign key (profile_id) references public.profile (id) on delete cascade;

alter table public.chapter_progress drop constraint chapter_progress_user_id_fkey;
alter table public.chapter_progress rename column user_id to profile_id;
alter table public.chapter_progress
  add constraint chapter_progress_profile_fkey
    foreign key (profile_id) references public.profile (id) on delete cascade;

alter table public.study_log drop constraint study_log_user_id_fkey;
alter table public.study_log rename column user_id to profile_id;
alter table public.study_log
  add constraint study_log_profile_fkey
    foreign key (profile_id) references public.profile (id) on delete cascade;

-- 제약 이름은 컬럼을 바꿔도 따라오지 않는다. 그대로 두면 오류 메시지가
-- "study_log_user_id_local_id_key" 라고 나와서 없는 컬럼을 찾게 만든다.
alter table public.study_log
  rename constraint study_log_user_id_local_id_key to study_log_profile_local_key;
alter index srs_due_idx rename to srs_card_due_idx;

-- "누가 올렸나"도 신분을 가리킨다.
alter table public.book
  add constraint book_updated_by_fkey
    foreign key (updated_by) references public.profile (id) on delete set null;
alter table public.word_drop
  add constraint word_drop_created_by_fkey
    foreign key (created_by) references public.profile (id) on delete set null;

-- ── 4. 권한 헬퍼 ──────────────────────────────────────────────────────────

-- 지금 로그인한 사람의 영구 신분. 정책 거의 전부가 이 함수를 쓴다.
create function app.me() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id from public.profile p where p.auth_user_id = auth.uid();
$$;

create function app.is_member() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profile p where p.auth_user_id = auth.uid());
$$;

create function app.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.profile p where p.auth_user_id = auth.uid() and p.is_admin
  );
$$;

-- ── 5. 정책을 다시 깐다 ───────────────────────────────────────────────────

create policy group_read on public.study_group
  for select using (app.is_member());
create policy group_write on public.study_group
  for update using (app.is_admin()) with check (app.is_admin());

-- 명단은 서로 본다(현황판에 이름이 필요하다). 가입은 sign_up() 으로만.
create policy profile_read on public.profile
  for select using (app.is_member());

-- 본인 행만 고친다. **무엇을 고칠 수 있는지는 정책이 아니라 컬럼 권한이 정한다**
-- (아래 grant update (…) 참고). 정책으로 컬럼을 막으려 들면 빠뜨리기 쉽다.
create policy profile_update_self on public.profile
  for update using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

create policy book_read on public.book
  for select using (app.is_member());
create policy book_write on public.book
  for insert with check (app.is_admin());
create policy book_update on public.book
  for update using (app.is_admin()) with check (app.is_admin());
create policy book_delete on public.book
  for delete using (app.is_admin());

create policy drop_read on public.word_drop
  for select using (
    app.is_member() and (app.is_admin() or (published_at is not null and published_at <= now()))
  );
create policy drop_write on public.word_drop
  for all using (app.is_admin()) with check (app.is_admin());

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

create policy srs_own on public.srs_card
  for all using (profile_id = app.me()) with check (profile_id = app.me());
create policy progress_own on public.chapter_progress
  for all using (profile_id = app.me()) with check (profile_id = app.me());

create policy log_read on public.study_log
  for select using (app.is_member());
create policy log_insert on public.study_log
  for insert with check (profile_id = app.me());
create policy log_update on public.study_log
  for update using (profile_id = app.me()) with check (profile_id = app.me());
create policy log_delete on public.study_log
  for delete using (profile_id = app.me());

-- ── 6. 인증 판정 (0001 과 같은 규칙, 키만 profile_id 로) ──────────────────

create view public.day_check with (security_invoker = true) as
select
  l.profile_id,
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
join public.profile p     on p.id = l.profile_id
join public.study_group g on g.id = p.group_id
where l.deleted_at is null
group by l.profile_id, l.date, g.check_in_rule;

comment on view public.day_check is
  '하루 단위 인증 판정. 저장하지 않고 study_log 에서 매번 계산한다.';

create function public.check_in_streak(p_profile uuid, p_date date default current_date)
returns integer
language sql stable as $$
  with done as (
    select date from public.day_check
    where profile_id = p_profile and done and date <= p_date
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
  select count(*)::int from run, anchor where run.date = anchor.d - (run.rn - 1)::int;
$$;

create function public.board(p_date date default current_date)
returns table (
  profile_id    uuid,
  login_id      text,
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
    p.id,
    p.login_id,
    p.display_name,
    p.level,
    coalesce(d.has_recording, false),
    coalesce(d.has_writing, false),
    coalesce(d.entries, 0),
    coalesce(d.done, false),
    public.check_in_streak(p.id, p_date)
  from public.profile p
  left join public.day_check d on d.profile_id = p.id and d.date = p_date
  -- 동명이인이 생겨도 순서가 흔들리지 않게 login_id 로 한 번 더 묶는다.
  order by coalesce(d.done, false) desc, p.display_name, p.login_id;
$$;

-- ── 7. 로그인 ─────────────────────────────────────────────────────────────

-- 서버가 저장하는 값. 들어오는 p_secret 은 이미 클라이언트가 PBKDF2 로 늘린
-- 256비트다. salt 는 사람마다 다르므로 같은 PIN 이라도 저장값이 겹치지 않는다.
create function app.secret_digest(p_secret text) returns text
language sql immutable as $$
  select encode(sha256(convert_to('study-secret:v1:' || p_secret, 'utf8')), 'hex');
$$;

-- 클라이언트에게 돌려줘도 되는 칸만 남긴다. secret_hash·secret_salt·reset_hash 가
-- 응답에 섞여 나가면 저장해 둔 보람이 없다.
create function app.safe_profile(p public.profile) returns jsonb
language sql immutable as $$
  select jsonb_build_object(
    'id',           p.id,
    'group_id',     p.group_id,
    'login_id',     p.login_id,
    'display_name', p.display_name,
    'level',        p.level,
    'is_admin',     p.is_admin,
    'joined_at',    p.joined_at,
    'last_seen_at', p.last_seen_at
  );
$$;

-- 로그인 전에 부른다. 아이디에 맞는 salt 를 받아 가야 PIN 을 늘릴 수 있다.
--
-- 없는 아이디에도 그럴듯한 값을 돌려준다. 안 그러면 이 함수가 "누가 가입했는지"
-- 세어 보는 도구가 된다. 같은 아이디에는 늘 같은 값이어야 해서 아이디에서
-- 결정적으로 만든다.
create function public.auth_salt(p_login_id text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_id text := lower(btrim(coalesce(p_login_id, '')));
  v_salt text;
begin
  select secret_salt into v_salt from public.profile where login_id = v_id;
  if v_salt is null then
    v_salt := encode(sha256(convert_to('study-absent:v1:' || v_id, 'utf8')), 'hex');
  end if;
  return v_salt;
end;
$$;

-- 앱이 열릴 때 "지금 이 세션은 누구인가"를 묻는다. 명단 밖이면 null.
create function public.profile_of() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me public.profile;
begin
  select * into me from public.profile where auth_user_id = auth.uid();
  if not found then return null; end if;
  return app.safe_profile(me);
end;
$$;

-- 최초 가입. 초대 코드가 맞아야 통과한다.
create function public.sign_up(
  p_code         text,
  p_login_id     text,
  p_display_name text,
  p_salt         text,
  p_secret       text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id   text := lower(btrim(coalesce(p_login_id, '')));
  v_name text := btrim(coalesce(p_display_name, ''));
  g      record;
  me     public.profile;
begin
  if auth.uid() is null then
    raise exception '로그인 세션이 없습니다' using errcode = '28000';
  end if;
  if v_name = '' then
    raise exception '표시할 이름을 입력해 주세요' using errcode = '22023';
  end if;
  if v_id !~ '^[a-z0-9][a-z0-9._@-]{2,63}$' then
    raise exception '아이디는 영문 소문자·숫자로 3자 이상이어야 해요' using errcode = '22023';
  end if;
  if coalesce(btrim(p_salt), '') = '' or coalesce(btrim(p_secret), '') = '' then
    raise exception '비밀번호를 입력해 주세요' using errcode = '22023';
  end if;
  if exists (select 1 from public.profile where login_id = v_id) then
    raise exception '이미 쓰고 있는 아이디예요' using errcode = '23505';
  end if;

  select id into g from public.study_group
  where signup_code is not null and upper(signup_code) = upper(btrim(coalesce(p_code, '')));
  if not found then
    if exists (select 1 from public.study_group where signup_code is not null) then
      raise exception '초대 코드가 맞지 않아요' using errcode = 'P0002';
    else
      raise exception '지금은 가입을 받지 않아요' using errcode = 'P0002';
    end if;
  end if;

  -- 이 익명 계정이 전에 다른 신분에 붙어 있었다면 떼어 낸다. 한 계정이 두 신분을
  -- 가리키면 auth_user_id 의 unique 제약에 걸린다.
  update public.profile set auth_user_id = null where auth_user_id = auth.uid();

  insert into public.profile
    (group_id, auth_user_id, login_id, display_name, secret_salt, secret_hash, last_seen_at)
  values
    (g.id, auth.uid(), v_id, v_name, p_salt, app.secret_digest(p_secret), now())
  returning * into me;
  return app.safe_profile(me);
end;
$$;

-- 재진입. 기기가 바뀌었어도 아이디와 비밀번호가 맞으면 신분을 그대로 되찾는다.
--
-- 하는 일은 `auth_user_id` 를 지금 세션으로 갈아끼우는 것뿐이다. 기록·녹음은
-- profile.id 에 매달려 있으므로 손댈 필요가 없다.
--
-- ★ 비밀번호가 틀렸을 때 예외를 던지지 않고 **결과를 돌려주는** 이유:
--   plpgsql 에서 raise exception 은 트랜잭션을 되돌린다. 그러면 바로 앞에서 올린
--   failed_count 까지 같이 사라져서 잠금이 영원히 걸리지 않는다. 실패를 세려면
--   실패를 정상 종료로 다뤄야 한다.
--
--   { ok: true,  profile: {...} }
--   { ok: false, reason: 'bad_credentials' | 'locked' | 'needs_reset',
--     retry_after: 초 }
create function public.sign_in(p_login_id text, p_secret text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id   text := lower(btrim(coalesce(p_login_id, '')));
  me     public.profile;
  v_fail integer;
begin
  if auth.uid() is null then
    raise exception '로그인 세션이 없습니다' using errcode = '28000';
  end if;

  select * into me from public.profile where login_id = v_id;

  -- 아이디가 없을 때도 같은 답을 한다. 어느 아이디가 존재하는지 흘리지 않는다.
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'bad_credentials');
  end if;

  if me.locked_until is not null and me.locked_until > now() then
    return jsonb_build_object(
      'ok', false, 'reason', 'locked',
      'retry_after', ceil(extract(epoch from (me.locked_until - now())))::int);
  end if;

  if me.secret_hash is null then
    return jsonb_build_object('ok', false, 'reason', 'needs_reset');
  end if;

  -- 잠금이 풀렸으면 카운터도 함께 푼다. 안 그러면 한 번만 더 틀려도 바로 다시 잠긴다.
  v_fail := case when me.locked_until is not null then 0 else me.failed_count end;

  if me.secret_hash is distinct from app.secret_digest(p_secret) then
    update public.profile
       set failed_count = v_fail + 1,
           -- 연속 5회면 5분 잠근다. 1만 가지를 다 넣어 보려면 수십 일이 걸린다.
           locked_until = case when v_fail + 1 >= 5
                               then now() + interval '5 minutes' else null end
     where id = me.id;
    return jsonb_build_object('ok', false, 'reason', 'bad_credentials');
  end if;

  update public.profile set auth_user_id = null
   where auth_user_id = auth.uid() and id <> me.id;

  update public.profile
     set auth_user_id = auth.uid(),
         failed_count = 0,
         locked_until = null,
         last_seen_at = now()
   where id = me.id
  returning * into me;

  return jsonb_build_object('ok', true, 'profile', app.safe_profile(me));
end;
$$;

-- ── 8. 방장 ───────────────────────────────────────────────────────────────

-- 멤버 초기화. 비밀번호를 지우고 1회용 코드를 발급한다. 기록은 건드리지 않는다 —
-- 초기화는 "다시 로그인할 길을 열어 주는 것"이지 "지우는 것"이 아니다.
create function public.admin_reset_member(p_profile uuid)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_code text;
begin
  if not app.is_admin() then
    raise exception '방장만 할 수 있어요' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profile where id = p_profile) then
    raise exception '그런 멤버가 없어요' using errcode = 'P0002';
  end if;

  -- 읽어 주기 쉬운 8자리. 헷갈리는 글자(0·O·1·I)는 뺀다.
  select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ',
                           (floor(random() * 32) + 1)::int, 1), '')
    into v_code from generate_series(1, 8);

  update public.profile
     set secret_hash      = null,
         secret_salt      = null,
         auth_user_id     = null,
         failed_count     = 0,
         locked_until     = null,
         reset_hash       = app.secret_digest(v_code),
         reset_expires_at = now() + interval '24 hours'
   where id = p_profile;

  -- 방장에게만 평문으로 한 번 돌려준다. 저장은 해시로만 남는다.
  return v_code;
end;
$$;

-- 초기화된 멤버가 코드로 비밀번호를 다시 정한다.
create function public.redeem_reset(
  p_login_id text, p_code text, p_salt text, p_secret text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id text := lower(btrim(coalesce(p_login_id, '')));
  me   public.profile;
begin
  if auth.uid() is null then
    raise exception '로그인 세션이 없습니다' using errcode = '28000';
  end if;
  if coalesce(btrim(p_salt), '') = '' or coalesce(btrim(p_secret), '') = '' then
    raise exception '새 비밀번호를 입력해 주세요' using errcode = '22023';
  end if;

  select * into me from public.profile where login_id = v_id;
  if not found
     or me.reset_hash is null
     or me.reset_expires_at is null
     or me.reset_expires_at <= now()
     or me.reset_hash is distinct from app.secret_digest(upper(btrim(coalesce(p_code, ''))))
  then
    raise exception '초기화 코드가 맞지 않거나 만료됐어요' using errcode = '28P01';
  end if;

  update public.profile set auth_user_id = null
   where auth_user_id = auth.uid() and id <> me.id;

  update public.profile
     set secret_salt      = p_salt,
         secret_hash      = app.secret_digest(p_secret),
         auth_user_id     = auth.uid(),
         reset_hash       = null,
         reset_expires_at = null,
         failed_count     = 0,
         locked_until     = null,
         last_seen_at     = now()
   where id = me.id
  returning * into me;
  return app.safe_profile(me);
end;
$$;

-- 본인이 비밀번호를 바꾼다. 현재 비밀번호를 한 번 더 확인한다.
create function public.change_secret(p_old text, p_salt text, p_secret text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me public.profile;
begin
  select * into me from public.profile where auth_user_id = auth.uid();
  if not found then
    raise exception '로그인이 필요합니다' using errcode = '28000';
  end if;
  if me.secret_hash is distinct from app.secret_digest(p_old) then
    raise exception '지금 비밀번호가 맞지 않아요' using errcode = '28P01';
  end if;
  if coalesce(btrim(p_salt), '') = '' or coalesce(btrim(p_secret), '') = '' then
    raise exception '새 비밀번호를 입력해 주세요' using errcode = '22023';
  end if;

  update public.profile
     set secret_salt = p_salt, secret_hash = app.secret_digest(p_secret)
   where id = me.id
  returning * into me;
  return app.safe_profile(me);
end;
$$;

-- 초대 코드 변경. null 을 주면 가입이 닫힌다.
create function public.admin_set_invite_code(p_code text)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_code text := nullif(btrim(coalesce(p_code, '')), '');
begin
  if not app.is_admin() then
    raise exception '방장만 할 수 있어요' using errcode = '42501';
  end if;
  update public.study_group set signup_code = v_code;
  return v_code;
end;
$$;

-- 방장 지정·해제. 자기 자신은 못 건드린다 — 마지막 방장이 스스로를 내려
-- 아무도 단어를 못 올리는 상태가 되는 걸 막는다.
create function public.admin_set_admin(p_profile uuid, p_is_admin boolean)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me public.profile;
begin
  if not app.is_admin() then
    raise exception '방장만 할 수 있어요' using errcode = '42501';
  end if;
  if p_profile = app.me() then
    raise exception '자기 자신의 권한은 바꿀 수 없어요' using errcode = '42501';
  end if;
  update public.profile set is_admin = coalesce(p_is_admin, false)
   where id = p_profile returning * into me;
  if not found then
    raise exception '그런 멤버가 없어요' using errcode = 'P0002';
  end if;
  return app.safe_profile(me);
end;
$$;

-- ── 9. Storage ────────────────────────────────────────────────────────────
--
-- 경로 첫 칸이 auth.uid() 가 아니라 profile.id 가 된다. 그래야 기기를 바꿔도
-- 예전에 올린 내 녹음이 여전히 "내 폴더"에 있다.
--
--     study-media/<profile_id>/<파일명>
--     study-media/words/<날짜>/<파일명>

do $$
begin
  if to_regclass('storage.objects') is null then
    return;
  end if;

  execute $p$
    create policy "media read" on storage.objects
      for select to authenticated
      using (bucket_id = 'study-media' and app.is_member())
  $p$;

  execute $p$
    create policy "media write own" on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'study-media'
        and app.is_member()
        and (storage.foldername(name))[1] = app.me()::text
      )
  $p$;

  execute $p$
    create policy "media update own" on storage.objects
      for update to authenticated
      using (
        bucket_id = 'study-media'
        and (storage.foldername(name))[1] = app.me()::text
      )
  $p$;

  execute $p$
    create policy "media delete own" on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'study-media'
        and (storage.foldername(name))[1] = app.me()::text
      )
  $p$;

  execute $p$
    create policy "media write words" on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'study-media'
        and app.is_admin()
        and (storage.foldername(name))[1] = 'words'
      )
  $p$;

  execute $p$
    create policy "media manage words" on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'study-media'
        and app.is_admin()
        and (storage.foldername(name))[1] = 'words'
      )
  $p$;
end;
$$;

-- ── 10. 실행·컬럼 권한 ────────────────────────────────────────────────────

grant execute on function app.me()        to authenticated;
grant execute on function app.is_member() to authenticated;
grant execute on function app.is_admin()  to authenticated;

-- 로그인 전(익명 세션도 authenticated 롤이다)에 부를 수 있어야 하는 것들.
grant execute on function public.auth_salt(text)                      to authenticated;
grant execute on function public.profile_of()                         to authenticated;
grant execute on function public.sign_up(text, text, text, text, text) to authenticated;
grant execute on function public.sign_in(text, text)                   to authenticated;
grant execute on function public.redeem_reset(text, text, text, text)  to authenticated;
grant execute on function public.change_secret(text, text, text)       to authenticated;
grant execute on function public.admin_reset_member(uuid)              to authenticated;
grant execute on function public.admin_set_invite_code(text)           to authenticated;
grant execute on function public.admin_set_admin(uuid, boolean)        to authenticated;
grant execute on function public.check_in_streak(uuid, date)           to authenticated;
grant execute on function public.board(date)                           to authenticated;

-- app.secret_digest 는 절대 내주지 않는다. 내주면 저장값을 직접 만들어 볼 수 있다.
revoke all on function app.secret_digest(text) from public;

-- 멤버가 직접 고칠 수 있는 칸은 둘뿐이다. is_admin·login_id·secret_hash 는
-- 정책이 아니라 **컬럼 권한**으로 막는다. 정책으로 막으면 칸이 늘 때마다 빠뜨린다.
revoke update on public.profile from authenticated;
grant  update (display_name, level) on public.profile to authenticated;

-- 읽기도 칸 단위로 막는다. profile_read 정책은 "어느 행"만 정하지 "어느 칸"은
-- 정하지 않는다. 그대로 두면 멤버끼리 서로의 secret_hash 를 읽을 수 있다.
revoke select on public.profile from authenticated;
grant  select (id, group_id, auth_user_id, login_id, display_name,
               level, is_admin, joined_at, last_seen_at, locked_until)
  on public.profile to authenticated;

grant select on public.day_check to authenticated;
