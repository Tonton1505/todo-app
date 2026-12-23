#!/bin/sh
# ==============================================================================
# Tạo role PostgreSQL ít quyền cho backend (`app_user`) khi DB khởi tạo lần đầu.
# Không hardcode mật khẩu: đọc hoàn toàn từ biến môi trường APP_DB_USER / APP_DB_PASSWORD.
# ==============================================================================
set -eu

APP_DB_USER="${APP_DB_USER:-app_user}"

if [ -z "${APP_DB_PASSWORD:-}" ]; then
  echo "ERROR: APP_DB_PASSWORD is required to initialize least-privilege DB role." >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  --set=app_user="$APP_DB_USER" \
  --set=app_password="$APP_DB_PASSWORD" \
  --set=db_name="$POSTGRES_DB" <<'EOSQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'app_user', :'app_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user')
\gexec

SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD %L', :'app_user', :'app_password')
\gexec

SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'db_name', :'app_user')
\gexec

REVOKE CREATE ON SCHEMA public FROM PUBLIC;

SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'app_user')
\gexec

SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE users, tasks TO %I', :'app_user')
\gexec

SELECT format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', :'app_user')
\gexec
EOSQL

echo "Initialized least-privilege role '$APP_DB_USER' on database '$POSTGRES_DB'."
