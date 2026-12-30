\set ON_ERROR_STOP on
\set QUIET on
\pset pager off

-- 우리 3명 + 명단에 없는 사람 1명(URL 만 알고 들어온 경우)
insert into auth.users (id) values
  ('a0000000-0000-0000-0000-00000000000a'),  -- 나 (방장)
  ('b0000000-0000-0000-0000-00000000000b'),  -- 수진
  ('c0000000-0000-0000-0000-00000000000c'),  -- 민호
  ('d0000000-0000-0000-0000-00000000000d');  -- 명단 밖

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

-- RLS 는 select/insert 를 막을 때만 에러를 낸다. update/delete 는 "대상 행이 없는 것"으로
-- 치고 조용히 0건 처리한다. 그래서 거부 확인은 두 가지 방식을 구분해 써야 한다.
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

\set ME  a0000000-0000-0000-0000-00000000000a
\set SU  b0000000-0000-0000-0000-00000000000b
\set MIN c0000000-0000-0000-0000-00000000000c
\set OUT d0000000-0000-0000-0000-00000000000d

-- 부트스트랩: 첫 방장과 초대 코드는 손으로 넣는다 (방장이 아직 없으니 정책으로는 불가)
update public.study_group set signup_code = 'STUDY3';
insert into public.profile
  (auth_user_id, group_id, login_id, display_name, level, is_admin, secret_salt, secret_hash)
values
  (:'ME'::uuid, (select id from public.study_group), 'ellie', '엘리', 'HSK 4급', true,
   'salt-ellie', app.secret_digest('derived-ellie'));

-- ── 가입 ───────────────────────────────────────────────────────────────
select pg_temp.be(:'SU');
select pg_temp.must_fail('틀린 초대 코드',
  $$ select public.sign_up('NOPE12', 'sujin', '수진', 'salt-su', 'derived-su') $$);
select pg_temp.must_fail('이름 없이 가입',
  $$ select public.sign_up('STUDY3', 'sujin', '  ', 'salt-su', 'derived-su') $$);
select pg_temp.must_fail('너무 짧은 아이디',
  $$ select public.sign_up('STUDY3', 'ab', '수진', 'salt-su', 'derived-su') $$);
select pg_temp.must_fail('비밀번호 없이 가입',
  $$ select public.sign_up('STUDY3', 'sujin', '수진', '', '') $$);

select public.sign_up('STUDY3', 'sujin', '수진', 'salt-su', 'derived-su')->>'display_name' as n \gset su_
select pg_temp.ok('초대 코드로 들어온다', :'su_n' = '수진');

reset role;
select id as pid from public.profile where login_id = 'sujin' \gset su_
select id as pid from public.profile where login_id = 'ellie' \gset me_

select pg_temp.be(:'SU');
select pg_temp.ok('들어온 사람은 방장이 아니다',
  (select not is_admin from public.profile where login_id = 'sujin'));
select pg_temp.must_fail('같은 아이디로 두 번 가입할 수 없다',
  $$ select public.sign_up('STUDY3', 'sujin', '수진둘', 'salt-x', 'derived-x') $$);

select pg_temp.be(:'MIN');
select public.sign_up('STUDY3', 'minho', '민호', 'salt-min', 'derived-min');
reset role;
select id as pid from public.profile where login_id = 'minho' \gset min_

-- 명단 밖: 로그인은 됐지만 아무것도 안 보인다
select pg_temp.be(:'OUT');
select pg_temp.ok('명단 밖은 명단을 못 본다', (select count(*) from public.profile) = 0);
select pg_temp.ok('명단 밖은 교재를 못 본다', (select count(*) from public.book) = 0);
select pg_temp.ok('명단 밖은 기록을 못 본다', (select count(*) from public.study_log) = 0);

-- 코드를 지우면 가입이 닫힌다 (셋이 다 들어온 뒤)
reset role;
update public.study_group set signup_code = null;
select pg_temp.be(:'OUT');
select pg_temp.must_fail('코드를 지우면 가입이 닫힌다',
  $$ select public.sign_up('STUDY3', 'nanip', '난입', 'salt-n', 'derived-n') $$);
reset role;
update public.study_group set signup_code = 'STUDY3';

-- ── 권한 상승 방지 ─────────────────────────────────────────────────────
select pg_temp.be(:'SU');
select pg_temp.must_fail('자기한테 방장 권한을 못 준다',
  format($$ update public.profile set is_admin = true where id = %L::uuid $$, :'su_pid'));
