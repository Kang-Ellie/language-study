# 배포

두 단계다. **1단계만 해도 앱은 돌아간다** — 다만 기기마다 자기 데이터를 갖는다.
셋이 같은 단어를 받고 서로 녹음을 들으려면 2단계가 필요하다.

| | 되는 것 | 안 되는 것 |
|---|---|---|
| 1단계 (정적 배포) | 폰에서 앱 사용, 단어·녹음·인증 전부 | 기기 사이 공유. 내 폰 단어가 네 폰에 안 간다 |
| 2단계 (Supabase) | 셋이 같은 걸 보고 서로 확인 | — |

---

## 1단계 — 정적 배포 (10분)

이 앱은 `react` 와 `react-dom` 뿐인 순수 정적 SPA다. 서버가 필요 없다.
라우터가 없어서 리다이렉트 규칙도 필요 없다.

### Cloudflare Pages

1. [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**
2. `Kang-Ellie/language-study` 선택
3. 빌드 설정:

   | 항목 | 값 |
   |---|---|
   | Production branch | `claude/custom-language-learning-app-88pgv8` (합치기 전까지) |
   | Framework preset | None |
   | Build command | `npm run build` |
   | Build output directory | `dist` |

4. **Environment variables** 에 `NODE_VERSION` = `20` 을 넣는다. 안 넣으면 옛 Node 로 빌드하다 깨질 수 있다.
5. Save and Deploy → `<프로젝트>.pages.dev` 주소가 나온다

### Vercel 로 할 경우

New Project → 저장소 선택 → Framework Preset **Vite** → 나머지 기본값.
Build Command `npm run build`, Output Directory `dist` 가 자동으로 잡힌다.

### 폰에서 앱처럼 쓰기

주소를 연 다음 — iPhone Safari 는 공유 → **홈 화면에 추가**, Android Chrome 은
메뉴 → **홈 화면에 추가**. 주소창 없이 전체 화면으로 뜬다.

> 빌드는 `tsc && vite build` 라 타입 오류가 있으면 배포가 멈춘다. 일부러 그렇게 뒀다.

---

## 2단계 — Supabase

### 2-1. 프로젝트 만들기

1. [supabase.com](https://supabase.com) 로그인 → **New project**
2. **Region 은 `Auto` 말고 `Northeast Asia (Seoul)` 로 지정한다.**
   `Need a specific region?` 를 눌러야 고를 수 있다. 만든 뒤에는 리전을 못 바꾸고,
   바꾸려면 프로젝트를 다시 만들어야 한다.
3. Database Password 는 비밀번호 관리자에 넣어 둔다. 앱에는 안 쓰지만 분실하면 재설정이 번거롭다
4. **Data access** 세 개:

   | 항목 | 선택 | 이유 |
   |---|---|---|
   | Enable Data API | **켬** (필수) | 브라우저가 DB 와 말하는 통로. 끄면 앱이 동작하지 않는다 |
   | Grant API access to new tables automatically | **끔** | `0001_init.sql` 이 8개 테이블 GRANT 를 직접 한다. 자동 부여는 나중에 만든 테이블을 실수로 노출시킨다 |
   | Enable RLS on new tables automatically | **켬** | 우리 테이블은 마이그레이션이 직접 켜므로 차이가 없다. 나중에 대시보드에서 테이블을 만들고 RLS 를 깜빡했을 때를 위한 안전망 |

### 2-2. 스키마 올리기

**SQL Editor** 에서 순서대로 붙여 넣고 실행한다. 순서가 바뀌면 안 된다.

1. `supabase/migrations/0001_init.sql` — 테이블 8개, RLS 정책, 인증 판정 뷰, 가입 RPC
2. `supabase/migrations/0002_storage.sql` — 녹음·사진 버킷(`study-media`, 비공개, 20MB)

`supabase` CLI 를 쓴다면 `supabase db push` 한 번으로 끝난다.

### 2-3. 익명 로그인 켜기

**Authentication → Providers → Anonymous sign-ins** 를 켠다.
(메뉴 이름은 가끔 바뀐다. Providers 목록에서 Anonymous 를 찾으면 된다.)

가입코드 방식이 이것 위에서 돈다 — 이메일 없이 `auth.users` 행을 만들고,
그 위에 `profile` 행으로 명단을 관리하는 구조다.

### 2-4. 첫 방장 심기

**올린 직후에는 아무도 못 들어간다.** 관리자가 없어서 정책이 전부 막는다.
한 번은 손으로 넣어야 한다.

1. 앱에서 익명 로그인으로 한 번 접속해 `auth.users` 에 행을 만든다
2. SQL Editor 에서 내 uid 를 찾는다:

   ```sql
   select id, created_at from auth.users order by created_at desc limit 5;
   ```

3. 가입코드를 정하고 나를 방장으로 넣는다:

   ```sql
   update public.study_group set signup_code = 'STUDY3';

   insert into public.profile (user_id, group_id, display_name, is_admin)
   values ('<위에서 복사한 uid>', (select id from public.study_group), '엘리', true);
   ```

4. 나머지 두 명이 앱에서 가입코드 + 이름으로 들어온다
5. 셋 다 들어오면 **가입을 닫는다**:

   ```sql
   update public.study_group set signup_code = null;
   ```

### 2-5. 앱에 넣을 값

**Settings → API** 에서 두 개를 복사한다.

```
VITE_SUPABASE_URL       Project URL
VITE_SUPABASE_ANON_KEY  anon (public) 키
```

Cloudflare Pages → Settings → **Environment variables** 에 넣고 재배포한다.
Vite 는 빌드 시점에 값을 박아 넣으므로, 값을 바꾸면 **반드시 다시 배포해야** 반영된다.

> **`service_role` 키는 절대 넣지 않는다.** RLS 를 통째로 무시하는 키라서,
> 브라우저에 들어가는 순간 누구나 전체 DB 를 읽고 쓸 수 있다.
> `anon` 키는 공개를 전제로 만들어진 값이고, 실제 권한은 키가 아니라 RLS 가 판정한다.

### 2-6. 정책 확인

스키마를 고칠 때마다 돌린다. Supabase 없이 로컬 Postgres 에서 돈다.

```sh
npm run test:sql
```

59건이 통과해야 한다. 정책은 문법이 맞아도 뜻이 틀릴 수 있고, 틀리면 남의 기록이 보인다.

---

## 아직 없는 것

2단계의 **클라이언트 코드가 없다.** 지금 앱은 `localStorage` 와 IndexedDB 만 쓴다.
Supabase 프로젝트를 만들어 두어도, 코드를 붙이기 전까지 앱은 그쪽을 쳐다보지 않는다.

남은 작업은 [`REDESIGN.md`](REDESIGN.md) 의 작업 순서 기준으로:

- **3. 가입 화면** — 지금 앱은 *이름 + 4자리 PIN* 인데 스키마는 *가입코드 + 익명 로그인* 을 전제한다. **둘 중 하나로 정해야 한다** (아래 참고)
- **4. 동기화 계층** — 서버가 정본, 로컬은 오프라인 캐시
- **7. 녹음·사진을 Storage 로** — 지금은 IndexedDB 에 있어서 기기를 벗어나지 못한다

### 인증 모델을 정해야 한다

| | 가입코드 + 익명 로그인 (스키마가 전제하는 것) | 이름 + PIN (지금 앱 화면) |
|---|---|---|
| 비밀번호 보관 | Supabase Auth 가 처리. 앱은 아예 안 만진다 | 직접 해시해서 서버에 저장 |
| "PIN 을 서버에 해시로" 요구사항 | 자동으로 충족 | 직접 구현해야 함 |
| 기기를 바꾸면 | 다시 가입코드로 들어옴 | PIN 으로 바로 |
| 작업량 | 적음 — 스키마가 이미 그렇게 생겼다 | 많음 |

스키마·테스트가 전부 앞쪽으로 맞춰져 있어서 **가입코드 쪽이 훨씬 적게 든다.**
PIN 화면이 마음에 들면, 가입은 코드로 하고 이후 재진입만 PIN 으로 잠그는 절충도 된다.

---

## 알아 둘 것

- **Supabase 무료 플랜은 일주일 아무도 안 쓰면 프로젝트가 멈춘다.** 매일 쓰는
  스터디라 걸릴 일은 적고, 멈춰도 대시보드에서 클릭 한 번이면 깨어난다.
- 무료 Storage 는 1GB. 셋이 하루 1분짜리 녹음을 남기면 한 달에 수십 MB 수준이라
  한참 간다. 넘칠 때쯤이면 오래된 녹음을 지우는 정리가 필요하다.
- 브랜치를 `main` 에 합치고 나면 Cloudflare 의 Production branch 도 `main` 으로 바꾼다.
