# 서버 스키마

우리끼리 같은 단어를 매일 받고, 서로 녹음을 들어 주고, 인증을 확인하기 위한 부분.
설계 근거는 [`docs/REDESIGN.md`](../docs/REDESIGN.md).

```
migrations/0001_init.sql      테이블 · RLS 정책 · 인증 판정 뷰
migrations/0002_storage.sql   녹음/사진 버킷과 접근 정책
migrations/0003_identity.sql  신분과 로그인 수단 분리 · 아이디/PIN 로그인
tests/run.sh                  맨 Postgres 위에서 정책을 실제로 두들겨 본다
```

## 신분은 행이고, 로그인은 갈아끼우는 자리다

`0003` 이 바꾼 것이 이 스키마에서 제일 중요한 결정이다.

```
profile.id            영구 신분. 기록·녹음·숙련도가 전부 여기 매달린다
profile.auth_user_id  지금 쓰는 로그인 수단. 바뀌어도 된다
profile.login_id      로그인 식별자. 중복 불가
profile.display_name  화면에 뜨는 이름. 동명이인 허용
```

`0001` 에서는 `profile.user_id` 가 곧 `auth.users.id` 였다. 로그인 수단이 신분이었다.
그 구조에서는 **기기를 바꾸면 다른 사람이 되고, 카카오를 붙이면 또 다른 사람이 된다.**
기록과 녹음이 그때마다 끊긴다.

뒤집고 나면 재진입은 `auth_user_id` 한 칸을 갈아끼우는 일이 된다. `sign_in()` 이
하는 일이 정확히 그것이고, 카카오·구글을 붙이는 날에도 할 일은 같다.

## 한눈에

```
auth.users (로그인 수단)
     ↑ auth_user_id — 갈아끼우는 자리
study_group (지금은 한 줄) ── profile ──┬── srs_card           (본인만, profile_id 키)
                                        ├── chapter_progress   (본인만)
                                        └── study_log ── day_check 뷰 ── board()

book       교재. 전역 + 급수 태그. 방장만 쓴다
word_drop  하루 한 묶음. published_at 으로 예약 발행
  └ word   단어. 방장만 쓴다
```

`srs_card` 가 `profile_id` 로 키를 잡는 것이 이 스키마의 핵심이다 — 급수가 올라
교재를 갈아타도, 기기를 바꿔도 쌓아 둔 숙련도가 따라와야 한다.

## 올리는 법

Supabase 대시보드 → SQL Editor 에 `0001` → `0002` → `0003` 순서로 붙여 넣고 실행한다.
(`supabase` CLI 를 쓴다면 `supabase db push`.)

`0003` 은 **`profile` 이 비어 있어야** 돈다. 사람이 들어온 뒤에 올리면 스스로 멈춘다.

올린 뒤 **첫 방장은 손으로 한 번 넣어야 한다.** 방장이 아직 없어서 정책으로는
아무도 못 들어간다. 익명 로그인으로 앱에 한 번 접속해 `auth.users` 에 행을 만든
다음, SQL Editor 에서:

```sql
update public.study_group set signup_code = 'STUDY3';   -- 셋이 쓸 초대 코드

insert into public.profile
  (auth_user_id, group_id, login_id, display_name, is_admin, secret_salt, secret_hash)
values
  ('<내 auth uid>', (select id from public.study_group),
   'ellie', '엘리', true,
   -- 앱에서 한 번 가입해 보고 그때 쓰인 값을 넣는 게 제일 쉽다. 손으로 넣을
   -- 거라면 아래 두 값을 아무 문자열로 두고, 바로 방장 화면에서 비밀번호를 바꾼다.
   'bootstrap-salt', app.secret_digest('bootstrap-secret'));
```

나머지 두 명은 앱에서 **초대 코드 + 아이디 + 표시 이름 + PIN** 으로 들어온다.
다 들어오면 코드를 지워 가입을 닫는다 — 방장 화면의 버튼으로도 되고, SQL 로도 된다.

```sql
select public.admin_set_invite_code(null);
```

## 로그인 RPC

| 함수 | 언제 |
|---|---|
| `profile_of()` | 앱이 열릴 때 "지금 세션은 누구인가" |
| `auth_salt(login_id)` | 로그인 직전. PIN 을 늘릴 salt 를 받아 온다 |
| `sign_up(code, login_id, name, salt, secret)` | 최초 가입 |
| `sign_in(login_id, secret)` | 재진입. 기기가 바뀌었어도 신분을 되찾는다 |
| `change_secret(old, salt, secret)` | 본인이 비밀번호 변경 |
| `admin_reset_member(profile_id)` | 방장이 멤버 초기화 → 1회용 코드를 돌려준다 |
| `redeem_reset(login_id, code, salt, secret)` | 받은 코드로 비밀번호 재설정 |
| `admin_set_invite_code(code)` | 초대 코드 변경. `null` 이면 가입 닫힘 |
| `admin_set_admin(profile_id, bool)` | 방장 임명·해제 |

`sign_in()` 만 예외를 던지지 않고 결과를 돌려준다:

```
{ ok: true,  profile: {...} }
{ ok: false, reason: 'bad_credentials' | 'locked' | 'needs_reset', retry_after: 초 }
```