select pg_temp.ok('방장 권한이 그대로 꺼져 있다',
  (select not is_admin from public.profile where login_id = 'sujin'));
select pg_temp.must_fail('아이디를 제 손으로 못 바꾼다',
  format($$ update public.profile set login_id = 'ellie2' where id = %L::uuid $$, :'su_pid'));
select pg_temp.must_fail('남의 비밀번호 해시를 못 읽는다',
  $$ select secret_hash from public.profile $$);

update public.profile set display_name = '수진!' where id = :'su_pid'::uuid;
select pg_temp.ok('내 이름은 내가 바꾼다',
  (select display_name from public.profile where login_id = 'sujin') = '수진!');
update public.profile set display_name = '해킹' where id = :'min_pid'::uuid;
select pg_temp.ok('남의 이름은 못 바꾼다',
  (select display_name from public.profile where login_id = 'minho') = '민호');

-- ── 교재: 전역, 방장만 고친다 ──────────────────────────────────────────
select pg_temp.be(:'ME');
insert into public.book (book_id, doc, level) values (
  'zh-mccs-l1-conv',
  '{"id":"zh-mccs-l1-conv","lang":"zh","title":"맛있는 중국어 1","emoji":"📕","track":"foundation","lessons":[]}'::jsonb,
  '초급'
);
select pg_temp.ok('lang/title이 문서에서 뽑힌다',
  (select lang = 'zh' and title = '맛있는 중국어 1' from public.book where book_id = 'zh-mccs-l1-conv'));
select pg_temp.ok('처음 rev는 1', (select rev from public.book where book_id = 'zh-mccs-l1-conv') = 1);
select pg_temp.must_fail('doc.id와 book_id가 다르면 거부',
  $$ insert into public.book (book_id, doc) values ('x', '{"id":"y"}'::jsonb) $$);

update public.book set doc = jsonb_set(doc, '{title}', '"맛있는 중국어 1 (수정)"') where book_id = 'zh-mccs-l1-conv';
select pg_temp.ok('고치면 rev가 오른다', (select rev from public.book where book_id = 'zh-mccs-l1-conv') = 2);
update public.book set level = '초급' where book_id = 'zh-mccs-l1-conv';
select pg_temp.ok('내용이 그대로면 rev는 안 오른다', (select rev from public.book where book_id = 'zh-mccs-l1-conv') = 2);

select pg_temp.be(:'SU');
select pg_temp.ok('멤버는 교재를 읽는다', (select count(*) from public.book) = 1);
select pg_temp.must_fail('멤버는 교재를 못 올린다',
  $$ insert into public.book (book_id, doc) values ('z', '{"id":"z"}'::jsonb) $$);
delete from public.book where book_id = 'zh-mccs-l1-conv';
select pg_temp.ok('멤버는 교재를 못 지운다', (select count(*) from public.book) = 1);

-- ── 오늘의 단어 ────────────────────────────────────────────────────────
select pg_temp.be(:'ME');
insert into public.word_drop (date, title, published_at, created_by)
  values (current_date, '오늘의 단어', now(), :'me_pid'::uuid);
insert into public.word (drop_date, ord, text, reading, meaning, pos, level) values
  (current_date, 0, '苹果', 'píngguǒ', '사과', '명사', '초급'),
  (current_date, 1, '喜欢', 'xǐhuan', '좋아하다', '동사', '초급');

insert into public.word_drop (date, title, published_at, created_by)
  values (current_date + 2, '모레 단어', now() + interval '2 days', :'me_pid'::uuid);
insert into public.word (drop_date, text, meaning) values (current_date + 2, '未来', '미래');

insert into public.word_drop (date, title, created_by)
  values (current_date + 5, '쓰다 만 것', :'me_pid'::uuid);
insert into public.word (drop_date, text, meaning) values (current_date + 5, '비밀', '초안');

select pg_temp.ok('방장은 초안·예약까지 다 본다', (select count(*) from public.word_drop) = 3);

select pg_temp.be(:'SU');
select pg_temp.ok('멤버에겐 발행된 묶음만 보인다', (select count(*) from public.word_drop) = 1);
select pg_temp.ok('예약분은 시간이 되기 전엔 안 보인다',
  (select count(*) from public.word_drop where date = current_date + 2) = 0);
select pg_temp.ok('초안 묶음의 단어도 같이 가려진다', (select count(*) from public.word) = 2);
select pg_temp.ok('오늘 단어는 보인다',
  (select count(*) from public.word where drop_date = current_date) = 2);
