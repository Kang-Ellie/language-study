-- Supabase가 미리 만들어 두는 것들만 흉내낸 스텁. 마이그레이션에는 안 들어간다.
-- 롤은 데이터베이스 바깥(클러스터)에 산다. 테스트 파일마다 DB 를 새로 만들어도
-- 롤은 남아 있으므로, 이 스텁은 여러 번 돌 수 있어야 한다.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end;
$$;

create schema auth;
create table auth.users (id uuid primary key, email text, is_anonymous boolean default true);

create function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

grant usage on schema auth to anon, authenticated;
