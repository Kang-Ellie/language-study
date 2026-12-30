-- ─────────────────────────────────────────────────────────────────────────
-- 첫 멤버가 방장이 된다 (0004)
--
-- 0003 까지는 `sign_up()` 이 방장을 만들지 않았다. 그래서 스키마를 올린 직후
-- 아무도 단어를 못 올리고, 방장을 만들려면 손으로 이렇게 해야 했다:
--
--   1. 앱에 한 번 접속해 auth.users 에 행을 만들고
--   2. SQL Editor 에서 그 uid 를 찾아
--   3. profile 에 is_admin = true 로 끼워 넣는다 (해시 자리까지 손으로)
--
-- 세 단계 모두 틀리기 쉽고, 틀리면 "가입은 되는데 아무것도 못 한다"가 된다.
-- 명단이 비어 있을 때 들어온 사람을 방장으로 만들면 그 절차가 통째로 사라진다.
--
-- 안전한가: 초대 코드가 있어야 들어온다. 코드는 아직 방장이 없으니 SQL 로 한 번
-- 넣어야 하고, 그걸 할 수 있는 사람은 프로젝트 주인뿐이다. 즉 "코드를 심은 사람이
-- 제일 먼저 들어온다"를 전제로 한다 — 셋이 쓰는 스터디에서 맞는 전제다.
--
-- 두 명이 동시에 가입을 눌러도 둘 다 방장이 되지는 않는다: 아래 질의가 같은
-- 트랜잭션 안에서 명단을 세고, 먼저 커밋한 쪽만 0 을 본다.
-- ─────────────────────────────────────────────────────────────────────────

create or replace function public.sign_up(
  p_code         text,
  p_login_id     text,
  p_display_name text,
  p_salt         text,
  p_secret       text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id    text := lower(btrim(coalesce(p_login_id, '')));
  v_name  text := btrim(coalesce(p_display_name, ''));
  v_first boolean;
  g       record;
  me      public.profile;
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

  -- ★ 명단이 비어 있으면 이 사람이 방장이다.
  select not exists (select 1 from public.profile) into v_first;

  -- 이 익명 계정이 전에 다른 신분에 붙어 있었다면 떼어 낸다.
  update public.profile set auth_user_id = null where auth_user_id = auth.uid();

  insert into public.profile
    (group_id, auth_user_id, login_id, display_name, is_admin,
     secret_salt, secret_hash, last_seen_at)
  values
    (g.id, auth.uid(), v_id, v_name, v_first,
     p_salt, app.secret_digest(p_secret), now())
  returning * into me;

  return app.safe_profile(me);
end;
$$;

grant execute on function public.sign_up(text, text, text, text, text) to authenticated;

comment on function public.sign_up(text, text, text, text, text) is
  '초대 코드로 가입한다. 명단이 비어 있으면 그 사람이 방장이 된다.';