select pg_temp.must_fail('멤버는 단어를 못 올린다',
  $$ insert into public.word (drop_date, text, meaning) values (current_date, '난입', 'x') $$);

select pg_temp.ok('today_drop은 오늘치 단어 수를 준다',
  (select word_count from public.today_drop()) = 2);

reset role;
update public.word_drop set published_at = now() - interval '1 minute' where date = current_date + 2;
select pg_temp.be(:'SU');
select pg_temp.ok('발행 시각이 지나면 보인다', (select count(*) from public.word_drop) = 2);

-- ── 숙련도는 사람에게 붙는다 ───────────────────────────────────────────
select pg_temp.be(:'SU');
select id as wid from public.word where text = '苹果' \gset w_
-- 교재 항목(경로형 id)과 단어(uuid)를 한 공간에 섞어 쓴다
insert into public.srs_card (profile_id, item_id, level, seen, wrong) values
  (:'su_pid'::uuid, :'w_wid'::text, 3, 8, 1),
  (:'su_pid'::uuid, 'zh-mccs-l1-conv/c1/s1/w3', 2, 5, 2);
select pg_temp.ok('단어 uuid와 교재 경로 id를 함께 담는다', (select count(*) from public.srs_card) = 2);

-- 급수가 올라도 숙련도는 남는다. 방/교재에 매달았다면 여기서 날아갔을 것이다.
update public.profile set level = '중급' where id = :'su_pid'::uuid;
select pg_temp.ok('급수를 올려도 숙련도가 유지된다', (select count(*) from public.srs_card) = 2);

insert into public.chapter_progress (profile_id, chapter_id, marked_done)
  values (:'su_pid'::uuid, 'zh-mccs-l1-conv/c1', true);

select pg_temp.be(:'MIN');
select pg_temp.ok('남의 숙련도는 안 보인다', (select count(*) from public.srs_card) = 0);
select pg_temp.ok('남의 진도도 안 보인다', (select count(*) from public.chapter_progress) = 0);
select pg_temp.must_fail('남의 이름으로 숙련도를 못 쓴다',
  format($$ insert into public.srs_card (profile_id, item_id) values (%L::uuid, 'x') $$, :'su_pid'));

-- ── 인증 타임라인 ──────────────────────────────────────────────────────
select pg_temp.be(:'SU');
-- 아침에 녹음만, 저녁에 쓰기만 → 그날은 둘 다 한 것
insert into public.study_log (profile_id, date, kind, chapter_id, audio_paths, local_id)
  values (:'su_pid'::uuid, current_date, 'speaking', 'zh-mccs-l1-conv/c1', array['a.webm'], '1770000000000');
insert into public.study_log (profile_id, date, kind, drop_date, writing, local_id)
  values (:'su_pid'::uuid, current_date, 'vocab', current_date, '我喜欢苹果。', '1770000000001');
-- 사진·메모만 남긴 날은 인증이 아니다
insert into public.study_log (profile_id, date, note, image_paths, local_id)
  values (:'su_pid'::uuid, current_date - 3, '사진만', array['p.jpg'], '1770000000002');
-- 공백뿐인 쓰기는 쓰기로 안 친다
insert into public.study_log (profile_id, date, writing, local_id)
  values (:'su_pid'::uuid, current_date - 4, '    ', '1770000000003');

select pg_temp.must_fail('같은 local_id 두 번은 막힌다',
  format($$ insert into public.study_log (profile_id, date, writing, local_id)
            values (%L::uuid, current_date, 'dup', '1770000000000') $$, :'su_pid'));

select pg_temp.ok('하루치를 합쳐서 본다',
  (select entries = 2 and has_recording and has_writing
     from public.day_check where profile_id = :'su_pid'::uuid and date = current_date));
select pg_temp.ok('사진·메모만 남긴 날은 미완',
  (select not done from public.day_check where profile_id = :'su_pid'::uuid and date = current_date - 3));
select pg_temp.ok('공백 쓰기는 쓰기가 아니다',
  (select not has_writing from public.day_check where profile_id = :'su_pid'::uuid and date = current_date - 4));

select pg_temp.ok('말하기와 단어 쓰기가 한 줄로 쌓인다',
  (select count(distinct kind) from public.study_log
    where profile_id = :'su_pid'::uuid and date = current_date) = 2);

-- 인증 기준을 바꾸면 과거 판정도 같이 바뀐다 (저장이 아니라 계산이라서)
insert into public.study_log (profile_id, date, writing, local_id)
  values (:'su_pid'::uuid, current_date - 1, '어제 쓴 문장', '1770000000004');
