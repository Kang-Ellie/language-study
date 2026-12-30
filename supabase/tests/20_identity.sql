\set ON_ERROR_STOP on
\set QUIET on
\pset pager off

-- 신분과 로그인 수단을 분리한 것이 실제로 동작하는가.
--
-- 여기서 확인하는 것은 0003 의 존재 이유 그 자체다:
--   · 기기를 바꿔도(= 익명 계정이 새로 생겨도) 기록이 따라오는가
--   · 나중에 카카오·구글을 붙여도 같은 일이 되는가
--   · 동명이인이 생겨도 서로 섞이지 않는가
--   · 비밀번호를 연속으로 틀리면 잠기는가
--   · 방장이 초기화해도 기록은 남는가

insert into auth.users (id) values
  ('a0000000-0000-0000-0000-00000000000a'),  -- 엘리(방장)가 쓰는 첫 기기
  ('b0000000-0000-0000-0000-00000000000b'),  -- 수진의 폰
  ('b1000000-0000-0000-0000-00000000000b'),  -- 수진이 새로 바꾼 폰
  ('b2000000-0000-0000-0000-00000000000b'),  -- 수진이 나중에 붙인 카카오 계정
  ('c0000000-0000-0000-0000-00000000000c'),  -- 민호 (수진과 같은 표시 이름을 쓴다)
  ('e0000000-0000-0000-0000-00000000000e');  -- 아이디를 추측해 보는 사람

