#!/usr/bin/env bash
# ==============================================================================
# Script: backup-restore-db.sh
# Mục đích: Sao lưu và kiểm chứng khôi phục PostgreSQL bằng pg_dump / pg_restore
# (Dùng Docker Compose service `db`, KHÔNG dùng -t khi xuất binary dump.)
#
# Cách dùng:
#   ./scripts/backup-restore-db.sh backup
#   ./scripts/backup-restore-db.sh verify-restore <duong-dan-file.dump>
# ==============================================================================
set -Eeuo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date +"%Y%m%d_%H%M%S")"

usage() {
  echo "Usage: $0 {backup|verify-restore <backup_file.dump>}" >&2
  exit 1
}

ensure_db_running() {
  if ! docker compose ps --status running db --quiet | grep -q .; then
    echo "ERROR: Docker Compose service 'db' is not running." >&2
    exit 1
  fi
}

get_db_env() {
  DB_ADMIN="$(docker compose exec -T db printenv POSTGRES_USER | tr -d '\r')"
  DB_NAME="$(docker compose exec -T db printenv POSTGRES_DB | tr -d '\r')"
}

ACTION="${1:-}"
case "$ACTION" in
  backup)
    ensure_db_running
    get_db_env
    mkdir -p "$BACKUP_DIR"
    DUMP_FILE="${BACKUP_DIR}/${DB_NAME}_${TIMESTAMP}.dump"

    echo ">>> Backing up database '${DB_NAME}' with pg_dump -Fc (no -t)..."
    docker compose exec -T db pg_dump -U "$DB_ADMIN" -d "$DB_NAME" -Fc > "$DUMP_FILE"

    if [ ! -s "$DUMP_FILE" ]; then
      echo "ERROR: Dump file is empty." >&2
      rm -f "$DUMP_FILE"
      exit 1
    fi

    echo "OK: Backup saved to ${DUMP_FILE}"
    ls -lh "$DUMP_FILE"
    echo "Note: pg_dump backs up a single database only (not cluster-wide roles/config)."
    echo "      Do NOT commit .dump files to Git."
    ;;

  verify-restore)
    DUMP_FILE="${2:-}"
    if [ -z "$DUMP_FILE" ] || [ ! -f "$DUMP_FILE" ]; then
      echo "ERROR: Valid .dump file path is required." >&2
      usage
    fi

    ensure_db_running
    get_db_env
    RESTORE_DB="${DB_NAME}_restore_${TIMESTAMP}"

    echo ">>> Creating fresh target database '${RESTORE_DB}'..."
    docker compose exec -T db createdb -U "$DB_ADMIN" "$RESTORE_DB"

    echo ">>> Restoring dump into '${RESTORE_DB}' and measuring duration..."
    START_NS="$(date +%s%N)"
    docker compose exec -T db pg_restore -U "$DB_ADMIN" -d "$RESTORE_DB" --exit-on-error < "$DUMP_FILE"
    END_NS="$(date +%s%N)"
    ELAPSED_MS="$(( (END_NS - START_NS) / 1000000 ))"

    echo ">>> Restore completed in ${ELAPSED_MS} ms."
    echo ">>> Comparing table list, row counts, and data checksums between '${DB_NAME}' and '${RESTORE_DB}':"

    for TABLE in users tasks; do
      SRC_COUNT="$(docker compose exec -T db psql -U "$DB_ADMIN" -d "$DB_NAME" -Atc "SELECT count(*) FROM ${TABLE};" | tr -d '\r')"
      DST_COUNT="$(docker compose exec -T db psql -U "$DB_ADMIN" -d "$RESTORE_DB" -Atc "SELECT count(*) FROM ${TABLE};" | tr -d '\r')"
      SRC_HASH="$(docker compose exec -T db psql -U "$DB_ADMIN" -d "$DB_NAME" -Atc "SELECT md5(COALESCE(string_agg(row_to_json(t)::text, ',' ORDER BY t.id), '')) FROM ${TABLE} t;" | tr -d '\r')"
      DST_HASH="$(docker compose exec -T db psql -U "$DB_ADMIN" -d "$RESTORE_DB" -Atc "SELECT md5(COALESCE(string_agg(row_to_json(t)::text, ',' ORDER BY t.id), '')) FROM ${TABLE} t;" | tr -d '\r')"

      echo "  Table '${TABLE}': source_rows=${SRC_COUNT}, restore_rows=${DST_COUNT}, source_md5=${SRC_HASH}, restore_md5=${DST_HASH}"
      if [ "$SRC_COUNT" != "$DST_COUNT" ] || [ "$SRC_HASH" != "$DST_HASH" ]; then
        echo "ERROR: Verification mismatch on table '${TABLE}'!" >&2
        exit 1
      fi
    done

    echo ">>> Verifying schema structure on '${RESTORE_DB}':"
    docker compose exec -T db psql -U "$DB_ADMIN" -d "$RESTORE_DB" -c "\dt" -c "\d users" -c "\d tasks"

    echo "OK: Restore verification passed on '${RESTORE_DB}' (${ELAPSED_MS} ms)."
    echo "Limits: Tested within the same PostgreSQL cluster (does NOT verify full host loss, PITR, off-site backup, or automatic failover)."
    echo "Cleanup temp DB when done: docker compose exec db dropdb -U ${DB_ADMIN} ${RESTORE_DB}"
    ;;

  *)
    usage
    ;;
esac