plpgsql 에서 `raise exception` 은 트랜잭션을 되돌린다. 실패를 예외로 던지면 바로
앞에서 올린 `failed_count` 까지 같이 사라져서 **잠금이 영원히 걸리지 않는다.**
실패를 세려면 실패가 정상 종료여야 한다.

## 비밀번호를 다루는 방식

PIN 평문은 기기 밖으로 나가지 않는다. 클라이언트가 PBKDF2(SHA-256, 20만 회)로
늘린 값만 보내고, 서버는 그 값을 다시 해시해서 저장한다.

- 네트워크를 들여다봐도 PIN 이 안 보인다
- DB 가 통째로 새도 저장된 값으로 바로 로그인할 수는 없다
- 해시·salt 칸은 **컬럼 권한**으로 막혀 있어서 멤버끼리도 서로 못 읽는다

솔직한 한계: 4자리 PIN 은 경우의 수가 1만 개다. DB 가 새면 PBKDF2 를 1만 번 돌려
PIN 을 되찾을 수 있다(한 시간 안쪽). 그래서 **연속 5회 실패 시 5분 잠금**을 건다 —
온라인 추측은 막힌다. 더 긴 비밀번호를 쓰면 그만큼 강해진다.

## 앱에 필요한 값

```
VITE_SUPABASE_URL       프로젝트 URL
VITE_SUPABASE_ANON_KEY  anon (public) 키
```

둘 다 브라우저에 노출되는 걸 전제로 만들어진 공개 값이다. 실제 권한은 키가 아니라
RLS 정책이 판정한다. **`service_role` 키는 RLS 를 통째로 무시하므로 이 앱에 넣지 않는다.**

Authentication → **Sign In / Providers** 에서 **Anonymous sign-ins** 를 켜야 한다.
익명 로그인은 "이 세션에 신분증 한 장"을 주는 단계일 뿐이고, 누구인지는 그 위에서
`sign_in()` 이 정한다.

## 테스트

```sh
npm run test:sql
```

Supabase 를 띄우지 않고 로컬 Postgres 에서 돈다. `auth` 스키마와 `auth.uid()`,
`anon`/`authenticated` 롤만 [`tests/00_stub.sql`](tests/00_stub.sql) 로 흉내낸다.
파일마다 DB 를 새로 만든다 — 한 DB 를 돌려 쓰면 앞 파일이 남긴 행 때문에 개수
단언이 흔들리고, 그걸 맞추려다 테스트가 서로를 알게 된다.

[`10_rls.sql`](tests/10_rls.sql) — 사람 넷(우리 셋 + 명단 밖 한 명)을 연기한다:

- 명단(`profile`)에 없으면 로그인해도 아무것도 안 보이는가
- 초안·예약 단어가 멤버에게 새지 않는가 (묶음뿐 아니라 그 안의 *단어*까지)
- 멤버가 자기에게 방장 권한을 줄 수 있는가
- 급수를 올려도 숙련도가 남는가
- 인증 기준을 바꾸면 과거 판정이 따라 바뀌는가

[`20_identity.sql`](tests/20_identity.sql) — `0003` 의 존재 이유를 직접 두들긴다:

- 기기를 바꿔도(= 익명 계정이 새로 생겨도) 녹음과 숙련도가 따라오는가
- 카카오·구글을 붙여도 같은 일이 되는가
- 표시 이름이 같은 두 사람이 섞이지 않는가
- 연속 5회 틀리면 잠기는가, 잠긴 뒤엔 맞는 비밀번호도 막히는가
- 방장이 초기화해도 기록은 남는가, 1회용 코드가 두 번 쓰이지 않는가
- 해시·salt 가 어떤 경로로도 새지 않는가

정책은 문법이 맞아도 뜻이 틀릴 수 있고, 틀리면 남의 기록이 보인다. 고칠 때마다 돌린다.

Storage 정책(`0002`)은 `storage` 스키마가 있어야 해서 이 테스트에 포함되지 않는다.
`0003` 은 그 사실을 알고 storage 부분만 스스로 건너뛴다.

## 사람이 늘면

같은 그룹이 커지는 것(3명 → 20명)은 **스키마 변경 없이 된다** — `profile` 행이 늘 뿐이다.
동명이인은 `login_id` 가 구분하므로 표시 이름은 겹쳐도 된다.
서로 모르는 그룹이 갈라지는 경우의 마이그레이션 절차는
[`docs/REDESIGN.md`](../docs/REDESIGN.md) 의 체크리스트에 있다.

## 나중에 카카오·구글을 붙일 때

스키마는 건드리지 않는다. 할 일은 셋뿐이다.

1. Supabase Authentication 에서 그 provider 를 켠다
2. OAuth 로 들어온 뒤 `sign_in()` 과 같은 방식으로 `profile.auth_user_id` 를 갈아끼운다
   (이미 가입한 사람이 연결하는 경우) 또는 `sign_up()` 으로 새 신분을 만든다
3. 기록·녹음은 `profile.id` 에 매달려 있으므로 아무것도 옮기지 않는다

`20_identity.sql` 의 "카카오를 붙여도 같은 일이다" 절이 이 동작을 미리 확인해 둔다.