select pg_temp.ok('either: 쓰기만 해도 완료',
  (select done from public.day_check where profile_id = :'su_pid'::uuid and date = current_date - 1));

reset role;
update public.study_group set check_in_rule = 'recording';
select pg_temp.be(:'SU');
select pg_temp.ok('recording: 쓰기만 한 날은 미완',
  (select not done from public.day_check where profile_id = :'su_pid'::uuid and date = current_date - 1));
select pg_temp.ok('recording: 녹음한 오늘은 완료',
  (select done from public.day_check where profile_id = :'su_pid'::uuid and date = current_date));

reset role;
update public.study_group set check_in_rule = 'both';
select pg_temp.be(:'SU');
select pg_temp.ok('both: 녹음+쓰기 다 한 오늘만 완료',
  (select done from public.day_check where profile_id = :'su_pid'::uuid and date = current_date));
select pg_temp.ok('both: 어제는 미완',
  (select not done from public.day_check where profile_id = :'su_pid'::uuid and date = current_date - 1));

reset role;
update public.study_group set check_in_rule = 'either';
select pg_temp.be(:'SU');

-- 지운 기록은 인증에서 빠진다
insert into public.study_log (profile_id, date, audio_paths, deleted_at, local_id)
  values (:'su_pid'::uuid, current_date - 6, array['gone.webm'], now(), '1770000000005');
select pg_temp.ok('지운 기록은 인증에 안 들어간다',
  (select count(*) from public.day_check where profile_id = :'su_pid'::uuid and date = current_date - 6) = 0);

-- ── 스트릭 ─────────────────────────────────────────────────────────────
select pg_temp.ok('오늘·어제 연속 → 2', public.check_in_streak(:'su_pid'::uuid) = 2);

select pg_temp.be(:'MIN');
insert into public.study_log (profile_id, date, audio_paths, local_id) values
  (:'min_pid'::uuid, current_date - 1, array['m1.webm'], 'm-1'),
  (:'min_pid'::uuid, current_date - 2, array['m2.webm'], 'm-2');
select pg_temp.ok('오늘 아직 안 했어도 어제까지 이어졌으면 살아 있다',
  public.check_in_streak(:'min_pid'::uuid) = 2);
select pg_temp.ok('기록이 없으면 0', public.check_in_streak(:'me_pid'::uuid) = 0);

-- ── 현황판 ─────────────────────────────────────────────────────────────
select pg_temp.ok('셋 다 한 줄씩 나온다', (select count(*) from public.board()) = 3);
select pg_temp.ok('오늘 한 사람이 위로 온다', (select done from public.board() limit 1));
select pg_temp.ok('오늘 안 한 사람도 미완으로 나온다',
  (select not done and streak = 2 from public.board() where profile_id = :'min_pid'::uuid));
select pg_temp.ok('급수가 현황판에 함께 나온다',
  (select level from public.board() where profile_id = :'su_pid'::uuid) = '중급');
select pg_temp.ok('현황판이 아이디를 함께 준다 (동명이인 구분용)',
  (select login_id from public.board() where profile_id = :'su_pid'::uuid) = 'sujin');

-- ── 기록 공개 범위 ─────────────────────────────────────────────────────
select pg_temp.ok('셋이 서로의 기록을 본다 (그게 인증이다)',
  (select count(*) from public.study_log where profile_id = :'su_pid'::uuid) > 0);
delete from public.study_log where profile_id = :'su_pid'::uuid;
select pg_temp.ok('남의 기록은 못 지운다',
  (select count(*) from public.study_log where profile_id = :'su_pid'::uuid) > 0);

select pg_temp.be(:'OUT');
select pg_temp.ok('명단 밖은 현황판도 비어 있다', (select count(*) from public.board()) = 0);
select pg_temp.ok('명단 밖은 단어도 못 본다', (select count(*) from public.word) = 0);

-- ── 로그인 안 한 상태 ──────────────────────────────────────────────────
select set_config('request.jwt.claim.sub', '', false);
set role authenticated;
select pg_temp.ok('익명이면 아무것도 안 보인다',
  (select count(*) from public.profile) = 0 and (select count(*) from public.word) = 0);
select pg_temp.must_fail('로그인 없이 가입 불가',
  $$ select public.sign_up('STUDY3', 'mudan', '무단', 'salt-m', 'derived-m') $$);
reset role;

\echo '── 전부 통과 ──'
