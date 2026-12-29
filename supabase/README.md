# 서버 스키마

우리끼리 같은 단어를 매일 받고, 서로 녹음을 들어 주고, 인증을 확인하기 위한 부분.
설계 근거는 [`docs/REDESIGN.md`](../docs/REDESIGN.md).

```
migrations/0001_init.sql     테이블 · RLS 정책 · 인증 판정 뷰 · 가입 RPC
migrations/0002_storage.sql  녹음/사진 버킷과 접근 정책
tests/run.sh                 맨 Postgres 위에서 정책을 실제로 두들겨 본다
```

## 한눈에

```
study_group (지금은 한 줄) ── profile ──┬── srs_card           (본인만, user_id 키)
                                        ├── chapter_progress   (본인만)
                                        └── study_log ── day_check 뷰 ── board()

book       교재. 전역 + 급수 태그. 관리자만 쓴다
word_drop  하루 한 묶음. published_at 으로 예약 발행
  └ word   단어. 관리자만 쓴다
```

`srs_card` 가 `user_id` 로 키를 잡는 것이 이 스키마의 핵심이다 — 급수가 올라 교재를
갈아타도 쌓아 둔 숙련도가 따라와야 한다.

## 올리는 법

Supabase 대시보드 → SQL Editor 에 `0001` → `0002` 순서로 붙여 넣고 실행한다.
(`supabase` CLI 를 쓴다면 `supabase db push`.)

올린 뒤 **첫 멤버와 가입코드는 손으로 한 번 넣어야 한다.** 관리자가 아직 없어서
정책으로는 아무도 못 들어간다. 익명 로그인으로 앱에 한 번 접속해 `auth.users` 에
행을 만든 다음, SQL Editor 에서:

```sql
update public.study_group set signup_code = 'STUDY3';   -- 셋이 쓸 코드
insert into public.profile (user_id, group_id, display_name, is_admin)
values ('<내 auth uid>', (select id from public.study_group), '내 이름', true);
```

나머지 두 명은 앱에서 가입코드 + 이름으로 들어온다. 다 들어오면 코드를 지워 가입을 닫는다.

```sql
update public.study_group set signup_code = null;
```

## 앱에 필요한 값

```
VITE_SUPABASE_URL       프로젝트 URL
VITE_SUPABASE_ANON_KEY  anon (public) 키
```

둘 다 브라우저에 노출되는 걸 전제로 만들어진 공개 값이다. 실제 권한은 키가 아니라
RLS 정책이 판정한다. **`service_role` 키는 RLS 를 통째로 무시하므로 이 앱에 넣지 않는다.**

Authentication → Providers 에서 **Anonymous sign-ins** 를 켜야 가입코드 방식이 동작한다.

## 테스트

```sh
npm run test:sql
```

Supabase 를 띄우지 않고 로컬 Postgres 에서 돈다. `auth` 스키마와 `auth.uid()`,
`anon`/`authenticated` 롤만 [`tests/00_stub.sql`](tests/00_stub.sql) 로 흉내낸다.

사람 넷(우리 셋 + 명단 밖 한 명)을 연기하면서 확인하는 것들:

- 명단(`profile`)에 없으면 로그인해도 아무것도 안 보이는가
- 초안·예약 단어가 멤버에게 새지 않는가 (묶음뿐 아니라 그 안의 *단어*까지)
- 멤버가 자기에게 관리자 권한을 줄 수 있는가
- 급수를 올려도 숙련도가 남는가
- 인증 기준을 바꾸면 과거 판정이 따라 바뀌는가

정책은 문법이 맞아도 뜻이 틀릴 수 있고, 틀리면 남의 기록이 보인다. 고칠 때마다 돌린다.

Storage 정책(`0002`)은 `storage` 스키마가 있어야 해서 이 테스트에 포함되지 않는다.

## 사람이 늘면

같은 그룹이 커지는 것(3명 → 20명)은 **스키마 변경 없이 된다** — `profile` 행이 늘 뿐이다.
서로 모르는 그룹이 갈라지는 경우의 마이그레이션 절차는
[`docs/REDESIGN.md`](../docs/REDESIGN.md) 의 체크리스트에 있다.