create function pg_temp.be(u text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', false);
  perform set_config('request.jwt.claim.sub', u, false);
end; $$;

create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin
  if cond then raise notice 'PASS  %', label;
  else raise exception 'FAIL  %', label; end if;
end; $$;

create function pg_temp.must_fail(label text, stmt text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'PASS  % (거부됨: %)', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL  % — 막혔어야 하는데 통과함', label;
end; $$;

\set ME    a0000000-0000-0000-0000-00000000000a
\set PHONE b0000000-0000-0000-0000-00000000000b
\set NEW   b1000000-0000-0000-0000-00000000000b
\set KAKAO b2000000-0000-0000-0000-00000000000b
\set MIN   c0000000-0000-0000-0000-00000000000c
\set GUESS e0000000-0000-0000-0000-00000000000e

update public.study_group set signup_code = 'STUDY3';
insert into public.profile
  (auth_user_id, group_id, login_id, display_name, is_admin, secret_salt, secret_hash)
values
  (:'ME'::uuid, (select id from public.study_group), 'ellie', '엘리', true,
   'salt-ellie', app.secret_digest('derived-ellie'));

-- ── 가입: 아이디와 표시 이름은 다른 것이다 ─────────────────────────────
select pg_temp.be(:'PHONE');
select public.sign_up('STUDY3', 'sujin', '수진', 'salt-su', 'derived-su');
select pg_temp.be(:'MIN');
-- 민호도 표시 이름을 '수진'으로 쓴다. 동명이인이 생겨도 막히면 안 된다.
select public.sign_up('STUDY3', 'minho', '수진', 'salt-min', 'derived-min');

reset role;
select id as pid from public.profile where login_id = 'sujin' \gset su_
select id as pid from public.profile where login_id = 'minho' \gset min_

select pg_temp.be(:'PHONE');
select pg_temp.ok('표시 이름이 같아도 둘 다 가입된다',
  (select count(*) from public.profile where display_name = '수진') = 2);
select pg_temp.ok('아이디는 서로 다르다', :'su_pid' <> :'min_pid');
select pg_temp.must_fail('아이디는 중복되지 않는다',
  $$ select public.sign_up('STUDY3', 'sujin', '다른사람', 'salt-z', 'derived-z') $$);
select pg_temp.must_fail('대문자로 바꿔도 같은 아이디로 친다',
  $$ select public.sign_up('STUDY3', 'SUJIN', '다른사람', 'salt-z', 'derived-z') $$);

-- ── salt 는 로그인 전에 공개로 내려간다 ────────────────────────────────
select pg_temp.be(:'GUESS');
select pg_temp.ok('가입한 아이디의 salt 를 받아 간다',
  public.auth_salt('sujin') = 'salt-su');
select pg_temp.ok('대소문자는 같은 것으로 친다',
  public.auth_salt('SuJin') = 'salt-su');
-- 없는 아이디에도 그럴듯한 값을 준다. 안 그러면 누가 가입했는지 세어 볼 수 있다.
select pg_temp.ok('없는 아이디에도 salt 가 나온다',
  length(public.auth_salt('nobody')) = 64);
select pg_temp.ok('없는 아이디의 salt 는 늘 같다',
  public.auth_salt('nobody') = public.auth_salt('nobody'));
select pg_temp.ok('아이디가 다르면 salt 도 다르다',
  public.auth_salt('nobody') <> public.auth_salt('nobody2'));

-- ── ★ 기기를 바꿔도 기록이 따라온다 ───────────────────────────────────
select pg_temp.be(:'PHONE');
insert into public.study_log (profile_id, date, audio_paths, local_id)
  values (:'su_pid'::uuid, current_date, array['old-phone.webm'], 'p-1');
insert into public.srs_card (profile_id, item_id, level) values (:'su_pid'::uuid, '苹果', 4);
select pg_temp.ok('옛 폰에서 녹음을 남긴다',
  (select count(*) from public.study_log where profile_id = :'su_pid'::uuid) = 1);

-- 새 폰: 익명 계정이 새로 생긴다. 아직은 남이다.
select pg_temp.be(:'NEW');
select pg_temp.ok('새 폰은 아직 명단 밖이다', (select count(*) from public.profile) = 0);

select pg_temp.ok('아이디와 비밀번호로 신분을 되찾는다',
  (public.sign_in('sujin', 'derived-su')->>'ok')::boolean);
select pg_temp.ok('되찾은 신분은 같은 사람이다',
  (public.profile_of()->>'id') = :'su_pid');
select pg_temp.ok('★ 새 폰에서 옛 녹음이 그대로 보인다',
  (select count(*) from public.study_log where profile_id = :'su_pid'::uuid) = 1);
select pg_temp.ok('★ 숙련도도 따라온다',
  (select level from public.srs_card where profile_id = :'su_pid'::uuid and item_id = '苹果') = 4);

reset role;
select pg_temp.ok('옛 폰은 더 이상 그 신분이 아니다',
  (select auth_user_id from public.profile where id = :'su_pid'::uuid) = :'NEW'::uuid);
select pg_temp.ok('신분은 하나로 남는다 (쪼개지지 않는다)',
  (select count(*) from public.profile where login_id = 'sujin') = 1);

-- ── ★ 카카오를 붙여도 같은 일이다 ─────────────────────────────────────
--
-- 소셜 로그인을 붙이는 날 할 일은 auth_user_id 를 갈아끼우는 것뿐이다.
-- 그 동작을 여기서 미리 확인해 둔다 — sign_in 이 하는 일이 정확히 그것이다.
select pg_temp.be(:'KAKAO');
select pg_temp.ok('다른 계정으로 들어와도 아이디·비밀번호면 통과',
  (public.sign_in('sujin', 'derived-su')->>'ok')::boolean);
select pg_temp.ok('★ 계정이 바뀌어도 기록은 제자리',
  (select count(*) from public.study_log where profile_id = :'su_pid'::uuid) = 1);
reset role;
select pg_temp.ok('새 계정이 그 신분을 가리킨다',
  (select auth_user_id from public.profile where id = :'su_pid'::uuid) = :'KAKAO'::uuid);

-- ── 틀린 비밀번호와 잠금 ───────────────────────────────────────────────
select pg_temp.be(:'GUESS');
select pg_temp.ok('틀리면 통과하지 못한다',
  (public.sign_in('sujin', 'wrong')->>'ok')::boolean is false);
select pg_temp.ok('없는 아이디도 같은 답을 준다 (존재를 흘리지 않는다)',
  public.sign_in('nobody', 'wrong')->>'reason' = 'bad_credentials');

-- 연속 5회. 실패를 세려면 실패가 정상 종료여야 한다 — 예외였다면 카운터까지
-- 같이 되돌아가서 영원히 잠기지 않는다.
select public.sign_in('sujin', 'wrong');  -- 2
select public.sign_in('sujin', 'wrong');  -- 3
select public.sign_in('sujin', 'wrong');  -- 4
select pg_temp.ok('5회째에 잠긴다',
  public.sign_in('sujin', 'wrong')->>'reason' = 'bad_credentials');
select pg_temp.ok('★ 잠긴 뒤에는 맞는 비밀번호도 안 통한다',
  public.sign_in('sujin', 'derived-su')->>'reason' = 'locked');
select pg_temp.ok('얼마나 기다려야 하는지 알려준다',
  (public.sign_in('sujin', 'derived-su')->>'retry_after')::int between 1 and 300);

reset role;
select pg_temp.ok('잠금은 기록에 남는다',
  (select locked_until > now() from public.profile where id = :'su_pid'::uuid));

-- 잠금이 풀리면 다시 들어간다
update public.profile set locked_until = now() - interval '1 second' where id = :'su_pid'::uuid;
select pg_temp.be(:'KAKAO');
select pg_temp.ok('잠금이 풀리면 다시 들어간다',
  (public.sign_in('sujin', 'derived-su')->>'ok')::boolean);
reset role;
select pg_temp.ok('들어가면 실패 횟수가 0으로 돌아간다',
  (select failed_count = 0 and locked_until is null
     from public.profile where id = :'su_pid'::uuid));

-- ── 비밀번호 바꾸기 ────────────────────────────────────────────────────
select pg_temp.be(:'KAKAO');
select pg_temp.must_fail('지금 비밀번호가 틀리면 못 바꾼다',
  $$ select public.change_secret('wrong', 'salt-new', 'derived-new') $$);
select public.change_secret('derived-su', 'salt-su2', 'derived-su2');
select pg_temp.ok('바꾼 비밀번호로 들어간다',
  (public.sign_in('sujin', 'derived-su2')->>'ok')::boolean);
select pg_temp.ok('옛 비밀번호는 더 이상 안 통한다',
  public.sign_in('sujin', 'derived-su')->>'reason' = 'bad_credentials');
select pg_temp.ok('salt 도 함께 바뀐다', public.auth_salt('sujin') = 'salt-su2');

-- ── 방장: 멤버 초기화 ──────────────────────────────────────────────────
select pg_temp.be(:'MIN');
select pg_temp.must_fail('멤버는 남을 초기화할 수 없다',
  format($$ select public.admin_reset_member(%L::uuid) $$, :'su_pid'));
select pg_temp.must_fail('멤버는 초대 코드를 못 바꾼다',
  $$ select public.admin_set_invite_code('HACKED') $$);
select pg_temp.must_fail('멤버는 방장을 못 임명한다',
  format($$ select public.admin_set_admin(%L::uuid, true) $$, :'min_pid'));

select pg_temp.be(:'ME');
select public.admin_reset_member(:'su_pid'::uuid) as code \gset r_
select pg_temp.ok('초기화 코드는 8자리', length(:'r_code') = 8);

reset role;
select pg_temp.ok('초기화하면 비밀번호가 사라진다',
  (select secret_hash is null from public.profile where id = :'su_pid'::uuid));
select pg_temp.ok('★ 초기화해도 기록은 남는다',
  (select count(*) from public.study_log where profile_id = :'su_pid'::uuid) = 1);

select pg_temp.be(:'KAKAO');
select pg_temp.ok('초기화된 사람은 로그인할 수 없다',
  public.sign_in('sujin', 'derived-su2')->>'reason' = 'needs_reset');
select pg_temp.must_fail('틀린 코드로는 못 푼다',
  $$ select public.redeem_reset('sujin', 'WRONGCOD', 'salt-s3', 'derived-su3') $$);

select public.redeem_reset('sujin', :'r_code', 'salt-su3', 'derived-su3');
select pg_temp.ok('받은 코드로 비밀번호를 다시 정한다',
  (public.sign_in('sujin', 'derived-su3')->>'ok')::boolean);
select pg_temp.ok('★ 다시 들어와도 기록은 그대로',
  (select count(*) from public.study_log where profile_id = :'su_pid'::uuid) = 1);
-- psql 변수는 $$ … $$ 안에서 치환되지 않는다. format() 으로 값을 박아 넣어야
-- 진짜 거부를 확인한다 — 안 그러면 문법 오류로 '통과'해 버린다.
select pg_temp.must_fail('코드는 한 번만 쓴다',
  format($$ select public.redeem_reset('sujin', %L, 'salt-su4', 'derived-su4') $$, :'r_code'));

-- ── 방장 임명 ──────────────────────────────────────────────────────────
select pg_temp.be(:'ME');
select pg_temp.must_fail('방장도 자기 권한은 못 바꾼다',
  format($$ select public.admin_set_admin(%L::uuid, false) $$,
         (select id from public.profile where login_id = 'ellie')));
select public.admin_set_admin(:'min_pid'::uuid, true);
reset role;
select pg_temp.ok('방장이 방장을 임명한다',
  (select is_admin from public.profile where id = :'min_pid'::uuid));

-- ── 초대 코드 바꾸기 ───────────────────────────────────────────────────
select pg_temp.be(:'ME');
select public.admin_set_invite_code('NEWCODE');
select pg_temp.be(:'GUESS');
select pg_temp.must_fail('옛 코드로는 못 들어온다',
  $$ select public.sign_up('STUDY3', 'late', '늦둥이', 'salt-l', 'derived-l') $$);
select public.sign_up('NEWCODE', 'late', '늦둥이', 'salt-l', 'derived-l');
select pg_temp.ok('새 코드로 들어온다',
  (select count(*) from public.profile where login_id = 'late') = 1);

select pg_temp.be(:'ME');
select public.admin_set_invite_code(null);
select pg_temp.ok('코드를 비우면 가입이 닫힌다',
  (select signup_code is null from public.study_group));

-- ── 비밀은 끝까지 새지 않는다 ──────────────────────────────────────────
select pg_temp.be(:'MIN');
select pg_temp.must_fail('멤버는 해시 칸 자체를 못 읽는다',
  $$ select secret_hash from public.profile $$);
select pg_temp.must_fail('salt 칸도 직접은 못 읽는다',
  $$ select secret_salt from public.profile $$);
select pg_temp.must_fail('초기화 코드 해시도 못 읽는다',
  $$ select reset_hash from public.profile $$);
select pg_temp.must_fail('해시 함수는 내주지 않는다',
  $$ select app.secret_digest('x') $$);
select pg_temp.ok('로그인 응답에 해시가 섞여 나오지 않는다',
  not (public.sign_in('minho', 'derived-min')::text like '%secret%'));

\echo '── 전부 통과 ──'

-- ── 첫 멤버가 방장이 된다 (0004) ───────────────────────────────────────
--
-- 손 부트스트랩을 없앤 변경이라, 실제로 그렇게 되는지와 **두 번째 사람은
-- 방장이 되지 않는지**를 같이 확인한다. 후자가 깨지면 전원이 방장이 된다.

reset role;
delete from public.profile;            -- 명단을 비우고 처음부터
update public.study_group set signup_code = 'FRESH1';

select pg_temp.be(:'PHONE');
select pg_temp.ok('명단이 비어 있으면 첫 가입자가 방장이 된다',
  (public.sign_up('FRESH1', 'first', '첫사람', 'salt-f', 'derived-f')->>'is_admin')::boolean);

select pg_temp.be(:'MIN');
select pg_temp.ok('두 번째 사람은 방장이 아니다',
  (public.sign_up('FRESH1', 'second', '둘째', 'salt-s', 'derived-s')->>'is_admin')::boolean is false);

select pg_temp.be(:'PHONE');
select pg_temp.ok('첫 사람은 실제로 방장 일을 할 수 있다',
  public.admin_set_invite_code('DONE') = 'DONE');
select pg_temp.be(:'MIN');
select pg_temp.must_fail('둘째는 방장 일을 못 한다',
  $$ select public.admin_set_invite_code('NOPE') $$);

\echo '── 0004 통과 ──'
