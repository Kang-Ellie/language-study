#!/bin/sh
# 스키마 + RLS 정책 테스트.
#
#   npm run test:sql        (또는  sh supabase/tests/run.sh)
#
# Supabase 를 띄우지 않고 **맨 Postgres** 위에서 돈다. Supabase 가 미리 만들어 두는
# 것(auth 스키마, auth.uid(), anon/authenticated 롤)만 00_stub.sql 로 흉내낸다.
#
# 왜 이렇게까지 하는가: 정책은 문법이 맞아도 뜻이 틀릴 수 있고, 틀리면 남의 기록이
# 보인다. 사람 넷(우리 셋 + 명단 밖 한 명)을 연기해 봐야만 알 수 있다.
#
# Storage 정책(0002)은 storage 스키마가 있어야 해서 여기서 안 돈다.
set -e

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}
DATA=${PGDATA_TEST:-${TMPDIR:-/tmp}/mysd-pgtest}
PORT=${PGPORT_TEST:-55432}
SOCK=$DATA/sock
PSQL="psql -U postgres -h $SOCK -p $PORT -v ON_ERROR_STOP=1 -q"

# root 로 돌면 postgres 는 서버를 안 띄운다. 그때만 su 로 내려가고,
# postgres 유저가 DATA 까지 내려올 수 있도록 상위 디렉터리 통과 권한을 연다.
if [ "$(id -u)" = 0 ]; then
  AS="su postgres -c"
  mkdir -p "$DATA"
  chown postgres:postgres "$DATA"
  # postgres 유저가 DATA 까지 내려올 수 있도록 상위 디렉터리 통과 권한을 연다
  p=$(dirname "$DATA")
  while [ "$p" != "/" ] && [ "$p" != "." ]; do chmod o+x "$p" 2>/dev/null || true; p=$(dirname "$p"); done
else
  AS="sh -c"
fi

if [ ! -f "$DATA/pgdata/PG_VERSION" ]; then
  rm -rf "$DATA/pgdata" "$SOCK"; mkdir -p "$DATA/pgdata" "$SOCK"
  [ "$(id -u)" = 0 ] && chown postgres:postgres "$DATA/pgdata" "$SOCK"
  chmod 700 "$DATA/pgdata"
  $AS "$PGBIN/initdb -D $DATA/pgdata -U postgres -A trust" >/dev/null
fi
$AS "$PGBIN/pg_ctl -D $DATA/pgdata -o '-k $SOCK -p $PORT -c listen_addresses=' -l $DATA/pg.log -w start" \
  >/dev/null 2>&1 || true

# 롤은 데이터베이스 바깥에 살아서 drop database 만으로는 안 지워진다
for db in mysd_test postgres; do
  psql -U postgres -h "$SOCK" -p "$PORT" -d $db -q \
    -c 'drop owned by anon, authenticated, service_role cascade' 2>/dev/null || true
done
$PSQL -d postgres \
  -c 'drop database if exists mysd_test' -c 'create database mysd_test' \
  -c 'drop role if exists anon' -c 'drop role if exists authenticated' -c 'drop role if exists service_role'

# 파일마다 DB 를 새로 만든다. 한 DB 를 돌려 쓰면 앞 파일이 남긴 행 때문에
# 뒤 파일의 개수 단언이 흔들리고, 그걸 맞추려고 테스트가 서로를 알게 된다.
pass=0
for f in 10_rls 20_identity; do
  $PSQL -d postgres -c 'drop database if exists mysd_test' -c 'create database mysd_test'
  $PSQL -d mysd_test -f "$ROOT/supabase/tests/00_stub.sql"
  $PSQL -d mysd_test -f "$ROOT/supabase/migrations/0001_init.sql"
  # 0002(storage)는 storage 스키마가 있어야 해서 건너뛴다. 0003 은 그 사실을 알고
  # storage 정책 부분만 스스로 건너뛴다.
  $PSQL -d mysd_test -f "$ROOT/supabase/migrations/0003_identity.sql"
  $PSQL -d mysd_test -f "$ROOT/supabase/migrations/0004_first_member_is_admin.sql"

  out=$(psql -U postgres -h "$SOCK" -p "$PORT" -d mysd_test -f "$ROOT/supabase/tests/$f.sql" 2>&1) || {
    echo "$out" | sed -E 's|^psql:[^ ]+ ||; s|^NOTICE:  ||' | grep -E 'PASS|FAIL|ERROR'
    exit 1
  }
  echo "$out" | sed -E 's|^psql:[^ ]+ ||; s|^NOTICE:  ||' | grep -E 'PASS|FAIL|전부 통과'
  pass=$((pass + $(echo "$out" | grep -c 'PASS')))
done
echo "통과 ${pass}건"
